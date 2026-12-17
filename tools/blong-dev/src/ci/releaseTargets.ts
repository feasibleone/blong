#!/usr/bin/env node
/**
 * Workspace helpers for the release gate and the framework image paths filter.
 *
 * Both are dependency-free so a workflow can ask before `rush install`: the image closure is the
 * packages `@feasibleone/blong-gogo` deploys, and the publish targets are the packages declaring
 * `ci-publish` or `ci-chromatic`.
 */

import {readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

interface IRushProject {
    projectFolder: string;
    packageName: string;
}

interface IPackageRecord {
    folder: string;
    name: string;
    manifest: Record<string, unknown>;
}

const stripJsonComments = (text: string): string => {
    let out = '';
    let inString = false;
    for (let index = 0; index < text.length; index++) {
        const char = text[index];
        const next = text[index + 1];
        if (inString) {
            out += char;
            if (char === '\\') {
                out += next;
                index++;
            } else if (char === '"') {
                inString = false;
            }
            continue;
        }
        if (char === '"') {
            inString = true;
            out += char;
            continue;
        }
        if (char === '/' && next === '/') {
            while (index < text.length && text[index] !== '\n') index++;
            out += '\n';
            continue;
        }
        if (char === '/' && next === '*') {
            index += 2;
            while (index < text.length && !(text[index] === '*' && text[index + 1] === '/')) {
                index++;
            }
            index++;
            continue;
        }
        out += char;
    }
    return out;
};

/** Every Rush project with its package manifest, keyed by package name and ordered by folder. */
export const workspacePackages = (root: string): Map<string, IPackageRecord> => {
    const rush = JSON.parse(
        stripJsonComments(readFileSync(join(root, 'rush.json'), 'utf8')),
    ) as {projects: IRushProject[]};
    const packages = new Map<string, IPackageRecord>();
    for (const project of rush.projects) {
        const manifest = JSON.parse(
            readFileSync(join(root, project.projectFolder, 'package.json'), 'utf8'),
        ) as Record<string, unknown>;
        const name = String(manifest.name ?? project.packageName ?? project.projectFolder);
        packages.set(name, {folder: project.projectFolder, name, manifest});
    }
    return packages;
};

/** The local Rush packages `@feasibleone/blong-gogo` deploys, folder-sorted. */
export const deployClosure = (
    root: string,
    entry = '@feasibleone/blong-gogo',
    packages = workspacePackages(root),
): string[] => {
    const closure = new Set<string>();
    const visit = (name: string): void => {
        const record = packages.get(name);
        if (!record || closure.has(name)) return;
        closure.add(name);
        for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
            const deps = record.manifest[field];
            if (!deps || typeof deps !== 'object') continue;
            for (const dependency of Object.keys(deps as Record<string, unknown>)) visit(dependency);
        }
    };
    visit(entry);
    return [...closure].map(name => packages.get(name)!.folder).sort();
};

/** The packages the release gate builds: every `ci-publish` or `ci-chromatic` project. */
export const publishTargets = (
    root: string,
    packages = workspacePackages(root),
): Array<{name: string; folder: string}> => {
    const targets: Array<{name: string; folder: string}> = [];
    for (const record of packages.values()) {
        const scripts = record.manifest.scripts;
        if (!scripts || typeof scripts !== 'object') continue;
        const recordScripts = scripts as Record<string, unknown>;
        const value = [recordScripts['ci-publish'], recordScripts['ci-chromatic']].find(
            script => typeof script === 'string' && script !== '' && script !== 'false',
        );
        if (value) targets.push({name: record.name, folder: record.folder});
    }
    return targets.sort((left, right) => left.folder.localeCompare(right.folder));
};

/** The `dorny/paths-filter` YAML matching changes that can affect the framework image. */
export const imagePathsFilter = (root: string): string => {
    const lines = [
        'image:',
        '  - core/blong-gogo/docker/blong-gogo.Dockerfile',
        '  - rush.json',
        '  - common/config/rush/**',
        ...deployClosure(root).map(folder => `  - ${folder}/**`),
    ];
    return `${lines.join('\n')}\n`;
};

const main = (): void => {
    const argv = process.argv.slice(2);
    const command = argv[0];
    const rootIndex = argv.indexOf('--cwd');
    const root = resolve(rootIndex >= 0 ? (argv[rootIndex + 1] ?? '.') : process.cwd());
    if (command === 'closure') {
        console.log(deployClosure(root).join('\n'));
    } else if (command === 'targets') {
        console.log(publishTargets(root).map(target => target.name).join('\n'));
    } else if (command === 'image-filter') {
        process.stdout.write(imagePathsFilter(root));
    } else {
        console.error('usage: releaseTargets.ts <closure|targets|image-filter> [--cwd <dir>]');
        process.exit(2);
    }
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main();
}
