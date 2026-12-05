/**
 * `ticket.ticket` CRUD — Browse, Create, Edit full-stack tests.
 *
 * The browse page can delete a ticket (`@@D-1098`), so the suite sweeps up the
 * rows it creates after its captures: the cleanup test runs last (tests execute
 * in declaration order) and deletes everything carrying this run's marker, which
 * is also the rows the browse capture was of.
 *
 * TROUBLESHOOTING: if create/edit fails at login while browse passes, check the
 * Playwright trace (under `.playwright` results) for a 502 on
 * `/rpc/login/.well-known/mle`, and the dev-server log for
 * `blong: graceful shutdown timed out after 30000ms, forcing exit` — that is
 * dev-server (`blong-watch`) restart instability, not a test bug. Rerun once;
 * see the blong-playwright skill → "Login Flake Triage" for the full triage.
 */
import {expect, test} from '@feasibleone/blong-browser/playwright';
import {
    browseModel,
    cleanupModel,
    createAndEditModel,
} from '@feasibleone/blong-browser/playwright/model';
import {fillBrowseSearch} from '@feasibleone/blong-browser/playwright/pages';

test.use({blongPermissions: true});

test.describe('Ticket', () => {
    // One marker per run: the browse page opens on the backlog, so a row this run
    // created is what every test here reads — never an older run's.
    // A short random token rather than the clock: the table is searched by it, and a token an
    // earlier run could not have used is what keeps that run's rows out of the picture.
    const marker = `ENT-PLAY-${Math.random().toString(36).slice(2, 8)}`;

    /**
     * What a picture must not depend on.
     *
     * The run's own marker, in the search box that filters the table and in the title the run typed.
     * The surrogate keys the page prints for an actor: the history card names a resource by its id,
     * and a ULID is twenty-six characters of Crockford base32. And the moments, which the platform
     * writes in two shapes — the table formats a `dateTime` at medium width (`Dec 3, 2026, 5:37:12
     * PM`), the timeline asks for the reader's own locale (`12/3/2026, 4:54:43 PM`) — so the stamp
     * pattern takes a worded or a numeric date, optional seconds and either clock.
     */
    const volatile = [
        /ENT-PLAY-\w+/,
        /\b[0-9A-HJKMNP-TV-Z]{26}\b/,
        /\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/i,
        /(?:[A-Z][a-z]{2,8} \d{1,2}, \d{4}|\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}),? \d{1,2}:\d{2}(?::\d{2})?(?:\s?[AP]M)?/,
    ];

    /**
     * The description every row in these pictures carries.
     *
     * A description is markdown, and a screenshot of one that is a single plain
     * sentence proves nothing about the reader: this one has a heading, bold text,
     * a link, inline code, a list and a short TypeScript fence, so the create and
     * open pages and the browse detail panel all show the rendering rather than a
     * string of asterisks.
     */
    const markdown = [
        '### What to do',
        '',
        'A **short** description with a [link](https://example.com/tickets) and `inline code`.',
        '',
        '- read the payload',
        '- move the ticket',
        '',
        '```ts',
        'const lane = tags[0]; // board',
        '```',
    ].join('\n');

    /**
     * The rows the browse capture is of.
     *
     * The page opens on the backlog, and the backlog of a dev database holds
     * everything earlier runs and suites left behind — a capture of that drifts
     * with a database nobody controls. The spec seeds two rows of its own first
     * and then filters the table by their marker, so the picture is of this run
     * (`@@T-892`).
     */
    test('seeds the rows the browse capture shows', async ({portal}) => {
        for (const suffix of ['001', '002']) {
            await portal.call('ticket.ticket.add', {
                ticket: {
                    ticketTitle: `${marker}-${suffix}`,
                    ticketDescription: markdown,
                    ticketTypeId: 'task',
                    tagText: 'board lane',
                },
            });
        }
    });

    browseModel(test, expect, {
        subject: 'ticket',
        object: 'ticket',
        searchText: marker,
        // What the capture must not depend on: this run's marker, and the times the page prints
        // for rows it just made. Both are redacted before every capture, so the picture is of the
        // page rather than of the second it ran (`@@T-892`).
        redact: volatile,
        // The list opens on the backlog (no sprint, newest activity first), and the
        // row is opened rather than merely listed: the open page is the half a
        // screenshot of a table cannot show (`@@T-884`).
        selectRow: true,
    });

    createAndEditModel(test, expect, {
        subject: 'ticket',
        object: 'ticket',
        fields: {
            'ticket.ticketTitle': `${marker}-101`,
            'ticket.ticketTypeId': 'task',
            // A markdown description: the widget shows it rendered, and the click the helper makes
            // is the same one a reader makes before typing (`@@D-1101`).
            'ticket.ticketDescription': markdown,
            // The tags are one chips field rather than a detail table: the widget joins them with
            // a newline, so a tag may hold a space, and the realm splits that text into `ticket_tag`
            // rows (`@@T-892`).
            'ticket.tagText': 'widget sample',
        },
        // The chips field appends what a reader types to the chips already there, so a spec that
        // typed the list again would write every tag twice — which the table's unique key
        // refuses. The tags are proved by the create; the edit changes the title (`@@T-892`).
        editFields: {
            'ticket.ticketTitle': `${marker}-101 Edited`,
        },
        search: `${marker}-101`,
        // The edit and open pages carry the same volatile values as the list — the marker in the
        // title, and the history card's actor and moment — so the same patterns mask them (`@@T-892`).
        redact: volatile,
    });

    // The browse page's Delete button removes a ticket and the row leaves the table (`@@D-1098`).
    test('deletes a ticket from the browse page', async ({portal}) => {
        const title = `${marker}-DEL`;
        await portal.call('ticket.ticket.add', {
            ticket: {ticketTitle: title, ticketTypeId: 'task'},
        });
        await portal.menuClick('ticket.ticket.browse');
        await portal.waitForTableData();
        await fillBrowseSearch(portal.page, marker, '/rpc/ticket/ticket/find');
        await portal.waitForTableData();
        const row = portal.page.locator('.p-datatable-tbody tr', {hasText: title}).first();
        await row.waitFor({state: 'visible'});
        await row.click();
        await portal.page.getByTestId('action-ticket-ticket-remove').click();
        const confirm = portal.page.locator('.p-confirm-dialog-accept');
        await confirm.waitFor({state: 'visible'});
        await confirm.click();
        await portal.waitForTableData();
        await expect(portal.page.locator('.p-datatable-tbody')).not.toContainText(title);
    });

    // It runs after the captures so the rows they were taken of exist, and it sweeps up
    // everything this run created.
    cleanupModel(test, expect, {
        subject: 'ticket',
        object: 'ticket',
        search: marker,
        removeMethod: 'ticket.ticket.remove',
        title: 'delete ticket',
        redact: volatile,
    });
});
