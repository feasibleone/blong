import t from 'tap';

import {
    checkSchema,
    validationLib,
    type TSchema,
} from '@feasibleone/blong-gogo/validationKit.ts';

import blongDigestGet from './blongDigestGet.ts';
import blongDocFind from './blongDocFind.ts';
import blongFlowFind from './blongFlowFind.ts';
import blongFlowGet from './blongFlowGet.ts';
import blongSearchFind from './blongSearchFind.ts';
import blongTemplateFind from './blongTemplateFind.ts';

async function load(definition: unknown) {
    const fn = await (
        definition as (ctx: {lib: typeof validationLib}) => Promise<
            () => {params: TSchema; result: TSchema}
        >
    )({lib: validationLib});
    return fn();
}

const check = checkSchema;

t.test('blong.doc.find uses list params and typed rows', async t => {
    const {params, result} = await load(blongDocFind);
    t.ok(
        check(params, {
            search: 'marine',
            filterBy: {docRealm: 'marine'},
            orderBy: [{field: 'docName', dir: 'DESC'}],
            paging: {pageNumber: 1, pageSize: 10},
        }),
        'list params pass',
    );
    t.notOk(check(params, {paging: {pageNumber: 'first'}}), 'bad paging refused');
    t.notOk(check(params, {filterBy: {docRealm: 7}}), 'filterBy is string map');
    t.ok(
        check(result, {
            items: [
                {docId: 'marine', docName: 'marine', docUrl: '/documentation/marine'},
            ],
            total: 1,
        }),
        'doc rows pass',
    );
    t.notOk(check(result, {items: [{docId: 'x'}], total: 1}), 'missing docName refused');
    t.end();
});

t.test('flow find/get and template find type the service contract', async t => {
    const find = await load(blongFlowFind);
    t.ok(check(find.params, {}));
    t.ok(
        check(find.result, {
            unions: [
                {
                    kind: 'plan.deploy',
                    executions: 2,
                    services: ['blong'],
                    legs: [{leg: 'a', extra: true}],
                },
            ],
            executions: [
                {
                    id: '01J00000000000000000000000',
                    kind: 'plan.deploy',
                    services: ['blong'],
                    refs: ['planDeploy'],
                    legs: ['a'],
                    closed: true,
                },
            ],
            evictions: 0,
            truncations: 0,
        }),
        'flow find result passes',
    );
    t.notOk(check(find.result, {unions: 'nope', executions: []}), 'bad unions refused');

    const get = await load(blongFlowGet);
    t.ok(check(get.params, {reference: '01J00000000000000000000000'}));
    t.notOk(check(get.params, {}), 'reference required');
    t.ok(check(get.result, {diagram: 'sequenceDiagram', observed: {services: ['x']}}));
    t.ok(check(get.result, {kind: 'plan.deploy', diagram: 'sequenceDiagram'}));
    t.notOk(check(get.result, {diagram: 7}), 'diagram must be text');

    const templates = await load(blongTemplateFind);
    t.ok(check(templates.params, {}));
    t.ok(
        check(templates.result, [
            {
                ref: 'planDeploy',
                message: 'deploy finished',
                service: 'blong',
                count: 1,
                firstSeen: 1,
                lastSeen: 2,
                exemplars: ['r1'],
                intents: [],
                declared: true,
            },
        ]),
        'signal entries pass',
    );
    t.notOk(check(templates.result, [{ref: 'missing fields'}]), 'required fields enforced');
    t.end();
});

t.test('digest and search type their response envelopes', async t => {
    const digest = await load(blongDigestGet);
    t.ok(check(digest.params, {since: '1', limit: 10}));
    t.notOk(check(digest.params, {limit: 'ten'}), 'limit is numeric');
    t.ok(
        check(digest.result, {
            cursor: 2,
            stats: {dropped: 0, retained: 1, oldest: 1},
            entries: [{seq: 1, at: 1700000000000, kind: 'signal-added', data: {ref: 'x'}}],
        }),
        'digest envelope passes',
    );
    t.notOk(check(digest.result, {cursor: 1, stats: {}, entries: []}), 'stats fields required');

    const search = await load(blongSearchFind);
    t.ok(check(search.params, {query: 'ticket', limit: 5}));
    t.notOk(check(search.params, {query: 7}), 'query is text');
    t.ok(
        check(search.result, [
            {kind: 'signal', ref: 'ticket', score: 3, service: 'blong', message: null, count: 1},
            {
                kind: 'record',
                record: 'r1',
                score: 2,
                service: 'blong',
                signal: 'ticket',
                message: 'hi',
                time: 1700000000000,
            },
        ]),
        'signal and record hits pass',
    );
    t.notOk(check(search.result, [{kind: 'other', score: 1}]), 'unknown hit kind refused');
    t.end();
});
