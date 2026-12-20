/**
 * The gate over the framework boundary: deployed realm, suite and demo source imports only
 * `@feasibleone/blong` and `@feasibleone/blong-fn` (and their published subpaths) among the framework
 * image's packages (`@@D-1443`).
 *
 * The rule is checked here because nothing inside the tree could see it: the import is valid
 * TypeScript, the package resolves in the workspace, and the tests pass — then a deployed pod dies
 * on a missing module after the platform closure is excluded from the artifact (`@@F-750`).
 *
 * Exempt is what no deployed process ever imports: tests, `index.html.ts`, `bin/`, Storybook entries,
 * and type-only imports erased before runtime.
 */

import type {Dirent} from 'node:fs';
import {readdirSync, readFileSync} from 'node:fs';
import {dirname, join, relative} from 'node:path';

import {test} from 'tap';

import {
    IMAGE_PROJECT,
    localClosure,
    readRepoProjects,
} from '../artifact/artifactPolicy.ts';
import {findUp} from '@feasibleone/blong-lib/ci/utils/findConfig';

/** The folders whose code a deployment runs. */
const DEPLOYED = ['realm', 'suite', 'demo'];

/** Carried core/tool packages a suite artifact deploys from outside those folders. */
const CARRIED_CORE = [
    'core/blong-browser',
    'core/blong-server',
    'core/blong-realm',
    'tools/blong-log',
];

/** What a deployed artifact never loads, so an import there costs nothing. */
const EXEMPT =
    /(^|\/)(bin|test|tests)\/|\/[^/]*\.test\.tsx?$|(^|\/)(index\.html\.ts|test\.ts)$|(^|\/)generate\.tool\.ts|(^|\/)storybook[^/]*\.(ts|tsx)$|\.stories\.tsx?$|(^|\/)core\/blong-browser\/src\/(components|widgets)\//;

/** An import or resolve of a scoped package, however it is spelled. */
const SPECIFIER =
    /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*|\brequire\s*\.\s*resolve\s*\(\s*|\bimport\s*\.\s*meta\s*\.\s*resolve\s*\(\s*)['"](@feasibleone\/[^'"]+)['"]/g;

/** Whether a path is source a deployment runs. */
export function isDeployedSource(path: string): boolean {
    return /\.(ts|tsx|mts|cts|js|mjs)$/.test(path) && !EXEMPT.test(path);
}

/** One forbidden import found on a line. */
export interface IImportFinding {
    line: number;
    package: string;
}

/** The package name of a specifier (`@scope/name/subpath` → `@scope/name`). */
export function packageNameOf(specifier: string): string {
    return specifier.startsWith('@')
        ? specifier.split('/').slice(0, 2).join('/')
        : specifier.split('/')[0]!;
}

/** Whether a specifier is the public runtime API or a package the artifact carries itself. */
export function isAllowedSpecifier(specifier: string, allowedArtifactPackages: Set<string>): boolean {
    if (
        specifier === '@feasibleone/blong' ||
        specifier.startsWith('@feasibleone/blong/') ||
        specifier === '@feasibleone/blong-fn' ||
        specifier.startsWith('@feasibleone/blong-fn/')
    ) {
        return true;
    }
    return allowedArtifactPackages.has(packageNameOf(specifier));
}

/** Mask type-only import/export statements while preserving line numbers. */
function maskTypeOnly(text: string): string {
    return text.replace(
        /(^|\n)([ \t]*)(?:import|export)\s+type\b[\s\S]*?from\s*['"][^'"]+['"];?/g,
        (match, prefix: string, indent: string) =>
            prefix + indent + match.slice((prefix + indent).length).replace(/[^\n]/g, ' '),
    );
}

/** The forbidden `@feasibleone/*` imports in one source file. */
export function analyzeSource(
    text: string,
    allowedArtifactPackages: Set<string> = new Set(),
): IImportFinding[] {
    const findings: IImportFinding[] = [];
    const lines = maskTypeOnly(text).split('\n');
    for (let index = 0; index < lines.length; index++) {
        const line = lines[index]!;
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue;
        for (const match of line.matchAll(SPECIFIER)) {
            const specifier = match[1]!;
            if (isAllowedSpecifier(specifier, allowedArtifactPackages)) continue;
            findings.push({line: index + 1, package: specifier});
        }
    }
    return findings;
}

/** Every source file under a folder, as paths relative to the repository root. */
function sources(root: string, folder: string): string[] {
    const found: string[] = [];
    const walk = (current: string): void => {
        let entries: Dirent[];
        try {
            entries = readdirSync(current, {withFileTypes: true});
        } catch {
            return;
        }
        for (const entry of entries) {
            const path = join(current, entry.name);
            if (entry.isDirectory()) {
                if (
                    entry.name === 'node_modules' ||
                    entry.name === 'dist' ||
                    entry.name === '.tap' ||
                    entry.name === '.ci-report'
                )
                    continue;
                walk(path);
                continue;
            }
            found.push(relative(root, path));
        }
    };
    walk(join(root, folder));
    return found;
}

/** The repository packages an artifact resolves itself (all non-platform projects plus blong). */
function allowedPackages(root: string): Set<string> {
    const projects = readRepoProjects(root);
    const platform = localClosure(projects, IMAGE_PROJECT);
    return new Set(
        projects
            .map(project => project.packageName)
            .filter(name => name === '@feasibleone/blong' || !platform.has(name)),
    );
}

/** The forbidden imports a deployment would fail to resolve, as `path:line:package`. */
export function runtimeImports(
    root: string,
    folders: readonly string[] = [...DEPLOYED, ...CARRIED_CORE],
): string[] {
    const allowed = allowedPackages(root);
    const findings: string[] = [];
    for (const folder of folders) {
        for (const path of sources(root, folder)) {
            if (!isDeployedSource(path)) continue;
            for (const finding of analyzeSource(
                readFileSync(join(root, path), 'utf8'),
                allowed,
            )) {
                findings.push(`${path}:${finding.line}:${finding.package}`);
            }
        }
    }
    return findings;
}

/** The repository root, from the working directory, or `undefined` outside a checkout. */
function repositoryRoot(): string | undefined {
    const rush = findUp(process.cwd(), 'rush.json');
    return rush === undefined ? undefined : dirname(rush);
}

test('no deployed source imports another platform package', t => {
    const root = repositoryRoot();
    t.ok(root, 'the repository root is above the working directory');
    if (!root) {
        t.end();
        return;
    }
    t.same(
        runtimeImports(root),
        [],
        'the artifact carries only its own packages and the image supplies @feasibleone/blong and ' +
            '@feasibleone/blong-fn — inject helpers through lib or reach a published subpath, and ' +
            'keep the reasoning in memory',
    );
    t.end();
});

test('the guard catches each import spelling and allows blong/blong-fn subpaths and type-only imports', t => {
    const findings = (text: string): IImportFinding[] => analyzeSource(text);
    t.same(findings("import {limitBytes} from '@feasibleone/blong-gogo/rawBody';"), [
        {line: 1, package: '@feasibleone/blong-gogo/rawBody'},
    ]);
    t.same(findings("const load = await import('@feasibleone/blong-mock');"), [
        {line: 1, package: '@feasibleone/blong-mock'},
    ]);
    t.same(findings("const entry = require.resolve('@feasibleone/blong-lib');"), [
        {line: 1, package: '@feasibleone/blong-lib'},
    ]);
    t.same(findings("const url = import.meta.resolve('@feasibleone/blong-gogo/cli.ts');"), [
        {line: 1, package: '@feasibleone/blong-gogo/cli.ts'},
    ]);
    t.same(
        findings(
            "import {declare} from '@feasibleone/blong';\n" +
                "import {readApiDocs} from '@feasibleone/blong-fn/apiDocs';\n" +
                "import type {IModelSpec} from '@feasibleone/blong-lib';\n" +
                "const x = 1;",
        ),
        [],
        'the public packages, their subpaths and an erased type-only import are allowed',
    );
    t.same(
        analyzeSource(
            "import {helper} from '@feasibleone/blong-ticket/server.ts';",
            new Set(['@feasibleone/blong-ticket']),
        ),
        [],
        'a package the artifact carries itself is allowed',
    );
    t.end();
});

test('the files a deployment never loads are exempt', t => {
    for (const path of [
        'realm/blong-commander/test.ts',
        'realm/blong-sport/index.html.ts',
        'realm/blong-sport/index.test.ts',
        'realm/blong-sport/server/test/test/testSport.ts',
        'realm/blong-kustomize/bin/kustomize.ts',
        'realm/blong-demo/storybook.tsx',
        'realm/blong-demo/src/Thing.stories.tsx',
        'core/blong-browser/src/widgets/ComponentWidget.tsx',
        'core/blong-browser/src/components/TestRun/browserTestRunSource.ts',
    ]) {
        t.equal(
            isDeployedSource(path),
            false,
            `${path} is loaded by a runner or a developer, not by a deployment`,
        );
    }
    t.equal(
        isDeployedSource('realm/blong-blob/orchestrator/upload/blobUploadWrite.ts'),
        true,
        'a handler is deployed source',
    );
    t.equal(
        isDeployedSource('core/blong-server/adapter/db.ts'),
        true,
        'a carried core package handler is deployed source',
    );
    t.equal(
        isDeployedSource('tools/blong-log/src/udp-receiver.ts'),
        true,
        'the log viewer package is deployed source',
    );
    t.end();
});
