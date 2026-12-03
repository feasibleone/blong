/**
 * `ticket.board.page` — the sprint board (`@@T-886`).
 *
 * The columns are the workflow's states and the lanes are a facet of the tickets, so what this spec
 * pins is that crossing: every state is a column, a lane exists per facet value the sprint has, a
 * card sits in the column its state names and the lane its type names, and the backlog is beside
 * the grid rather than on it. The second case is the gesture the board must refuse: a drop the
 * workflow does not declare leaves the card where it was, because the rule is the realm's and the
 * board only asks.
 *
 * The spec seeds its own sprint and ticket through the page's handler proxy rather than reading
 * whichever sprint the dev database happens to sort first: a board opened on somebody else's empty
 * sprint is a test that measures the database rather than the page.
 */
import {expect, type Portal, test} from '@feasibleone/blong-browser/playwright';

test.use({blongPermissions: true});

const marker = `ENT-BOARD-${Date.now()}`;

/** A sprint of this run's own, holding one ticket the board draws. */
async function seedSprint(
    portal: Portal,
): Promise<{sprintId: string; sprintName: string; ticketTitle: string}> {
    const sprintName = `${marker}-sprint`;
    const sprint = await portal.call<{sprint: {sprintId: string}}>('ticket.sprint.add', {
        sprint: {sprintName, sprintStatus: 'planned', sprintSort: 0},
    });
    const ticketTitle = `${marker}-card`;
    await portal.call('ticket.ticket.add', {
        ticket: {ticketTitle, ticketTypeId: 'task', sprintId: sprint.sprint.sprintId},
        tag: [{tagName: `${marker}-lane`}],
    });
    return {sprintId: sprint.sprint.sprintId, sprintName, ticketTitle};
}

test.describe('Ticket board', () => {
    test('draws a sprint in lanes of workflow states', async ({portal}) => {
        const {sprintId} = await seedSprint(portal);
        await portal.menuClick('ticket.board.page');
        await expect(portal.page.getByTestId('board-grid')).toBeVisible();
        // The page opens on the sprint `ticket.sprint.find` puts first; this run's own sprint is
        // the one it selects, so the cards below are the ones it made.
        // The page reads the sprints when it mounts, so the select is briefly empty: waiting for
        // an option is what makes the choice below a choice rather than a race.
        const sprintSelect = portal.page.getByTestId('board-sprint');
        await expect(sprintSelect.locator('option')).not.toHaveCount(0);
        await sprintSelect.selectOption(sprintId);
        // The columns are the workflow's states, in the workflow's order.
        const columns = portal.page.locator('.ticket-board-column');
        await expect(columns).toHaveCount(6);
        await expect(columns.first().locator('.ticket-board-column-head')).toContainText('To Do');
        // One lane per facet value the sprint holds, and the lane is what the ticket's type says.
        const lane = portal.page.locator(`.ticket-board-lane[data-lane="task"]`);
        await expect(lane).toHaveCount(1);
        // The card sits in its state's column, and the backlog is not one of the columns.
        await expect(
            lane.locator('.ticket-board-column[data-state="todo"] .ticket-board-card'),
        ).toHaveCount(1);
        await expect(portal.page.getByTestId('board-backlog')).toBeVisible();
        await expect(
            portal.page
                .getByTestId('board-backlog')
                .locator('.ticket-board-card', {hasText: `${marker}-card`}),
        ).toHaveCount(0);
    });

    test('refuses a move the workflow does not declare', async ({portal}) => {
        const {sprintId} = await seedSprint(portal);
        await portal.menuClick('ticket.board.page');
        await expect(portal.page.getByTestId('board-grid')).toBeVisible();
        // The page reads the sprints when it mounts, so the select is briefly empty: waiting for
        // an option is what makes the choice below a choice rather than a race.
        const sprintSelect = portal.page.getByTestId('board-sprint');
        await expect(sprintSelect.locator('option')).not.toHaveCount(0);
        await sprintSelect.selectOption(sprintId);
        const card = portal.page
            .locator('.ticket-board-column[data-state="todo"]')
            .locator('.ticket-board-card', {hasText: `${marker}-card`})
            .first();
        await expect(card).toBeVisible();
        // `todo -> review` is not a transition the plan workflow declares, so the board asks and
        // refuses rather than writing a state the realm would throw out.
        await card.dragTo(portal.page.locator('.ticket-board-column[data-state="review"]'));
        await expect(
            portal.page.locator('.ticket-board-column[data-state="todo"] .ticket-board-card', {
                hasText: `${marker}-card`,
            }),
        ).toHaveCount(1);
        await expect(portal.page.getByRole('alert')).toContainText('does not allow');
    });
});
