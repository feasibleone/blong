import {server} from '@feasibleone/blong';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import Module, {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {test} from 'tap';

import load from './loadServer.ts';

/**
 * Which realms the framework loads beside a suite is decided by the suite's
 * *manifest*, not by what happens to resolve.
 *
 * The two questions look like one, and only differ when the ambient resolution
 * lies: `createRequire(...).resolve()` falls back to `NODE_PATH`, and the tap
 * runner points that at the pnpm store — where every workspace package can be
 * found, including a published copy of blong-server. Under `blong-dev test` the
 * framework therefore loaded realms into suites that declare none of them, and
 * `demo/blong-cli` (a command that runs on the `cli` intent and reads no
 * database) died with `Unknown database 'blong-cli'` (F-206).
 *
 * The fixture below reproduces exactly that shape without touching the runner:
 * a package the ambient resolution can find, a suite beside a manifest that does
 * or does not declare it, and one assertion per case. The realm that loads is a
 * marker realm of its own rather than the real blong-server, which would want a
 * database and a database name of its own.
 */

/**
 * The marker realm the fake blong-server package exports.
 *
 * A realm is a factory carrying the framework's `kind` symbol, and the symbol is
 * registered with `Symbol.for`, so a fixture can be a realm without reaching for
 * `@feasibleone/blong` — which is what lets it live in a tmp directory. It is CJS
 * because the runner transpiles the suite to CJS, so the loader's `import()` of
 * it is a `require()`, and requiring an ES module from there is a cycle.
 */
const markerRealm = (version?: string) => `const Kind = Symbol.for('blong:kind');

module.exports = Object.defineProperty(
    () => ({
        url: require('node:url').pathToFileURL(__filename).href,
        ${version ? `pkg: {name: 'blong-server', version: '${version}'},` : ''}
        config: {default: {}},
    }),
    Kind,
    {value: 'solution'},
);
`;

/**
 * A directory that is both the suite's home and a `NODE_PATH` entry.
 *
 * `node_modules/@feasibleone/blong-server` is the package the ambient resolution
 * answers with, and its `exports` maps the pinned `/server.ts` subpath onto the
 * marker realm above. `suite.ts` is named by the suite's `url` but never
 * imported: it only gives `createRequire(suiteUrl)('./package.json')` a directory
 * to resolve the suite's manifest in.
 */
const MARKER_REALM = markerRealm('0.0.0');

function fixture(
    declaresMarker: boolean,
    markerVersion: string | null = '0.0.0',
): {url: string; dispose: () => void} {
    const dir = mkdtempSync(join(tmpdir(), 'blong-framework-realms-'));
    const marker = join(dir, 'node_modules', '@feasibleone', 'blong-server');
    mkdirSync(marker, {recursive: true});
    writeFileSync(
        join(marker, 'package.json'),
        JSON.stringify({
            name: 'blong-server',
            ...(markerVersion ? {version: markerVersion} : {}),
            exports: {'./server.ts': './server.cjs'},
        }),
    );
    writeFileSync(join(marker, 'server.cjs'), markerRealm(markerVersion ?? undefined));
    writeFileSync(join(dir, 'suite.ts'), '');
    writeFileSync(
        join(dir, 'package.json'),
        JSON.stringify({
            name: 'framework-realms-fixture',
            version: '0.0.0',
            ...(declaresMarker ? {dependencies: {'@feasibleone/blong-server': '1.0.0'}} : {}),
        }),
    );
    return {
        url: pathToFileURL(join(dir, 'suite.ts')).href,
        dispose: () => rmSync(dir, {recursive: true, force: true}),
    };
}

/**
 * Run `body` with `dir` on the module paths Node resolves against, which is the
 * effect `NODE_PATH` has in a child process. `globalPaths` is read on every
 * resolve, so pushing onto it is enough — no re-init and no environment
 * manipulation, and the entry is taken back off afterwards.
 */
async function withAmbientResolution<T>(dir: string, body: () => Promise<T>): Promise<T> {
    const {globalPaths} = Module as unknown as {globalPaths: string[]};
    const path = join(dir, 'node_modules');
    globalPaths.unshift(path);
    try {
        return await body();
    } finally {
        globalPaths.splice(globalPaths.indexOf(path), 1);
    }
}

/**
 * A suite that names no children: everything it loads, it loads because its
 * manifest declares it — or because the ambient resolution found it, which is
 * the bug this asserts against.
 */
const suite = (url: string, pkg?: {name: string; version: string}) =>
    server(
        () =>
            ({
                url,
                ...(pkg ? {pkg} : {}),
                children: [],
                config: {default: {}},
            }) as never,
    );

test('a realm the suite does not declare is not loaded, though NODE_PATH resolves it', async t => {
    const {url, dispose} = fixture(false);
    try {
        await withAmbientResolution(dirname(fileURLToPath(url)), async () => {
            // The premise: the marker realm *is* resolvable from the suite's own
            // location, so the loader would have loaded it had it asked by
            // resolution.
            t.match(
                createRequire(url).resolve('@feasibleone/blong-server/server.ts'),
                /blong-server/,
                'the ambient resolution finds the realm the suite does not declare',
            );
            const registry = await load(suite(url) as never, 'undeclared', {}, ['cli']);
            t.notOk(
                registry.describe?.().realms.includes('server'),
                'and the loader leaves it out',
            );
        });
    } finally {
        dispose();
    }
});

test('a realm the suite declares is loaded', async t => {
    const {url, dispose} = fixture(true);
    try {
        await withAmbientResolution(dirname(fileURLToPath(url)), async () => {
            const registry = await load(suite(url) as never, 'declared', {}, ['cli']);
            t.ok(registry.describe?.().realms.includes('srv'), 'the declared realm is loaded');
        });
    } finally {
        dispose();
    }
});

test('a trimmed manifest does not un-declare a realm', async t => {
    // `blong-suite/server.ts` passes `{name, version}` and nothing else, so the
    // dependencies only exist in the file beside it. Reading the trimmed manifest as
    // the whole answer would drop the realm that suite depends on.
    const {url, dispose} = fixture(true);
    try {
        await withAmbientResolution(dirname(fileURLToPath(url)), async () => {
            const registry = await load(
                suite(url, {name: 'framework-realms-fixture', version: '0.0.0'}) as never,
                'trimmed',
                {},
                ['cli'],
            );
            t.ok(
                registry.describe?.().realms.includes('srv'),
                'the file beside the suite still counts',
            );
        });
    } finally {
        dispose();
    }
});

/**
 * A fixture whose suite declares the deployment realm, planted the same way.
 *
 * The realm in the framework's list that is *not* a runtime dependency of the suite that declares it
 * is the deployment one: a `k8s` run loads it, introspects the registry and exits, while the
 * processes that same suite deploys have no use for it (T-254). That is why its entry names the
 * intents it is meaningful under, and the three cases below are that property: loaded under `k8s`,
 * absent from a deployed process, and available to a process that asks for it by name.
 */
function intentsFixture(): {url: string; dispose: () => void} {
    const dir = mkdtempSync(join(tmpdir(), 'blong-framework-intents-'));
    const marker = join(dir, 'node_modules', '@feasibleone', 'blong-kustomize');
    mkdirSync(marker, {recursive: true});
    writeFileSync(
        join(marker, 'package.json'),
        JSON.stringify({name: 'blong-kustomize', exports: {'./server.ts': './server.cjs'}}),
    );
    writeFileSync(join(marker, 'server.cjs'), MARKER_REALM);
    writeFileSync(join(dir, 'suite.ts'), '');
    writeFileSync(
        join(dir, 'package.json'),
        JSON.stringify({
            name: 'framework-intents-fixture',
            version: '0.0.0',
            dependencies: {'@feasibleone/blong-kustomize': '1.0.0'},
        }),
    );
    return {
        url: pathToFileURL(join(dir, 'suite.ts')).href,
        dispose: () => rmSync(dir, {recursive: true, force: true}),
    };
}

test('a realm that names its intents loads only under them', async t => {
    const {url, dispose} = intentsFixture();
    const withConfig = (url: string, _config: object) =>
        server(() => ({url, children: [], config: {default: {}}}) as never) as never;
    try {
        await withAmbientResolution(dirname(fileURLToPath(url)), async () => {
            const realmsUnder = async (configNames: string[], config?: object) => {
                const registry = await load(
                    withConfig(url, config ?? {}) as never,
                    'intents',
                    config ?? {},
                    configNames,
                );
                return registry.describe?.().realms ?? [];
            };

            t.ok(
                (await realmsUnder(['k8s'])).includes('kustomize'),
                'the intent that writes a tree loads it, which is why the suite declares the package',
            );
            t.notOk(
                (await realmsUnder(['microservice', 'release'])).includes('kustomize'),
                'a deployed business process does not carry the deployment realm',
            );
            t.ok(
                (
                    await realmsUnder(['microservice'], {
                        framework: {realms: {kustomize: true}},
                    })
                ).includes('kustomize'),
                'and a process that wants it says so by name, which is the opt-in',
            );
        });
    } finally {
        dispose();
    }
});

test('a declared realm that does not resolve fails a tree pass instead of vanishing', async t => {
    // The deploy trap: a manifest declares a framework realm that the artifact does not
    // carry — a `devDependencies` entry beside a deploy closure that ships `dependencies`
    // only — so the realm is drawn by the browser bundle and absent from every process.
    // The fixture plants a package at the suite's own `node_modules` that answers a
    // different subpath, which wins over the ambient resolution exactly as a missing
    // package does in an artifact: declared, and not resolvable.
    const dir = mkdtempSync(join(tmpdir(), 'blong-framework-unresolved-'));
    try {
        const marker = join(dir, 'node_modules', '@feasibleone', 'blong-server');
        mkdirSync(marker, {recursive: true});
        writeFileSync(
            join(marker, 'package.json'),
            JSON.stringify({
                name: 'blong-server',
                exports: {'./index.ts': './server.cjs'},
            }),
        );
        writeFileSync(join(marker, 'server.cjs'), MARKER_REALM);
        writeFileSync(join(dir, 'suite.ts'), '');
        writeFileSync(
            join(dir, 'package.json'),
            JSON.stringify({
                name: 'framework-unresolved-fixture',
                version: '0.0.0',
                dependencies: {'@feasibleone/blong-server': '1.0.0'},
            }),
        );
        const url = pathToFileURL(join(dir, 'suite.ts')).href;
        await t.rejects(
            load(suite(url) as never, 'unresolved', {}, ['k8s']),
            /does not resolve from it: the "srv" realm is not loaded/,
            'the tree pass refuses rather than writing a deployment whose route is absent',
        );
        const registry = await load(suite(url) as never, 'unresolved', {}, ['cli']);
        t.notOk(
            registry.describe?.().realms.includes('srv'),
            'while a serving run still starts, having named the realm it could not load',
        );
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
});


test('each realm keeps its own package version beside the suite package', async t => {
    const {url, dispose} = fixture(true, '9.9.9');
    try {
        await withAmbientResolution(dirname(fileURLToPath(url)), async () => {
            const registry = await load(
                suite(url, {name: 'suite-fixture', version: '1.2.3'}) as never,
                'realm-pkg',
                {},
                ['cli'],
            );
            const described = registry.describe?.();
            t.equal(
                described?.realmPkg?.srv?.version,
                '9.9.9',
                'the realm manifest version is recorded by realm name',
            );
            t.equal(described?.pkg?.version, '1.2.3', 'and the suite package stays separate');
        });
    } finally {
        dispose();
    }
});

test('a realm without a manifest version reports none rather than the suite version', async t => {
    const {url, dispose} = fixture(true, null);
    try {
        await withAmbientResolution(dirname(fileURLToPath(url)), async () => {
            const registry = await load(
                suite(url, {name: 'suite-fixture', version: '1.2.3'}) as never,
                'realm-pkg-missing',
                {},
                ['cli'],
            );
            const described = registry.describe?.();
            t.equal(
                described?.realmPkg?.srv?.version,
                undefined,
                'a realm with no readable version does not inherit the suite package',
            );
            t.equal(described?.pkg?.version, '1.2.3', 'while the suite package is still there');
        });
    } finally {
        dispose();
    }
});
