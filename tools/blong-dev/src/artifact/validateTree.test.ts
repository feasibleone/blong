import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'tap';

import {removeTopLevelProperty} from './jsonc.ts';
import {
    EXTRACTOR_METADATA,
    globToRegExp,
    nodeModulesPackages,
    normalizeTree,
    pnpmPackageName,
    validateArtifactTree,
} from './validateTree.ts';

const writeJson = (path: string, value: unknown): void => {
    mkdirSync(join(path, '..'), {recursive: true});
    writeFileSync(path, `${JSON.stringify(value, null, 4)}\n`);
};

const fixture = () => {
    const dir = mkdtempSync(join(tmpdir(), 'blong-artifact-tree-'));
    const tree = join(dir, 'tree');
    mkdirSync(join(tree, 'realm', 'blong-sport', 'dist'), {recursive: true});
    writeFileSync(join(tree, 'realm', 'blong-sport', 'dist', 'index.html'), '<html></html>\n');
    writeJson(join(tree, 'realm', 'blong-sport', 'package.json'), {
        name: '@feasibleone/blong-sport',
        version: '1.0.0',
        dependencies: {'@feasibleone/blong': 'workspace:^1.0.0'},
    });
    mkdirSync(join(tree, 'realm', 'blong-core'), {recursive: true});
    writeJson(join(tree, 'realm', 'blong-core', 'package.json'), {
        name: '@feasibleone/blong-core',
        version: '1.0.0',
    });
    writeJson(join(tree, 'extractor-metadata.json'), {
        mainProjectName: '@feasibleone/blong-sport',
        projects: [
            {projectName: '@feasibleone/blong-sport', path: 'realm/blong-sport'},
            {projectName: '@feasibleone/blong-core', path: 'realm/blong-core'},
        ],
        links: [],
        files: [],
    });
    const frameworkRoot = join(dir, 'framework');
    writeJson(join(frameworkRoot, EXTRACTOR_METADATA), {
        mainProjectName: '@feasibleone/blong-gogo',
        projects: [
            {projectName: '@feasibleone/blong', path: 'core/blong'},
            {projectName: '@feasibleone/blong-fn', path: 'core/blong-fn'},
            {projectName: '@feasibleone/blong-gogo', path: 'core/blong-gogo'},
            {projectName: '@feasibleone/blong-lib', path: 'core/blong-lib'},
        ],
    });
    return {dir, tree, frameworkRoot};
};

test('a clean artifact tree passes every check', t => {
    const {dir, tree, frameworkRoot} = fixture();
    try {
        t.same(validateArtifactTree(tree, {frameworkRoot}), []);
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
    t.end();
});

test('dev paths, browser packages, extra dist and devDependencies are findings', t => {
    const {dir, tree, frameworkRoot} = fixture();
    try {
        // A deployed project with devDependencies left in its manifest.
        mkdirSync(join(tree, 'core', 'blong'), {recursive: true});
        writeJson(join(tree, 'core', 'blong', 'package.json'), {
            name: '@feasibleone/blong',
            version: '1.0.0',
            devDependencies: {tap: '^21.0.0'},
        });
        const metadata = JSON.parse(
            readFileSync(join(tree, 'extractor-metadata.json'), 'utf8'),
        ) as {projects: {projectName: string; path: string}[]};
        metadata.projects.push({projectName: '@feasibleone/blong', path: 'core/blong'});
        writeJson(join(tree, 'extractor-metadata.json'), metadata);

        // Dev output inside a local project.
        mkdirSync(join(tree, 'realm', 'blong-sport', '.tap'), {recursive: true});
        writeFileSync(join(tree, 'realm', 'blong-sport', '.tap', 'out.json'), '{}\n');
        mkdirSync(join(tree, 'realm', 'blong-core', 'test'), {recursive: true});
        writeFileSync(join(tree, 'realm', 'blong-core', 'test', 'x.test.ts'), '\n');

        // A non-main dist tree and a forbidden npm package.
        mkdirSync(join(tree, 'realm', 'blong-core', 'dist'), {recursive: true});
        mkdirSync(join(tree, 'common', 'temp', 'node_modules', '.pnpm', 'mermaid@12.3.0'), {
            recursive: true,
        });
        mkdirSync(join(tree, 'common', 'temp', 'node_modules', 'primereact'), {
            recursive: true,
        });

        const findings = validateArtifactTree(tree, {frameworkRoot});
        const kinds = findings.map(finding => finding.kind);
        t.ok(kinds.includes('dev-path'), 'reports dev output');
        t.ok(kinds.includes('extra-dist'), 'reports the non-main dist tree');
        t.ok(kinds.includes('forbidden-package'), 'reports browser-only packages');
        t.ok(kinds.includes('dev-dependency'), 'reports devDependencies left in a manifest');

        // Normalize removes only devDependencies and leaves the project otherwise intact.
        const changed = normalizeTree(tree);
        t.same(changed, ['core/blong/package.json'], 'normalize names the manifest it changed');
        const normalized = JSON.parse(
            readFileSync(join(tree, 'core', 'blong', 'package.json'), 'utf8'),
        ) as Record<string, unknown>;
        t.notOk('devDependencies' in normalized, 'devDependencies are gone');
        t.equal(normalized.name, '@feasibleone/blong', 'the rest of the manifest stays');
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
    t.end();
});

test('the main project missing dist/index.html is a finding', t => {
    const {dir, tree, frameworkRoot} = fixture();
    try {
        rmSync(join(tree, 'realm', 'blong-sport', 'dist', 'index.html'));
        const findings = validateArtifactTree(tree, {frameworkRoot});
        t.ok(
            findings.some(finding => finding.kind === 'missing-dist'),
            'the main portal bundle must be present',
        );
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
    t.end();
});

test('a platform project in a suite tree and missing framework metadata are findings', t => {
    const {dir, tree} = fixture();
    try {
        mkdirSync(join(tree, 'core', 'blong-lib'), {recursive: true});
        writeJson(join(tree, 'core', 'blong-lib', 'package.json'), {
            name: '@feasibleone/blong-lib',
            version: '1.0.0',
        });
        const metadata = JSON.parse(
            readFileSync(join(tree, 'extractor-metadata.json'), 'utf8'),
        ) as {projects: {projectName: string; path: string}[]};
        metadata.projects.push({projectName: '@feasibleone/blong-lib', path: 'core/blong-lib'});
        writeJson(join(tree, 'extractor-metadata.json'), metadata);
        const missingRoot = validateArtifactTree(tree, {
            frameworkRoot: join(dir, 'absent-framework'),
        });
        t.ok(
            missingRoot.some(finding => finding.kind === 'framework-metadata'),
            'a missing framework root is a clear framework-metadata finding',
        );
        const frameworkRoot = join(dir, 'framework');
        const platformFinding = validateArtifactTree(tree, {frameworkRoot});
        t.ok(
            platformFinding.some(
                finding =>
                    finding.kind === 'platform-project' &&
                    finding.message.includes('@feasibleone/blong-lib'),
            ),
            'a platform project left in a suite artifact is reported',
        );
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
    t.end();
});

test('the operator artifact may carry the framework packages it imports', t => {
    const {dir, tree, frameworkRoot} = fixture();
    try {
        writeJson(join(tree, 'extractor-metadata.json'), {
            mainProjectName: '@feasibleone/blong-kustomize',
            projects: [
                {projectName: '@feasibleone/blong-kustomize', path: 'realm/blong-kustomize'},
                {projectName: '@feasibleone/blong', path: 'core/blong'},
                {projectName: '@feasibleone/blong-fn', path: 'core/blong-fn'},
            ],
            links: [],
            files: [],
        });
        mkdirSync(join(tree, 'realm', 'blong-kustomize', 'dist'), {recursive: true});
        writeFileSync(
            join(tree, 'realm', 'blong-kustomize', 'dist', 'index.html'),
            '<html></html>\n',
        );
        writeJson(join(tree, 'realm', 'blong-kustomize', 'package.json'), {
            name: '@feasibleone/blong-kustomize',
            version: '1.0.0',
        });
        mkdirSync(join(tree, 'core', 'blong', 'dist'), {recursive: true});
        writeJson(join(tree, 'core', 'blong', 'package.json'), {
            name: '@feasibleone/blong',
            version: '1.0.0',
        });
        writeFileSync(join(tree, 'core', 'blong', 'dist', 'types.js'), 'export {};\n');
        mkdirSync(join(tree, 'core', 'blong-fn'), {recursive: true});
        writeJson(join(tree, 'core', 'blong-fn', 'package.json'), {
            name: '@feasibleone/blong-fn',
            version: '1.0.0',
        });
        const findings = validateArtifactTree(tree, {frameworkRoot});
        t.notOk(
            findings.some(finding => finding.kind === 'platform-project'),
            'the operator artifact may carry the two framework packages it imports',
        );
        t.notOk(
            findings.some(finding => finding.kind === 'extra-dist'),
            'the imported framework package keeps the dist its exports resolve',
        );
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
    t.end();
});

test('pnpm names, node_modules scanning and the glob subset behave', t => {
    t.equal(pnpmPackageName('react@19.2.4'), 'react');
    t.equal(pnpmPackageName('@dnd-kit+core@6.3.1_react@19.2.4'), '@dnd-kit/core');
    t.equal(pnpmPackageName('mermaid@12.3.0'), 'mermaid');
    t.ok(globToRegExp('**/.tap/**').test('.tap'), 'the tap dir matches');
    t.ok(globToRegExp('**/.tap/**').test('realm/x/.tap/out.json'), 'files inside match');
    t.ok(globToRegExp('**/*.test.ts').test('src/foo.test.ts'), 'nested tests match');
    t.ok(globToRegExp('**/tsconfig*.json').test('tsconfig.json'), 'root tsconfig matches');
    t.notOk(globToRegExp('**/.tap/**').test('realm/x/tap/out.json'), 'a plain tap dir does not');

    const dir = mkdtempSync(join(tmpdir(), 'blong-node-modules-'));
    try {
        mkdirSync(join(dir, '.pnpm', 'zustand@5.0.12'), {recursive: true});
        mkdirSync(join(dir, '@types', 'react'), {recursive: true});
        const names = nodeModulesPackages(dir);
        t.ok(names.has('zustand'), 'reads pnpm store package names');
        t.ok(names.has('@types/react'), 'reads scoped top-level names');
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
    t.end();
});

test('removing a JSON property leaves every other byte alone', t => {
    const input = [
        '{',
        '    "name": "@feasibleone/blong-sport",',
        '    "devDependencies": {',
        '        "tap": "^21.0.0"',
        '    },',
        '    "dependencies": {',
        '        "typebox": "^1.1.5"',
        '    }',
        '}',
        '',
    ].join('\n');
    const output = removeTopLevelProperty(input, 'devDependencies');
    t.equal(
        output,
        [
            '{',
            '    "name": "@feasibleone/blong-sport",',
            '    "dependencies": {',
            '        "typebox": "^1.1.5"',
            '    }',
            '}',
            '',
        ].join('\n'),
        'the sibling lines are untouched',
    );
    t.same(JSON.parse(output), {
        name: '@feasibleone/blong-sport',
        dependencies: {typebox: '^1.1.5'},
    });
    t.end();
});
