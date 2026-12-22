/**
 * The checks that make the artifact policy enforceable on an assembled deploy tree.
 *
 * `artifact sync` keeps the scenario settings in step with the policy; this module asks the tree
 * that `rush deploy` actually produced whether those settings did what they promise: no dev output,
 * no browser-only npm subtree, only the main portal's `dist/`, and no `devDependencies` left in a
 * deployed manifest (D-1409, D-1410).
 */

import {existsSync, readFileSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import {join, relative, sep} from 'node:path';

import {
    DEV_PATH_GLOBS,
    DIST_GLOB,
    FORBIDDEN_ARTIFACT_PACKAGES,
    IMAGE_PROJECT,
    OPERATOR_FRAMEWORK_PACKAGES,
    OPERATOR_PROJECT,
} from './artifactPolicy.ts';
import {removeTopLevelProperty} from './jsonc.ts';

export const EXTRACTOR_METADATA = 'extractor-metadata.json';
export const FRAMEWORK_ROOT_ENV = 'BLONG_FRAMEWORK_ROOT';
export const DEFAULT_FRAMEWORK_ROOT = '/opt/blong/common/deploy';

export interface IMetadataProject {
    projectName: string;
    path: string;
}

export interface IExtractorMetadata {
    mainProjectName: string;
    projects: IMetadataProject[];
}

export type FindingKind =
    | 'metadata'
    | 'dev-path'
    | 'forbidden-package'
    | 'extra-dist'
    | 'missing-dist'
    | 'dev-dependency'
    | 'platform-project'
    | 'framework-metadata';

export interface ITreeFinding {
    kind: FindingKind;
    message: string;
    path?: string;
}

/** Translate the glob subset the policy uses into a regular expression over POSIX paths. */
export function globToRegExp(pattern: string): RegExp {
    let body = pattern;
    // `/**` at the end matches the directory itself and everything below it.
    body = body.replace(/\/\*\*$/, '\u0001');
    body = body
        .replace(/\*\*\//g, '\u0002')
        .replace(/\*\*/g, '\u0003')
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '[^/]*')
        .replace(/\?/g, '[^/]')
        .replace(/\u0001/g, '(?:/.*)?')
        .replace(/\u0002/g, '(?:.*/)?')
        .replace(/\u0003/g, '.*');
    return new RegExp(`^${body}$`);
}

const DEV_PATTERNS = DEV_PATH_GLOBS.map(pattern => ({pattern, matcher: globToRegExp(pattern)}));

export function matchesGlob(path: string, pattern: string): boolean {
    return globToRegExp(pattern).test(path);
}

/** The first dev path glob that matches a POSIX-relative path, or `undefined`. */
export function devPathMatch(path: string): string | undefined {
    return DEV_PATTERNS.find(({matcher}) => matcher.test(path))?.pattern;
}

export function readExtractorMetadata(root: string): {
    metadata?: IExtractorMetadata;
    finding?: ITreeFinding;
} {
    const path = join(root, EXTRACTOR_METADATA);
    if (!existsSync(path)) {
        return {
            finding: {
                kind: 'metadata',
                path,
                message: `extractor metadata not found at ${path}`,
            },
        };
    }
    try {
        const metadata = JSON.parse(readFileSync(path, 'utf8')) as IExtractorMetadata;
        if (!metadata.mainProjectName || !Array.isArray(metadata.projects)) {
            return {
                finding: {
                    kind: 'metadata',
                    path,
                    message: `${path} names no mainProjectName or projects`,
                },
            };
        }
        return {metadata};
    } catch (error) {
        return {
            finding: {
                kind: 'metadata',
                path,
                message: `${path} could not be read: ${String(error)}`,
            },
        };
    }
}

/** Every file or directory under a project folder that matches a dev path glob. */
export function devPathsIn(projectRoot: string): string[] {
    const found: string[] = [];
    const walk = (directory: string): void => {
        let entries;
        try {
            entries = readdirSync(directory, {withFileTypes: true});
        } catch {
            return;
        }
        for (const entry of entries) {
            const path = join(directory, entry.name);
            const rel = relative(projectRoot, path).split(sep).join('/');
            if (devPathMatch(rel)) {
                found.push(rel);
                continue;
            }
            if (entry.isDirectory() && !entry.isSymbolicLink()) walk(path);
        }
    };
    walk(projectRoot);
    return found.sort();
}

/** The package name encoded in a pnpm store directory name (`@scope+name@1.2.3_peer@…`). */
export function pnpmPackageName(dirName: string): string {
    const separator = dirName.indexOf('@', 1);
    const encoded = separator > 0 ? dirName.slice(0, separator) : dirName;
    return encoded.replace('+', '/');
}

/** Every top-level package name present in a node_modules directory. */
export function nodeModulesPackages(nodeModules: string): Set<string> {
    const names = new Set<string>();
    if (!existsSync(nodeModules)) return names;
    let entries;
    try {
        entries = readdirSync(nodeModules, {withFileTypes: true});
    } catch {
        return names;
    }
    for (const entry of entries) {
        if (entry.name === '.pnpm') {
            const store = join(nodeModules, '.pnpm');
            try {
                for (const item of readdirSync(store, {withFileTypes: true})) {
                    if (item.name.startsWith('.')) continue;
                    names.add(pnpmPackageName(item.name));
                }
            } catch {
                // An unreadable store is caught by the absence of packages it would have listed.
            }
            continue;
        }
        if (entry.name.startsWith('.')) continue;
        if (entry.name.startsWith('@')) {
            try {
                for (const child of readdirSync(join(nodeModules, entry.name))) {
                    names.add(`${entry.name}/${child}`);
                }
            } catch {
                // Scoped directory cannot be read; skip it.
            }
            continue;
        }
        names.add(entry.name);
    }
    return names;
}

/**
 * Check an assembled deploy tree against the artifact policy.
 *
 * Returns every finding rather than throwing on the first, so a CI log names all the leaks in one
 * pass.
 */
export function validateArtifactTree(
    treeRoot: string,
    options: {frameworkRoot?: string} = {},
): ITreeFinding[] {
    const findings: ITreeFinding[] = [];
    const {metadata, finding} = readExtractorMetadata(treeRoot);
    if (finding) findings.push(finding);
    if (!metadata) return findings;

    const frameworkRoot =
        options.frameworkRoot ?? process.env[FRAMEWORK_ROOT_ENV] ?? DEFAULT_FRAMEWORK_ROOT;
    const framework = readExtractorMetadata(frameworkRoot);
    const isImage = metadata.mainProjectName === IMAGE_PROJECT;
    if (framework.finding) {
        const frameworkPath = framework.finding.path ?? join(frameworkRoot, EXTRACTOR_METADATA);
        findings.push({
            kind: 'framework-metadata',
            path: framework.finding.path ?? frameworkPath,
            message: `framework metadata is required at ${frameworkPath} to check platform projects; set ${FRAMEWORK_ROOT_ENV} (default ${DEFAULT_FRAMEWORK_ROOT}): ${framework.finding.message}`,
        });
    } else if (framework.metadata) {
        const frameworkProjects = framework.metadata.projects ?? [];
        for (const required of ['@feasibleone/blong', '@feasibleone/blong-fn']) {
            if (!frameworkProjects.some(project => project.projectName === required)) {
                findings.push({
                    kind: 'framework-metadata',
                    path: join(frameworkRoot, EXTRACTOR_METADATA),
                    message: `${join(frameworkRoot, EXTRACTOR_METADATA)} does not list ${required}`,
                });
            }
        }
        if (!isImage) {
            const platform = new Set(frameworkProjects.map(project => project.projectName));
            const operatorArtifact = metadata.mainProjectName === OPERATOR_PROJECT;
            for (const project of metadata.projects) {
                if (!platform.has(project.projectName)) continue;
                if (operatorArtifact && OPERATOR_FRAMEWORK_PACKAGES.includes(project.projectName)) {
                    continue;
                }
                findings.push({
                    kind: 'platform-project',
                    path: project.path,
                    message: `platform project ${project.projectName} must come from the framework image, not the artifact`,
                });
            }
        }
    }

    for (const project of metadata.projects) {
        const path = join(treeRoot, project.path);
        if (!existsSync(path)) {
            findings.push({
                kind: 'metadata',
                path: project.path,
                message: `project ${project.projectName} is listed in ${EXTRACTOR_METADATA} but absent from the tree`,
            });
            continue;
        }
        const manifestPath = join(path, 'package.json');
        if (existsSync(manifestPath)) {
            try {
                const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
                    devDependencies?: unknown;
                };
                if ('devDependencies' in manifest) {
                    findings.push({
                        kind: 'dev-dependency',
                        path: `${project.path}/package.json`,
                        message: `${project.projectName} still declares devDependencies`,
                    });
                }
            } catch (error) {
                findings.push({
                    kind: 'metadata',
                    path: `${project.path}/package.json`,
                    message: `${manifestPath} could not be read: ${String(error)}`,
                });
            }
        }
        for (const devPath of devPathsIn(path)) {
            findings.push({
                kind: 'dev-path',
                path: `${project.path}/${devPath}`,
                message: `dev path ${devPath} is present in ${project.projectName}`,
            });
        }
        if (existsSync(join(path, 'dist'))) {
            const mainIsImage = metadata.mainProjectName === IMAGE_PROJECT;
            const operatorFramework =
                metadata.mainProjectName === OPERATOR_PROJECT &&
                OPERATOR_FRAMEWORK_PACKAGES.includes(project.projectName);
            if (
                !mainIsImage &&
                project.projectName !== metadata.mainProjectName &&
                !operatorFramework
            ) {
                findings.push({
                    kind: 'extra-dist',
                    path: `${project.path}/dist`,
                    message: `dist tree present for ${project.projectName}; only the main project ${metadata.mainProjectName} keeps ${DIST_GLOB}`,
                });
            }
        }
    }

    for (const packageName of nodeModulesPackages(join(treeRoot, 'common/temp/node_modules'))) {
        if (FORBIDDEN_ARTIFACT_PACKAGES.includes(packageName)) {
            findings.push({
                kind: 'forbidden-package',
                path: `common/temp/node_modules/${packageName}`,
                message: `browser-only package ${packageName} is present in the artifact`,
            });
        }
    }

    const main = metadata.projects.find(
        project => project.projectName === metadata.mainProjectName,
    );
    if (!main) {
        findings.push({
            kind: 'metadata',
            path: EXTRACTOR_METADATA,
            message: `main project ${metadata.mainProjectName} is not in the tree's project list`,
        });
    } else if (
        metadata.mainProjectName !== IMAGE_PROJECT &&
        !existsSync(join(treeRoot, main.path, 'dist', 'index.html'))
    ) {
        findings.push({
            kind: 'missing-dist',
            path: `${main.path}/dist/index.html`,
            message: `main project ${metadata.mainProjectName} is missing dist/index.html`,
        });
    }

    return findings;
}

/** Strip `devDependencies` from each deployed project manifest; returns the manifests changed. */
export function normalizeTree(treeRoot: string): string[] {
    const {metadata, finding} = readExtractorMetadata(treeRoot);
    if (finding || !metadata) {
        throw new Error(finding?.message ?? `no metadata at ${treeRoot}`);
    }
    const changed: string[] = [];
    for (const project of metadata.projects) {
        const manifestPath = join(treeRoot, project.path, 'package.json');
        if (!existsSync(manifestPath)) continue;
        const text = readFileSync(manifestPath, 'utf8');
        const next = removeTopLevelProperty(text, 'devDependencies');
        if (next === text) continue;
        JSON.parse(next);
        writeFileSync(manifestPath, next);
        changed.push(`${project.path}/package.json`);
    }
    return changed;
}

/** Whether a path is a directory, tolerating a missing or broken entry. */
export function isDirectory(path: string): boolean {
    try {
        return statSync(path).isDirectory();
    } catch {
        return false;
    }
}
