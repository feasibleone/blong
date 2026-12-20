import {schema} from '@feasibleone/blong';

/**
 * meta/type/schema.ts — the `ticket` tables (`@@T-858`).
 *
 * Four lookups (`type`, `workflow`, `mirror`, `sprint`) and three rows that belong to a ticket
 * (`tag`, `assignee`, `event`) point at the master `ticket` table. The order they are created in is
 * `meta/db/db.ts`'s: every foreign key here names a table created earlier in that order.
 *
 * `ticketId`, `tagId`, `ticketAssigneeId` and `eventId` are ULIDs, so a ticket's identity is minted
 * before it is written and can be named in a workspace path without a round trip. The mirror's own
 * number is `externalId`, and `mirrorId` says which system issued it.
 *
 * The actor columns are `core.resource` ids — `authorResourceId`, `assigneeResourceId` and
 * `actorResourceId` — so a local actor is a node in the graph. What the other system says about the
 * same actor is a separate, prefixed column (`externalAuthorId`, `externalAssigneeId`,
 * `externalActorId`), and the mirror writes only those: one column per owner, never a login in a
 * resource column.
 *
 * `createdAt`/`updatedAt`/`assignedAt` are NOT NULL and supplied by the db handlers, not by the
 * caller; the gateway validation files declare the caller-facing params only. The scaffold's rule
 * that a server-managed field must be nullable applies to the generated CRUD validation, which this
 * realm replaces with its own (`@@T-860`).
 */
export default schema(async ({lib: {type}}) => ({
    type: type.Object(
        {
            typeId: type.stringNotNull({maxLength: 40}),
            typeName: type.stringNotNull({maxLength: 100}),
            sortOrder: type.integerNotNull(),
            ...type.audit('type'),
        },
        {
            constraints: {
                primaryKey: 'typeId',
            },
        },
    ),

    workflow: type.Object(
        {
            workflowId: type.stringNotNull({maxLength: 40}),
            workflowName: type.stringNotNull({maxLength: 100}),
            workflowVersion: type.integerNotNull(),
            // The definition: `{initialStateId, states: [...], transitions: [...]}`. A row rather
            // than code, so a later workflow editor is a data change (`@@D-1069`).
            workflowJSON: type.stringNotNull({maxLength: 1_000_000}),
            createdAt: type.dateTimeNotNull(),
            updatedAt: type.dateTimeNotNull(),
            ...type.audit('workflow'),
        },
        {
            constraints: {
                primaryKey: 'workflowId',
            },
        },
    ),

    mirror: type.Object(
        {
            mirrorId: type.stringNotNull({maxLength: 40}),
            // The adapter kind: `github` today, `jira`/`camunda` when they land.
            mirrorKind: type.stringNotNull({maxLength: 40}),
            mirrorName: type.stringNotNull({maxLength: 100}),
            // The other system's container, e.g. `feasibleone/blong`.
            mirrorScope: type.stringNull({maxLength: 255}),
            // Non-secret configuration only; a token belongs to the adapter's activation.
            mirrorConfigJSON: type.stringNull({maxLength: 4000}),
            mirrorEnabled: type.booleanNotNull(),
            createdAt: type.dateTimeNotNull(),
            updatedAt: type.dateTimeNotNull(),
            ...type.audit('mirror'),
        },
        {
            constraints: {
                primaryKey: 'mirrorId',
            },
        },
    ),

    sprint: type.Object(
        {
            sprintId: type.stringNotNull({maxLength: 40}),
            sprintName: type.stringNotNull({maxLength: 100}),
            // `planned`, `active` or `closed`; a board opens on the active one.
            sprintStatus: type.stringNotNull({maxLength: 20}),
            sprintStartAt: type.dateTimeNull(),
            sprintEndAt: type.dateTimeNull(),
            sprintSort: type.integerNotNull(),
            ...type.audit('sprint'),
        },
        {
            constraints: {
                primaryKey: 'sprintId',
                index: {
                    sprintStatus: {},
                },
            },
        },
    ),

    ticket: type.Object(
        {
            ticketId: type.ulid(),
            ticketTitle: type.stringNotNull({maxLength: 255}),
            ticketDescription: type.stringNull({maxLength: 1_000_000}),
            ticketTypeId: type.stringNotNull({maxLength: 40}),
            workflowId: type.stringNotNull({maxLength: 40}),
            stateId: type.stringNotNull({maxLength: 40}),
            /**
             * The turns a session working this ticket may spend before a person is asked (`@@D-1134`).
             *
             * Null takes the deployment's budget; a number here is the ticket's own, which is what
             * makes a limit testable without changing the deployment — a scenario sets ten and the
             * session opened on it is the one that reaches its ceiling.
             */
            maxTurns: type.integerNull(),
            /**
             * The chat channel the ticket's work belongs to.
             *
             * A plan's ticket carries the plan's channel so a session working it asks in the
             * conversation the plan was discussed in, rather than the deployment's fallback. Null is
             * a ticket with no channel of its own.
             */
            platformName: type.stringNull({maxLength: 40}),
            accountAlias: type.stringNull({maxLength: 64}),
            conversationId: type.stringNull({maxLength: 255}),
            // Null is the backlog — a ticket that is not on any sprint's board.
            sprintId: type.stringNull({maxLength: 40}),
            authorResourceId: type.uidNull(),
            externalAuthorId: type.stringNull({maxLength: 255}),
            externalAuthorName: type.stringNull({maxLength: 255}),
            mirrorId: type.stringNull({maxLength: 40}),
            externalId: type.stringNull({maxLength: 255}),
            externalUrl: type.stringNull({maxLength: 500}),
            externalState: type.stringNull({maxLength: 20}),
            externalUpdatedAt: type.dateTimeNull(),
            externalJSON: type.stringNull({maxLength: 1_000_000}),
            syncBaselineJSON: type.stringNull({maxLength: 1_000_000}),
            syncedAt: type.dateTimeNull(),
            // `local`, `pending`, `synced`, `failed` or `conflict`.
            syncState: type.stringNotNull({maxLength: 20}),
            syncError: type.stringNull({maxLength: 500}),
            syncAttempts: type.integerNotNull(),
            workerId: type.stringNull({maxLength: 255}),
            leaseExpiresAt: type.dateTimeNull(),
            claimedAt: type.dateTimeNull(),
            attemptCount: type.integerNotNull(),
            createdAt: type.dateTimeNotNull(),
            updatedAt: type.dateTimeNotNull(),
            ...type.audit('ticket'),
        },
        {
            constraints: {
                primaryKey: 'ticketId',
                unique: {
                    mirrorExternal: {columns: ['mirrorId', 'externalId']},
                },
                index: {
                    sprintState: {columns: ['sprintId', 'stateId']},
                    stateType: {columns: ['stateId', 'ticketTypeId']},
                    workerId: {},
                    updatedAt: {},
                    externalUpdatedAt: {},
                },
                foreign: {
                    ticketTypeId: 'ticket.type.typeId',
                    workflowId: 'ticket.workflow.workflowId',
                    sprintId: 'ticket.sprint.sprintId',
                    mirrorId: 'ticket.mirror.mirrorId',
                    authorResourceId: 'core.resource.resourceId',
                },
            },
        },
    ),

    tag: type.Object(
        {
            tagId: type.ulid(),
            ticketId: type.uidNotNull(),
            // What a GitHub label says, and what the agent's claim filter matches.
            tagName: type.stringNotNull({maxLength: 100}),
            ...type.audit('tag'),
        },
        {
            constraints: {
                primaryKey: 'tagId',
                unique: {
                    ticketTag: {columns: ['ticketId', 'tagName']},
                },
                index: {
                    ticketId: {},
                    tagName: {},
                },
                foreign: {
                    ticketId: 'ticket.ticket.ticketId',
                },
            },
        },
    ),

    assignee: type.Object(
        {
            ticketAssigneeId: type.ulid(),
            ticketId: type.uidNotNull(),
            assigneeResourceId: type.uidNull(),
            externalAssigneeId: type.stringNull({maxLength: 255}),
            externalAssigneeName: type.stringNull({maxLength: 255}),
            assigneeName: type.stringNull({maxLength: 255}),
            // `user`, `agent` or `external` — who the row names.
            assigneeKind: type.stringNull({maxLength: 20}),
            assignedAt: type.dateTimeNotNull(),
            ...type.audit('assignee'),
        },
        {
            constraints: {
                primaryKey: 'ticketAssigneeId',
                index: {
                    ticketId: {},
                    externalAssigneeId: {},
                },
                foreign: {
                    ticketId: 'ticket.ticket.ticketId',
                    assigneeResourceId: 'core.resource.resourceId',
                },
            },
        },
    ),

    event: type.Object(
        {
            eventId: type.ulid(),
            ticketId: type.uidNotNull(),
            // `created`, `transition`, `comment`, `claim`, `release`, `sync` or `conflict`.
            eventKind: type.stringNotNull({maxLength: 20}),
            eventText: type.stringNull({maxLength: 1_000_000}),
            // A `blong-blob` asset id or an external URL, with its MIME type.
            assetJSON: type.stringNull({maxLength: 4000}),
            fromStateId: type.stringNull({maxLength: 40}),
            toStateId: type.stringNull({maxLength: 40}),
            actorResourceId: type.uidNull(),
            externalActorId: type.stringNull({maxLength: 255}),
            externalActorName: type.stringNull({maxLength: 255}),
            externalEventId: type.stringNull({maxLength: 255}),
            externalUrl: type.stringNull({maxLength: 500}),
            syncState: type.stringNotNull({maxLength: 20}),
            syncError: type.stringNull({maxLength: 500}),
            createdAt: type.dateTimeNotNull(),
            ...type.audit('event'),
        },
        {
            constraints: {
                primaryKey: 'eventId',
                index: {
                    ticketCreatedAt: {columns: ['ticketId', 'createdAt']},
                    syncState: {},
                },
                foreign: {
                    ticketId: 'ticket.ticket.ticketId',
                    actorResourceId: 'core.resource.resourceId',
                },
            },
        },
    ),
}));
