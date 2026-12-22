import {dirname} from 'node:path';
import {test} from 'tap';

import {findUp} from '@feasibleone/blong-lib/ci/utils/findConfig';
import {
    BROWSER_ONLY_DEPENDENCIES,
    DEV_PATH_GLOBS,
    IMAGE_PROJECT,
    artifactPolicy,
    platformClosure,
    readRepoProjects,
    readScenarioJson,
    renderScenario,
    scenarioSettings,
    syncScenarios,
} from './artifactPolicy.ts';

const repoRoot = (() => {
    const found = findUp(process.cwd(), 'rush.json');
    return found ? dirname(found) : process.cwd();
})();

test('an artifact scenario excludes dev paths, browser-only deps and non-main dist', t => {
    const projects = readRepoProjects(repoRoot);
    const policy = artifactPolicy(repoRoot);
    const settings = scenarioSettings(
        projects,
        policy,
        readScenarioJson('{"deploymentProjectNames":["@feasibleone/blong-sport"]}'),
        'deploy-sport.json',
    );
    const sport = settings.find(setting => setting.projectName === '@feasibleone/blong-sport');
    const browser = settings.find(setting => setting.projectName === '@feasibleone/blong-browser');
    const realm = settings.find(setting => setting.projectName === '@feasibleone/blong-realm');
    t.ok(sport, 'the main project gets settings');
    t.ok(browser, 'the browser project gets settings');
    t.ok(realm, 'the realm project gets settings');
    t.ok(
        browser!.dependenciesToExclude?.includes('mermaid') === true,
        'browser-only UI dependencies are excluded on blong-browser',
    );
    t.ok(
        realm!.dependenciesToExclude?.includes('primereact') === true,
        'primereact is excluded on blong-realm',
    );
    t.same(
        [...BROWSER_ONLY_DEPENDENCIES['@feasibleone/blong-browser']],
        [...BROWSER_ONLY_DEPENDENCIES['@feasibleone/blong-browser']].sort(),
        'the browser-only list is sorted',
    );
    t.ok(
        DEV_PATH_GLOBS.every(glob => sport!.patternsToExclude?.includes(glob) === true),
        'every dev path glob is on the main project',
    );
    t.ok(!sport!.patternsToExclude?.includes('dist/**'), 'the main portal keeps its dist tree');
    t.ok(
        browser!.patternsToExclude?.includes('dist/**') === true,
        'every other project excludes dist/**',
    );
    const platform = platformClosure(projects);
    t.ok(
        !settings.some(setting => platform.has(setting.projectName)),
        'no platform project travels in a suite artifact',
    );
    t.ok(
        settings.every(setting => {
            const project = projects.find(entry => entry.packageName === setting.projectName);
            if (!project) return false;
            const declared = new Set([
                ...Object.keys(project.manifest.dependencies ?? {}),
                ...Object.keys(project.manifest.peerDependencies ?? {}),
                ...Object.keys(project.manifest.optionalDependencies ?? {}),
            ]);
            return (setting.dependenciesToExclude ?? []).every(name => declared.has(name));
        }),
        'every project excludes only dependencies its own manifest declares',
    );
    t.ok(
        settings
            .find(setting => setting.projectName === '@feasibleone/blong-server')
            ?.dependenciesToExclude?.includes('@feasibleone/blong') === true,
        'a project that declares a platform package excludes it',
    );
    t.ok(
        browser!.dependenciesToExclude?.includes('@feasibleone/blong-chain') === true,
        'browser-only platform packages are excluded where a project pulls them',
    );
    t.end();
});

test('the operator scenario keeps the framework packages its entry imports', t => {
    const projects = readRepoProjects(repoRoot);
    const policy = artifactPolicy(repoRoot);
    const settings = scenarioSettings(
        projects,
        policy,
        readScenarioJson('{"deploymentProjectNames":["@feasibleone/blong-kustomize"]}'),
        'deploy-operator.json',
    );
    const names = settings.map(setting => setting.projectName);
    t.ok(
        names.includes('@feasibleone/blong'),
        'the framework package travels in the operator artifact',
    );
    t.ok(names.includes('@feasibleone/blong-fn'), 'and so does the fn package');
    const kustomize = settings.find(
        setting => setting.projectName === '@feasibleone/blong-kustomize',
    );
    t.notOk(
        kustomize?.dependenciesToExclude?.includes('@feasibleone/blong'),
        'the operator realm does not exclude the framework package it imports',
    );
    t.notOk(
        kustomize?.dependenciesToExclude?.includes('@feasibleone/blong-fn'),
        'nor the fn package',
    );
    const framework = settings.find(setting => setting.projectName === '@feasibleone/blong');
    t.notOk(
        framework?.patternsToExclude?.includes('dist/**'),
        'the framework package keeps its built dist, which its exports resolve',
    );
    const suite = scenarioSettings(
        projects,
        policy,
        readScenarioJson('{"deploymentProjectNames":["@feasibleone/blong-sport"]}'),
        'deploy-sport.json',
    );
    t.notOk(
        suite.some(setting => setting.projectName === '@feasibleone/blong'),
        'a suite still excludes the platform closure',
    );
    t.end();
});

test('the image scenario keeps its closure and only gains dev path filters', t => {
    const projects = readRepoProjects(repoRoot);
    const policy = artifactPolicy(repoRoot);
    const settings = scenarioSettings(
        projects,
        policy,
        readScenarioJson('{"deploymentProjectNames":["@feasibleone/blong-gogo"]}'),
        'deploy.json',
    );
    t.ok(
        settings.some(setting => setting.projectName === IMAGE_PROJECT),
        'the image carries the platform root',
    );
    t.ok(
        settings.every(setting => setting.dependenciesToExclude === undefined),
        'the image does not exclude any dependencies',
    );
    t.ok(
        settings.every(setting => !setting.patternsToExclude?.includes('dist/**')),
        'the image keeps the dist trees its runtime resolves',
    );
    t.ok(
        settings.every(setting =>
            DEV_PATH_GLOBS.every(glob => setting.patternsToExclude?.includes(glob) === true),
        ),
        'the image gains the dev path filters',
    );
    t.end();
});

test('a newly added realm dependency gains filters without positional drift', t => {
    const projects = readRepoProjects(repoRoot);
    const policy = artifactPolicy(repoRoot);
    const sport = projects.find(project => project.packageName === '@feasibleone/blong-sport');
    t.ok(sport, 'the sport project is in rush.json');
    const fake = {
        packageName: '@feasibleone/blong-fake',
        projectFolder: 'realm/blong-fake',
        manifest: {
            name: '@feasibleone/blong-fake',
            dependencies: {'@feasibleone/blong': 'workspace:^1.0.0'},
        },
    };
    const mutated = projects.map(project =>
        project.packageName === '@feasibleone/blong-sport'
            ? {
                  ...project,
                  manifest: {
                      ...project.manifest,
                      dependencies: {
                          ...project.manifest.dependencies,
                          '@feasibleone/blong-fake': 'workspace:*',
                      },
                  },
              }
            : project,
    );
    mutated.push(fake);
    const settings = scenarioSettings(
        mutated,
        policy,
        readScenarioJson('{"deploymentProjectNames":["@feasibleone/blong-sport"]}'),
        'deploy-sport.json',
    );
    const fakeSettings = settings.find(setting => setting.projectName === fake.packageName);
    t.ok(fakeSettings, 'the generated project list includes the new realm');
    t.ok(
        DEV_PATH_GLOBS.every(glob => fakeSettings!.patternsToExclude?.includes(glob) === true),
        'and gives it the dev path filters rather than relying on position',
    );
    t.ok(
        fakeSettings!.patternsToExclude?.includes('dist/**') === true,
        'and the non-main dist filter',
    );
    t.end();
});

test('renderScenario preserves comments and other keys, and is idempotent', t => {
    const original = [
        '/** header comment */',
        '{',
        '    "deploymentProjectNames": ["@feasibleone/blong-sport"],',
        '    "includeNpmIgnoreFiles": true',
        '}',
        '',
    ].join('\n');
    const settings = [
        {
            projectName: '@feasibleone/blong-sport',
            dependenciesToExclude: ['@feasibleone/blong'],
            patternsToExclude: ['**/.tap/**'],
        },
    ];
    const rendered = renderScenario(original, settings);
    t.match(rendered, /\/\*\* header comment \*\//, 'the header comment survives');
    t.match(rendered, /"includeNpmIgnoreFiles": true/, 'other keys survive');
    t.match(rendered, /Generated by `blong-dev artifact sync`/, 'the generated block is marked');
    t.same(
        readScenarioJson(rendered).deploymentProjectNames,
        ['@feasibleone/blong-sport'],
        'the document still parses',
    );
    t.equal(renderScenario(rendered, settings), rendered, 'a second render changes nothing');
    t.end();
});

test('the repository scenarios are in sync with the policy', t => {
    const results = syncScenarios(repoRoot);
    t.same(
        results.filter(result => result.changed).map(result => result.file),
        [],
        'run `blong-dev artifact sync` to regenerate stale scenarios',
    );
    t.end();
});
