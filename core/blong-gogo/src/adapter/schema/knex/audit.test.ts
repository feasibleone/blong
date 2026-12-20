import {test} from 'tap';
import type {IMeta, Knex} from '@feasibleone/blong/types';
import {
    auditStamp,
    auditUpdateColumns,
    discoverAuditColumns,
    qualifiedTableName,
    type AuditColumnMap,
} from './audit.ts';

const fakeKnex = (
    rows: Array<{TABLE_SCHEMA?: string; TABLE_NAME: string; COLUMN_NAME: string}>,
    dialect?: string,
) =>
    ({
        ...(dialect ? {client: {dialect}} : {}),
        from: () => ({
            select: async () => rows,
        }),
    }) as unknown as Knex;

const meta = {auth: {actorId: 'actor-id'}} as unknown as Partial<IMeta>;

test('discoverAuditColumns maps prefixed columns and legacy mirrors', async t => {
    const map = await discoverAuditColumns(
        fakeKnex([
            {TABLE_NAME: 'thing', COLUMN_NAME: 'thingId'},
            {TABLE_NAME: 'thing', COLUMN_NAME: 'thingCreatedAt'},
            {TABLE_NAME: 'thing', COLUMN_NAME: 'thingCreatedBy'},
            {TABLE_NAME: 'thing', COLUMN_NAME: 'thingUpdatedAt'},
            {TABLE_NAME: 'thing', COLUMN_NAME: 'thingUpdatedBy'},
            {TABLE_NAME: 'thing', COLUMN_NAME: 'createdAt'},
            {TABLE_NAME: 'thing', COLUMN_NAME: 'updatedAt'},
            {TABLE_NAME: 'legacy_only', COLUMN_NAME: 'createdAt'},
            {TABLE_NAME: 'plain', COLUMN_NAME: 'plainId'},
        ]),
    );
    const entry = map.get('thing');
    t.ok(entry, 'adopted table is present');
    t.same(entry?.legacy, {createdAt: 'createdAt', updatedAt: 'updatedAt'}, 'legacy pair kept');
    t.equal(entry?.createdAt, 'thingCreatedAt');
    t.equal(entry?.createdBy, 'thingCreatedBy');
    t.equal(entry?.updatedAt, 'thingUpdatedAt');
    t.equal(entry?.updatedBy, 'thingUpdatedBy');
    t.notOk(map.has('legacy_only'), 'a legacy-only table has not adopted the contract');
    t.notOk(map.has('plain'), 'a plain table is absent');
});

test('qualifiedTableName uses the server dialect', t => {
    t.equal(qualifiedTableName('access', 'user', 'mysql'), 'access_user', 'MySQL is underscored');
    t.equal(
        qualifiedTableName('access', 'user', undefined),
        'access_user',
        'and is the default',
    );
    t.equal(qualifiedTableName('access', 'user', 'mssql'), 'access.user', 'MSSQL is schema.table');
    t.end();
});

test('discoverAuditColumns keys MSSQL tables by schema and table', async t => {
    const map = await discoverAuditColumns(
        fakeKnex(
            [
                {
                    TABLE_SCHEMA: 'agent',
                    TABLE_NAME: 'persona',
                    COLUMN_NAME: 'personaCreatedAt',
                },
                {
                    TABLE_SCHEMA: 'agent',
                    TABLE_NAME: 'persona',
                    COLUMN_NAME: 'personaCreatedBy',
                },
                {
                    TABLE_SCHEMA: 'agent',
                    TABLE_NAME: 'persona',
                    COLUMN_NAME: 'personaUpdatedAt',
                },
                {
                    TABLE_SCHEMA: 'agent',
                    TABLE_NAME: 'persona',
                    COLUMN_NAME: 'personaUpdatedBy',
                },
                {
                    TABLE_SCHEMA: 'other',
                    TABLE_NAME: 'persona',
                    COLUMN_NAME: 'personaCreatedAt',
                },
            ],
            'mssql',
        ),
    );
    const entry = map.get('agent.persona');
    t.ok(entry, 'the schema-qualified key is present');
    t.equal(entry?.createdAt, 'personaCreatedAt');
    t.ok(map.has('other.persona'), 'the same table in another schema stays separate');
    t.notOk(map.has('agent_persona'), 'no underscored key is invented for MSSQL');
    t.end();
});

test('auditStamp create writes all four and mirrors the legacy pair', t => {
    const map: AuditColumnMap = new Map([
        [
            'thing',
            {
                createdAt: 'thingCreatedAt',
                createdBy: 'thingCreatedBy',
                updatedAt: 'thingUpdatedAt',
                updatedBy: 'thingUpdatedBy',
                legacy: {createdAt: 'createdAt', updatedAt: 'updatedAt'},
            },
        ],
    ]);
    const now = {raw: 'CURRENT_TIMESTAMP'};
    t.same(
        auditStamp(map, 'thing', 'create', meta, now),
        {
            thingCreatedAt: now,
            thingCreatedBy: 'actor-id',
            thingUpdatedAt: now,
            thingUpdatedBy: 'actor-id',
            createdAt: now,
            updatedAt: now,
        },
        'create stamps all four and the two legacy timestamps',
    );
    t.same(
        auditStamp(map, 'thing', 'update', meta, now),
        {
            thingUpdatedAt: now,
            thingUpdatedBy: 'actor-id',
            updatedAt: now,
        },
        'update stamps only the updated pair and its mirror',
    );
    t.same(auditStamp(map, 'absent', 'create', meta, now), {}, 'an absent table is untouched');
    t.same(
        auditStamp(map, 'thing', 'create', {} as Partial<IMeta>, now),
        {
            thingCreatedAt: now,
            thingCreatedBy: null,
            thingUpdatedAt: now,
            thingUpdatedBy: null,
            createdAt: now,
            updatedAt: now,
        },
        'an absent caller becomes null rather than leaving a stale value',
    );
    t.end();
});

test('auditUpdateColumns keeps the created pair and refreshes the updated pair', t => {
    const entry = {
        createdAt: 'thingCreatedAt',
        createdBy: 'thingCreatedBy',
        updatedAt: 'thingUpdatedAt',
        updatedBy: 'thingUpdatedBy',
        legacy: {createdAt: 'createdAt', updatedAt: 'updatedAt'},
    };
    t.same(
        auditUpdateColumns(entry, [
            'thingId',
            'thingName',
            'thingCreatedAt',
            'thingCreatedBy',
            'thingUpdatedAt',
            'thingUpdatedBy',
            'createdAt',
            'updatedAt',
        ]),
        ['thingId', 'thingName', 'thingUpdatedAt', 'thingUpdatedBy', 'updatedAt'],
        'created columns are excluded and the updated pair is applied on conflict',
    );
    t.same(
        auditUpdateColumns(undefined, ['a', 'b']),
        ['a', 'b'],
        'an adopted table without an entry keeps every column',
    );
    t.end();
});

test('caller-supplied audit values are replaced by the stamped values', t => {
    const map: AuditColumnMap = new Map([
        [
            'thing',
            {
                createdAt: 'thingCreatedAt',
                createdBy: 'thingCreatedBy',
                updatedAt: 'thingUpdatedAt',
                updatedBy: 'thingUpdatedBy',
                legacy: {},
            },
        ],
    ]);
    const now = {raw: 'CURRENT_TIMESTAMP'};
    const row = {
        thingId: 1,
        thingCreatedAt: '2000-01-01',
        thingCreatedBy: 'forged-actor',
        thingUpdatedAt: '2000-01-01',
        thingUpdatedBy: 'forged-actor',
    };
    const stamped = {...row, ...auditStamp(map, 'thing', 'create', meta, now)};
    t.same(stamped, {
        thingId: 1,
        thingCreatedAt: now,
        thingCreatedBy: 'actor-id',
        thingUpdatedAt: now,
        thingUpdatedBy: 'actor-id',
    });
    t.end();
});
