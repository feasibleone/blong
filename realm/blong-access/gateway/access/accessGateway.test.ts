import t from 'tap';

import {
    checkSchema,
    validationLib,
    type TSchema,
} from '@feasibleone/blong-gogo/validationKit.ts';
import schemaDefinition from '../../meta/type/schema.ts';
import accessAuthorizationList from './accessAuthorizationList.ts';
import accessSessionFind from './accessSessionFind.ts';
import accessSessionGet from './accessSessionGet.ts';
import accessCapabilityRemove from './accessCapabilityRemove.ts';
import accessUserRemove from './accessUserRemove.ts';
import accessUserAdd from './accessUserAdd.ts';

const tables = await (
    schemaDefinition as unknown as (ctx: {
        lib: typeof validationLib;
    }) => Promise<Record<string, TSchema>>
)({lib: validationLib});
const schema = {access: tables};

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

t.test('authorization list accepts only the serialized Buffer permissionMap', async t => {
    const {params, result} = await load(accessAuthorizationList);
    t.ok(
        check(params, {permissionMap: {type: 'Buffer', data: [1, 0, 1]}, ttl: 1000}),
        'wire buffer passes',
    );
    t.notOk(check(params, {permissionMap: 'not-a-buffer'}), 'string refused');
    t.notOk(check(params, {permissionMap: {type: 'Buffer', data: ['x']}}), 'bad bytes refused');
    t.notOk(check(params, {}), 'missing map refused');
    t.ok(check(result, ['accessuserfind']), 'result is action names');
    t.notOk(check(result, [7]), 'result rejects non-strings');
    t.end();
});

t.test('user and capability remove overrides carry their real shapes', async t => {
    const userRemove = await load(accessUserRemove);
    t.ok(check(userRemove.params, {userId: 'u1'}), 'user remove by id passes');
    t.ok(check(userRemove.params, {userName: 'testAdmin'}), 'user remove by name passes');
    t.notOk(check(userRemove.params, {userId: 7}), 'bad user id refused');
    t.ok(
        check(userRemove.result, {success: true, userId: 'u1', userName: 'testAdmin'}),
        'user remove result passes',
    );
    t.notOk(check(userRemove.result, {success: true}), 'userId required');

    const capabilityRemove = await load(accessCapabilityRemove);
    t.ok(check(capabilityRemove.params, {capabilityId: 'c1'}), 'capability remove params pass');
    t.ok(check(capabilityRemove.result, {success: true}), 'capability remove result passes');
    t.notOk(check(capabilityRemove.result, 1), 'not a count');
    t.end();
});

t.test('user add keeps its open credential/role/matrix detail shapes', async t => {
    const {params, result} = await load(accessUserAdd);
    t.ok(
        check(params, {
            user: {emailAddress: 'a@example.test', isActive: 1, extraUserField: 'kept'},
            credential: [{credentialType: 'password', extra: true}],
            role: [{roleId: 'r1', roleName: 'Role', extra: true}],
            matrix: [{targetId: 't1', find: 'allow', get: null}],
        }),
        'open detail extras pass',
    );
    t.notOk(check(params, {user: {isActive: 'nope'}}), 'bad user boolean refused');
    t.ok(check(result, {user: {userId: 'u1'}, extra: true}), 'result stays open');
    t.end();
});

t.test('browse-only read validations use table params and results', async t => {
    const find = await load(accessSessionFind);
    t.ok(check(find.params, {paging: {pageNumber: 1, pageSize: 10}}), 'find params pass');
    t.notOk(check(find.params, {paging: {pageNumber: 'first'}}), 'bad paging refused');
    t.ok(
        check(find.result, [
            {
                sessionId: 's1',
                userId: 'u1',
                credentialId: 1,
                tokenHash: 'h',
                issuedAt: '2026-12-21T10:00:00.000Z',
                expiresAt: '2026-12-22T10:00:00.000Z',
                lastActivityAt: '2026-12-21T10:00:00.000Z',
                isRevoked: false,
                extra: true,
            },
        ]),
        'session rows pass',
    );
    t.notOk(check(find.result, [{sessionId: 's1'}]), 'required row fields enforced');

    const get = await load(accessSessionGet);
    t.ok(check(get.params, {sessionId: 's1'}), 'get params pass');
    t.notOk(check(get.params, {}), 'get key required');
    t.ok(
        check(get.result, {
            session: {
                sessionId: 's1',
                userId: 'u1',
                credentialId: 1,
                tokenHash: 'h',
                issuedAt: '2026-12-21T10:00:00.000Z',
                expiresAt: '2026-12-22T10:00:00.000Z',
                lastActivityAt: '2026-12-21T10:00:00.000Z',
                isRevoked: false,
            },
        }),
        'get envelope passes',
    );
    t.end();
});
