/**
 * `agent.session` — the page a person reads a session on (`@@T-801`).
 *
 * Three things a tap suite cannot show: that the realm's browser layer reaches the portal's menu at
 * all, that the list draws rows from `agent.session.find`, and that a transcript of every kind — a
 * call that opened, reasoning, a tool card with its arguments and result, markdown with a table, a
 * mermaid diagram and two code blocks — renders as a page rather than as text.
 *
 * The conversation is not a fixture in the browser, and the spec seeds nothing: the `playwright`
 * intent lists `test.agent.ui` in the watcher, so the server writes a session and its events at boot
 * through the same two handlers an engine uses. In this intent telemetry goes to the memory ring, so
 * the page reads a stream with no broker anywhere in the run (`@@D-988`, `@@D-1008`).
 */
import {expect, test} from '@feasibleone/blong-browser/playwright';

test.use({
    blongPermissions: true,
    // Tall enough that the whole transcript is in the picture: a screenshot of an element that
    // scrolls would show the top of the page and claim it showed every kind of output.
    viewport: {width: 1280, height: 1600},
});

test('the browse list and the transcript of a session', async ({portal}) => {
    await portal.menuClick('agent.session.browse');
    // The list is the model's browse page now: a table widget in the generated Editor, not the
    // hand-written table the page used to draw (`@@D-1054`).
    const browse = portal.page.locator('.blong-subject-object-browse');
    await expect(browse).toBeVisible();
    for (const column of ['Task', 'Status', 'Source', 'Host', 'Turns', 'Last activity'])
        await expect(browse.locator('thead')).toContainText(column);

    // The seeded row is found by its own title, not by being the newest: the list answers with every
    // session a developer's database holds, and a real run against a runtime host is newer than this
    // run's seed — which made the spec read a transcript it never wrote (`@@F-845`).
    const row = browse.locator('tbody tr', {hasText: 'Render the session'}).first();
    await expect(row).toBeVisible({timeout: 30_000});
    await row.getByText('Render the session').click();

    // The row opens the model's Open page in a tab of its own, and the chat widget is the card.
    const view = portal.page.locator('.agent-session-view');
    await expect(view).toBeVisible();
    // The fixed height is the app's, not the capture's: let the transcript grow to its content so
    // the screenshot below is the whole conversation rather than the top of a scrolled one.
    await portal.page.addStyleTag({
        content: '.agent-session-chat{height:auto!important;min-height:0!important}',
    });

    // The header starts from the projection the row carries, so the folded summary is on the page
    // before a single frame arrives (`@@T-800`).
    await expect(view.locator('[data-metric="turns"]')).toContainText('4');
    await expect(view).toHaveAttribute('data-stream', 'open', {timeout: 30_000});

    // Every kind in the script has a section, and the page drew them: the counts are the view's own
    // attributes, so the transcript is not mistaken for a page that opened an empty stream.
    await expect(view).not.toHaveAttribute('data-sections', '0');
    // Two deltas of one thought are one section, and thinking is drawn as an icon rather than as a
    // heading (`@@T-827`).
    await expect(view.locator('.agent-section-reasoning')).toHaveCount(1);
    await expect(view.locator('.agent-section-reasoning .agent-section-title')).toHaveCount(0);
    // Three calls in a row are one row, not three, and the lone `view` after the message is a card of
    // its own — which is the boundary the grouping rule is (`@@D-1010`).
    const [firstRun, secondRun] = [
        view.locator('.agent-tools').first(),
        view.locator('.agent-tools').last(),
    ];
    await expect(view.locator('.agent-tools')).toHaveCount(2);
    await expect(view.locator('.agent-section-tool')).toHaveCount(1);
    await expect(firstRun.locator('.agent-section-title')).toContainText('bash ×2, edit');
    // The time is the sum of what the tools reported — 45004 + 180 + 420 — and it is over half a
    // minute, which the page marks (`@@T-827`).
    await expect(firstRun.locator('.agent-section-time').first()).toContainText('45.6s');
    await expect(firstRun.locator('.agent-section-time').first()).toHaveAttribute(
        'data-slow',
        'yes',
    );
    // The question the turn stopped on is a callout, not a card: it is the one event a person has to
    // act on, and it is drawn as the words that were asked.
    await expect(view.locator('.agent-section-note[data-title="awaiting"]')).toContainText(
        'Shall I apply the change?',
    );

    // The run is folded to one line once its last call answered, which is what keeps the newest
    // section the only thing open — and a caret is the pointer's business while it is folded
    // (`@@T-827`).
    await expect(firstRun).toHaveAttribute('data-done', 'yes');
    await expect(firstRun).toHaveAttribute('data-open', 'no');
    // The row that opened the tab sat where this card now is, so the pointer has to leave before
    // "nothing is hovered" means what the assertion says.
    await portal.page.mouse.move(2, 2);
    await expect(firstRun.locator('.agent-caret')).toHaveCSS('opacity', '0');
    await firstRun.locator('.agent-section-head').hover();
    await expect(firstRun.locator('.agent-caret')).toHaveCSS('opacity', '1');
    // …and the header is the control that opens it, which is what the screenshot below shows: one
    // row per call, and a row opens to what it did.
    await firstRun.locator('.agent-section-head').click();
    await expect(firstRun).toHaveAttribute('data-open', 'yes');
    await expect(firstRun.locator('.agent-tools-row')).toHaveCount(3);

    // A shell is its command and its output, with the tick that says it worked and no pill around it
    // (`@@T-827`).
    const shellCall = firstRun.locator('.agent-tools-row').first();
    await expect(shellCall).toContainText('git diff --stat');
    await expect(shellCall.locator('.agent-exit-ok')).toHaveText('✓');
    await expect(shellCall.locator('.agent-exit')).not.toHaveClass(/agent-pill/);
    await shellCall.locator('.agent-tools-row-head').click();
    await expect(shellCall.locator('pre.agent-code')).toHaveCount(2);
    await expect(shellCall.locator('pre.agent-code').first()).toContainText('git diff --stat');
    await expect(shellCall.locator('pre.agent-code').last()).toContainText('src/a.ts');
    // The runtime's own trailer is not output: the exit code is the badge, not a line of text.
    await expect(shellCall.locator('pre.agent-code').last()).not.toContainText('shellId');

    // A failure keeps its pill and its number, because it is the one row a reader has to find.
    const failingCall = firstRun.locator('.agent-tools-row').nth(2);
    await expect(failingCall.locator('.agent-exit-bad')).toHaveText('✗ 1');
    await expect(failingCall.locator('.agent-exit-bad')).toHaveClass(/agent-pill/);

    // An edit is its diff: the added and the removed line, coloured, and the count on the row.
    const editCall = firstRun.locator('.agent-tools-row').nth(1);
    await expect(editCall.locator('.agent-tools-row-stats')).toHaveText('+1 −1');
    await editCall.locator('.agent-tools-row-head').click();
    await expect(editCall.locator('.agent-diff-add')).toHaveCount(1);
    await expect(editCall.locator('.agent-diff-del')).toHaveCount(1);
    await expect(editCall.locator('.agent-diff-hunk')).toHaveCount(1);

    // The lone read is the file it read, sized by its text rather than by the diff-shaped snapshot
    // the runtime answers with (`@@T-824`).
    const readCall = view.locator('.agent-section-tool').first();
    await expect(readCall.locator('.agent-tools-row')).toHaveCount(1);
    await expect(readCall.locator('.agent-tools-row-stats')).toContainText('3 lines');
    await readCall.locator('.agent-tools-row-head').click();
    await expect(readCall.locator('pre.agent-code')).toContainText('randomUUID');

    // A question is a card: what was asked, the choices, and what the person said.
    await secondRun.locator('.agent-section-head').click();
    const askCall = secondRun.locator('.agent-tools-row', {hasText: 'askHuman'});
    await expect(askCall.locator('.agent-tools-row-command')).toContainText(
        'Shall I fix the trailing space?',
    );
    await askCall.locator('.agent-tools-row-head').click();
    await expect(askCall.locator('.agent-ask-question')).toContainText(
        'Shall I fix the trailing space?',
    );
    await expect(askCall.locator('.agent-ask-options .agent-pill')).toHaveCount(2);
    await expect(askCall.locator('.agent-ask-answer')).toContainText('yes');
    // A write is its diff and its size, and a call under a second carries no time at all.
    const createCall = secondRun.locator('.agent-tools-row', {hasText: 'create'});
    await expect(createCall.locator('.agent-tools-row-stats')).toHaveText('+1 −0');
    await expect(createCall.locator('.agent-section-time')).toHaveCount(0);
    // Opened, a write is the file it wrote — highlighted by the name the file has — and not a diff
    // envelope (`@@T-824`).
    await createCall.locator('.agent-tools-row-head').click();
    await expect(createCall.locator('pre.agent-code')).toContainText('export const moved');

    // The message: a table, a diagram and two code blocks, each drawn as itself rather than as text.
    const message = view.locator('.agent-section-message').last();
    await expect(message.locator('table.agent-table')).toBeVisible();
    await expect(message.locator('.agent-diagram svg')).toBeVisible({timeout: 20_000});
    // TypeScript, a diff and a shell command: three fences, and the diff's two halves are the
    // colours the page gained when the scanner was replaced by a grammar (`@@D-1011`).
    await expect(message.locator('pre.agent-code')).toHaveCount(3);
    for (const block of await message.locator('pre.agent-code').all())
        await expect(block).toBeVisible();
    // A comment that spans two lines is two comment spans, not a comment and a line of code: the
    // fence is tokenized whole and then cut (`@@D-1011`).
    await expect(message.locator('pre.agent-code .tok-comment')).toHaveCount(2);
    await expect(message.locator('pre.agent-code .tok-insert')).toHaveCount(1);
    await expect(message.locator('pre.agent-code .tok-deleted')).toHaveCount(1);

    // A screenshot of the transcript is the claim that all of that renders together.
    // The diagram is drawn after its own module loads, so the wait above is what makes this
    // deterministic; nothing is masked, because the seed pins the only relative value on the page.
    //
    // The picture is only taken once the window is as small as the transcript needs, because a
    // picture twice the size of what it draws is a picture nobody reviews. The column is the widest
    // thing on the page and the transcript's own height is the tallest, so both are measured rather
    // than guessed — at the size the steps above wanted, not at the size the reader wants.
    const measure = (): Promise<{width: number; height: number}> =>
        view.evaluate(element => {
            const view_ = globalThis as unknown as {
                getComputedStyle: (node: Element) => CSSStyleDeclaration;
            };
            const transcript = element.querySelector('.agent-transcript') as HTMLElement;
            const bar = element.querySelector('.agent-statusbar') as HTMLElement | null;
            const column = element.querySelector('.agent-section') as HTMLElement | null;
            const style = view_.getComputedStyle(transcript);
            const side = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
            // `scrollHeight` is never smaller than the box it scrolls in, so a transcript that fits
            // would report the window's own height: the content's bottom is what is measured.
            const last = transcript.lastElementChild;
            const bottom = last
                ? last.getBoundingClientRect().bottom -
                  transcript.getBoundingClientRect().top +
                  parseFloat(style.paddingBottom)
                : transcript.clientHeight;
            return {
                width: Math.ceil((column?.offsetWidth ?? transcript.clientWidth) + side),
                height: Math.ceil((bar?.offsetHeight ?? 0) + bottom + 2),
            };
        });
    const chrome = await portal.page.evaluate(() => {
        const view_ = globalThis as unknown as {innerWidth: number; innerHeight: number};
        const element = document.querySelector('.agent-session-view') as HTMLElement;
        return {
            width: view_.innerWidth - element.clientWidth,
            height: view_.innerHeight - element.clientHeight,
        };
    });
    const size = await measure();
    // The width first, because a narrower column rewraps the prose and changes the height that is
    // asked for next.
    await portal.page.setViewportSize({width: size.width + chrome.width, height: 1600});
    const fitted = await measure();
    await portal.page.setViewportSize({
        width: size.width + chrome.width,
        height: fitted.height + chrome.height,
    });
    // The colour a comment is drawn in is read before the palette moves, so the second picture can be
    // compared against it (`@@T-815`).
    const tokenColour = (): Promise<string> =>
        message
            .locator('pre.agent-code .tok-comment')
            .first()
            .evaluate(element => {
                const view_ = globalThis as unknown as {
                    getComputedStyle: (node: Element) => CSSStyleDeclaration;
                };
                return view_.getComputedStyle(element).color;
            });
    const darkTokens = await tokenColour();
    await expect(view).toHaveScreenshot('agent-session-transcript.png', {animations: 'disabled'});

    // The same transcript on a light background (`@@T-815`). The stylesheet carries two token sets —
    // one that reads on the theme's sunken surface and one that reads on white — and a picture in
    // one palette would pass every run while the other lost its comments and strings.
    // A theme that ships one light variant, because the families that carry both keep whichever
    // palette the reader last chose — a spec that selected one of those would depend on state the
    // page remembers rather than on the palette it is asserting (`@@T-815`).
    const theme = portal.page.locator('.blong-theme-switcher__select');
    await theme.click();
    await portal.page.getByRole('option', {name: 'Fluent Light'}).click();
    const app = portal.page.locator('.blong-app');
    await expect(app).toHaveClass(/blong-app-light/);
    // The palette changes the wrapping, so the window is measured again rather than reused.
    const light = await measure();
    await portal.page.setViewportSize({width: light.width + chrome.width, height: 1600});
    const lightFitted = await measure();
    await portal.page.setViewportSize({
        width: lightFitted.width + chrome.width,
        height: lightFitted.height + chrome.height,
    });
    // A rule that only works on the dark surface names the same classes and a colour that reads as
    // nothing on white, so the two pictures are told apart by the colour, not by the file name.
    expect(await tokenColour()).not.toBe(darkTokens);
    await expect(view).toHaveScreenshot('agent-session-transcript-light.png', {
        animations: 'disabled',
    });
});

test('the new and open pages put the composer under the transcript', async ({portal}) => {
    await portal.menuClick('agent.session.browse');
    // The model's Create button opens the generated New page, whose only card is the chat.
    await portal.page.getByRole('button', {name: 'New session'}).click();
    const chat = portal.page.locator('.agent-session-chat').last();
    await expect(chat).toBeVisible();
    const prompt = chat.getByLabel('prompt');
    await expect(prompt).toBeVisible();
    // Nothing has been asked yet, so there is nothing to send.
    await expect(chat.getByRole('button', {name: 'Send'})).toBeDisabled();
    // The account is chosen in the composer because the page has no other field: a form field
    // would dirty the page and enable a Save that has nothing to save.
    await expect(chat.getByLabel('engine account')).toBeVisible();
    await prompt.fill('Replace the ut-function.interpolate dependency with blong-template');
    await expect(chat.getByRole('button', {name: 'Send'})).toBeEnabled();

    // The Open page renders the same transcript with the follow-up composer under it.
    await portal.menuClick('agent.session.browse');
    const browse = portal.page.locator('.blong-subject-object-browse').last();
    const row = browse.locator('tbody tr', {hasText: 'Render the session'}).first();
    await expect(row).toBeVisible({timeout: 30_000});
    await row.getByText('Render the session').click();
    const open = portal.page.locator('.agent-session-chat').last();
    await expect(open.getByLabel('prompt')).toHaveAttribute('placeholder', 'Send a follow-up…');
    // An existing session already has its account, so the composer is the prompt alone.
    await expect(open.getByLabel('engine account')).toHaveCount(0);
});

test('a session whose feed is gone draws its recorded trace', async ({portal}) => {
    await portal.menuClick('agent.session.browse');
    const browse = portal.page.locator('.blong-subject-object-browse').last();
    const row = browse.locator('tbody tr', {hasText: 'Recorded only'}).first();
    await expect(row).toBeVisible({timeout: 30_000});
    await row.getByText('Recorded only').click();

    // The stream yields nothing for this session — it has no telemetry — so the page falls back to
    // the trace after its grace window (`@@D-1054`).
    const view = portal.page.locator('.agent-session-view').last();
    await expect(view).toHaveAttribute('data-source', 'recorded', {timeout: 20_000});
    await expect(view.locator('.agent-session-footnote')).toContainText('recorded steps');
    // The trace is coarser than the feed but it is the run: the call, its result and the answer.
    await expect(view.locator('.agent-tools-row')).toHaveCount(1);
    await expect(view.locator('.agent-tools-row-command')).toContainText('git status');
    await expect(view.locator('.agent-section-message')).toContainText('working tree is clean');
});

test('the portal carries the tickets this deployment works', async ({portal}) => {
    // The ticket realm ships in this suite because the agent's work is a ticket (`@@D-704`), and
    // its browser half is what puts the pages in the portal: before the suite named it, the bar
    // drew the chat and viewer pages only and the tickets an agent claims had no page to be read
    // on (`@@F-910`).
    await portal.menuClick('ticket.ticket.browse');
    await expect(portal.page.locator('.blong-subject-object-browse').last()).toBeVisible();
    // The board is a page rather than a model, so no model generates its entry: this suite's own
    // menu names it, and the group it sits in is the evidence that the block reached the bar.
    await expect(portal.page.locator('.blong-portal-menubar')).toContainText('Ticket');
});

/**
 * Open a seeded row by its title, the way a reader does from the browse list.
 */
const openSession = async (
    portal: import('@feasibleone/blong-browser/playwright').Portal,
    title: string,
) => {
    await portal.menuClick('agent.session.browse');
    const browse = portal.page.locator('.blong-subject-object-browse').last();
    const row = browse.locator('tbody tr', {hasText: title}).first();
    await expect(row).toBeVisible({timeout: 30_000});
    await row.getByText(title).first().click();
    const chat = portal.page.locator('.agent-session-chat').last();
    await expect(chat).toBeVisible({timeout: 15_000});
    const view = chat.locator('.agent-session-view');
    await expect(view).toBeVisible();
    return {
        chat,
        view,
        sessionId: await chat.getAttribute('data-session-id'),
    };
};

test('the open session keeps its row current and links a plan without reload', async ({
    portal,
}) => {
    const {chat, view, sessionId} = await openSession(portal, 'Live session');
    expect(sessionId).toBeTruthy();
    const statusPill = view.locator('.agent-statusbar .agent-pill[data-status]');
    await expect(statusPill).toHaveText('running');
    await expect(chat.getByRole('button', {name: 'Stop'})).toBeVisible();
    await expect(chat.getByRole('button', {name: 'Steer'})).toBeVisible();
    await expect(chat.getByRole('button', {name: 'Retry'})).toHaveCount(0);
    const activity = view.locator('.agent-statusbar .agent-pill').last();
    const before = (await activity.textContent()) ?? '';

    await portal.call('agent.session.stop', {sessionId});
    await portal.call('agent.session.link', {
        sessionId,
        planSlug: 'session-state',
        planUrl: 'https://example.test/plan/session-state',
    });

    // The row is read again within one ten-second poll, so the status, controls and activity time
    // move without a reload.
    await expect(statusPill).toHaveText('stopped', {timeout: 20_000});
    await expect(chat.getByRole('button', {name: 'Stop'})).toHaveCount(0);
    await expect(chat.getByRole('button', {name: 'Steer'})).toHaveCount(0);
    await expect(chat.getByRole('button', {name: 'Send'})).toBeVisible();
    await expect(activity).not.toHaveText(before, {timeout: 20_000});
    await expect(view.locator('.agent-session-plan')).toContainText('Plan: session-state', {
        timeout: 20_000,
    });
});

test('a settled session prompted again reopens its watch without duplicates', async ({
    portal,
}) => {
    const {chat, view, sessionId} = await openSession(portal, 'Resumable session');
    const statusPill = view.locator('.agent-statusbar .agent-pill[data-status]');
    const prompts = view.locator('.agent-section-prompt');
    await expect(view).toHaveAttribute('data-stream', 'open', {timeout: 30_000});
    await expect(statusPill).toHaveText('done');
    await expect(prompts).toHaveCount(1);
    await expect(prompts.first()).toContainText('First prompt');
    await expect(view.locator('.agent-section-message')).toHaveCount(1);

    await portal.call('agent.session.prompt', {sessionId, prompt: 'Second prompt'});
    // The focus read is part of the liveness contract, and it makes the transition immediate
    // rather than waiting for the next ten-second tick.
    await portal.page.evaluate(() => window.dispatchEvent(new Event('focus')));

    await expect(statusPill).toHaveText('running', {timeout: 20_000});
    await expect(chat.getByRole('button', {name: 'Stop'})).toBeVisible();
    await expect(chat.getByRole('button', {name: 'Steer'})).toBeVisible();
    // The reopened watch answers only unseen events, so the new prompt is appended and the first
    // run's prompt and answer are not drawn twice.
    await expect(prompts).toHaveCount(2, {timeout: 20_000});
    await expect(prompts.nth(1)).toContainText('Second prompt');
    await expect(view.locator('.agent-section-message').first()).toContainText('First answer.');
    await expect(statusPill).toHaveText('done', {timeout: 25_000});
});

test('the transcript sticks through growth, collapse and manual scrolls', async ({portal}) => {
    await portal.page.setViewportSize({width: 1280, height: 760});
    const {view, sessionId} = await openSession(portal, 'Scroll session');
    const transcript = view.locator('.agent-transcript');
    const metrics = (): Promise<{top: number; height: number; clientHeight: number}> =>
        transcript.evaluate(element => ({
            top: element.scrollTop,
            height: element.scrollHeight,
            clientHeight: element.clientHeight,
        }));
    const atBottom = async (): Promise<boolean> => {
        const now = await metrics();
        return now.height > now.clientHeight + 40 && now.height - now.top - now.clientHeight <= 2;
    };
    await expect(view).toHaveAttribute('data-stick', 'yes');
    const tallLatest = view.locator('.agent-section-reasoning').last();
    await expect(tallLatest).toContainText('The long answer', {timeout: 20_000});
    await expect.poll(atBottom, {timeout: 20_000}).toBe(true);

    // Content growing inside an existing section re-pins while sticking.
    const shellCard = view.locator('.agent-section-tool').first();
    await expect(shellCard.locator('.agent-tools-row-head')).toContainText('seq 1 120');
    await shellCard.locator('.agent-tools-row-head').click();
    await expect(shellCard.locator('pre.agent-code').last()).toBeVisible();
    await expect.poll(atBottom, {timeout: 10_000}).toBe(true);
    await expect(view).toHaveAttribute('data-stick', 'yes');

    // The active turn's latest section auto-collapses on settle; the shrink must not unstick.
    await expect(tallLatest).toHaveAttribute('data-open', 'yes');
    await portal.call('agent.session.stop', {sessionId});
    await expect(view.locator('.agent-statusbar .agent-pill[data-status]')).toHaveText('stopped', {
        timeout: 20_000,
    });
    await expect(tallLatest).toHaveAttribute('data-open', 'no');
    await expect(view).toHaveAttribute('data-stick', 'yes');
    await expect.poll(atBottom, {timeout: 10_000}).toBe(true);

    // A manual wheel up unsticks at once; growing content then leaves the reader where they are.
    const box = await transcript.boundingBox();
    if (!box) throw new Error('the transcript has no box');
    const wheelOver = {
        x: box.x + 4,
        y: box.y + box.height - 4,
    };
    await portal.page.mouse.move(wheelOver.x, wheelOver.y);
    await portal.page.mouse.wheel(0, -600);
    await expect(view).toHaveAttribute('data-stick', 'no');
    const beforeExpand = await metrics();
    const editCard = view.locator('.agent-section-tool').nth(1);
    await expect(editCard.locator('.agent-tools-row-head')).toContainText('src/long.ts');
    await editCard.locator('.agent-tools-row-head').evaluate(element => {
        (element as HTMLElement).click();
    });
    await expect(editCard.locator('.agent-diff')).toBeVisible();
    const afterExpand = await metrics();
    expect(Math.abs(afterExpand.top - beforeExpand.top)).toBeLessThanOrEqual(1);
    await expect(view).toHaveAttribute('data-stick', 'no');

    // Scrolling back to the end subscribes to the bottom again.
    await portal.page.mouse.move(wheelOver.x, wheelOver.y);
    for (let index = 0; index < 4; index += 1) await portal.page.mouse.wheel(0, 3_000);
    await expect(view).toHaveAttribute('data-stick', 'yes');
    await expect.poll(atBottom, {timeout: 10_000}).toBe(true);

    // A detail's own scroller reaching its end — and going past it — neither moves the transcript
    // nor turns sticking off.
    const diff = editCard.locator('.agent-diff');
    const diffBox = await diff.boundingBox();
    const transcriptBox = await transcript.boundingBox();
    if (!diffBox || !transcriptBox) throw new Error('the detail scroller has no box');
    const visibleTop = Math.max(diffBox.y, transcriptBox.y);
    const visibleBottom = Math.min(diffBox.y + diffBox.height, transcriptBox.y + transcriptBox.height);
    expect(visibleBottom - visibleTop).toBeGreaterThan(10);
    await portal.page.mouse.move(diffBox.x + diffBox.width / 2, (visibleTop + visibleBottom) / 2);
    const beforeNested = await metrics();
    for (let index = 0; index < 4; index += 1) await portal.page.mouse.wheel(0, 2_000);
    const afterNested = await metrics();
    expect(Math.abs(afterNested.top - beforeNested.top)).toBeLessThanOrEqual(1);
    await expect(view).toHaveAttribute('data-stick', 'yes');
});
