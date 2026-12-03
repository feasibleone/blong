import {handler} from '@feasibleone/blong';

/**
 * meta/fixture/ticketFixture.ts — sample rows for Storybook.
 *
 * A plain `handler()`, named ticketFixture: the mock adapter matches this
 * folder's group (ticket.fixture) and reads the data by calling
 * `blong.handler['ticketFixture']`. It must NOT use the `fixture()` factory —
 * that one describes mock OpenAPI subjects/dropdowns, a different shape.
 *
 * `browser.ts` globs this folder; a fixture the browser platform never loads
 * leaves every story empty. Two rows on purpose: one on a sprint, which a board
 * draws, and one with no `sprintId`, which is the backlog (`@@D-1076`). The
 * first is the row a browse page and the Open story land on, so keep its
 * `ticketId` stable and keep its title the one the story filters by. The rows
 * carry the `(fixture)` marker because a story must load in both modes — the
 * fixture feeds the mock path and the database feeds the live one — and the
 * marker is what makes the toolbar's Backend item visibly do something.
 */
export default handler(
    () =>
        async function ticketFixture() {
            return {
                'ticket.ticket': [
                    {
                        ticketId: '01J00000000000000000000001',
                        ticketTitle: 'Sample Ticket One (fixture)',
                        ticketDescription: 'The sample row a browse page and a story open.',
                        ticketTypeId: 'task',
                        workflowId: 'plan',
                        stateId: 'todo',
                        sprintId: 'sprint-1',
                        syncState: 'local',
                        syncAttempts: 0,
                        attemptCount: 0,
                        createdAt: '2026-12-03 00:00:00',
                        updatedAt: '2026-12-03 00:00:00',
                    },
                    {
                        ticketId: '01J00000000000000000000002',
                        ticketTitle: 'A ticket in the backlog (fixture)',
                        ticketDescription: 'No sprint, so the board does not draw it.',
                        ticketTypeId: 'issue',
                        workflowId: 'plan',
                        stateId: 'todo',
                        sprintId: null,
                        syncState: 'local',
                        syncAttempts: 0,
                        attemptCount: 0,
                        createdAt: '2026-12-03 00:00:00',
                        updatedAt: '2026-12-03 00:00:00',
                    },
                ],
                'ticket.tag': [
                    {
                        tagId: '01J00000000000000000000003',
                        ticketId: '01J00000000000000000000001',
                        tagName: 'plan',
                    },
                ],
            };
        },
);
