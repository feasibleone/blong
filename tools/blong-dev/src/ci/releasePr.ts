#!/usr/bin/env node
/**
 * The release-please diff guard.
 *
 * A release-please pull request is a version bump and a changelog, not a source change, so it can
 * skip the full test suite provided its diff is provably metadata-only. The branch name is not
 * trusted: every changed file must be on the allow-list, every `package.json` must differ only in
 * its top-level `version`, and the manifest must agree with each changed package. A metadata-only
 * diff never skips tests by itself; it only enables verified reuse of a previous Build (@@D-1289).
 *
 * Dependency-free on purpose: the workflow runs it before `rush install` on a runner with Node 24
 * type stripping.
 */

import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export type ReleasePrKind = 'release' | 'source';

export interface IReleasePrResult {
    kind: ReleasePrKind;
    reasons: string[];
    /** The parent of the head commit, when the head is a single release commit. */
    parent?: string;
    /**
     * Whether the head commit sits directly on the base being compared with. Release-please
     * rebases its PR onto main, but a PR that became out of date after main moved is not directly
     * on its base and its merged tree includes changes no previous Build tested as one tree.
     */
    basedOnBase?: boolean;
}

export interface IFileChange {
    status: string;
    path: string;
}

const MANIFEST_PATH = '.release-please-manifest.json';
const BOOKKEEPING = new Set(['.github/metrics.json', '.github/history.jsonl']);

const isChangelog = (path: string): boolean => path.endsWith('/CHANGELOG.md');
const isPackageJson = (path: string): boolean => path.endsWith('/package.json');

const packageDir = (path: string): string => path.slice(0, -'/package.json'.length);

/** JSON with every object's keys sorted, so a formatting or key-order edit is not a diff. */
const canonical = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === 'object') {
        const record = value as Record<string, unknown>;
        return Object.fromEntries(
            Object.keys(record)
                .sort()
                .map(key => [key, canonical(record[key])]),
        );
    }
    return value;
};

const parsePackage = (text: string | undefined): Record<string, unknown> | undefined => {
    if (text === undefined) return undefined;
    try {
        const parsed = JSON.parse(text) as unknown;
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : undefined;
    } catch {
        return undefined;
    }
};

const parseManifest = (text: string | undefined): Record<string, string> | undefined => {
    if (text === undefined) return undefined;
    try {
        const parsed = JSON.parse(text) as unknown;
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, string>)
            : undefined;
    } catch {
        return undefined;
    }
};

/** Reads the file as the given revision, or `undefined` when it is absent there. */
export type RevisionReader = (revision: string, path: string) => string | undefined;

/**
 * Classify a set of file changes.
 *
 * The reader answers the file's text at base and head; a missing file is `undefined`, which lets a
 * deleted or added package be refused without a second git call.
 */
export const classifyReleasePr = (
    changes: readonly IFileChange[],
    read: (revision: 'base' | 'head', path: string) => string | undefined,
): IReleasePrResult => {
    const reasons: string[] = [];
    if (changes.length === 0) return {kind: 'source', reasons: ['no files changed']};

    let manifest: Record<string, string> | undefined;
    let manifestRead = false;
    const getManifest = (): Record<string, string> | undefined => {
        if (!manifestRead) {
            manifest = parseManifest(read('head', MANIFEST_PATH));
            manifestRead = true;
        }
        return manifest;
    };

    for (const change of changes) {
        const {status, path} = change;
        if (path === MANIFEST_PATH) {
            if (status.startsWith('D')) reasons.push(`deleted ${MANIFEST_PATH}`);
            continue;
        }
        if (BOOKKEEPING.has(path)) continue;
        if (isChangelog(path)) continue;
        if (!isPackageJson(path)) {
            reasons.push(`unexpected change: ${status.startsWith('D') ? 'deleted ' : ''}${path}`);
            continue;
        }
        if (status.startsWith('A') || status.startsWith('D')) {
            reasons.push(
                `${status.startsWith('A') ? 'added' : 'deleted'} package: ${packageDir(path)}`,
            );
            continue;
        }
        const base = parsePackage(read('base', path));
        const head = parsePackage(read('head', path));
        if (!base || !head) {
            reasons.push(`unreadable package manifest: ${path}`);
            continue;
        }
        const {version: baseVersion, ...baseRest} = base;
        const {version: headVersion, ...headRest} = head;
        if (
            JSON.stringify(canonical(baseRest)) !== JSON.stringify(canonical(headRest)) ||
            typeof baseVersion !== 'string' ||
            typeof headVersion !== 'string'
        ) {
            reasons.push(`package manifest changed beyond version: ${path}`);
            continue;
        }
        const dir = packageDir(path);
        const expected = getManifest()?.[dir];
        if (!expected) {
            reasons.push(`manifest does not list ${dir} (${path})`);
            continue;
        }
        if (expected !== headVersion) {
            reasons.push(
                `version mismatch for ${dir}: ${path} has ${headVersion}, manifest has ${expected}`,
            );
        }
    }

    if (reasons.length > 0) return {kind: 'source', reasons};
    return {
        kind: 'release',
        reasons: [`metadata-only release PR: ${changes.length} file(s) allowed`],
    };
};

const git = (cwd: string, args: readonly string[]): string =>
    execFileSync('git', args, {cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});

/** Read the file at a revision through git; absent files answer `undefined`. */
export const gitRevisionReader = (cwd: string, base: string, head: string): RevisionReader => {
    const cache = new Map<string, string | undefined>();
    return (revision, path) => {
        const revisionSha = revision === 'base' ? base : head;
        const key = `${revisionSha}:${path}`;
        if (cache.has(key)) return cache.get(key);
        let text: string | undefined;
        try {
            text = git(cwd, ['show', `${revisionSha}:${path}`]);
        } catch {
            text = undefined;
        }
        cache.set(key, text);
        return text;
    };
};

/** Changed files between base and head, three-dot so the merge base is used. */
export const changedFiles = (cwd: string, base: string, head: string): IFileChange[] => {
    const output = git(cwd, ['diff', '--name-status', '--no-renames', '-z', `${base}...${head}`]);
    const parts = output.split('\0');
    const changes: IFileChange[] = [];
    for (let index = 0; index + 1 < parts.length; index += 2) {
        const status = parts[index] ?? '';
        const path = parts[index + 1] ?? '';
        if (status !== '' && path !== '') changes.push({status, path});
    }
    return changes;
};

export const classifyReleasePrInGit = (
    cwd: string,
    base: string,
    head: string,
): IReleasePrResult => {
    let changes: IFileChange[];
    try {
        changes = changedFiles(cwd, base, head);
    } catch (error) {
        return {
            kind: 'source',
            reasons: [
                `could not diff ${base}...${head}: ${error instanceof Error ? error.message : String(error)}`,
            ],
        };
    }
    let parent: string | undefined;
    try {
        parent = git(cwd, ['rev-parse', `${head}^`]).trim();
    } catch {
        parent = undefined;
    }
    const result = classifyReleasePr(changes, gitRevisionReader(cwd, base, head));
    // A release-please PR is rebased onto main; a stale PR whose parent is not its base pulls
    // whatever landed on main into the release tree, so the previous commit is the base itself,
    // not the parent the release commit was written against.
    const basedOnBase = parent !== undefined && parent === base;
    const reasons = [...result.reasons];
    if (result.kind === 'release' && !basedOnBase) {
        reasons.push(
            `release diff is not directly on base ${base} (head parent is ${parent ?? 'unknown'})`,
        );
    }
    return {
        ...result,
        reasons,
        ...(parent ? {parent} : {}),
        basedOnBase,
    };
};

const argument = (argv: readonly string[], name: string): string | undefined => {
    const index = argv.indexOf(name);
    return index >= 0 ? argv[index + 1] : undefined;
};

const main = (): void => {
    const argv = process.argv.slice(2);
    const base = argument(argv, '--base');
    const head = argument(argv, '--head');
    const cwd = argument(argv, '--cwd') ?? process.cwd();
    if (!base || !head) {
        console.error('usage: releasePr.ts --base <ref> --head <ref> [--cwd <dir>] [--json]');
        process.exit(2);
    }
    const result = classifyReleasePrInGit(cwd, base, head);
    if (argv.includes('--json')) {
        console.log(JSON.stringify(result));
    } else {
        console.log(`kind=${result.kind}`);
        for (const reason of result.reasons) console.log(`reason=${reason}`);
    }
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main();
}
