import {type} from '@feasibleone/blong-lib';
import type {IObjectSchema} from '@feasibleone/blong/types';
import KnexLib from 'knex';
import tap from 'tap';

import type {AuditColumnMap} from '../schema/knex/audit.ts';
import {
    attachAuditSelection,
    isResourceBackedTable,
    stripAuditFields,
    type IResolvedTableOptions,
} from './knex.ts';

const auditMap: AuditColumnMap = new Map([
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
    [
        'core_resource',
        {
            createdAt: 'resourceCreatedAt',
            createdBy: 'resourceCreatedBy',
            updatedAt: 'resourceUpdatedAt',
            updatedBy: 'resourceUpdatedBy',
            legacy: {},
        },
    ],
]);

const baseOptions: IResolvedTableOptions = {resource: false, edges: [], acl: {}};

const rawOf = (knex: ReturnType<typeof KnexLib>) =>
    ((...args: unknown[]) => (knex.raw as (...a: unknown[]) => unknown)(...args)) as never;

tap.test('a recorded table reads its prefixed pair with the legacy fallback', t => {
    const knex = KnexLib({client: 'mysql2'});
    const schema = {
        thing: {thing: {properties: {thingId: {}}}},
    } as unknown as IObjectSchema;
    const {selections} = attachAuditSelection(
        knex('thing') as never,
        rawOf(knex),
        baseOptions,
        schema,
        'thing',
        'thing',
        'thing',
        'thingId',
        auditMap,
    );
    const sql = selections.map(selection =>
        typeof selection === 'string' ? selection : (selection as {toSQL: () => {sql: string}}).toSQL().sql,
    );
    t.match(sql.join(' '), /COALESCE\(`thing`\.`thingCreatedAt`, `thing`\.`createdAt`\) as `thingCreatedAt`/);
    t.match(sql.join(' '), /`thing`\.`thingUpdatedBy` as `thingUpdatedBy`/);
    t.end();
});

tap.test('a resource-backed table reads the audit columns from core_resource', t => {
    const knex = KnexLib({client: 'mysql2'});
    const schema = {
        access: {
            user: {
                properties: {userId: {}},
                constraints: {
                    primaryKey: 'userId',
                    foreign: {userId: 'core.resource.resourceId'},
                },
            },
        },
    } as unknown as IObjectSchema;
    const opts = {...baseOptions, resource: false};
    t.equal(isResourceBackedTable(schema, 'access', 'user'), true, 'PK FK is detected');
    const {query, selections} = attachAuditSelection(
        knex('access_user') as never,
        rawOf(knex),
        opts,
        schema,
        'access',
        'user',
        'access_user',
        'userId',
        auditMap,
    );
    const planned = query.select(selections as never).toSQL().sql;
    t.match(planned, /left join `core_resource` on `core_resource`\.`resourceId` = `access_user`\.`userId`/);
    t.match(planned, /`core_resource`\.`resourceCreatedAt` as `resourceCreatedAt`/);
    t.end();
});

const schemas: Array<[string, string, Record<string, string>]> = [
    [
        'core',
        '../../../../../realm/blong-core/meta/type/schema.ts',
        {
            core_resource: 'resource',
            core_type: 'type',
            core_property: 'property',
            core_triple: 'triple',
            core_label: 'label',
            core_translation: 'translation',
        },
    ],
    [
        'access',
        '../../../../../realm/blong-access/meta/type/schema.ts',
        {
            access_user: 'user',
            access_role: 'role',
            access_capability: 'capability',
            access_action: 'action',
            access_access: 'access',
            access_policy: 'policy',
            access_flow: 'flow',
            access_acl: 'acl',
            access_audit: 'audit',
        },
    ],
    [
        'gateway',
        '../../../../../realm/blong-gateway/meta/type/schema.ts',
        {
            gateway_application: 'application',
            gateway_bundle: 'bundle',
            gateway_subscription: 'subscription',
        },
    ],
    [
        'party',
        '../../../../../realm/blong-party/meta/type/schema.ts',
        {
            party_person: 'person',
            party_organization: 'organization',
            party_unit: 'unit',
            party_contact: 'contact',
            party_address: 'address',
            party_identifier: 'identifier',
            party_consent: 'consent',
        },
    ],
    [
        'sport',
        '../../../../../realm/blong-sport/meta/type/schema.ts',
        {
            sport_sport: 'sport',
            sport_discipline: 'discipline',
            sport_cycle: 'cycle',
            sport_area: 'area',
            sport_competition: 'competition',
            sport_document: 'document',
            sport_award: 'award',
            sport_athlete: 'athlete',
            sport_coach: 'coach',
            sport_specialist: 'specialist',
            sport_federation: 'federation',
            sport_club: 'club',
            sport_edition: 'edition',
            sport_participation: 'participation',
            sport_result: 'result',
            sport_qualification: 'qualification',
            sport_campaign: 'campaign',
            sport_attachment: 'attachment',
            sport_conferral: 'conferral',
            sport_coaching: 'coaching',
            sport_support: 'support',
            sport_affiliation: 'affiliation',
        },
    ],
    [
        'ticket',
        '../../../../../realm/blong-ticket/meta/type/schema.ts',
        {
            ticket_type: 'type',
            ticket_workflow: 'workflow',
            ticket_mirror: 'mirror',
            ticket_sprint: 'sprint',
            ticket_ticket: 'ticket',
            ticket_tag: 'tag',
            ticket_assignee: 'assignee',
            ticket_event: 'event',
        },
    ],
    [
        'agent',
        '../../../../../realm/blong-agent/meta/type/schema.ts',
        {
            agent_persona: 'persona',
            agent_session: 'session',
            agent_checkpoint: 'checkpoint',
            agent_event: 'event',
            agent_sessionMetric: 'sessionMetric',
        },
    ],
    [
        'chat',
        '../../../../../realm/blong-chat/meta/type/schema.ts',
        {
            chat_workspace: 'workspace',
            chat_account: 'account',
            chat_channel: 'channel',
        },
    ],
    [
        'feedback',
        '../../../../../realm/blong-feedback/meta/type/schema.ts',
        {
            feedback_item: 'item',
        },
    ],
    [
        'marine',
        '../../../../../demo/blong-marine/meta/type/schema.ts',
        {
            marine_coral: 'coral',
            marine_family: 'family',
            marine_habitat: 'habitat',
            marine_species: 'species',
        },
    ],
];

function hasAudit(properties: Record<string, unknown>, object: string): boolean {
    return (
        `${object}CreatedAt` in properties &&
        `${object}CreatedBy` in properties &&
        `${object}UpdatedAt` in properties &&
        `${object}UpdatedBy` in properties
    );
}

tap.test('every seeded schema declares the prefixed contract or is resource-backed', async t => {
    for (const [subject, path, tables] of schemas) {
        const mod = (await import(new URL(path, import.meta.url).href)) as {
            default: (api: {lib: {type: typeof type}}) => Promise<Record<string, unknown>>;
        };
        const schema = (await mod.default({lib: {type}})) as Record<
            string,
            {
                properties?: Record<string, unknown>;
                constraints?: {
                    primaryKey?: string | {columns?: string[]};
                    foreign?: Record<string, string | {references?: string}>;
                };
            }
        >;
        for (const [sqlName, object] of Object.entries(tables)) {
            const definition = schema[object];
            t.ok(definition, `${subject}.${object} is declared`);
            const properties = definition?.properties ?? {};
            const resourceBacked =
                (() => {
                    const pk =
                        typeof definition?.constraints?.primaryKey === 'string'
                            ? definition.constraints.primaryKey
                            : (definition?.constraints?.primaryKey?.columns?.[0] ??
                              `${object}Id`);
                    const fk = definition?.constraints?.foreign?.[pk];
                    const reference = typeof fk === 'string' ? fk : fk?.references;
                    return reference === 'core.resource.resourceId';
                })();
            t.ok(
                hasAudit(properties, object) || resourceBacked,
                `${sqlName} declares the four columns or reuses core_resource`,
            );
            if (properties.createdAt) {
                t.ok(
                    `${object}CreatedAt` in properties,
                    `${sqlName} mirrors its bare createdAt with a prefixed twin`,
                );
            }
        }
        for (const [object, definition] of Object.entries(schema)) {
            const properties = definition?.properties ?? {};
            if (properties.createdAt) {
                t.ok(
                    `${object}CreatedAt` in properties,
                    `${subject}.${object} bare createdAt has its prefixed twin`,
                );
            }
        }
    }
});


tap.test('stripAuditFields drops round-tripped resource audit columns from an entity edit', t => {
    const ownMap: AuditColumnMap = new Map([
        ...auditMap,
        [
            'core_thing',
            {
                createdAt: 'thingCreatedAt',
                createdBy: 'thingCreatedBy',
                updatedAt: 'thingUpdatedAt',
                updatedBy: 'thingUpdatedBy',
                legacy: {createdAt: 'createdAt', updatedAt: 'updatedAt'},
            },
        ],
    ]);
    const ctx = {
        queryBuilder: {client: {dialect: 'mysql'}},
        auditColumns: ownMap,
    };
    const row = {
        roleId: 'x',
        description: 'edited',
        resourceCreatedAt: '2026-12-20T11:33:18.000Z',
        resourceCreatedBy: 'actor',
        resourceUpdatedAt: '2026-12-20T11:33:20.000Z',
        resourceUpdatedBy: 'actor',
    };
    const stripped = stripAuditFields(ctx, 'access', 'role', true, row);
    t.same(
        stripped,
        {roleId: 'x', description: 'edited'},
        'the resource audit pair joined into the read never reaches the entity update',
    );

    const own = {
        thingId: 1,
        thingName: 't',
        thingCreatedAt: 'forged',
        thingCreatedBy: 'forged',
        thingUpdatedAt: 'forged',
        thingUpdatedBy: 'forged',
        createdAt: 'forged',
        updatedAt: 'forged',
    };
    stripAuditFields(ctx, 'core', 'thing', false, own);
    t.same(
        own,
        {thingId: 1, thingName: 't'},
        'the table own audit columns are stripped before the stamp writes them',
    );
    t.end();
});
