# Todo — realm/blong-ticket

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`realm/blong-ticket`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-949 — A GitHub-issue plan needs four edits before a worker can claim it

> _2026-12-08 · realm/blong-ticket · open · sha256:fd277b8a4f79_

Handing a GitHub-issue plan to a worker took four edits nobody documents. The mirror imports an
issue only when it carries its sync tag (`blong:sync`), which `plan release` never adds; the import
then writes the ticket in `backlog` with type `issue`, while the pool claims only `todo` and the
agent suite's filter (`ticketTypeId: plan`, `tagName: plan`, `assigneeKey: blong-bot`) needs type
`plan`.

Observed on #451 (2026-12-08): the labels alone created a ticket no worker could see, and the claim
came only after `ticket.ticket.edit` moved it to `todo` and set `ticketTypeId: plan`. A claim is
then lost again when the agent's own plan claim assigns the issue to the human login: the mirror
copies GitHub's assignees, and an assignee that is not `assigneeKey` excludes the ticket, while an
empty list admits anyone. Clearing the assignee on the issue was what let the worker take it.

Either a `plan handover <slug> --host <host>` performs the labels and, once the mirror has imported
it, those edits; or `ticketSyncImport` reads a `plan` label as type `plan`, a `plan-host:` label as
`todo`, and leaves an assignment to another login out of the claim filter, which fixes every future
handover at the source.

### T-1568 — Split board rows into the backlog rail and the grid by state

> _2026-12-21 · realm/blong-ticket · open · sha256:acc6111d588a_

In `realm/blong-ticket/src/pages/ticketBoard.ts`, add `BACKLOG_STATE_ID = 'backlog'` and export
`boardRowsOf(tickets)`, returning `{board, backlog}`. Every ticket whose
`stateId === BACKLOG_STATE_ID` goes to `backlog` regardless of `sprintId`; all others go to `board`.
Add `'backlog'` to `BOARD_HIDDEN_STATES` beside `'failed'` so `boardColumnsOf` never returns a
Backlog column and `boardCellsOf` never reports a backlog card as a stray. Remove `dropOnBoardPatch`
and `backlogPatch`; keep `dropOnColumnPatch` as the only drop write. Update the module comment to
say the backlog is the `backlog` state and the sprint filter narrows the grid. Update
`src/pages/ticketBoard.test.ts`: columns exclude backlog and failed (the existing states fixture
yields `['todo', 'done']`), split puts a backlog-state ticket with a sprint in the rail and a ticket
with no sprint in the board, hidden states are not stray, and only `dropOnColumnPatch` remains
(`backlog` produces `{stateId: 'backlog'}`).

- verify: `cd realm/blong-ticket && npx tap src/pages/ticketBoard.test.ts`

### T-1569 — Read the backlog rail by state and move it left of the grid

> _2026-12-21 · realm/blong-ticket · open · sha256:2c32ea1dc74c_

In `src/pages/ticketBoardPage.tsx`, read the rail with `filterBy: {stateId: 'backlog'}` and a
`paging` of 1 and 500, replacing the `backlog: true` call. Keep the grid read with the chosen sprint
filter (or all tickets), pass its rows through `boardRowsOf`, and store only `board` rows in
`tickets` so backlog-state cards never reach columns or lanes. Render the
`<aside data-testid="board-backlog">` before the `<div data-testid="board-grid">` in
`.ticket-board-body`. In `src/pages/ticketBoard.css` change `.ticket-board-body` to a left rail
column of `16rem` and `minmax(0, 1fr)` for the grid, and change `.ticket-board-backlog` from
`border-left`/`padding-left` to `border-right`/`padding-right`; update the comments in both files.
Remove the row filter `sprintId !== '' || Boolean(row.sprintId)`.

- verify: `cd realm/blong-ticket && npx tsc --noEmit` and no `backlog: true` remains in the page

### T-1570 — Make board drops write the ticket's state and refuse undeclared moves

> _2026-12-21 · realm/blong-ticket · open · sha256:77167392787d_

In `src/pages/ticketBoardPage.tsx`, simplify `dropOnColumn` so both `card` and `backlog` payloads
compute `from = payload.ticket.stateId ?? ''` and check
`boardAllows(workflow?.transitions ?? [], from, toStateId)` before writing
`dropOnColumnPatch(toStateId)`; remove the `Choose a sprint` branch and the sprint-writing path. In
`dropOnBacklog`, ignore a payload already in `backlog`, otherwise check
`boardAllows(transitions, from, 'backlog')` and write `dropOnColumnPatch('backlog')`, using the same
`does not allow` error message. Remove imports of the deleted patch helpers and update the page's
doc comment.

- verify: `cd realm/blong-ticket && npx tsc --noEmit` and `cd realm/blong-ticket && blong-dev lint`

### T-1571 — Update the board Playwright spec for state-based backlog and the left rail

> _2026-12-21 · realm/blong-ticket · open · sha256:20c1561545a7_

Planned in [the plan](https://github.com/feasibleone/blong/issues/589).

In `test/ticketBoard.play.ts`, seed a `todo` ticket with no `sprintId` and assert it appears in
`.ticket-board-column[data-state="todo"]` and not in `board-backlog`; seed a `backlog`-state ticket
and assert it appears in `board-backlog`; assert the board draws four columns with the first header
`To Do`, no `data-state="backlog"` and no `data-state="failed"`; assert the backlog element is to
the left of the grid (bounding box or DOM order); keep the refused drop case and add a drop of a
`todo` card onto `board-backlog` followed by the card being in the rail and out of the grid. Update
the comments that cite `@@D-1118` to the new decision id once `plan init` creates it. Regenerate and
then verify the two board screenshots.

- verify: `cd realm/blong-ticket && blong-dev playwright --update-snapshots` then
  `cd realm/blong-ticket && blong-dev playwright`

### T-1572 — Update the ticket fixture row so the backlog is drawn by state

> _2026-12-21 · realm/blong-ticket · open · sha256:8333075f1e50_

In `meta/fixture/ticketFixture.ts`, the second row is documented as the backlog but carries
`stateId: 'todo'` and `sprintId: null`; change it to `stateId: 'backlog'` (keeping its title and
`sprintId: null`) and update its comment and citation from `@@D-1076` to the decision this plan
creates. Check any other source comment naming the old sprintless backlog and retarget it.

- verify: `cd realm/blong-ticket && npx tsc --noEmit` and `blong-dev memory refs --dangling`

### T-1573 — Supersede the sprintless-backlog board decisions

> _2026-12-21 · realm/blong-ticket · open · sha256:c112518f1f46_

Planned in [the plan](https://github.com/feasibleone/blong/issues/589).

Once `plan init` has created the decision entries from this plan, close `D-1076` and `D-1118` as
superseded by the new backlog-rail decision, naming it with `--by` and a reason on
`blong-dev memory close`, run from `realm/blong-ticket`. Confirm no active decision still says the
board backlog is `sprintId IS NULL`.

- verify: `cd realm/blong-ticket && blong-dev memory show D-1076` and `blong-dev memory show D-1118`
  show superseded status; `blong-dev memory check --refs`

## Done

### T-857 — Scaffold the ticket realm from kukum and register the package

> _2026-12-03 · realm/blong-ticket · done · sha256:914b6afb5885_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`kukum realm add --subject=ticket --target=./realm/blong-ticket --object=ticket`, then rename the
template's `entry`/`line` entity to `ticket`/`tag` across file names, table names and property
prefixes. Keep the package name `@feasibleone/blong-ticket` and version `0.1.0`; add it to
`rush.json` (append to `projects`, never reorder — Playwright ports come from the index) and run
`rush update`. Keep `orchestrator/subject/init.ts` with namespace `ticket`; do not add a realm-local
db adapter or dispatch orchestrator. Write the error vocabulary in `error/error.ts` and `lukaot`
now: `ticketNotFound`, `ticketNotClaimable`, `ticketTransitionInvalid`, `ticketSyncFailed`. Verify:
`node realm/blong-ticket/index.test.ts` boots the realm and its template group passes, and
`rush update` exits 0.

Scaffolded with kukum (realm + lukaot), renamed line to tag, dropped the scaffold error map for the
lukaot vocabulary, registered in rush.json and ran rush update. Verified: node
realm/blong-ticket/index.test.ts 6/6 and blong-dev lint clean.

### T-858 — Define the ticket tables, their foreign keys and their seed order

> _2026-12-03 · realm/blong-ticket · done · sha256:a6143f0467f4_

The eight tables from the plan's record section live in `meta/type/schema.ts` with two-word
properties, ULID keys on `ticket.ticket`, `ticket.event` and `ticket.assignee`, and these foreign
keys: `ticket.ticket.ticketTypeId` to `ticket.type.typeId`, `ticket.ticket.workflowId` to
`ticket.workflow.workflowId`, `ticket.ticket.mirrorId` to `ticket.mirror.mirrorId`,
`ticket.ticket.sprintId` to `ticket.sprint.sprintId` (nullable, because null is the backlog), the
three detail and event tables to `ticket.ticket.ticketId`, and the actor columns
(`authorResourceId`, `assigneeResourceId`, `actorResourceId`) to `core.resource.resourceId`.
`ticketDescription`, `eventText`, `externalJSON` and `syncBaselineJSON` are wide enough to become
longtext. `meta/db/db.ts` orders `type`, `workflow`, `mirror` and `sprint` before `ticket`, then
`tag`, `assignee` and `event`; the `core.*` tables are order 1, so the resource foreign keys
resolve. Verify: `blong ./realm/blong-ticket/index.ts upgrade` creates them and
`blong-dev sql "show tables like 'ticket%'"` lists eight.

Eight tables with their FKs and indexes; detail keys are type.uidNotNull() because type.ulid() is
always a primary key. Verified: upgrade dev green, show tables lists eight.

### T-859 — Seed the ticket types, the plan workflow and the github mirror

> _2026-12-03 · realm/blong-ticket · done · sha256:47a0f5fe6065_

`meta/db/*.yaml` seeds the reference data: three `ticket.type` rows (`issue`, `task`, `plan`), the
`plan` workflow row with the states and transitions the plan states, and one `ticket.mirror` row for
`github`, enabled only where a token is configured. A sprint is not reference data: `meta/dbTest/`
seeds one `active` sprint so a test board has something to draw, while a deployment starts with an
empty `ticket.sprint` and creates its first sprint through `ticket.sprint.add`. Add the RBAC merge
seed — a `ticketManage` capability on `Admin`, `ticketMaintain` on `Manager`, `ticketView` on
`Customer` — modelled on the template's `accessAuthorizationMerge.yaml`, so the gateway has
something to authorize against. Verify: `upgrade`, then
`blong-dev sql "select typeId from ticket_type"`, one select over `ticket_workflow`, and a test
sprint present in the integration database alone.

Reference seeds for type/workflow/mirror plus their merge handlers (lookups have no model), one
active test sprint, fixture moved to the new rows. Verified: rows readable, lint clean.

### T-860 — Write tickets and their tags and assignees through orchestrators

> _2026-12-03 · realm/blong-ticket · done · sha256:21c9caf3f0dc_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`orchestrator/ticket/ticketTicketAdd.ts` (`ticket.ticket.add`) takes `{ticket, tag?, assignee?}`,
writes through `db/ticketTicketAdd` (the generic knex master-detail path persists the sibling
arrays), appends a `created` event, then calls `ticket.sync.push` and folds its outcome into the
answer instead of throwing. The author columns are written here: the caller's `$meta.auth.actorId`
is the resource id in crockford form (`actorBuf` turns it into the buffer the column stores, as
`feedback.session.userResourceId` does), and `externalAuthorId` is written only when the caller
names one — the mirror never writes the resource column. `ticket.ticket.edit` writes through
`db/ticketTicketEdit`, appends a `transition` event when `stateId` changes, and pushes. Add explicit
`gateway/ticket/` validation files for both methods — the model's generated CRUD validation would
shadow their params. `ticket.ticket.get`/`find`/`remove` stay generated. Verify:
`server/test/test/testTicketTicket.ts` adds a ticket with a tag and an assignee, gets it back with
both and with its `authorResourceId`, and finds it by tag.

add/edit are the db handlers the subject dispatches to (an orchestrator with the same name lost to
the generic CRUD): add mints the ULID, takes the workflow's initial state, writes tags, assignees
and the created event in one transaction; edit records a transition event. Binary ids converted
explicitly (a trx is not the wrapped builder) and answered as base64; find/get added because the
model is no longer public. Verified: node index.test.ts 10/10, lint clean.

### T-861 — Append comment events that carry markdown and asset references

> _2026-12-03 · realm/blong-ticket · done · sha256:30914f602f64_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`orchestrator/event/ticketEventAdd.ts` (`ticket.event.add`) takes
`{ticketId, eventKind, eventText, assetJSON?}` — comments today, transitions from the realm's own
handlers — writes one row with `actorResourceId` from `$meta.auth.actorId` (and `externalActorId`
when the caller names one), and pushes the event to the mirror when the ticket has one.
`ticket.event.find` returns the events for a ticket in ascending `createdAt`, keyset-paged so a long
thread does not have to be read whole. Verify: two comments and one transition come back in the
order they were written, the first comment carries the caller's `actorResourceId`, and the markdown
text is unchanged.

ticket.event.add/find over the event table: append-only, markdown stored as sent, assetJSON for a
blob or URL, keyset paging by ULID, actor resource converted from the caller. RBAC and the
test.event group wired. Verified: node index.test.ts 14/14, lint clean.

### T-862 — Prove a ticket round-trips with its tags, assignees and events

> _2026-12-03 · realm/blong-ticket · done · sha256:99f4e4894c1a_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

Run the realm's own groups and the linter. Verify: `node realm/blong-ticket/index.test.ts` and
`blong-dev lint --files realm/blong-ticket/meta/type/schema.ts` (and the other touched files) are
clean; the three groups above still pass.

Group 1 proof: the realm's own groups run together — ticket flow (add/find with tags), sprint flow,
event flow (order, markdown, actor, keyset), transition flow — 17/17 with lint clean.

### T-863 — Refuse a state change the workflow row does not allow

> _2026-12-03 · realm/blong-ticket · done · sha256:c6bc0a976f57_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

A library function in `orchestrator/ticket/` reads the `ticket.workflow` row and answers whether
`from → to` is allowed and which event kind it is. `ticket.ticket.edit`, `ticket.ticket.claim` and
`ticket.ticket.release` call it before writing; a refused transition throws
`ticketTransitionInvalid` with both states named. Verify: a test moves `todo → inProgress` and is
refused, then `todo → claimed → inProgress` and is accepted.

workflowAllows/workflowInitialState read the ticket.workflow row; edit refuses an unlisted move with
ticketTransitionInvalid (409) and add takes the row's initial state. Verified by test.transition:
todo→inProgress refused, todo→claimed→inProgress written; suite 17/17.

### T-864 — Lease the next claimable ticket with one conditional update

> _2026-12-03 · realm/blong-ticket · done · sha256:a81a6dcce35f_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`orchestrator/ticket/ticketNextClaim.ts` (`ticket.next.claim`) selects the oldest ticket whose state
is `todo` (or `claimed` with an expired lease), whose type/tag/assignee match the filter, and whose
assignee list is empty or names the caller's `assigneeKey`; `db/ticketNextClaim` applies it as one
conditional update (`... where ticketId = ? and stateId = ? and   leaseExpiresAt = ?`), so two
workers polling at once take one ticket between them. It writes `claimed`, `workerId`,
`leaseExpiresAt`, bumps `attemptCount` and appends a `claim` event. `ticket.ticket.claim` is the
same write for a named ticket, refusing a live lease. Verify: two concurrent claim calls return one
ticket and one empty answer, and a lease past its expiry is reclaimed.

ticket.next.claim (filter by type/tag/assignee, oldest first, one conditional update on
stateId+lease, claim event) and ticket.ticket.claim (named, refuses a live lease with
ticketNotClaimable). Dates normalised before comparison. Verified by test.claim: two concurrent
polls yield one ticket, an expired lease is reclaimed, 22/22 with lint clean.

### T-865 — Release a ticket with a comment from the session's summary

> _2026-12-03 · realm/blong-ticket · done · sha256:1b29d28b0618_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`orchestrator/ticket/ticketTicketRelease.ts` (`ticket.ticket.release`) takes
`{ticketId,   workerId, ticketStatus, summary?}`, refuses when the lease is not held by that worker,
writes the transition (`done`/`failed`/`todo`), appends a `comment` event when `summary` is present,
clears the lease, and pushes. `task.ticket.edit` remains the heartbeat and the `inProgress` write.
Verify: a release from the wrong worker throws `ticketNotClaimed`, a release with a summary leaves
one comment event, and the ticket is claimable again after a `todo` release.

ticket.ticket.release: refuses a worker that does not hold the lease, checks the workflow row for
the target state, clears the lease, appends release and (when given) comment events — the session
summary is a comment row. Verified: wrong worker refused, summary is exactly one comment, a todo
release is claimable again.

### T-869 — Prove two workers cannot take one ticket and a release frees it

> _2026-12-03 · realm/blong-ticket · done · sha256:97ec5977071b_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

Run the realm's claim groups and the linter. Verify: `node realm/blong-ticket/index.test.ts` passes
the claim, release and transition groups; `blong-dev lint` is clean for the touched files.

node realm/blong-agent/index.test.ts runs the seven groups green, the ticket realm's claim, release
and transition groups are green, and blong-dev lint is clean in blong-agent, blong-ticket,
blong-access and blong-lib.

### T-871 — Attach the github mirror adapter to the ticket realm

> _2026-12-03 · realm/blong-ticket · done · sha256:21aa023ec31c_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`adapter/github.ts` extends `adapter.github` with namespace `github` and `imports:   [/\.github$/]`;
the activation takes `url`/`auth`/`baseUrl` from configuration and is off without a token, so the
realm runs in dev with no credentials. `adapter/github/` holds the conversions (`send`/`receive`): a
ticket and its tags/assignees to an issue payload, and an issue to the fields the merge compares.
The mirror row names the instance; the adapter id in `ticket.mirror.mirrorId` is what a ticket
carries. Verify: with the adapter disabled, `ticket.sync.push` answers `syncState: 'failed'` naming
the missing token; with a mock group, the conversions round-trip a ticket.

adapter/github.ts extends adapter.github on namespace github; adapter/github/ holds
github.issue.send and github.issue.receive, and the suite points the driver at
BLONG_TICKET_GITHUB_URL with the mirror enabled by a dbTest seed. The conversion round trip is the
test.mirror group.

### T-872 — Create the mirrored issue when a ticket is added

> _2026-12-03 · realm/blong-ticket · done · sha256:56a202774338_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`orchestrator/sync/ticketSyncPush.ts` gains the create path: no `externalId` and a `mirrorId` set →
create the issue, store `externalId`, `externalUrl`, `externalJSON`, `externalUpdatedAt` and
`syncBaselineJSON`, and set `syncState: 'synced'`. A ticket with no mirror is `local` and never
pushed. `ticket.ticket.add` awaits this once, so creation-time mirroring is a fact the test can
assert, and a failure is recorded rather than thrown. Verify: an added ticket with the mock mirror
has an `externalId` when `add` returns, and one whose token is missing is stored with
`syncState: 'failed'` and its reason.

ticket.sync.push creates the issue through the conversions and the github driver, stores
externalId/url/state/updatedAt/externalJSON and the baseline, and records a failure with its reason
and one attempt instead of throwing; ticket.ticket.add awaits it and answers the pushed row. The
test entry starts an in-memory GitHub fake.

### T-873 — Push comment events and state changes to the mirrored issue

> _2026-12-03 · realm/blong-ticket · done · sha256:7524d540cc2f_

The push update path sends only fields that differ from the baseline, posts each unsynced comment
event once (marked with the mirror's comment id), keeps a `status:<state>` label on the issue, and
closes it on done/failed. Proven against the fake: one comment after two pushes, and a done ticket's
issue closed with its status label.

### T-874 — Pull the issue's changes and merge them against the baseline

> _2026-12-03 · realm/blong-ticket · done · sha256:023cf4835f5c_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`orchestrator/sync/ticketSyncPull.ts` lists issues updated since the oldest `syncedAt` for the
mirror's scope and, per ticket: updates the assignee rows and `externalState` (remote-owned), maps
closed→`done` and reopened→`todo` unless a lease is live, and three-way merges
title/description/tags against `syncBaselineJSON` — unchanged on one side takes the other, changed
on both keeps the remote value and appends a `conflict` event with the local one. `schedule.ts` runs
the pull every `intervalMs` through the schedule orchestrator, and `ticket.sync.pull` remains
callable for a test and a person. Verify: with the mock issue changed remotely the ticket follows;
with both sides changed the remote value lands and one `conflict` event holds the local one.

ticket.sync.pull merges title, description and tags three ways against the baseline (unchanged side
takes the other, both-changed keeps remote and writes a conflict event), makes assignees and the
external state the mirror's, maps closed to done and reopened to todo unless a lease is live, and
lists each enabled mirror's issues since the oldest syncedAt when no ticket is named.
orchestrator/schedule.ts runs it on intervalMs (0 off). The workflow seed now allows todo -> done
for a remote close.

### T-875 — Receive a GitHub issue event and pull that one ticket

> _2026-12-03 · realm/blong-ticket · done · sha256:9bd577dc661c_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`adapter/githubWebhook.ts` extends `adapter.webhook` on `/ticket/github`; the handler group verifies
`X-Hub-Signature-256` against the mirror's secret over the raw body, reads `repository.full_name`
and `issue.number` as the `externalId`, and calls `ticket.sync.pull` with that one ticket. `issues`
and `issue_comment` are the events the owner subscribes; a delivery whose `sender.login` is the
mirror's own account is acknowledged and pulls nothing. The owner creates the hook once the path is
reachable — the task leaves the secret and the path in configuration and records the URL the hook
must call. Verify: a signed delivery for a known issue pulls it, an unsigned or wrongly signed one
answers 401, and the mirror's own comment event is acknowledged without a pull.

adapter/githubWebhook.ts listens on /ticket/github; the hooks under githubWebhook/in verify
X-Hub-Signature-256 over the raw body (401 on a wrong or missing one), accept issues and
issue_comment, ignore the mirror's own sender, resolve the ticket from repository.full_name and
issue.number, and dispatch ticket.sync.pull. Proven over HTTP against the fake: a signed delivery
moves the ticket, a wrong signature is 401, an echo changes nothing.

### T-876 — Prove a title edited on both sides survives a sync with a conflict event

> _2026-12-03 · realm/blong-ticket · done · sha256:a0002ed444b6_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

Run the sync groups and the linter. Verify: `node realm/blong-ticket/index.test.ts` passes the push,
pull, webhook and conflict groups; `blong-dev lint` is clean for the touched files.

node realm/blong-ticket/index.test.ts runs 34 steps green across ticket, sprint, event, transition,
claim, mirror, push, pull and webhook; blong-dev lint is clean for the realm and for blong-gogo.

### T-884 — Generate the ticket browse and open pages from a model

> _2026-12-03 · realm/blong-ticket · done · sha256:55d4aabe10f2_

`meta/model/ticketTicketModel.ts` (from `kukum model add --subject=ticket --object=ticket`) declares
`details: [{object: 'tag'}, {object: 'assignee'}]` and a browse whose default view is
the **backlog** — every ticket whose `sprintId` is null, whatever its state — with state, type, tag,
assignee and sprint filters and an `updatedAt` descending sort. The sprint filter is what lists a
sprint's work, which is the list the board is drawn from. The open page shows the ticket, its tags
and its assignees. Add `browser/orchestrator/subject/init.ts` with namespace `ticket`; without it
browse answers "Method binding failed". Verify: the browser group opens the list, defaults to the
backlog (a ticket that names a sprint is absent until the sprint filter is used), and opens a row;
the Storybook story renders.

Model: backlog default and updatedAt sort resolved onto the browse widget's listParams (printed from
withDefaults), assignee detail plus its card, browser.sort declared; ticket.ticket.find learned
backlog: true (whereNull) with its validation, and the tap group proves the sprinted ticket is
absent from the backlog and present under its sprint filter (35/35). Storybook was not running, so
the portal story is unrendered; Playwright baselines are T-892.

### T-885 — Read a ticket's events on its open page

> _2026-12-03 · realm/blong-ticket · done · sha256:921394153528_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

A `component` widget on the open page (bound to `ticketId`) reads `ticket.event.find` and draws the
timeline: state changes and comments in order, with the author and the time. The comment composer is
a textarea that posts `ticket.event.add` — the same call the agent's summary uses. Verify: the
browser group posts a comment and finds it in the timeline after a reload.

ticket.event.timeline (browser/orchestrator/component/ticketEvent.ts) mounts TicketTimeline
(src/pages/ticketTimelinePage.tsx) on ticket.ticketId in a History card; it reads ticket.event.find,
sorts by time, draws kind/author/time/text and posts a comment through ticket.event.add then
re-reads. The resolved spec prints the widget and card, tsc/eslint/cspell are clean and the suite is
35/35; the two post-and-find round trips are covered by the event group. The rendered page has not
been seen: no Storybook or Playwright run in this session (T-892).

### T-886 — Draw a sprint's board in lanes of workflow states

> _2026-12-03 · realm/blong-ticket · done · sha256:e67f5ca73041_

A page beside the model pages draws **one sprint's board**. It reads `ticket.sprint.find` for the
selector (the active sprint first, so the board opens on the one being worked) and
`ticket.workflow.get` for the columns (name and order from the row), then `ticket.ticket.find`
filtered by the chosen `sprintId` and grouped by `stateId`. The grid is columns of states crossed
with **horizontal sections** the page chooses — ticket type by default, with assignee, tag and
external system as the other facets — so each section is its own lane of cards.

The backlog is not a lane of that grid: it is the separate list of tickets whose `sprintId` is null,
shown beside it, and putting a ticket on the board is the write that sets `sprintId` (taking it off
sets it back to null). Dragging a card between columns issues `ticket.ticket.edit` with the new
state, so the board can only do what the workflow allows; the two gestures are different writes and
must not be confused.

Verify: the Playwright spec draws four columns from the seeded row, one lane per type, shows a
claimed ticket in its lane, leaves a ticket with no sprint in the backlog rather than on the grid,
and a refused drop leaves the card where it was.

ticket.workflow.get (adapter+gateway+permission seed) answers states in sortOrder with transitions
and initialStateId; ticket.ticket.find returns tagName per row; src/pages/ticketBoard.ts holds the
crossing with 17 unit assertions (columns, lanes, stray states, facets, refusal),
src/pages/ticketBoardPage.tsx draws it with the two gestures and the backlog rail, ticket.board.page
is on the menu, and a test.board group proves the three reads (suite 38/38). The drawn board and its
two Playwright cases have not run: baselines are T-892.

### T-891 — Serve the sprints a board can be drawn from

> _2026-12-03 · realm/blong-ticket · done · sha256:94fb19b0acf1_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`adapter/db/ticketSprintFind.ts`, `ticketSprintAdd.ts` and `ticketSprintEdit.ts` answer
`ticket.sprint.find`, `ticket.sprint.add` and `ticket.sprint.edit` over the `ticket.sprint` table,
with gateway validation files for the two writes. A sprint carries `sprintId`, `sprintName`,
`sprintStatus` (`planned`/`active`/`closed`), `sprintStartAt`, `sprintEndAt` and `sprintSort`;
`ticket.sprint.find` answers the active sprint first, so a board opens on the one being worked.
Verify: a group adds a sprint, edits its status, and finds it ahead of a planned one.

ticket.sprint.add/edit/find over the table, gateway validations for all three (a lookup has no model
to generate one), active sprint first, RBAC seed updated, test.sprint group wired. Verified: sprint
flow group passes; node index.test.ts 6/10 with only the template ticket groups red until T-860.

### T-892 — Generate ticket Playwright baselines

> _2026-12-03 · realm/blong-ticket · done · sha256:7bc4cf027def_

Generate the Playwright baselines for realm/blong-ticket/test/ticket.play.ts by running the realm's
Playwright leg once against a live suite. The spec has never run: its screenshots are written on the
first run and compared on the next, so until that run happens the spec describes the flows without
being a regression test.

Baselines captured and verified in compare mode: 6 tests (seed, browse with a filtered+redacted
capture, create, edit, board lanes, refused drop) pass twice in a row, 9 PNGs in
test/ticket.play.ts-snapshots. Getting there fixed the Open page's save (the edit handler accepts
the form shape, F-903), the chips field for tags (tagText in get/add/edit + model), a one-page
editor with flat layouts and a create card without the state, a testHook block for integration runs,
the chips name for the field filler, the board's always-drawn columns and its sprint limit, and the
seed id (F-904). Tap suite 38/38, lint clean.

### T-894 — Get the token and repository for the real GitHub test

> _2026-12-03 · realm/blong-ticket · done · sha256:8e8db74c27e9_

The real mirror round trip needs the owner's token and repository: a token with Issues read/write,
the scratch repository to mirror to, and the login the token belongs to. The question was posted in
the plan's channel as prompt 332ed455-8d63-4021-848e-f7ce1af5b8e1 and is unanswered;
chat.prompt.find names it while it waits. Put the token in a file outside the tree (mode 600) and
read it into the environment of the one command that needs it, as BLONG_TICKET_GITHUB_TOKEN and
BLONG_TICKET_GITHUB_LOGIN; the webhook leg also needs BLONG_TICKET_WEBHOOK_SECRET and a public URL.
The suite's own backend (the one the Playwright webServer starts) serves the gateway, so the round
trip can run through blong-dev call --server local against it rather than a deployment (T-893).

The token is in .blong_devrc sealed (decrypt with BLONG_MASTER_KEY), the repository is the mirror
seed row scope feasibleone/blong, and the account is kalinkrustev. Proven by the round trip: issue
`#346` carries a comment and the status labels the realm wrote, authored by the token account (see
D-1083 and D-1084).

### T-895 — The pull does not ingest comments written on the mirror

> _2026-12-03 · realm/blong-ticket · done · sha256:10dec9d937d8_

Make the pull ingest comments written on the mirror. A comment added to the issue on GitHub does not
arrive as a `ticket.event` row: the pull merges title, body, labels, assignees and the external
state only, so the ticket's timeline misses half of a real conversation and the next push re-posts
nothing (the local side never learned the comment). Read the issue's comments as part of the same
fetch, match each by its external id against the events that already carry one, and insert the rest
with `eventKind: comment`, the author as `externalActorId`/`externalActorName`, `externalEventId`
set and `syncState: synced` so a later push does not echo it back. The webhook leg feeds the same
pull, so a comment delivery would then need the same path rather than a second implementation.

Implemented in ticketSyncPull: after the merge the pull reads the issue comments with
github.issue.commentFind and inserts the ones whose id the ticket does not already hold as
externalEventId, each written synced with the author login the mirror named (ticketEventSync gained
the two actor columns). A comment this realm pushed is skipped by its external id, a second pull
inserts nothing, and the answer carries the count. Covered by testPull — one case asserts the
comment arrives once, with the author and already synced — 41 assertions, and
docs/blong/docs/patterns/ticket.md no longer lists the gap.

### T-896 — The gateway routes the ticket realm's adapter methods without a capability

> _2026-12-03 · realm/blong-ticket · done · sha256:f73eaeeca0f3_

Check whether the public gateway should route the ticket realm's adapter methods. Calling
`ticket.mirror.find` on the gateway while testing the real round trip answered
`gateway.mleUndecoded` rather than a 401 or 403: the route exists and the MLE hook names it as a
route that does not require auth, which is how the gateway treats a method that carries no
capability. The mirror methods are the push's own lookups — `ticket.mirror.find`,
`ticket.mirror.get` and `ticket.mirror.merge` — and none of them is a page's call, so the answer is
probably that the gateway should not register them at all rather than that they should appear in
`meta/db/accessAuthorizationMerge.yaml`. Decide which, then either exclude the adapter destination
from the gateway's route set or give the three methods a capability, and cover the decision with a
call that expects a refusal.

Answered rather than fixed: the routes are protected. Probed against a dev gateway —
ticket.mirror.find, ticket.mirror.merge, ticket.ticket.find and ticket.event.find all answer 401
unauthenticated — and read the rule that decides: the authorization hook refuses any method whose id
is not among the caller credentials.actions, and ticket.mirror.\* appears in none of the three
ticket capability lists, so its id is in nobody actions and every authenticated caller gets
gateway.notAllowed. The mleUndecoded that started this todo is a body-parsing hook running before
authorization: a route with no auth config does not decode MLE, so an encrypting client is told
about its encoding instead of its capability. Recorded as F-911 — the error should name the missing
capability — and no realm change is needed.

### T-897 — Add a sender-independent echo test on the issue's updated_at

> _2026-12-03 · realm/blong-ticket · done · sha256:c567f7d34ba0_

Add a sender-independent echo test to the webhook's message hook. Today a delivery is dropped only
when its sender login equals `selfLogin`, which cannot tell a push from a hand edit made with the
same token: with one identity the guard has to ignore both. The push already records the issue's
`updated_at` as the ticket's `externalUpdatedAt`, so a delivery whose `issue.updated_at` equals that
value is the echo of the realm's own write whatever the sender says — a second reason to drop it,
and the one that keeps working when the token is shared with people. Read the ticket's
`externalUpdatedAt` alongside the id the message hook already resolves and decline on either match;
cover it with two deliveries that differ only in `updated_at`.

Implemented in githubWebhookInMessage: the payload issue.updated_at is compared to the
externalUpdatedAt the push stored (seconds, both forms normalised), so a delivery reporting the
revision this realm wrote is dropped whatever account sent it. selfLogin survives only as a fallback
for a delivery with no usable revision and is off when empty, which is what lets the token account
also be a person editing on GitHub. Covered by the tap suite: the echo case (same account, same
revision) changes nothing and a later revision from the same account pulls (39/39).

### T-902 — The update push stores the local clock as the mirror revision

> _2026-12-04 · realm/blong-ticket · done · sha256:af1c35b87f61_

The echo guard in `adapter/githubWebhook/githubWebhookInMessage.ts` recognises this realm's own
delivery by comparing the `issue.updated_at` GitHub reports with the `externalUpdatedAt` the push
stored. The create path stores GitHub's own revision, because `githubIssueAdd` answers the issue.
The update path does not: it calls `githubIssueEdit` and then hands `pushedAnswer` an invented
`updated_at` of the local clock, so an echoed edit is recognised only if GitHub's clock agrees to
the second — and it cannot agree when the same push also posted a comment, because the comment moves
the issue's revision again.

A miss costs one extra pull, not a loop: the pull writes through `db/ticketTicketChange`, which is
persistence, so it cannot push, and it stores the revision the mirror reported, which repairs the
guard for the next delivery. Verified by reading the pushed and pulled paths and by
`theMirrorsOwnEchoChangesNothing`, which delivers whatever revision the push stored — so it pins the
mechanism, not the fidelity of that value.

What would make it exact: keep the answer of `githubIssueEdit` (GitHub's issue, with its own
`updated_at`) and pass that to `pushedAnswer`, falling back to the stored value when nothing was
edited; and after posting comments, re-read the issue once, since each comment moves its revision.
An update-echo test belongs beside the create one.

The update push stores githubIssueEdit's answer, re-reads the issue after posting a comment, and
leaves the stored revision alone when nothing was edited; anUpdateEchoChangesNothing pins it
(D-1100).

### T-903 — Purge the 406 dev-DB tickets the old fake left with a dead github.com link

> _2026-12-05 · realm/blong-ticket · done · sha256:655c9135a6da_

The dev database `blong-ticket-kalin` still holds 406 tickets whose `externalUrl` is
`https://github.com/feasibleone/blong/issues/<six digits>`, written by the fake before it learned to
name itself (`@@D-1105`). The issues they name never existed, so the portal shows a dead mirror link
on each of them. They are residue of the runs that mirrored into the fake, not data anybody wants.

The purge is a raw SQL delete, not `ticket.ticket.remove`: that orchestrator deletes the issue on
the mirror first, which would call GitHub for a number it never issued. Delete the rows from
`ticket_ticket` where the URL starts with `https://github.com/` and the external id is 100000 or
more — the fake's range starts there, while the 77 rows naming a real issue are below it — and
delete their rows from `ticket_tag`, `ticket_assignee` and `ticket_event` by `ticketId` first, in
one transaction. Confirm the count in a transaction before committing; the user was asked and was
not available, so this is theirs to authorise.

Purged with raw SQL after a blong-dev db backup: 406 tickets, 239 tags, 68 assignees and 656 events
deleted in one transaction; the 77 rows naming a real issue were left, and no orphaned child rows
remain.

### T-904 — Map every ticket state to its GitHub status in one realm-root table

> _2026-12-05 · realm/blong-ticket · done · sha256:b7d8081c8b66_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

Add `realm/blong-ticket/stateStatus.ts` beside `mirrorTag.ts`: `statusNameOf(stateId)`,
`stateIdOf(status)` (accepting the `status.name` string or the whole status object) and the constant
pairs of the table above, with `Duplicate` mapped to `failed` and an unknown name mapped to
`undefined` rather than a guess. A golden test in the realm's test layer asserts every pair and that
the inverse of every forward mapping is itself, which is the property a push/pull round trip depends
on.

- verify: `node --run typecheck`, and a new `test.status` group asserting the table both ways.

stateStatus.ts holds the six pairs plus Duplicate→failed, with statusNameOf/stateIdOf/issueStateOf;
test.status asserts both directions and the round trip. Tap 61/61, typecheck clean.

### T-905 — Rewrite the plan workflow without `claimed` and with `backlog` as its initial state

> _2026-12-05 · realm/blong-ticket · done · sha256:8f26812bf065_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`meta/db/ticketWorkflowMerge.yaml`: `workflowVersion: 4`, `initialStateId: backlog`, states
`backlog`(10, open), `todo`(20, open), `inProgress`(30, active), `review`(40, active), `done`(50,
closed), `failed`(60, closed); transitions forward from each state plus back to `todo`,
`done`↔`todo`, `failed`→`todo`, and the mirrored-close shortcut from every open state to
`done`/`failed` that the file already carries. Delete the `claimed` rows and rewrite the file's
comment to say what each state now means and why `claimed` left.

- verify: `blong ./index.ts upgrade` then `blong-dev call ticket.workflow.get` answers six states
  and no transition naming `claimed`.

The plan workflow is version 4: backlog/todo/inProgress/review/done/failed, initialStateId backlog,
every open state can close, both closed states reopen to todo; no claimed rows. testTransition and
testTicket updated to the new path.

### T-906 — Take `claimed` out of the model's state options and out of the seed rows that name it

> _2026-12-05 · realm/blong-ticket · done · sha256:e5804279d556_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`meta/model/ticketTicketModel.ts` loses the option and gains `Backlog` and, for the closing reason,
keeps `Failed` with the label GitHub shows for it. Any fixture row that starts a ticket at `claimed`
starts at `inProgress` instead. The state select is what a person sees, so it must not offer a state
the workflow no longer has.

- verify: the Open page's state select offers the six states; `blong-dev lint --files` clean.

The model's state select offers the six workflow states with Not Planned as failed's label; fixtures
that need to be claimable are created at stateId todo.

### T-907 — Make the claim a lease that leaves `stateId` alone

> _2026-12-05 · realm/blong-ticket · done · sha256:1baeb4c72072_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`adapter/db/ticketTicketClaim.ts` and `ticketNextClaim.ts` stop writing `stateId: 'claimed'` and
stop passing a `toStateId` to the event; the pool's predicate becomes "state is `todo` or the lease
has expired" (the `claimed` half of the `orWhere` reads the lease, not the state).
`ticketTicketSettle.ts` keeps its `todo|done|failed` targets, and a release whose target equals the
current state writes the lease change without a transition check, because nothing moved.
`workflowTransition.ts` is then only consulted for a real move.

- verify: the `test.claim` and `test.transition` groups assert the lease changes and the state does
  not.

claim and next.claim write workerId/leaseExpiresAt/claimedAt only, event with no toStateId; the pool
takes todo or an expired lease; release skips the transition check when the target is the current
state.

### T-909 — Push the mapped status and stop writing `status:` labels

> _2026-12-05 · realm/blong-ticket · done · sha256:6e6d45e72a6f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`orchestrator/sync/ticketSyncPush.ts`: `desired.status = statusNameOf(stateId)`; on create send it
with the issue, on update send it when the baseline's status differs; `mirrorTag.ts`'s
`mirrorLabels` drops the `status:` label it builds and `mirrorTags` keeps ignoring any it still
finds on an old issue. `ticketSyncRecord`'s baseline JSON gains `status` so the comparison is the
same three-way one the other fields use (`@@D-1070`).

- verify: `test.push` asserts an issue created at `todo` carries `status: 'Todo'` and no `status:`
  label, and that moving to `done` sends `status: 'Done'`.

The push sends statusNameOf(stateId) as the issue status and mirrorLabels no longer writes status:
labels; the baseline carries the status so only a moved state travels.

### T-910 — Pull `status.name` into `stateId`, and a `status:` label only as a fallback

> _2026-12-05 · realm/blong-ticket · done · sha256:113f0da4c11b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`adapter/github/githubIssueReceive.ts` maps the issue's status to a state id and
`orchestrator/sync/ticketSyncPull.ts` writes it through the merge, with the state treated as the
mirror's field when the mirror moved it and the local value kept otherwise (`@@D-1070`); the status
label is read only when the issue has no status object. `externalState` continues to store the issue
state, so a `closed` issue with an unreadable status closes the ticket as `done`, which is what
GitHub's own closing reason means.

- verify: `test.pull` asserts a status written on the fake becomes `stateId`, that a `null` status
  with a `status:` label still works, and that the local state survives when only the title moved.

githubIssueReceive carries status.name; the pull maps it to stateId, falls back to a status: label
then to externalState, keeps the local state on a title-only change, and passes fromMirror so the
workflow does not refuse a move GitHub made.

### T-911 — Make the lane field a named extractor with the plan host as the default

> _2026-12-05 · realm/blong-ticket · done · sha256:0796d28b92fc_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`src/pages/ticketBoard.ts`: replace the `BoardFacet` union with `BoardLane` and `BOARD_LANES`
(`planHost`, `type`, `assignee`, `tag`, `mirror`), move `facetValuesOf` onto it, and have `planHost`
parse `plan-host:<host>` out of `tagName` and return the host alone — a ticket with no such tag
falls in the None lane. `boardSectionsOf(tickets, lane, shown?)` filters to the values a reader
ticked, and keeps the None lane last.

- verify: the board's pure test asserts the plan-host extraction, the filter, and that a ticket with
  two hosts appears in both lanes.

BOARD_LANES names planHost/type/assignee/tag/mirror; laneValuesOf reads plan-host: off the tags;
boardSectionsOf takes a shown set; boardQuery/laneOf/shownOf round trip the choice. 30 board
subtests.

### T-912 — Pick the lane field and its values from the board's toolbar

> _2026-12-05 · realm/blong-ticket · done · sha256:d5b258071bf8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`src/pages/ticketBoardPage.tsx`: two controls — a single select for the lane field, defaulting to
the plan host, and a multiselect (PrimeReact's, the component the `multiSelect` widget wraps)
listing the values present in the sprint plus the None lane. Both write to the query string
(`?lane=planHost&show=ms-02,blong-01`) through the portal's router, so a reload or a shared link
reopens the same board. `ticketBoard.css` lays the two controls beside the sprint select.

- verify: the Playwright board spec picks the lane field, ticks one value, reloads, and the lanes
  are the ones it ticked.

The board toolbar has a Lanes select (default Plan host) and a native multiple select of the values
present; both write ?lane=&show= through replaceState. The portal switches pages in state, not in
the address, so the spec proves the choice by remounting, and two board captures are in the
baselines.

### T-919 — List a ticket's agent sessions on its page

> _2026-12-05 · realm/blong-ticket · done · sha256:7a7ba8d9e17c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`src/pages/ticketSessionsPage.tsx` is a `component` widget bound to `ticket.ticketId`: it reads
`agent.session.find {filterBy: {ticketId}, paging}` and draws one row per session — its status,
account, model and last activity — with the row opening `component/agent.session.open {sessionId}`.
The Open page's card list gains it below History, and the widget draws nothing for a ticket no
session ever ran on.

- verify: the ticket Playwright spec opens a ticket with a seeded session and lands on the session
  page.

ticket.session.list is registered beside the timeline and mounted on the Open page through a
params-resolved ticketId (the sessionId field is a mount point, not a column); it reads
agent.session.find by ticketId and draws nothing when the call fails, so a deployment with no agent
realm is unaffected. Opening the transcript is deferred to T-928 — the widget contract has no
navigation.

### T-920 — Prove the state, claim and mirror status round trip in the ticket suite

> _2026-12-05 · realm/blong-ticket · done · sha256:85f8305a7eb4_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

Update `testTransition`, `testClaim`, `testPush`, `testPull` and `testBoard` to the new vocabulary,
and add the assertions the groups above name. The suite is the only place the three-way merge, the
lease and the status mapping are exercised together.

- verify: `node index.test.ts` in `realm/blong-ticket` is green, and `blong-dev test` on the package
  reports the same count.

testTransition/testClaim/testPush/testPull/testBoard assert the status-mapped vocabulary; the ticket
suite is 63/63 and blong-dev test 93/93.

### T-923 — Draw the board's lane picker and a ticket's sessions in Playwright

> _2026-12-05 · realm/blong-ticket · done · sha256:02f135ef563b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

Two specs and their baselines: the board with a chosen lane field and one ticked value, and a ticket
whose page lists its session. The board seed has to place two hosts on two tickets, or the lane
picker has nothing to pick.

- verify: `blong-dev playwright` in `realm/blong-ticket` is green.

The board lane picker is captured in ticketBoard.play.ts and the sessions card in
realm/blong-agent/test/ticketSessions.play.ts (D-1117); ticket Playwright 8/8, agent Playwright 5/5.

### T-928 — A component widget cannot open another component page

> _2026-12-05 · realm/blong-ticket · done · sha256:81aa4d5bef16_

A ticket's Open page now lists the agent sessions it ran in, and a reader who wants the transcript
has no way to open it from there. `IWidgetProps` carries a value, a change handler and a fill
callback and nothing that switches the app's page: the portal keeps the current page in state, and a
component widget is mounted inside a form, so it cannot ask for another page.

The missing piece is a navigation callback on the widget contract — something like
`onNavigate(component, params)` that the Editor supplies and passes down, the way `onFill` already
works — and the model's `ticket.session.list` widget calling it with `agent.session.open`. Until
then the Sessions page the agent realm publishes is where a transcript is read, which is why the
card lists and does not link.

A widget can open a page: `useOpenPage` resolves `component/<page>` and opens a tab, so the ticket's
sessions card opens `agent.session.open` and a session's status bar opens its ticket (D-1119).

### T-978 — Add the audit columns to the ticket lookup tables the seeds write

> _2026-12-10 · realm/blong-ticket · done · sha256:325b7ab07017_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`ticket_type`, `ticket_workflow`, `ticket_mirror`, `ticket_sprint` in
`realm/blong-ticket/meta/type/schema.ts` take `...type.audit('<object>')`: `type` has no timestamp
today, `workflow`, `mirror` and `sprint` already have both. The bare `createdAt` / `updatedAt` stay
(they are `NotNull` and the handler writes them), the helper mirrors the same values into them
during the transition, and they are dropped later. Route
`ticketTypeMerge`/`ticketWorkflowMerge`/`ticketSprintMerge` through the generic merge so the adapter
stamps the new columns.

- verify: `cd realm/blong-ticket && node --run ci-test`

Ticket lookup and ticket tables declare type.audit; lookup merges delegate to the generic merge so
created/updated pairs are stamped.

### T-981 — Stamp the custom db handlers that write their own rows

> _2026-12-10 · realm/blong-ticket · done · sha256:c02cfca80b4c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

The ticket db handlers (`ticketTicketAdd`, `ticketTicketEdit`, `ticketEventAdd`, …) and the sport
profile handlers (`adapter/db/profile.ts` add/edit, `sportRegisterMerge`) call
`this.config.context.auditStamp(table, mode, $meta, qb.fn.now())` — the function `ready()` binds on
the context — rather than copying the four values by hand; where they write a resource-backed row
they also stamp `core_resource` in the same transaction. No handler reads the clock in Node.

- verify: `cd realm/blong-ticket && node --run ci-test`

Ticket and sport custom db handlers use the shared auditStamp helper and no longer supply audit
timestamps by hand.

### T-1032 — Renumber the ticket tables into the bands

> _2026-12-12 · realm/blong-ticket · done · sha256:59b5c2254478_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

`meta/db/db.ts`: `type` 350, `workflow` 350, `mirror` 350 and `sprint` 350 (no foreign key);
`ticket` 370 (five); `tag` 371, `assignee` 371 and `event` 371 — `tag` carries one foreign key and
would be 360, but it points at `ticket` (370), so the dependency overrides the band. Replace the
"above every framework table" header with the band rule.

- verify: `grep -nE "': [0-9]+|order: [0-9]+" realm/blong-ticket/meta/db/db.ts` shows only 350, 370
  and 371; `blong-dev lint --files meta/db/db.ts` from realm/blong-ticket

ticket lookups 350, ticket 370, tag/assignee/event 371 above the target.

### T-1480 — Use injected lib helpers for ticket and feedback IDs and dates

> _2026-12-20 · realm/blong-ticket · done · sha256:6aa75438b7d5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

Replace `@feasibleone/blong-lib` imports in the ticket db and sync handlers with `lib.ulid`,
`lib.crockfordDecode`, `lib.crockfordEncode`, and `lib.sqlDateTime`; make `actorBuf.ts` and
`realm/blong-feedback/adapter/db/core.ts` library factories take `{lib}` rather than importing
helpers. Remove the `@feasibleone/blong-lib` runtime dependency from both packages when no source
file still imports it. Keep the binary-id behavior and tests unchanged.

- verify: `cd realm/blong-ticket && blong-dev test && blong-dev lint`;
  `cd realm/blong-feedback && blong-dev test && blong-dev lint`

Ticket db/sync handlers use lib.ulid/sqlDateTime/crockford helpers; actorBuf and feedback core take
{lib}; removed blong-lib runtime deps; ticket 100 tests and feedback 16 tests pass.

### T-1151 — Add report and dropdown actions to the ticket capability seed

> _2026-12-14 · realm/blong-ticket · done · sha256:31a3bbf6b44f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

Add `ticket.ticket.report` beside `ticketTicketFind` and add `ticket.dropdown.list` to the ticket
read/write capabilities in `realm/blong-ticket/meta/db/accessAuthorizationMerge.yaml`.

- verify: `node core/blong-kukum/bin/kukum.ts gateway check --target=realm/blong-ticket`

Added ticket.ticket.report beside ticketTicketFind and ticket.dropdown.list to the ticket
capabilities.

### T-1514 — Type ticket gateway validations from the ticket tables

> _2026-12-21 · realm/blong-ticket · done · sha256:e45d7158aba1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Replace the `type.Unknown()` results and payloads in `realm/blong-ticket/gateway/ticket/*.ts` (23
sites across 17 files). Read rows from the collected `schema.ticket.*` tables for ticket, tag,
assignee, sprint, event and type rows, use shared CRUD/list param helpers for `find`, `sprint.find`
and workflow inputs, and declare real shapes for `workflow.states`/ `transitions` and
`tagText`/derived fields. Add route tests (tap and/or Playwright) that assert response serialization
and invalid-param refusals for `ticket.ticket.add`, `edit`, `get`, `find` and `workflow.get`.

- verify: `node --run ci-test` and `node --run ci-playwright` in `realm/blong-ticket`

All 17 ticket gateway files now use concrete table-derived schemas and shared CRUD helpers; 23
ticket gateway tap tests, package lint and typecheck pass (Playwright suite not run here).
