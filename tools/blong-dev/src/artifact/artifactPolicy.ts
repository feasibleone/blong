/**
 * The single artifact policy for every Rush deploy scenario.
 *
 * A suite artifact must carry the suite and the realms it loads, without the development output or
 * browser-only dependencies the build needs as an input. Keeping that rule in one module is what lets
 * `artifact sync` regenerate every `common/config/rush/deploy*.json` and `artifact check` fail when
 * a scenario drifts or a newly added realm has no filters (D-1408, D-1409, D-1410).
 */

import {existsSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

import {parseRushProjects, stripJsonComments} from '../publish/packedTarball.ts';
import {lineIndentAt, topLevelProperties, upsertTopLevelProperty} from './jsonc.ts';

export const IMAGE_PROJECT = '@feasibleone/blong-gogo';
/** The deployment realm whose artifact is the operator's own install. */
export const OPERATOR_PROJECT = '@feasibleone/blong-kustomize';
/**
 * Platform packages the operator artifact carries instead of linking from the image.
 *
 * The operator fills the artifact it is about to run with the fill script of the process already
 * running, so its own artifact cannot depend on a linking step only newer fill scripts know. The
 * framework packages its entry imports travel in the artifact; suites still exclude the whole
 * platform closure and receive the links from their fill script.
 */
export const OPERATOR_FRAMEWORK_PACKAGES: readonly string[] = [
    '@feasibleone/blong',
    '@feasibleone/blong-fn',
];
export const DIST_GLOB = 'dist/**';
export const RUSH_CONFIG_DIR = 'common/config/rush';
const SCENARIO_FILE = /^deploy(?:-[a-z0-9-]+)?\.json$/;

/** The local projects that make up the framework image's deploy closure. */
export const DEV_PATH_GLOBS: readonly string[] = [
    '**/.tap/**',
    '**/.ci-report/**',
    '**/.playwright/**',
    '**/.github/**',
    '**/.rush/**',
    '**/.storybook/**',
    '**/storybook-static/**',
    '**/test/**',
    '**/tests/**',
    '**/test-cluster/**',
    '**/coverage/**',
    '**/allure-results/**',
    '**/rush-logs/**',
    '**/*.test.ts',
    '**/*.test.tsx',
    '**/*.play.ts',
    '**/*.play.ts-snapshots/**',
    '**/src/stories/**',
    '**/playwright.config.ts',
    '**/tsconfig*.json',
    '**/eslint.config.mjs',
];

/**
 * Dependencies a package declares for its browser bundle but never imports from its server half
 * (D-1409). Their declarations stay in `package.json` for workspace and publish consumers; the
 * deployed artifact excludes them from the dependency walk so their transitive trees stay out.
 */
export const BROWSER_ONLY_DEPENDENCIES: Readonly<Record<string, readonly string[]>> = {
    '@feasibleone/blong-browser': [
        '@dnd-kit/core',
        '@dnd-kit/sortable',
        '@dnd-kit/utilities',
        '@feasibleone/blong-chain',
        '@feasibleone/blong-template',
        '@speed-highlight/core',
        '@tanstack/react-query',
        '@types/react',
        '@types/react-dom',
        'ky',
        'mermaid',
        'primeflex',
        'primeicons',
        'primereact',
        'react',
        'react-dom',
        'react-hook-form',
        'zustand',
    ],
    '@feasibleone/blong-realm': ['primereact'],
    '@feasibleone/blong-config': ['@feasibleone/blong-template'],
    '@feasibleone/blong-gogo': [
        '@feasibleone/blong-chain',
        '@feasibleone/blong-mle',
        '@feasibleone/blong-mock',
        '@feasibleone/blong-template',
    ],
    '@feasibleone/blong-test': ['@feasibleone/blong-chain'],
    // The suite's own portal is built from the same UI stack; its server entry imports none of it.
    '@feasibleone/blong-suite': ['react', 'react-dom'],
    // The log viewer's client is built ahead of the deploy; its server exports import no icon assets.
    '@feasibleone/blong-log': ['primeicons'],
};

/**
 * Packages a suite artifact must never carry. This is the browser-only set plus the React and
 * PrimeReact siblings that arrive with its peer dependencies.
 */
export const FORBIDDEN_ARTIFACT_PACKAGES: readonly string[] = [
    ...new Set([
        ...Object.values(BROWSER_ONLY_DEPENDENCIES).flat(),
        '@types/react',
        '@types/react-dom',
        'primeflex',
        'primeicons',
        'primereact',
        'react',
        'react-dom',
        'react-hook-form',
    ]),
];

export interface IRepoManifest {
    name?: string;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
}

export interface IRepoProject {
    packageName: string;
    projectFolder: string;
    manifest: IRepoManifest;
}

export interface IArtifactPolicy {
    devPathGlobs: readonly string[];
    browserOnlyDependencies: Readonly<Record<string, readonly string[]>>;
    forbiddenNpmPackages: readonly string[];
    distGlob: string;
}

export interface IProjectSetting {
    projectName: string;
    dependenciesToExclude?: string[];
    patternsToExclude?: string[];
}

export interface IScenarioCheck {
    file: string;
    scenario: string;
    projectSettings: IProjectSetting[];
    changed: boolean;
}

export interface IArtifactFinding {
    message: string;
    path?: string;
}

/** Every Rush project and its manifest, in `rush.json` order. */
export function readRepoProjects(root: string): IRepoProject[] {
    const rush = parseRushProjects(readFileSync(join(root, 'rush.json'), 'utf8'));
    return rush.map(project => ({
        packageName: project.packageName,
        projectFolder: project.projectFolder,
        manifest: JSON.parse(
            readFileSync(join(root, project.projectFolder, 'package.json'), 'utf8'),
        ) as IRepoManifest,
    }));
}

/** The dependency names the package extractor walks: dependencies, peers and optionals. */
export const dependencyNamesOf = (manifest: IRepoManifest): string[] => [
    ...new Set([
        ...Object.keys(manifest.dependencies ?? {}),
        ...Object.keys(manifest.peerDependencies ?? {}),
        ...Object.keys(manifest.optionalDependencies ?? {}),
    ]),
];

/** Local project closure from a root package, following the package extractor's dependency maps. */
export function localClosure(projects: readonly IRepoProject[], rootPackage: string): Set<string> {
    const byName = new Map(projects.map(project => [project.packageName, project]));
    const seen = new Set<string>();
    const queue = [rootPackage];
    while (queue.length > 0) {
        const name = queue.shift() as string;
        if (seen.has(name) || !byName.has(name)) continue;
        seen.add(name);
        for (const dependency of dependencyNamesOf(byName.get(name)!.manifest)) {
            if (byName.has(dependency)) queue.push(dependency);
        }
    }
    return seen;
}

/** The framework image's dependency closure: every platform project, including `@feasibleone/blong`. */
export function platformClosure(projects: readonly IRepoProject[]): Set<string> {
    return localClosure(projects, IMAGE_PROJECT);
}

/** Build the policy from the repository's manifests. */
export function artifactPolicy(root: string): IArtifactPolicy {
    return {
        devPathGlobs: DEV_PATH_GLOBS,
        browserOnlyDependencies: BROWSER_ONLY_DEPENDENCIES,
        forbiddenNpmPackages: FORBIDDEN_ARTIFACT_PACKAGES,
        distGlob: DIST_GLOB,
    };
}

/** `deploy.json` is the image; `deploy-sport.json` is the `sport` scenario. */
export function scenarioNameOf(file: string): string {
    return file === 'deploy.json' ? 'default' : file.replace(/^deploy-/, '').replace(/\.json$/, '');
}

/** Every deploy scenario file in `common/config/rush`. */
export function listScenarioFiles(root: string): string[] {
    const dir = join(root, RUSH_CONFIG_DIR);
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
        .filter(name => SCENARIO_FILE.test(name))
        .sort();
}

export interface IScenarioJson {
    deploymentProjectNames?: string[];
}

/** Read one scenario's JSONC document. */
export function readScenarioJson(text: string): IScenarioJson {
    return JSON.parse(stripJsonComments(text)) as IScenarioJson;
}

export function scenarioFile(scenario: string): string {
    return scenario === 'default' || scenario === '' ? 'deploy.json' : `deploy-${scenario}.json`;
}

/**
 * The project settings one scenario should carry.
 *
 * `deploy.json` is the framework image: it keeps its `dist/` trees and only gains the dev path
 * filters. Every other scenario keeps `dist/` only on its main portal and excludes each project's
 * browser-only dependencies.
 */
export function scenarioSettings(
    projects: readonly IRepoProject[],
    policy: IArtifactPolicy,
    scenario: IScenarioJson,
    file: string,
): IProjectSetting[] {
    const mainProjectName = scenario.deploymentProjectNames?.[0];
    if (!mainProjectName) {
        throw new Error(`${file} names no deploymentProjectNames`);
    }
    const isImage = file === 'deploy.json' || mainProjectName === IMAGE_PROJECT;
    const isOperator = mainProjectName === OPERATOR_PROJECT;
    const keptFramework = new Set(isOperator ? OPERATOR_FRAMEWORK_PACKAGES : []);
    const deployed = localClosure(projects, mainProjectName);
    const platform = platformClosure(projects);
    const platformPackages = [...platform].sort();
    const excludedPlatform = platformPackages.filter(name => !keptFramework.has(name));
    const settings: IProjectSetting[] = [];
    for (const project of projects) {
        if (!deployed.has(project.packageName)) continue;
        if (
            !isImage &&
            platform.has(project.packageName) &&
            !keptFramework.has(project.packageName)
        )
            continue;
        const setting: IProjectSetting = {projectName: project.packageName};
        if (!isImage) {
            const declared = new Set(dependencyNamesOf(project.manifest));
            const excluded = [
                ...new Set([
                    ...(policy.browserOnlyDependencies[project.packageName] ?? []),
                    ...excludedPlatform,
                ]),
            ]
                .filter(name => declared.has(name))
                .sort();
            if (excluded.length) setting.dependenciesToExclude = excluded;
        }
        const keepsDist =
            isImage ||
            project.packageName === mainProjectName ||
            keptFramework.has(project.packageName);
        setting.patternsToExclude = [
            ...policy.devPathGlobs,
            ...(!keepsDist ? [policy.distGlob] : []),
        ];
        settings.push(setting);
    }
    return settings;
}

/** Render a JSON array of strings at the indentation of the property that owns it. */
const renderStringArray = (values: readonly string[], keyIndent: string): string => {
    if (values.length === 0) return '[]';
    const itemIndent = `${keyIndent}    `;
    return `[\n${values
        .map(value => `${itemIndent}${JSON.stringify(value)}`)
        .join(',\n')}\n${keyIndent}]`;
};

/** The `projectSettings` value, as JSONC text with 4-space indentation. */
export function renderProjectSettings(
    settings: readonly IProjectSetting[],
    keyIndent = '    ',
): string {
    const itemIndent = `${keyIndent}    `;
    const fieldIndent = `${itemIndent}    `;
    const items = settings.map(setting => {
        const fields: string[] = [
            `${fieldIndent}"projectName": ${JSON.stringify(setting.projectName)}`,
        ];
        if (setting.dependenciesToExclude?.length) {
            fields.push(
                `${fieldIndent}"dependenciesToExclude": ${renderStringArray(
                    setting.dependenciesToExclude,
                    fieldIndent,
                )}`,
            );
        }
        if (setting.patternsToExclude?.length) {
            fields.push(
                `${fieldIndent}"patternsToExclude": ${renderStringArray(
                    setting.patternsToExclude,
                    fieldIndent,
                )}`,
            );
        }
        return `${itemIndent}{\n${fields.join(',\n')}\n${itemIndent}}`;
    });
    return `[\n${items.join(',\n')}\n${keyIndent}]`;
}

/** A scenario file's text with the generated `projectSettings` merged in. */
export function renderScenario(fileText: string, settings: readonly IProjectSetting[]): string {
    const first = topLevelProperties(fileText)[0];
    const indent = first ? lineIndentAt(fileText, first.keyStart) || '    ' : '    ';
    const rendered = renderProjectSettings(settings, indent);
    return upsertTopLevelProperty(
        fileText,
        'projectSettings',
        rendered,
        '// Generated by `blong-dev artifact sync` — do not edit by hand.',
    );
}

/**
 * Compare every deploy scenario with what the policy generates.
 *
 * Returns one entry per file, with `changed` set when the file on disk differs from the rendered
 * policy. `write` updates the stale files in place.
 */
export function syncScenarios(root: string, options: {write?: boolean} = {}): IScenarioCheck[] {
    const projects = readRepoProjects(root);
    const policy = artifactPolicy(root);
    const results: IScenarioCheck[] = [];
    for (const file of listScenarioFiles(root)) {
        const path = join(root, RUSH_CONFIG_DIR, file);
        const original = readFileSync(path, 'utf8');
        const settings = scenarioSettings(projects, policy, readScenarioJson(original), file);
        const rendered = renderScenario(original, settings);
        const changed = rendered !== original;
        if (changed && options.write) writeFileSync(path, rendered);
        results.push({file, scenario: scenarioNameOf(file), projectSettings: settings, changed});
    }
    return results;
}

/** Scenario names that `.github/deployments.json` promises but whose file is absent. */
export function missingScenarioFiles(root: string): string[] {
    const missing: string[] = [];
    if (!existsSync(join(root, RUSH_CONFIG_DIR, 'deploy.json'))) {
        missing.push('deploy.json');
    }
    const deployments = join(root, '.github/deployments.json');
    if (existsSync(deployments)) {
        try {
            const map = JSON.parse(readFileSync(deployments, 'utf8')) as Record<
                string,
                {scenario?: string}
            >;
            for (const key of Object.keys(map).sort()) {
                const scenario = map[key]?.scenario;
                if (!scenario) continue;
                const file = scenarioFile(scenario);
                if (!existsSync(join(root, RUSH_CONFIG_DIR, file))) missing.push(file);
            }
        } catch {
            // A malformed deployments map is not the artifact check's to diagnose.
        }
    }
    return [...new Set(missing)];
}
