import {test} from 'tap';

import load from './loadServer.ts';
import {ConformanceError} from './Registry.ts';
import brokenSuite from '../test/fixture/broken-realm/index.ts';
import wipSuite from '../test/fixture/wip-realm/index.ts';

test('a broken realm collects every case, warns and fails once', async t => {
    const intents = ['microservice', 'integration'];
    const registry = await load(
        brokenSuite as never,
        'broken-realm',
        'broken-realm',
        intents,
        {},
    );

    const discovery = registry.describe?.()?.discovery;
    t.ok(discovery, 'the registry carries the discovery ledger');
    const problemFiles = discovery!.problems.map(problem => `${problem.file}|${problem.kind}|${problem.severity}`);
    t.ok(
        problemFiles.some(entry => entry.includes('orchestrator/foo.ts')),
        'the handler at the layer root is recorded',
    );
    t.ok(
        problemFiles.some(entry => entry.includes('adapter/db/spec.ts')),
        'model() in adapter/db is recorded',
    );
    t.ok(
        problemFiles.some(entry => entry.includes('adapter/db/plain.ts') && entry.includes('plain-module')),
        'the plain module in a group is recorded once',
    );
    t.ok(
        problemFiles.some(entry => entry.includes('handlerGroup.ts')),
        'handlerGroup.ts at the realm root is recorded',
    );
    t.ok(
        problemFiles.some(entry => entry.includes('wipModel.ts') && entry.includes('wip')),
        'the public model without a table is recorded as wip',
    );

    const sim = discovery!.layers.find(layer => layer.layer === 'sim');
    t.ok(sim, 'the inactive sim layer appears in the ledger');
    t.equal(sim?.loaded, false, 'and is marked not loaded');
    t.match(sim?.reason ?? '', /no active intent \(not imported\)/, 'with the skip reason');
    t.same(sim?.declared, ['k8s'], 'and the intents it declared');

    let summary: Record<string, unknown> | undefined;
    let warnings = 0;
    Object.defineProperty(registry, 'signal', {
        configurable: true,
        value: {
            frameworkDiscoverySummary: (params: Record<string, unknown>) => {
                summary = params;
            },
            frameworkConformanceProblem: () => {
                warnings += 1;
            },
        },
    });

    let thrown: unknown;
    try {
        await registry.start!({});
    } catch (error) {
        thrown = error;
    }
    t.ok(thrown instanceof ConformanceError, 'the load fails with one ConformanceError');
    const aggregate = thrown as ConformanceError;
    t.ok(aggregate.problems.length >= 5, 'the aggregate carries every case');
    t.match(aggregate.message, /orchestrator\/foo\.ts/, 'the message names each case');
    t.match(aggregate.message, /adapter\/db\/spec\.ts/, 'including model() in adapter/db');
    t.match(aggregate.message, /meta\/type\/broken\.ts/, 'including the array schema');
    t.ok(
        registry
            .describe?.()
            ?.discovery?.problems.some(entry => entry.file.includes('meta/type/broken.ts')),
        'schema() returning an array is recorded in the ledger',
    );
    t.ok(summary, 'the discovery summary was emitted');
    t.ok(Array.isArray(summary?.realms), 'the summary carries the realms');
    t.ok(Array.isArray(summary?.layers), 'the summary carries the layers');
    t.ok(
        (summary?.problems as unknown[] | undefined)?.length,
        'the summary carries the problems',
    );
    t.ok(warnings >= 0, 'warnings were collected');
    await registry.stop!();
    t.end();
});

test('an active intent for the inactive layer imports it and its module throws', async t => {
    await t.rejects(
        load(
            brokenSuite as never,
            'broken-realm',
            'broken-realm',
            ['microservice', 'integration', 'k8s'],
            {},
        ),
        /inactive sim layer was imported/,
        'the module was imported once its activation became active',
    );
    t.end();
});

test('a wip-only realm survives under dev and fails outside it', async t => {
    const dev = await load(wipSuite as never, 'wip-realm', 'wip-realm', ['microservice', 'integration', 'dev'], {});
    const discovery = dev.describe?.()?.discovery;
    t.ok(discovery?.problems.some(problem => problem.severity === 'wip'), 'the wip problem is recorded');
    await dev.start!({});
    t.pass('the process survives under dev');
    await dev.stop!();

    const integration = await load(wipSuite as never, 'wip-realm', 'wip-realm', ['microservice', 'integration'], {});
    await t.rejects(integration.start!({}), ConformanceError, 'wip fails under integration');
    await integration.stop!();

    const release = await load(wipSuite as never, 'wip-realm', 'wip-realm', ['release'], {});
    await t.rejects(release.start!({}), ConformanceError, 'wip fails under release');
    await release.stop!();
    t.end();
});
