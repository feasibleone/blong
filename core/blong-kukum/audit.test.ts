import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import {basename, dirname, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import t from 'tap';

import type {PrimitiveHost} from './engine.ts';
import {runAuditCheck} from './orchestrator/kukum/auditCheck.ts';
import handler from './primitives/handler.ts';
import {PRIMITIVES} from './primitives/index.ts';

const HERE = fileURLToPath(new URL('.', import.meta.url));

const host: PrimitiveHost = {
    existsSync,
    readFileSync: (path, options) =>
        options ? readFileSync(path, {encoding: options.encoding}) : readFileSync(path),
    writeFileSync: () => undefined,
    scan: async (...path: string[]) => readdirSync(join(...path), {withFileTypes: true}),
    statSync,
    join,
    dirname,
    basename,
    relative,
    resolve,
};

const noDiagnostics = async () => undefined;

t.test('the e2e fixture has zero audit findings', async t => {
    const result = await runAuditCheck(
        host,
        {target: join(HERE, 'test/fixture/e2e-realm')},
        undefined,
        noDiagnostics,
    );
    t.same(result.messages, [], 'the conforming fixture is clean');
    t.end();
});

t.test('the broken fixture reports exactly the audit-visible cases once each', async t => {
    const result = await runAuditCheck(
        host,
        {target: join(HERE, '../blong-gogo/test/fixture/broken-realm')},
        undefined,
        noDiagnostics,
    );
    const files = result.messages.map(message => {
        const match = /^([^\s:]+\.(?:[mc]?[tj]sx?|sql))/.exec(message);
        return match?.[1];
    });
    t.same(
        files.sort(),
        ['adapter/db/plain.ts', 'adapter/db/spec.ts', 'handlerGroup.ts', 'orchestrator/foo.ts'],
        'one message per audit-visible case',
    );
    t.notOk(
        files.some(file => file?.includes('broken.ts')),
        'the runtime-only schema case is invisible to the audit',
    );
    t.notOk(
        files.some(file => file?.includes('wipModel.ts')),
        'the wip model is runtime-only',
    );
    t.notOk(
        files.some(file => file?.includes('sim/boom.ts')),
        'the skipped inactive layer is runtime-only',
    );
    t.end();
});

t.test('handler discover finds the handlers of a realm', async t => {
    const root = join(HERE, '../..', 'realm/blong-ticket');
    const found = (await handler.discover?.(host, root)) ?? [];
    t.ok(found.length > 0, 'handler.discover finds files');
    t.ok(
        found.some(file => file.startsWith('orchestrator/') || file.startsWith('adapter/')),
        'including handler-group files',
    );
    t.end();
});

t.test('the repository tree passes the conformance audit', async t => {
    const repo = join(HERE, '..', '..');
    const categories = ['realm', 'core', 'demo', 'suite'];
    const failures: string[] = [];
    for (const category of categories) {
        const categoryDir = join(repo, category);
        if (!existsSync(categoryDir)) continue;
        for (const entry of readdirSync(categoryDir, {withFileTypes: true})) {
            if (!entry.isDirectory()) continue;
            const pkg = join(categoryDir, entry.name);
            if (!existsSync(join(pkg, 'package.json'))) continue;
            const messages = new Set<string>();
            for (const descriptor of PRIMITIVES) {
                if (!descriptor.audit) continue;
                // Capability coverage is scoped to the production realm walk
                // (`realm/*` and `core/blong-realm`), not demo/example packages.
                if (
                    descriptor.id === 'gateway' &&
                    !(category === 'realm' || (category === 'core' && entry.name === 'blong-realm'))
                ) {
                    continue;
                }
                for (const message of (await descriptor.audit({host, root: pkg})) ?? []) {
                    messages.add(message);
                }
            }
            for (const message of messages) failures.push(`${category}/${entry.name}: ${message}`);
        }
    }
    t.same(failures, [], 'every package passes the on-disk audits');
    t.end();
});
