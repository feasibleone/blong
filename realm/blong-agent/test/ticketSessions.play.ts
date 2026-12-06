/**
 * `ticket.session.list` — the card a ticket's own page draws (`@@T-919` `@@T-923`).
 *
 * The card is the ticket realm's widget over the agent realm's route, so the only run that can prove
 * it is one where both realms are loaded — this suite's portal composes the ticket pages and the
 * agent realm, which the ticket package's own Playwright run cannot do without depending on the
 * realm that depends on it.
 *
 * The ticket and its session are made through the same two routes a person's clicks reach: a ticket
 * is added, and `agent.session.start` opens the session on it — the row, not a transcript, is what
 * the card reads. The wait is for the detached run to settle, so the picture shows a finished
 * session rather than whichever status it had when the page happened to load.
 */
import {expect, test} from '@feasibleone/blong-browser/playwright';
import {captureWith} from '@feasibleone/blong-browser/playwright/model';
import {fillBrowseSearch} from '@feasibleone/blong-browser/playwright/pages';

test.use({blongPermissions: true});

/**
 * The one ticket this picture is of.
 *
 * It repeats across runs on purpose: the row is created by the spec, so a fixed title is a ticket the
 * page opens on rather than a marker every capture has to redact. The search below narrows the list
 * to it, and the newest row of that title is the one this run made.
 */
const TICKET_TITLE = 'A ticket with an agent session (ui)';

/**
 * What a picture of the page must not depend on: the surrogate keys the history card prints for an
 * actor, and the moments the page formats in the reader's own locale.
 */
const volatile = [
    /\b[0-9A-HJKMNP-TV-Z]{26}\b/,
    /\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/i,
    /(?:[A-Z][a-z]{2,8} \d{1,2}, \d{4}|\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}),? \d{1,2}:\d{2}(?::\d{2})?(?:\s?[AP]M)?/,
];

const capture = captureWith(expect, volatile);

test('a ticket lists the agent session it was worked in', async ({portal}) => {
    const created = await portal.call<{ticket: {ticketId: string}}>('ticket.ticket.add', {
        ticket: {ticketTitle: TICKET_TITLE, ticketTypeId: 'task', stateId: 'todo'},
    });
    const ticketId = created.ticket.ticketId;
    // The route the New page calls; in this intent the `local` account is the scripted engine, so
    // the run needs neither a key nor a network.
    await portal.call('agent.session.start', {
        prompt: 'Work the ticket and report.',
        ticketId,
        ticketTitle: TICKET_TITLE,
        engineAccount: 'local',
    });
    // The run is detached: the row exists when `start` answers, and the card reads the status it
    // lands on. Waiting for it is what makes the picture's row say the same thing twice.
    await expect
        .poll(
            async () => {
                const found = await portal.call<{sessions?: Array<{status?: string}>}>(
                    'agent.session.find',
                    {ticketId, paging: {pageNumber: 1, pageSize: 10}},
                );
                return found.sessions?.[0]?.status ?? '';
            },
            {timeout: 30_000},
        )
        .toBe('done');

    // The ticket's Open page: the row is opened from the list the way a reader opens it, and the
    // card sits on the page the model generated.
    await portal.menuClick('ticket.ticket.browse');
    await portal.waitForTableData();
    await fillBrowseSearch(portal.page, TICKET_TITLE, '/rpc/ticket/ticket/find');
    await portal.waitForTableData();
    await portal.tableRowClickByText(TICKET_TITLE);
    const card = portal.page.getByTestId('ticket-sessions');
    await expect(card).toBeVisible({timeout: 15_000});
    // One session, in the state the run finished in, with the account and host that ran it.
    await expect(card.locator('.ticket-sessions-row')).toHaveCount(1);
    await expect(card.locator('.ticket-sessions-status')).toHaveText('done');
    await expect(card.locator('.ticket-sessions-meta')).toContainText('local');
    await capture(portal.page, 'ticket-sessions.png', 'open');

    // The row is the way to the transcript: a widget opens a page the way the menu does, by
    // resolving `component/<page>` and opening a tab (`@@D-1119`).
    await card.locator('.ticket-sessions-open').first().click();
    await expect(portal.page.locator('.agent-session-page')).toBeVisible({timeout: 15_000});
    await expect(portal.page.locator('.agent-statusbar')).toContainText(TICKET_TITLE);
    // …and the session's status bar offers the way back to the ticket it works.
    await expect(portal.page.locator('.agent-session-ticket')).toBeVisible();
});
