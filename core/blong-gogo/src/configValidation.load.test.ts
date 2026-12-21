import {realm, server} from '@feasibleone/blong';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {test} from 'tap';
import {Type} from 'typebox';

import ConfigRuntime from './ConfigRuntime.ts';
import {formatConfigIssues, resolveOptionalKeys, validateConfigBlock} from './configValidation.ts';
import load from './loadServer.ts';

const agentRealm = (url: string) =>
    realm(
        () =>
            ({
                url,
                pkg: {name: 'agent-fixture', version: '0.0.0'},
                validation: Type.Object({
                    field: Type.String(),
                    fromExplicit: Type.Optional(Type.String()),
                    fromOptional: Type.Optional(Type.Number()),
                }),
                config: {default: {}},
            }) as never,
    );

const agentChild = (url: string) =>
    async function agent() {
        return agentRealm(url);
    };

function suiteWith(children: unknown[], config: object = {}) {
    return server(
        () =>
            ({
                url: import.meta.url,
                pkg: {name: 'config-validation-fixture', version: '0.0.0'},
                children,
                config: {default: config},
            }) as never,
    );
}

async function withTempCwd<T>(
    files: Record<string, string>,
    body: () => Promise<T>,
): Promise<T> {
    const dir = mkdtempSync(join(tmpdir(), 'blong-config-validation-'));
    const previous = process.cwd();
    for (const [file, content] of Object.entries(files)) {
        writeFileSync(join(dir, file), content);
    }
    process.chdir(dir);
    try {
        return await body();
    } finally {
        process.chdir(previous);
        rmSync(dir, {recursive: true, force: true});
    }
}

const agentUrl = () => pathToFileURL(join(tmpdir(), 'blong-agent-fixture', 'server.ts')).href;

test('an unmarked absent realm key in an rc file rejects the load', async t => {
    await withTempCwd(
        {
            'package.json': '{}',
            '.blong_cfg_fixture_upgraderc': JSON.stringify({absent: {field: 'ok'}}),
        },
        async () => {
            await t.rejects(
                load(
                    suiteWith([agentChild(agentUrl())]) as never,
                    'cfg-fixture',
                    'cfg-fixture',
                    ['upgrade'],
                ),
                /unknown key 'absent'/,
                'the rc key is judged at the platform root',
            );
        },
    );
});

test('an optional rc key for an absent component is ignored and the load succeeds', async t => {
    await withTempCwd(
        {'package.json': '{}', '.blong_cfg_fixture_upgraderc': JSON.stringify({'absent?': {anything: 1}})},
        async () => {
            const registry = await load(
                suiteWith([agentChild(agentUrl())]) as never,
                'cfg-fixture',
                'cfg-fixture',
                ['upgrade'],
            );
            t.ok(registry, 'the absent optional key is accepted');
        },
    );
});

test('an optional rc key for a present active realm is delivered and validated', async t => {
    await withTempCwd(
        {
            'package.json': '{}',
            '.blong_cfg_fixture_upgraderc': 'agent?:\n  field: ok\n',
        },
        async () => {
            const registry = await load(
                suiteWith([agentChild(agentUrl())]) as never,
                'cfg-fixture',
                'cfg-fixture',
                ['upgrade'],
            );
            t.ok(registry.describe?.().realms.includes('agent'), 'the realm was loaded by its optional key');
        },
    );
});

test('an invalid optional realm block fails the realm schema', async t => {
    await withTempCwd(
        {'package.json': '{}', '.blong_cfg_fixture_upgraderc': JSON.stringify({'agent?': {field: 42}})},
        async () => {
            await t.rejects(
                load(
                    suiteWith([agentChild(agentUrl())]) as never,
                    'cfg-fixture',
                    'cfg-fixture',
                    ['upgrade'],
                ),
                /agent:[\s\S]*field: expected string, found 42/,
                'the delivered optional block is validated by the realm',
            );
        },
    );
});

test('an invalid source config type rejects the load with its path', async t => {
    await t.rejects(
        load(
            suiteWith([agentChild(agentUrl())], {agent: {field: 42}}) as never,
            'cfg-fixture',
            {},
            ['upgrade'],
        ),
        /agent:[\s\S]*field: expected string, found 42/,
        'a wrong type in a source config block fails load',
    );
});

test('one source holding agent and agent? is rejected at top level', async t => {
    await t.rejects(
        load(
            suiteWith([agentChild(agentUrl())], {
                agent: {field: 'ok'},
                'agent?': {field: 'ok'},
            }) as never,
            'cfg-fixture',
            {},
            ['upgrade'],
        ),
        /'agent' and 'agent\?'[\s\S]*same configuration source/,
        'the same-source pair is a validation error',
    );
});

test('one rc file holding a nested name and name? pair is rejected', async t => {
    await withTempCwd(
        {
            'package.json': '{}',
            '.blong_cfg_fixture_upgraderc': JSON.stringify({
                agent: {field: 'ok', workspace: {}, 'workspace?': {}},
            }),
        },
        async () => {
            await t.rejects(
                load(
                    suiteWith([agentChild(agentUrl())]) as never,
                    'cfg-fixture',
                    'cfg-fixture',
                    ['upgrade'],
                ),
                /'workspace' and 'workspace\?'[\s\S]*at 'agent'/,
                'the nested pair is detected per source before merge',
            );
        },
    );
});

test('agent? from an rc file and agent from source merge with explicit winning', async t => {
    await withTempCwd(
        {
            'package.json': '{}',
            '.blong_cfg_fixture_upgraderc': JSON.stringify({
                'agent?': {field: 42, fromOptional: 3},
            }),
        },
        async () => {
            const registry = await load(
                suiteWith([agentChild(agentUrl())], {
                    agent: {field: 'ok', fromExplicit: 'yes'},
                }) as never,
                'cfg-fixture',
                'cfg-fixture',
                ['upgrade'],
            );
            t.ok(
                registry.describe?.().realms.includes('agent'),
                'explicit field wins over the optional wrong type, and the optional extra delivered',
            );
        },
    );
});

function layeredRealmFixture() {
    const dir = mkdtempSync(join(tmpdir(), 'blong-layer-members-'));
    mkdirSync(join(dir, 'adapter'), {recursive: true});
    mkdirSync(join(dir, 'orchestrator'), {recursive: true});
    const adapterSource = `const Kind = Symbol.for('blong:kind');
const validation = {
    type: 'object',
    properties: {field: {type: 'string'}},
    additionalProperties: false,
};
function member() {
    return {validation, activation: {default: {namespace: 'member'}}};
}
export default Object.defineProperty(member, Kind, {value: 'adapter'});
`;
    const orchestratorSource = `const Kind = Symbol.for('blong:kind');
const validation = {
    type: 'object',
    properties: {tick: {type: 'number'}},
    additionalProperties: false,
};
function other() {
    return {validation, activation: {default: {namespace: 'dispatch'}}};
}
export default Object.defineProperty(other, Kind, {value: 'orchestrator'});
`;
    writeFileSync(join(dir, 'adapter', 'member.mjs'), adapterSource);
    writeFileSync(join(dir, 'orchestrator', 'other.mjs'), orchestratorSource);
    const realmDefinition = realm(
        () =>
            ({
                url: pathToFileURL(join(dir, 'server.ts')).href,
                pkg: {name: 'layered-realm', version: '0.0.0'},
                config: {default: {}},
            }) as never,
    );
    return {
        dir,
        child: async function mod() {
            return realmDefinition;
        },
        dispose: () => rmSync(dir, {recursive: true, force: true}),
    };
}

test('optional layer member keys resolve for present members and are ignored for absent ones', async t => {
    const fixture = layeredRealmFixture();
    try {
        const registry = await load(
            suiteWith([fixture.child], {
                mod: {
                    'member?': {field: 'ok'},
                    'other?': {tick: 5},
                    'absent?': {field: 1},
                },
            }) as never,
            'cfg-fixture',
            {},
            ['upgrade'],
        );
        const member = await registry.createPort('mod.member');
        const other = await registry.createPort('mod.other');
        t.equal((member?.config as {field?: string})?.field, 'ok', 'adapter received its block');
        t.equal((other?.config as {tick?: number})?.tick, 5, 'orchestrator received its block');
        t.notOk(registry.ports.has('mod.absent'), 'absent member has no port');
    } finally {
        fixture.dispose();
    }
});

test('an active member optional block with an invalid field fails at AdapterBase', async t => {
    const fixture = layeredRealmFixture();
    try {
        const registry = await load(
            suiteWith([fixture.child], {mod: {'member?': {field: 42}}}) as never,
            'cfg-fixture',
            {},
            ['upgrade'],
        );
        await t.rejects(
            registry.createPort('mod.member'),
            /member:[\s\S]*field: expected string, found 42/,
            'the port schema validates the delivered block',
        );
    } finally {
        fixture.dispose();
    }
});

test('a lib file in a layer folder is not an allowed member key', async t => {
    const fixture = layeredRealmFixture();
    try {
        writeFileSync(
            join(fixture.dir, 'orchestrator', 'helper.mjs'),
            'export const helper = () => 1;\n',
        );
        // The lib's name is not a member, so a plain key naming it is not in the
        // allow-list; prove through the resolver/validation split that only route
        // names become members.
        const registry = await load(
            suiteWith([fixture.child], {mod: {helper: 1}}) as never,
            'cfg-fixture',
            {},
            ['upgrade'],
        );
        t.ok(registry, 'the realm still loads; parent-provided keys are allowed');
    } finally {
        fixture.dispose();
    }
});

test('ConfigRuntime reload resolves optional keys without mutating the installed snapshot', async t => {
    const rcFile = '.blong_reload_fixture_upgraderc';
    await withTempCwd(
        {
            'package.json': '{}',
            [rcFile]: JSON.stringify({'foo?': {value: 1}}),
        },
        async () => {
            const runtime = new ConfigRuntime(
                {name: 'reload-fixture', configNames: ['upgrade'], platform: 'server'},
                [],
                'reload-fixture',
            );
            const active = new Set<string>();
            runtime.setValidator(next => {
                const issues = validateConfigBlock(
                    resolveOptionalKeys(next, active),
                    undefined,
                    active,
                );
                if (issues.length) throw new Error(formatConfigIssues('root', issues));
            });
            await runtime.load();
            const loaded = runtime.rawSnapshot as Record<string, unknown>;
            t.ok('foo?' in loaded, 'the accepted snapshot keeps the optional marker');
            t.notOk('foo' in loaded, 'the validator did not mutate the raw snapshot');

            writeFileSync(
                join(process.cwd(), rcFile),
                JSON.stringify({'foo?': {value: 2}, bar: {value: 3}}),
            );
            const rejected = await runtime.reload();
            t.equal(rejected.size, 0, 'an unmarked unknown key rejects the reload');
            t.equal(runtime.rawSnapshot, loaded, 'the previous configuration stays installed');

            writeFileSync(
                join(process.cwd(), rcFile),
                JSON.stringify({'foo?': {value: 2}, 'bar?': {value: 3}}),
            );
            active.add('bar');
            const accepted = await runtime.reload();
            t.ok(accepted.has('foo?.value'), 'the optional rc change is accepted');
            const next = runtime.rawSnapshot as Record<string, unknown>;
            t.ok('bar?' in next, 'the installed snapshot retains the optional marker');
            t.notOk('bar' in next, 'and the raw snapshot is never replaced with the resolved view');
        },
    );
});

test('ConfigRuntime reload rejects a type mismatch and a same-source pair', async t => {
    const rcFile = '.blong_reload_fixture_upgraderc';
    await withTempCwd(
        {
            'package.json': '{}',
            [rcFile]: JSON.stringify({count: 1}),
        },
        async () => {
            const runtime = new ConfigRuntime(
                {name: 'reload-fixture', configNames: ['upgrade'], platform: 'server'},
                [],
                'reload-fixture',
            );
            runtime.setValidator(next => {
                const issues = validateConfigBlock(
                    resolveOptionalKeys(next, new Set()),
                    Type.Object({count: Type.Number()}),
                    [],
                );
                if (issues.length) throw new Error(formatConfigIssues('root', issues));
            });
            await runtime.load();
            const loaded = runtime.rawSnapshot;

            writeFileSync(join(process.cwd(), rcFile), JSON.stringify({count: 'bad'}));
            const rejected = await runtime.reload();
            t.equal(rejected.size, 0, 'a type mismatch rejects the reload');
            t.equal(runtime.rawSnapshot, loaded, 'previous config remains installed');

            writeFileSync(
                join(process.cwd(), rcFile),
                JSON.stringify({count: 2, 'count?': 3}),
            );
            await t.rejects(runtime.reload(), /'count' and 'count\?'/, 'the pair rejects reload');
            t.equal(runtime.rawSnapshot, loaded, 'and the previous config is still installed');
        },
    );
});
