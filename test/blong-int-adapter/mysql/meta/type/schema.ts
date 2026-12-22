import {schema} from '@feasibleone/blong';

export default schema(async ({lib: {type}}) => ({
    item: type.Object({
        itemId: type.Integer({default: 'auto-increment'}),
        itemName: type.String(),
        itemActive: type.Optional(type.Boolean()),
    }),
    // Resource-backed entity: PK is a FK → core.resource.resourceId; the
    // display name is the virtual `personName` (stored in
    // core_resource.resourceName, NOT a table column).
    person: type.Object(
        {
            personId: type.uidNotNull(),
            personEmail: type.stringNotNull(),
            personDescription: type.stringNull(),
        },
        {
            constraints: {
                primaryKey: 'personId',
                foreign: {
                    personId: 'core.resource.resourceId',
                },
            },
        },
    ),
    // Resource-backed entity with a `hasMember` graph edge → person.
    team: type.Object(
        {
            teamId: type.uidNotNull(),
            teamDescription: type.stringNull(),
        },
        {
            constraints: {
                primaryKey: 'teamId',
                foreign: {
                    teamId: 'core.resource.resourceId',
                },
            },
        },
    ),
    // `type.ulid()` PK — the generic add generates a ULID server-side.
    ulidItem: type.Object({
        ulidId: type.ulid(),
        itemName: type.stringNotNull(),
    }),
    // `type.uuid()` PK — the generic add generates a UUID server-side.
    uuidItem: type.Object({
        uuidId: type.uuid(),
        itemName: type.stringNotNull(),
    }),

    // Generic CRUD type round-trip: date + JSON column.
    typed: type.Object({
        typedId: type.increment(),
        typedDate: type.dateNull(),
        typedPayloadJSON: type.stringNull(),
    }),
    // ACL-guarded table for the integration ACL check/filter probe.
    guarded: type.Object(
        {
            guardedId: type.uidNotNull(),
            guardedName: type.stringNotNull(),
        },
        {
            constraints: {
                primaryKey: 'guardedId',
            },
        },
    ),
    // Stored-procedure multi-crud test model: binary ULID key, date/boolean
    // columns and a single-FK related detail table.
    crud: type.Object({
        crudId: type.ulid(),
        crudName: type.stringNotNull({maxLength: 100}),
        crudNote: type.stringNull({maxLength: 200}),
        dueDate: type.dateNull(),
        active: type.booleanNull(),
    }),
    crudLine: type.Object(
        {
            crudLineId: type.ulid(),
            crudId: type.uidNotNull(),
            lineName: type.stringNotNull({maxLength: 100}),
            lineQty: type.integerNull(),
        },
        {
            constraints: {
                foreign: {crudId: 'sql.crud.crudId'},
                index: {crudId: {}},
            },
        },
    ),
    // Resource-backed procedure model (custom name column) and an edge-bearing
    // procedure model whose `target` edges point at `sql.doc`.
    doc: type.Object(
        {
            docId: type.uidNotNull(),
            docName: type.stringNotNull({maxLength: 100}),
            docNote: type.stringNull({maxLength: 200}),
        },
        {
            constraints: {
                primaryKey: 'docId',
                foreign: {docId: 'core.resource.resourceId'},
            },
        },
    ),
    assign: type.Object(
        {
            assignId: type.uidNotNull(),
            assignName: type.stringNotNull({maxLength: 100}),
        },
        {
            constraints: {
                primaryKey: 'assignId',
                foreign: {assignId: 'core.resource.resourceId'},
            },
        },
    ),
}));
