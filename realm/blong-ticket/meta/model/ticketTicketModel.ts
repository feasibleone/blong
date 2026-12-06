import {model} from '@feasibleone/blong';

/**
 * meta/model/ticketTicketModel.ts — model spec for the `ticket` entity.
 *
 * Drives the auto-generated Browse/New/Open pages.
 *
 * `public: true` — the standard CRUD operations (`find/get/add/edit/remove`)
 * are exposed on the gateway and auto-validated by `subject.validation`
 * (blong-server). Master-detail needs NO manual override: declaring
 * `details` + the sibling `tag` array schema makes the auto `add`/`edit`
 * accept `{ticket: {...}, tag: [...]}` and the generic knex adapter persist
 * it. A manual `gateway/<subject>/<method>.ts` validation file is only the
 * escape hatch for non-array extras — keep the model public.
 *
 * MASTER-DETAIL: for the common case where the entity carries detail arrays
 * (e.g. `tag`/`payment`), declare `details` on the model instead of
 * a manual override. The model schema keeps a dedicated key for the master
 * record (`schema.properties.ticket`) and one SIBLING array key per detail
 * (`schema.properties.tag`, ...) whose `items.properties` hold the detail-row
 * schema. The auto `add`/`edit` validation then accepts
 * `{ticket: {...}, tag: [...], payment: [...]}` and the New/Open forms render
 * one editable table + tab per detail. See the blong-model skill →
 * "Master-detail (IModelSpec.details)".
 */
export default model(
    () =>
        async function ticketTicketModel() {
            return {
                subject: 'ticket',
                object: 'ticket',
                objectTitle: 'Ticket',
                // NOT public: `add`/`edit` are the realm's own orchestrators (identity, the initial
                // state, the event, the mirror), and a generated CRUD validation would shadow their
                // params with a generic `{ticket: {...}}` shape. The read routes the pages use are
                // `ticket.ticket.find`/`get`, written in `adapter/db/` (`@@T-860`).
                nameField: 'ticket.ticketTitle',

                // Master-detail: the model schema keeps a dedicated key for the
                // master record (`schema.properties.ticket`) and one SIBLING
                // array key per detail (`schema.properties.tag`) whose
                // `items.properties` hold the detail-row schema. The framework
                // fills in `type: 'array'` + the editable table widget, a
                // `details-tag` card and an edit-layout tab; the auto
                // `add`/`edit` validation accepts `{ticket: {...}, tag: [...]}`
                // and the generic knex adapter persists the sibling arrays.
                schema: {
                    properties: {
                        ticket: {
                            properties: {
                                ticketTitle: {title: 'Title', filter: true, sort: true},
                                ticketTypeId: {
                                    title: 'Type',
                                    filter: true,
                                    sort: true,
                                    widget: {
                                        type: 'select',
                                        options: [
                                            {value: 'issue', label: 'Issue'},
                                            {value: 'task', label: 'Task'},
                                            {value: 'plan', label: 'Plan'},
                                        ],
                                    },
                                },
                                stateId: {
                                    title: 'State',
                                    filter: true,
                                    sort: true,
                                    widget: {
                                        type: 'select',
                                        // The workflow's own six states, in GitHub's words: a
                                        // claim is a lease and has no column here (`@@D-1107`).
                                        options: [
                                            {value: 'backlog', label: 'Backlog'},
                                            {value: 'todo', label: 'To Do'},
                                            {value: 'inProgress', label: 'In Progress'},
                                            {value: 'review', label: 'Review'},
                                            {value: 'done', label: 'Done'},
                                            {value: 'failed', label: 'Not Planned'},
                                        ],
                                    },
                                },
                                // A mirrored ticket has two identities: this realm's `ticketId`,
                                // which addresses it here, and the mirror's own, which addresses
                                // the issue. Both are columns of the browse table, so the number a
                                // link carries is also readable as data, and a person can tell a
                                // ticket the mirror holds from a local one without following the
                                // address (`@@D-1105`).
                                mirrorId: {title: 'Mirror', filter: true, sort: true},
                                externalId: {title: 'Issue', filter: true, sort: true},
                                ticketDescription: {
                                    title: 'Description',
                                    // Prose until the reader clicks it, the markup while it has
                                    // the focus: a description is written as markdown and read
                                    // as text, and one field that is both saves the reader from
                                    // parsing asterisks.
                                    widget: {type: 'markdown'},
                                },
                                // The tags as one editable list (`@@T-892`): the table's
                                // unique key is `(ticketId, tagName)`, so a person typing
                                // `a b` is the natural way to say "these two tags", and a
                                // table row per tag made that a chore. The realm splits the
                                // text into `ticket_tag` rows on save and joins them on read,
                                // so this field is a view of them and never a column of its
                                // own.
                                //
                                // The separator is a newline rather than the default space,
                                // because a mirror label can hold one — `autorelease:
                                // pending` is one tag, and a space-split turned it into two
                                // pills (`@@D-1101`).
                                tagText: {
                                    title: 'Tags',
                                    widget: {type: 'chips', separator: '\n'},
                                },
                                sprintId: {title: 'Sprint', filter: true},
                                updatedAt: {title: 'Updated', sort: true},
                                // The mirror's own address, drawn as a link on the Open page and
                                // in the browse detail panel. The address is its own text — the
                                // mirror id and issue number are what it already says — and a
                                // local ticket has none, so the field is absent both as a
                                // selected row (`hideWhenEmpty`) and as a form value
                                // (`visible`).
                                externalUrl: {
                                    title: 'Mirror link',
                                    widget: {
                                        type: 'link',
                                        hideWhenEmpty: true,
                                        visible: 'ticket.externalUrl',
                                    },
                                },
                                // The history, drawn by the realm's own widget rather than by a
                                // table: `ticket.event.timeline` reads `ticket.event.find` for the
                                // events of this id and posts a comment through `ticket.event.add`
                                // (`@@T-885`).
                                ticketId: {
                                    title: 'History',
                                    widget: {
                                        type: 'component',
                                        component: 'ticket.event.timeline',
                                    },
                                },
                                // The agent runs of this ticket, read from `agent.session.find` by
                                // the realm's own widget (`@@T-919`). The field is a mount point, not a
                                // column: its own value is ignored and the widget is handed the
                                // ticket id from the form's values, because a card carries one widget
                                // per field path and `ticketId` already draws the history.
                                sessionId: {
                                    title: 'Sessions',
                                    widget: {
                                        type: 'component',
                                        component: 'ticket.session.list',
                                        params: {ticketId: '${ticket.ticketId}'},
                                    },
                                },
                                // createdAt: {},
                            },
                            widget: {
                                columns: [
                                    'ticketTitle',
                                    'ticketTypeId',
                                    'stateId',
                                    'mirrorId',
                                    'externalId',
                                    'updatedAt',
                                ],
                                // The page opens on the backlog: the tickets no sprint holds.
                                // `listParams` is where a browse table's first read comes from, so
                                // the list is the board's backlog rather than every ticket the
                                // realm has ever seen. The order is `browser.sort`'s, below, which
                                // the model resolution turns into the same key (`@@T-884`).
                                listParams: {backlog: true},
                            },
                        },
                        assignee: {
                            items: {
                                properties: {
                                    assigneeName: {title: 'Assignee', widget: {type: 'input'}},
                                    assigneeKind: {
                                        title: 'Kind',
                                        widget: {
                                            type: 'select',
                                            options: [
                                                {value: 'user', label: 'Person'},
                                                {value: 'agent', label: 'Agent'},
                                                {value: 'external', label: 'External'},
                                            ],
                                        },
                                    },
                                },
                            },
                        },
                    },
                },

                // Tags are the chips field above, so only the assignees are a detail table.
                details: [{object: 'assignee'}],

                cards: {
                    browse: {
                        label: 'Tickets',
                        widgets: ['ticket'],
                    },
                    /**
                     * The New page's one card.
                     *
                     * It asks for what a person can answer and nothing else: the state a ticket
                     * starts in is the workflow's decision, which `ticket.ticket.add` reads from
                     * the workflow row, so a form that demanded it would be a field the reader
                     * picks to be overruled (`@@T-892`).
                     */
                    create: {
                        label: 'New Ticket',
                        widgets: [
                            'ticket.ticketTitle',
                            'ticket.ticketTypeId',
                            'ticket.ticketDescription',
                            'ticket.tagText',
                        ],
                    },
                    // Not named after the object: `ticket` is the card the browse page's table
                    // reads, and a flat layout that named it again drew the other cards and left
                    // this one empty (`@@T-892`).
                    ticketFields: {
                        label: 'Ticket Details',
                        widgets: [
                            'ticket.ticketTitle',
                            'ticket.ticketTypeId',
                            'ticket.stateId',
                            // The address of the issue this ticket mirrors, when it has one. It
                            // sits before the tags so a hidden row cannot leave the last visible
                            // field with the bottom margin the list reserves for what follows it.
                            'ticket.externalUrl',
                            'ticket.tagText',
                            // The agent runs of this ticket, drawn after the fields a person
                            // edits because it is a read-only card of what happened (`@@T-919`).
                            // A card is what places a widget, and the field alone would be a
                            // resolver entry no page drew.
                            'ticket.sessionId',
                            'ticket.ticketDescription',
                        ],
                    },
                    // The Open page's details: who holds the ticket. The tags are the chips field
                    // in the card above, not a detail table (`@@T-892`). The widget names the
                    // sibling `assignee` array — a `ticket.assignee` path resolves to nothing,
                    // which is a card drawn empty.
                    details: {
                        label: 'Who holds it',
                        widgets: ['assignee'],
                    },
                    history: {
                        label: 'History',
                        widgets: ['ticket.ticketId'],
                    },
                    /**
                     * The browse page's detail panel.
                     *
                     * The generated panel shows one name and nothing else, which leaves a list of
                     * tickets a list of titles. A ticket selected there is read for what a person
                     * scanning the list needs next: its state, its tags, the rendered description
                     * and where it lives on the mirror. `WatchFieldRow` reads each value from the
                     * selected row, so the fields are the ones `ticket.ticket.find` answers.
                     */
                    detail: {
                        label: '',
                        readOnly: true,
                        watch: '$.selected.ticket',
                        // Each entry names the property and what **this panel** changes about it:
                        // the schema's title would be a second column of text beside a handful of
                        // values, and the same property keeps its title everywhere else. An entry
                        // is an override, not a definition — the key is the property, the object
                        // the few things this occurrence wants differently (`@@D-1120`).
                        widgets: [
                            '$.edit.ticket.ticketTitle',
                            '$.edit.ticket.stateId',
                            '$.edit.ticket.tagText',
                            '$.edit.ticket.externalUrl',
                            {
                                name: '$.edit.ticket.ticketDescription',
                                id: 'description',
                                widget: {hideLabel: true},
                            },
                        ],
                    },
                },

                // One page, no tabs: a ticket has five editable fields, a history and an
                // assignee table, and all of it reads top to bottom. A tab strip would hide two
                // thirds of the page behind a click for no gain (`@@T-892`).
                layouts: {
                    newEdit: ['create'],
                    edit: ['ticketFields', 'details', 'history'],
                },

                browser: {
                    title: 'Tickets',
                    icon: 'pi pi-file',
                    // Newest activity first: a console opens on what is happening now.
                    sort: {field: 'updatedAt', dir: 'DESC'},
                    toolbar: [
                        {
                            label: 'Create',
                            icon: 'pi pi-plus',
                            action: 'component/ticket.ticket.new',
                            permission: 'ticketTicketAdd',
                        },
                        {
                            label: 'Edit',
                            icon: 'pi pi-pencil',
                            enabled: 'current',
                            method: 'component/ticket.ticket.open',
                            params: '${current}',
                        },
                        {
                            label: 'Delete',
                            icon: 'pi pi-trash',
                            enabled: 'current',
                            method: 'ticket.ticket.remove',
                            permission: 'ticketTicketRemove',
                            confirm: 'Delete this ticket?',
                            refresh: true,
                            params: {ticketId: '${ticketId}'},
                        },
                    ],
                },

                // A ticket is removable from the browse page. The button asks before it takes a
                // ticket's history with it; `scan: ''` says the realm has no dependant counter to
                // ask, so the button does not spend a refused call on one.
                deletion: {mode: 'prompt', scan: ''},
            };
        },
);
