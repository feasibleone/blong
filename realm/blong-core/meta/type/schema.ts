import { schema } from '@feasibleone/blong';

export default schema(async ({lib: {type}}) => ({
    resource: type.Object(
        {
            resourceId: type.uuid(),
            resourceName: type.stringNotNull(),
            typeId: type.bigIntNotNull(),
            ...type.audit('resource'),
        },
        {
            constraints: {
                foreign: {
                    typeId: 'core.type.typeId',
                },
                index: {
                    resourceName: {},
                },
            },
        },
    ),
    type: type.Object(
        {
            typeId: type.increment(),
            typeAlias: type.stringNotNull(),
            ...type.audit('type'),
        },
        {
            constraints: {
                unique: {
                    typeAlias: {},
                },
            },
        },
    ),
    property: type.Object(
        {
            resourceId: type.uidNotNull(),
            propertyName: type.stringNotNull(),
            propertyValue: type.stringNull(),
            ...type.audit('property'),
        },
        {
            constraints: {
                primaryKey: {columns: ['resourceId', 'propertyName']},
                foreign: {
                    resourceId: 'core.resource.resourceId',
                },
            },
        },
    ),
    triple: type.Object(
        {
            subjectId: type.uidNotNull(),
            predicateName: type.stringNotNull(),
            objectId: type.uidNotNull(),
            ...type.audit('triple'),
        },
        {
            constraints: {
                primaryKey: {columns: ['subjectId', 'predicateName', 'objectId']},
                foreign: {
                    subjectId: 'core.resource.resourceId',
                    objectId: 'core.resource.resourceId',
                },
            },
        },
    ),
    translation: type.Object(
        {
            /** Surrogate key — the model system addresses a row by one column. */
            translationId: type.increment(),
            resourceId: type.uidNotNull(),
            languageCode: type.stringNotNull({maxLength: 10}),
            translatedName: type.stringNotNull(),
            /** Who last wrote the row; the seed may replace only its own rows. */
            editorId: type.uidNull(),
            editedAt: type.dateTimeNull(),
            ...type.audit('translation'),
        },
        {
            constraints: {
                unique: {
                    resourceLanguage: {columns: ['resourceId', 'languageCode']},
                },
                foreign: {
                    resourceId: 'core.resource.resourceId',
                    editorId: 'core.resource.resourceId',
                },
            },
        },
    ),
    /**
     * UI label translations, keyed by the English string a component renders.
     *
     * Deliberately not resource-backed: a label is text, not an entity, and the
     * key must stay the English sentence so a missing translation degrades to
     * readable English (`D-624`, `D-625`). Empty `labelText` means "not
     * translated yet"; the seed merge never writes those (`D-631`).
     */
    label: type.Object(
        {
            labelId: type.increment(),
            labelKey: type.stringNotNull({maxLength: 255}),
            languageCode: type.stringNotNull({maxLength: 10}),
            labelText: type.stringNotNull(),
            editorId: type.uidNull(),
            editedAt: type.dateTimeNull(),
            ...type.audit('label'),
        },
        {
            constraints: {
                unique: {
                    keyLanguage: {columns: ['labelKey', 'languageCode']},
                },
                index: {
                    labelKey: {},
                    languageCode: {},
                },
                foreign: {
                    editorId: 'core.resource.resourceId',
                },
            },
        },
    ),
    path: type.Object(
        {
            originId: type.uidNotNull(),
            destinationId: type.uidNotNull(),
            pathType: type.stringNotNull(),
            pathDepth: type.integerNotNull(),
        },
        {
            constraints: {
                primaryKey: {columns: ['originId', 'destinationId', 'pathType']},
                foreign: {
                    originId: 'core.resource.resourceId',
                    destinationId: 'core.resource.resourceId',
                },
            },
        },
    ),
    /**
     * Named monotonic counters — the allocator's own memory.
     */
    counter: type.Object(
        {
            counterName: type.stringNotNull(),
            counterValue: type.integerNotNull(),
        },
        {
            constraints: {
                primaryKey: {columns: ['counterName']},
            },
        },
    ),
    /**
     * The schedule base's records (@@D-1123).
     *
     * The row is the `schedule` object, so `find`, `add`, `edit` and `remove` are the knex
     * adapter's own predicates and only `claim` and `complete` need handlers.
     */
    schedule: type.Object(
        {
            scheduleId: type.increment(),
            scheduleName: type.stringNotNull({maxLength: 255}),
            scheduleMethod: type.stringNotNull({maxLength: 255}),
            scheduleParamsJSON: type.stringNotNull({maxLength: 65535, default: '{}'}),
            scheduleCron: type.stringNotNull({maxLength: 128}),
            scheduleTimeZone: type.stringNotNull({maxLength: 64, default: 'UTC'}),
            scheduleParallelism: type.integerNotNull({default: 1}),
            scheduleCatchUp: type.booleanNotNull({default: false}),
            scheduleEnabled: type.booleanNotNull({default: true}),
            scheduleNextRunAt: type.dateTimeNull(),
            scheduleLastStartedAt: type.dateTimeNull(),
            scheduleLastFinishedAt: type.dateTimeNull(),
            scheduleLastStatus: type.stringNull({maxLength: 16}),
            scheduleLastDurationMs: type.integerNull(),
            scheduleLastResult: type.stringNull({maxLength: 65535}),
            scheduleLastError: type.stringNull({maxLength: 65535}),
            scheduleRunningCount: type.integerNotNull({default: 0}),
            scheduleRunningUntil: type.dateTimeNull(),
        },
        {
            constraints: {
                unique: {scheduleName: {columns: ['scheduleName']}},
                index: {
                    enabledNextRunAt: {columns: ['scheduleEnabled', 'scheduleNextRunAt']},
                },
            },
        },
    ),
    /**
     * Realm-keyed configuration: one row per realm, with its version and audit stamp.
     */
    config: type.Object(
        {
            configId: type.increment(),
            realmName: type.stringNotNull({maxLength: 100}),
            configVersion: type.integerNotNull(),
            editorId: type.uidNull(),
            editedAt: type.dateTimeNull(),
        },
        {
            constraints: {
                unique: {realmName: {columns: ['realmName']}},
                foreign: {
                    editorId: 'core.resource.resourceId',
                },
            },
        },
    ),
    /**
     * One row per leaf property of a realm's configuration, addressed by a dotted path.
     */
    configProperty: type.Object(
        {
            configId: type.bigIntNotNull(),
            propertyPath: type.stringNotNull({maxLength: 255}),
            propertyValue: type.stringNull({maxLength: 8000}),
        },
        {
            constraints: {
                primaryKey: {columns: ['configId', 'propertyPath']},
                index: {propertyPath: {}},
                foreign: {
                    configId: 'core.config.configId',
                },
            },
        },
    ),
}));
