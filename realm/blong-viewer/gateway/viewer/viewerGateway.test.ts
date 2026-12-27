import t from 'tap';

import {
    checkSchema,
    validationLib,
    type TSchema,
} from '@feasibleone/blong-gogo/validationKit.ts';
import viewerEntryFind from './viewerEntryFind.ts';
import viewerEntrySearch from './viewerEntrySearch.ts';
import viewerEntryWatch from './viewerEntryWatch.ts';

async function load(definition: unknown) {
    const fn = await (
        definition as (ctx: {lib: typeof validationLib}) => Promise<
            () => {params: TSchema; result: TSchema}
        >
    )({lib: validationLib});
    return fn();
}

const check = checkSchema;

const entry = {
    id: '01J00000000000000000000000',
    time: 1700000000000,
    level: 30,
    levelName: 'info',
    msg: 'hello',
    service: 'blong',
    fields: {context: 'test'},
    err: {message: 'boom', type: 'test.error'},
    req: {operation: 'GET', target: '/x', headers: {accept: 'json'}},
    res: {status: 200, elapsedMs: 12},
};

t.test('viewer entry routes accept a lukaot record with an added field', async t => {
    const find = await load(viewerEntryFind);
    t.ok(check(find.params, {level: 'info', search: 'hello', limit: 50}), 'find params pass');
    t.notOk(check(find.params, {hasError: 'yes'}), 'bad hasError refused');
    t.ok(
        check(find.result, {
            entries: [{...entry, producerAdded: {nested: true}}],
            total: 1,
            last: entry.id,
        }),
        'new producer field passes',
    );
    t.notOk(check(find.result, {entries: [{msg: 'missing id'}], total: 1}), 'id is required');

    const search = await load(viewerEntrySearch);
    t.ok(check(search.params, {properties: {component: 'a'}}), 'search params pass');
    t.ok(check(search.result, {entries: [{...entry, extra: 1}], total: 1}), 'added field passes');
    t.notOk(check(search.result, {entries: 'nope', total: 1}), 'entries must be array');

    const watch = await load(viewerEntryWatch);
    t.ok(check(watch.params, {after: entry.id, details: false}), 'watch params pass');
    t.notOk(check(watch.params, {details: 'no'}), 'bad details refused');
    t.ok(check(watch.result, {last: entry.id, size: 1}), 'cursor frame passes');
    t.ok(
        check(watch.result, {entries: [{...entry, extra: 1}], last: entry.id, size: 1}),
        'detailed frame passes',
    );
    t.ok(
        check(watch.result, {entries: [{...entry, extra: 1}], last: entry.id, size: 1, reset: true}),
        'reset frame passes',
    );
    t.notOk(check(watch.result, {last: entry.id, size: 1, reset: 'yes'}), 'bad reset refused');
    t.end();
});
