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
                                        options: [
                                            {value: 'todo', label: 'To Do'},
                                            {value: 'claimed', label: 'Claimed'},
                                            {value: 'inProgress', label: 'In Progress'},
                                            {value: 'review', label: 'Review'},
                                            {value: 'done', label: 'Done'},
                                            {value: 'failed', label: 'Failed'},
                                        ],
                                    },
                                },
                                ticketDescription: {title: 'Description'},
                                // The tags as one editable list (`@@T-892`): the table's
                                // unique key is `(ticketId, tagName)`, so a person typing
                                // `a b` is the natural way to say "these two tags", and a
                                // table row per tag made that a chore. The realm splits the
                                // text into `ticket_tag` rows on save and joins them on read,
                                // so this field is a view of them and never a column of its
                                // own.
                                tagText: {
                                    title: 'Tags',
                                    widget: {type: 'chips'},
                                },
                                sprintId: {title: 'Sprint', filter: true},
                                updatedAt: {title: 'Updated', sort: true},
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
                                // createdAt: {},
                            },
                            widget: {
                                columns: ['ticketTitle', 'ticketTypeId', 'stateId', 'updatedAt'],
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
                            'ticket.ticketDescription',
                            'ticket.tagText',
                        ],
                    },
                    // The Open page's details: who holds the ticket. The tags are the chips field
                    // in the card above, not a detail table (`@@T-892`).
                    details: {
                        label: 'Who holds it',
                        widgets: ['ticket.assignee'],
                    },
                    history: {
                        label: 'History',
                        widgets: ['ticket.ticketId'],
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
                    ],
                },
            };
        },
);
