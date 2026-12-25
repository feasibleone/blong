import t from 'tap';

import {
    checkSchema,
    validationLib,
    type TSchema,
} from '@feasibleone/blong-gogo/validationKit.ts';
import schemaDefinition from '../../meta/type/schema.ts';
import feedbackItemEdit from './feedbackItemEdit.ts';
import feedbackProseRender from './feedbackProseRender.ts';
import feedbackSessionAdd from './feedbackSessionAdd.ts';
import feedbackSessionFind from './feedbackSessionFind.ts';
import feedbackSessionGet from './feedbackSessionGet.ts';
import feedbackSessionItems from './feedbackSessionItems.ts';
import feedbackSessionList from './feedbackSessionList.ts';
import feedbackSessionUpdate from './feedbackSessionUpdate.ts';
import feedbackShotGet from './feedbackShotGet.ts';

const tables = await (
    schemaDefinition as unknown as (ctx: {
        lib: typeof validationLib;
    }) => Promise<Record<string, TSchema>>
)({lib: validationLib});
const schema = {feedback: tables};

async function load(definition: unknown) {
    const fn = await (
        definition as (ctx: {
            lib: typeof validationLib;
            schema: Record<string, Record<string, TSchema>>;
        }) => Promise<() => {params: TSchema; result: TSchema}>
    )({lib: validationLib, schema});
    return fn();
}

const check = checkSchema;

const sessionId = 'cffb9037-b815-426d-8331-2091ec995b4a';
const validItem = {
    feedbackItemId: 'i1',
    targetId: 'sport.club.open/card:clubDetails/field:name',
    targetKind: 'field',
    commentText: 'Needs a better label',
    itemIndex: 0,
};
const validStoredItem = {
    sessionId,
    itemIndex: 0,
    targetId: 'sport.club.open/card:clubDetails/field:name',
    targetKind: 'field',
    commentText: 'Needs a better label',
    createdAt: '2026-12-21T10:00:00.000Z',
};
const validSession = {
    sessionId,
    pageUrl: '/sport/club',
    shotStatus: 'captured',
    status: 'new',
    submittedAt: '2026-12-21T10:00:00.000Z',
    itemCount: 1,
};

t.test('session.add validates IFeedbackSessionInput and refuses bad payloads', async t => {
    const {params, result} = await load(feedbackSessionAdd);
    t.ok(
        check(params, {
            session: {
                pageUrl: '/sport/club',
                shotStatus: 'captured',
                items: [{targetId: 'sport.club.open/card:a/field:b', targetKind: 'field', commentText: 'Fix'}],
            },
        }),
        'valid session input passes',
    );
    t.notOk(
        check(params, {session: {pageUrl: '/sport/club', shotStatus: 'captured', items: 'nope'}}),
        'invalid items fail',
    );
    t.notOk(
        check(params, {session: {pageUrl: '/sport/club', shotStatus: 'weird', items: []}}),
        'invalid shotStatus fails',
    );
    t.ok(check(result, {sessionId, itemCount: 1}), 'result validates');
    t.notOk(check(result, {sessionId, itemCount: 'one'}), 'wrong itemCount fails');
    t.end();
});

t.test('session.find uses generic list params and both result shapes', async t => {
    const {params, result} = await load(feedbackSessionFind);
    t.ok(
        check(params, {
            paging: {pageNumber: 1, pageSize: 25},
            orderBy: [{field: 'submittedAt', dir: 'DESC'}],
            filterBy: {status: 'new'},
        }),
        'list params pass',
    );
    t.notOk(check(params, {paging: {pageNumber: 'first'}}), 'invalid paging refused');
    t.ok(check(result, [validSession]), 'bare page array passes');
    t.ok(
        check(result, {items: [validSession], pagination: {recordsTotal: 1}}),
        'paged result passes',
    );
    t.notOk(check(result, {items: [{sessionId: 7}]}), 'wrong row field refused');
    t.end();
});

t.test('session.get uses keyed params and an open envelope', async t => {
    const {params, result} = await load(feedbackSessionGet);
    t.ok(check(params, {sessionId}), 'key passes');
    t.notOk(check(params, {}), 'missing key refused');
    t.ok(
        check(result, {session: validSession, item: [validStoredItem], extra: true}),
        'envelope with details passes',
    );
    t.notOk(check(result, {session: {pageUrl: 7}}), 'bad row field refused');
    t.end();
});

t.test('session.items types the handler result envelope', async t => {
    const {params, result} = await load(feedbackSessionItems);
    t.ok(check(params, {sessionId}), 'key passes');
    t.notOk(check(params, {}), 'missing key refused');
    t.ok(
        check(result, {
            session: {...validSession, itemCount: 1},
            items: [
                {
                    ...validItem,
                    anchor: {x: 0.1, y: 0.2, width: 0.3, height: 0.4},
                    callout: {x: 0.1, y: 0.2, width: 0.3, height: 0.4},
                },
            ],
        }),
        'items with parsed boxes pass',
    );
    t.notOk(check(result, {session: validSession, items: [{commentText: 'x'}]}), 'incomplete item refused');
    t.end();
});

t.test('session.list types the queue rows', async t => {
    const {params, result} = await load(feedbackSessionList);
    t.ok(check(params, {status: 'new', limit: 20}), 'status and limit pass');
    t.notOk(check(params, {status: 'closed'}), 'unknown status refused');
    t.ok(check(params, {status: null}), 'null status passes');
    t.ok(check(result, {sessions: [validSession]}), 'session rows pass');
    t.notOk(check(result, {sessions: [{pageUrl: 3}]}), 'bad session row refused');
    t.end();
});

t.test('remaining feedback routes validate their params and results', async t => {
    const edit = await load(feedbackItemEdit);
    t.ok(
        check(edit.params, {
            sessionId,
            itemId: 'i1',
            callout: {x: 0, y: 0, width: 0.5, height: 0.5},
            removed: true,
        }),
    );
    t.notOk(check(edit.params, {sessionId, itemId: 'i1', callout: {x: 'no'}}));
    t.ok(check(edit.result, {updated: 1}));

    const prose = await load(feedbackProseRender);
    t.ok(check(prose.params, {status: 'new'}), 'prose status passes');
    t.notOk(check(prose.params, {status: 'closed'}), 'prose bad status refused');
    t.ok(check(prose.result, {document: '# doc', sessionIds: [sessionId], itemCount: 1}));

    const update = await load(feedbackSessionUpdate);
    t.ok(check(update.params, {sessionIds: [sessionId], status: 'processed'}));
    t.notOk(check(update.params, {sessionIds: 'nope'}));
    t.ok(check(update.result, {updated: 2}));

    const shot = await load(feedbackShotGet);
    t.ok(check(shot.params, {sessionId}));
    t.notOk(check(shot.params, {}));
    t.ok(check(shot.result, {shotData: 'data:image/jpeg;base64,AA', mimeType: 'image/jpeg'}));
    t.notOk(check(shot.result, {shotData: 7, mimeType: 'image/jpeg'}));
    t.end();
});
