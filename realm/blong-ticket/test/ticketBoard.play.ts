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
import {expect, type Page, type Portal, test} from '@feasibleone/blong-browser/playwright';
import {redactPageText} from '@feasibleone/blong-browser/playwright/redact';

test.use({blongPermissions: true});

const marker = `ENT-BOARD-${Date.now()}`;

/**
 * A picture of the board.
 *
 * Two things are not the board and must not decide the picture: this run's marker, in the sprint's
 * name and in the card's title, and the **backlog** beside the grid — it lists every ticket without
 * a sprint, which is whatever earlier runs left in the dev database, and a capture of it drifts
 * with a database nobody controls (`@@T-892`). The marker is redacted and restored, so the save the
 * spec makes afterwards still writes what it meant.
 */
async function captureBoard(page: Page, name: string): Promise<void> {
    const restore = await redactPageText(page, [/ENT-BOARD-\w+/], {values: 'input, textarea'});
    try {
        await expect(page).toHaveScreenshot(name, {
            mask: [page.getByTestId('board-backlog')],
        });
    } finally {
        await restore?.();
    }
}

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
        // Planned for work: a ticket opens at `backlog`, and the card this spec asserts on is one
        // somebody moved to the state the pool hands a worker.
        ticket: {
            ticketTitle,
            ticketTypeId: 'task',
            stateId: 'todo',
            sprintId: sprint.sprint.sprintId,
        },
        tag: [{tagName: `${marker}-lane`}, {tagName: 'plan-host:blong-playwright'}],
    });
    return {sprintId: sprint.sprint.sprintId, sprintName, ticketTitle};
}

test.describe('Ticket board', () => {
    test('draws a sprint in lanes of workflow states', async ({portal}) => {
        const {sprintId} = await seedSprint(portal);
        await portal.menuClick('ticket.board.page');
        await expect(portal.page.getByTestId('board-grid')).toBeVisible();
        // The sprint is a filter and starts cleared: the page opens on every sprinted ticket, and
        // this run picks its own once the selector holds it. The page reads the sprints when it
        // mounts, so waiting for an option is what makes the choice below a choice, not a race.
        const sprintSelect = portal.page.getByTestId('board-sprint');
        await expect(sprintSelect).toHaveValue('');
        await expect(sprintSelect.locator('option')).not.toHaveCount(1);
        await sprintSelect.selectOption(sprintId);
        // The columns are the workflow's states that the board draws, in the workflow's order.
        // Not Planned is not one of them: it is work nobody will move, and the board is the work in
        // flight (`@@D-1118`).
        const columns = portal.page.locator('.ticket-board-column');
        await expect(columns).toHaveCount(5);
        await expect(columns.first().locator('.ticket-board-column-head')).toContainText('Backlog');
        await expect(portal.page.locator('.ticket-board-column[data-state="failed"]')).toHaveCount(
            0,
        );
        // The default lane is the plan host — the tag `blong-dev plan claim` writes — so a reader
        // opens on the work assigned to a machine rather than on a type (`@@D-1114`).
        const lane = portal.page.locator('.ticket-board-lane[data-lane="blong-playwright"]');
        await expect(lane).toHaveCount(1);
        // The card sits in its state's column, and the backlog is not one of the columns.
        await expect(
            lane.locator('.ticket-board-column[data-state="todo"] .ticket-board-card'),
        ).toHaveCount(1);
        await captureBoard(portal.page, 'ticket-board-plan-host.png');
        await expect(portal.page.getByTestId('board-backlog')).toBeVisible();
        await expect(
            portal.page
                .getByTestId('board-backlog')
                .locator('.ticket-board-card', {hasText: `${marker}-card`}),
        ).toHaveCount(0);

        // The reader picks the field and which of its values to show, and the choice is the address:
        // a board is a link somebody sends.
        await portal.page.getByTestId('board-lane').selectOption('type');
        await portal.page.getByTestId('board-lane-values').selectOption(['task']);
        await expect(portal.page.locator('.ticket-board-lane')).toHaveCount(1);
        await expect(portal.page.locator('.ticket-board-lane[data-lane="task"]')).toHaveCount(1);
        await captureBoard(portal.page, 'ticket-board-lane-filter.png');
        expect(new URL(portal.page.url()).search).toContain('lane=type');
        expect(new URL(portal.page.url()).search).toContain('show=task');

        // The board keeps the choice where a link can carry it. The portal switches pages in state
        // rather than in the address, so what proves the choice is that the page re-reads it: leave
        // the board and come back, and the field and the ticked value are the ones chosen
        // (`@@D-1114`).
        await portal.menuClick('ticket.ticket.browse');
        await portal.menuClick('ticket.board.page');
        await expect(portal.page.getByTestId('board-grid')).toBeVisible();
        const reopened = portal.page.getByTestId('board-sprint');
        await expect(reopened.locator('option')).not.toHaveCount(1);
        // The Board tab is still open, so the sprint the run picked is still picked — the filter is
        // the page's state while the tab lives, and starts cleared on a fresh visit. What the
        // reader chose is the lane and its values, and the address carries those.
        await reopened.selectOption(sprintId);
        await expect(portal.page.getByTestId('board-lane')).toHaveValue('type');
        await expect(portal.page.locator('.ticket-board-lane[data-lane="task"]')).toHaveCount(1);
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
