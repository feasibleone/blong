# Ticket

How a unit of work is stored, claimed, moved, mirrored to an issue and drawn on a board. The
`ticket` realm is one process's worth of workflow engine: a ticket is a row with a history, a place
in a workflow, an optional sprint and an optional mirror of an issue somewhere else.

## The boundary

The realm owns **the ticket and everything that hangs off it** — its tags, assignees, events, its
sprint, its mirror and the workflow rows its states come from. It owns no agent, no chat channel and
no repository access: an agent claims a ticket through `ticket.next.claim` and reports through
`ticket.event.add`, and the thing that does the work lives in `realm/blong-agent` beside it.

Two realms therefore deploy together, and the dependency points one way: `blong-agent` reads and
writes tickets; the ticket realm never imports the agent.

```text
ticket.ticket.add ──▶ a row, its initial state, its first event
       │
       ├── ticket.next.claim ──▶ the agent realm's worker takes a lease
       ├── ticket.event.add ────▶ comments, state changes, the summary
       ├── ticket.sync.push ────▶ the mirror's issue
       └── ticket.sync.pull ◀─── the webhook, and the schedule
```

## The tables

Eight tables, in creation order: four lookups, the ticket, then the rows that point at it.

| Table             | Holds                                                          |
| ----------------- | -------------------------------------------------------------- |
| `ticket.type`     | the kinds of work: `issue`, `task`, `plan`                     |
| `ticket.workflow` | a workflow definition as data: states, their order, the moves  |
| `ticket.mirror`   | one external system a ticket may be mirrored to, and its scope |
| `ticket.sprint`   | a sprint, its status and where it sorts                        |
| `ticket.ticket`   | the ticket itself: title, description, state, sprint, mirror   |
| `ticket.tag`      | one row per tag of a ticket                                    |
| `ticket.assignee` | who holds a ticket: a person, an agent, or somebody outside    |
| `ticket.event`    | the history: comments, state changes, sync results, conflicts  |

`ticketId`, `tagId`, `ticketAssigneeId` and `eventId` are ULIDs minted before the write, so a
ticket's identity exists before its row does — which is what lets a workspace path, an event and a
mirror push name the same ticket without a round trip.

## The vocabulary

File, export and wire name are the same: a handler in `adapter/db/ticketTicketFind.ts` that exports
`ticketTicketFind` is called as `ticket.ticket.find`.

| Method                  | What it does                                                       |
| ----------------------- | ------------------------------------------------------------------ |
| `ticket.ticket.add`     | creates a ticket, its initial state, its event and the mirror push |
| `ticket.ticket.get`     | one ticket with its tags and assignees                             |
| `ticket.ticket.find`    | a page of tickets, with `filterBy`, `backlog` and the tags per row |
| `ticket.ticket.edit`    | a patch: title, description, state, sprint, mirror                 |
| `ticket.ticket.claim`   | takes the lease for one named ticket                               |
| `ticket.ticket.release` | gives the lease back, with the run's summary as a comment          |
| `ticket.next.claim`     | the pool: the oldest free ticket a worker may take                 |
| `ticket.event.add`      | one row of history — the same call for a person and for an agent   |
| `ticket.event.find`     | a ticket's history, paged by `after` rather than by an offset      |
| `ticket.sprint.add`     | a sprint                                                           |
| `ticket.sprint.edit`    | a sprint's status and order                                        |
| `ticket.sprint.find`    | the sprints, the active one first                                  |
| `ticket.workflow.get`   | a workflow's states in `sortOrder`, its moves, its initial state   |
| `ticket.sync.push`      | writes the ticket to its mirror: the changed fields, plus comments |
| `ticket.sync.pull`      | reads the mirror since the last pass and merges it into the ticket |

A ticket's **state is a value from its workflow's `states`**, and every write that changes it asks
`workflowTransition` first: a move the definition does not hold is refused by the realm, not by the
database.

## The workflow is a row

The states a ticket may be in are not an enum in the code. They are a JSON document in
`ticket.workflow.workflowJSON`:

```yaml
workflowId: plan
workflowName: Plan
workflowVersion: 4
workflowJSON:
    initialStateId: backlog
    states:
        - {stateId: backlog, stateName: Backlog, sortOrder: 10, stateKind: open}
        - {stateId: todo, stateName: To Do, sortOrder: 20, stateKind: open}
        - {stateId: inProgress, stateName: In Progress, sortOrder: 30, stateKind: active}
        - {stateId: review, stateName: Review, sortOrder: 40, stateKind: active}
        - {stateId: done, stateName: Done, sortOrder: 50, stateKind: closed}
        - {stateId: failed, stateName: Failed, sortOrder: 60, stateKind: closed}
    transitions:
        - {fromStateId: backlog, toStateId: todo}
        - {fromStateId: todo, toStateId: inProgress}
        - {fromStateId: inProgress, toStateId: done}
```

A deployment that renames a column, adds a wait state or forbids a move changes a row. The board
draws whatever `states` says, in `sortOrder`, and refuses a drop `transitions` does not hold — so a
new workflow needs no release, and a definition a reader can see is one they can argue about.

There is **no `claimed` state**. Claiming is a lease a host holds on a ticket, not something the
ticket _is_: `workerId`, `claimedAt` and `leaseExpiresAt` already say who holds it and until when,
and a board column for it would answer the question the assignee lane already answers (`@@D-1107`).

`stateKind` is what the mirror reads, not what the board draws: `open` is a state GitHub calls
backlog or planned, `active` a state it calls started, `closed` a completed or not-planned one. A
state whose kind has no mapping is refused rather than guessed.

`ticketWorkflowMerge` upserts the definitions by id, which is how the seed and a future editor both
write them. `frameworkVersion` is the seed's, and a re-seed bumps it rather than rewriting rows in
place.

## What a state means on the mirror

A ticket's state and GitHub's **issue status** are the same fact, written in one table
(`realm/blong-ticket/stateStatus.ts`):

| `stateId`    | GitHub status | category      | issue state | when                            |
| ------------ | ------------- | ------------- | ----------- | ------------------------------- |
| `backlog`    | Backlog       | `backlog`     | open        | the initial state               |
| `todo`       | Todo          | `planned`     | open        | planned, ready to be claimed    |
| `inProgress` | In progress   | `started`     | open        | a session is running            |
| `review`     | In review     | `started`     | open        | finished, a person decides      |
| `done`       | Done          | `completed`   | closed      | the change landed               |
| `failed`     | Not planned   | `not_planned` | closed      | the work will not happen        |
| —            | Duplicate     | `duplicate`   | closed      | read as `failed`; never written |

`externalState` keeps the open/closed truth the table already held and stays the authority on the
issue state: a push sends `state` only when the mapped category disagrees with it, and a pull stores
what the issue says rather than deriving it from the status name.

The push sends `status.name` (GitHub's REST parameter takes the name, case-insensitively — the
GraphQL mutation takes an id, so one driver, one PATCH), and the pull reads `status.name` back into
`stateId`. The `status:` **labels** an older deployment wrote are read only as a fallback for a
repository without statuses; the push never writes one again (`@@D-1106` `@@D-1109`). A move the
workflow would refuse a person is allowed when it comes from the mirror: the mirror is not making a
choice, it is reporting one (`@@D-1115`).

## Claiming is a lease

`ticket.ticket.claim` takes a **lease** on one ticket: it writes `workerId`, `claimedAt` and
`leaseExpiresAt` and leaves `stateId` alone. The pool is `ticket.next.claim` — the oldest ticket
planned for work with no lease — and `ticket.next.peek` is the same query with no write, which is
what lets a worker that may not start name the ticket it would have taken (`@@D-1116`).

A claim is refused when the ticket has no claimable state or when a live lease exists; a release
gives the lease back and may leave the run's summary as a comment. Two hosts therefore cannot take
one ticket. A lease that has run out is not offered to the next poll: `ticket.ticket.expire` moves
the ticket to `review`, tags it `expired`, and clears the worker and lease, so a person can inspect
what a dead or stopped worker left. Starting work again clears `error` and `expired` with the
`queued` mark.

A minute is shorter than a session, so the hold is **renewed while the work runs**: every
`heartbeatMs` (20s by default) the run touches the session's `lastActivityAt` — which is what "busy"
reads, so one long tool call does not let the host look idle — and extends the lease with
`ticket.ticket.renew`, which only the holding worker may call. A **parked** session (a question
waiting for a person) is not busy by design, so the worker tick renews this host's suspended
sessions' leases before it claims; the work waits for the answer without a second host starting the
same ticket (`@@D-1121`).

## The assignment path

Adding `plan-host:<host>` — in the portal's chips field, or as a label on GitHub that the pull
carries in as a tag — is how a ticket is assigned to a machine.

```text
person: the plan-host: tag
   │
   ▼
the host's worker tick ── busy? ──► tag `queued`, start nothing
   │                  └── in a peak window? ──► tag `queued`, start nothing
   ▼ free and off-peak
remove `queued`, claim the lease, start a session with the deployment's prompt
   │
   ▼
the model runs `blong-dev plan claim <ticket>` — state `inProgress`, `plan-host:<host>`,
assignee = the account's `githubLogin`
   │
   ▼
`blong-dev plan release` — state `review`, and the session asks what happens next
```

The queue is a **tag**, not a column: a pass that may not start marks the ticket `queued`, and the
claim clears the mark on the ticket it takes (`@@D-1111`). "Busy" is a live session of this host
(`running` or `awaiting`, fresher than `busyTtlMs`), and a peak window is the account's own
(`peakHours`, read in its timezone) — both are refusals, not failures, so the work waits for this
host (`@@D-1110`). The prompt a session starts with is deployment text (`ticket.prompt`, with
`{ticketId}`, `{ticketTitle}` and `{ticketUrl}` filled in), because the sentences that name
`blong-dev plan claim` belong to the harness, not to the realm (`@@D-1112`).

The worker claim also writes the account's `githubLogin` as the ticket's external assignee, so a
mirrored issue shows the worker working it; the release removes that same login, so the issue is
unassigned when the work is finished (`@@D-1356`).

## Actors: a resource here, a name there

The columns that name a person are `core.resource` ids — `authorResourceId`, `assigneeResourceId`,
`actorResourceId` — so a local actor is a node in the resource graph and the access realm can decide
what they may do.

What another system says about the same actor is a **separate, prefixed column**:
`externalAuthorId`, `externalAssigneeId`, `externalActorId`, and their `…Name` beside them. The
mirror writes only the external ones. One column per owner, never a login in a resource column — a
row that mixed the two could not say which system's rename was the newer.

## Mirroring: three columns of truth

A ticket is mirrored when `mirrorId` names a row of `ticket.mirror`. The mirror row carries the
scope (`owner/repo`), the external number's prefix and whether it is enabled. The push writes
`externalId` and `externalUpdatedAt` back onto the ticket, and the pull compares three versions:

| Version | Where it lives                                               |
| ------- | ------------------------------------------------------------ |
| base    | `syncBaselineJSON` on the ticket — what the last pass agreed |
| local   | the ticket's own columns, as they are now                    |
| remote  | the issue as the driver read it                              |

Two configuration values decide whether that happens at all, and a deployment states both:

```yaml
ticket:
    mirror:
        enabled: true # a deployment's row is provisioned with the mirror; this writes its flag
        default: github # the mirror a ticket names when its caller names none
```

A mirror row is deployment data, not a seed: its scope names a repository a deployment chooses for
itself, so the fixture that names the test repository lives in `meta/dbTest/` and a release database
starts without one. `default` is what makes the portal work: its New form has no mirror field, so a
ticket a person creates would otherwise stay local. An `add` pushes as it creates — the answer
carries the issue's number — and an `edit` pushes what it changed, so a page that saves a ticket
without knowing the mirror exists cannot leave the mirror behind.

Every issue a push creates carries the mirror's **sync tag** — `blong:sync` unless the row's
`mirrorConfigJSON` names another:

```json
{"syncTag": "acme:tracked"}
```

The tag is the marker that says the issue belongs to this realm. An issue that carries it and that
no ticket names is **imported**: the full pull, and a delivery for it, create the ticket with the
issue's title, body, labels and assignees. An issue without it is somebody else's and is left alone.
A delete travels both ways: an issue deleted on the mirror deletes its ticket, and a ticket deleted
here deletes its issue — a local-only delete would leave an issue still carrying the marker, which
the next pull would import as a new ticket. The mirror hears first; a failed deletion keeps the
ticket so it can be retried. GitHub's REST API has **no** endpoint that deletes an issue (a
`DELETE /repos/{owner}/{repo}/issues/{number}` answers 404 for every issue, which is why the first
attempt always failed), so the adapter uses the GraphQL `deleteIssue` mutation with the issue's node
id, read by number first when the ticket does not already hold one.

A field only one side changed takes that side's value. A field **both** sides changed and changed to
different values is a **conflict**: the pull writes an `event` row with `eventKind: 'conflict'` and
keeps the local value, so a person decides rather than a rule they cannot see. Assignees and state
are remote-owned — the issue tracker is the authority on whether work happened — and the pull takes
those without asking. The state is remote-owned as the issue's **status**: the pull maps
`status.name` through the table above into `stateId`, and the push sends the mapped name. The
assignees the mirror owns are the ones it named; a row a person added on the Open page (a name and a
kind, no external identity) is a local assignment and survives a pull.

`syncAttempts` and `lastError` on the ticket are the push's memory: a delivery that failed is
retried on the next pass, and the failure is a column a reader can see rather than a line in a log.

## The webhook

`/ticket/github` is the receiving half, declared by `adapter/githubWebhook.ts`.

```ts
export default adapter<IComponentK8sContribution>(() => ({
    extends: 'adapter.webhook',
    activation: {
        default: {
            type: 'githubWebhook',
            listen: true,
            path: '/ticket/github',
            hook: 'githubWebhook.in',
            namespace: 'githubWebhook',
            mode: 'server',
            // 8097, because the agent deployment serves the chat realm's viber hook on 8096 in the
            // same process and two listeners on one port is a process that does not start.
            server: {port: 8097},
            destination: 'ticket.sync.receive',
            secret: '',
            selfLogin: '',
            k8sPorts: {ticketGithub: {port: 8097}},
            k8sIngresses: {ticketGithub: {path: '/ticket/github', servicePort: 8097}},
        },
    },
}));
```

- `secret` is the HMAC key: the signature is checked over the **raw body** before anything is read,
  and a mismatch answers 401 without touching a ticket.
- `selfLogin` is the login the token belongs to. A delivery caused by the mirror's own push is
  ignored, which is what stops a push from starting a pull that pushes again.
- `mode: 'server'` acknowledges as soon as the payload is understood, because GitHub wants an answer
  inside ten seconds and the work may read an issue over the network. A test configures `reply` to
  observe the chain's answer instead.
- The destination is `ticket.sync.receive`, which decides what a delivery means: an issue a ticket
  names is pulled, an issue that carries the sync tag and no ticket names is imported, and a delete
  removes the ticket.
- The five subscription events are `issues` and `issue_comment`; anything else is acknowledged and
  dropped.
- `k8sPorts` and `k8sIngresses` are both halves of a webhook and neither exists without the other:
  the port the process opens, and the path that reaches it from outside.

A delivery is the fast path. `orchestrator/schedule.ts` is the slow one: a pass every `intervalMs`
that pulls each enabled mirror since its oldest `syncedAt` — and imports every unseen issue that
carries the sync tag — because a webhook the cluster never delivered must not leave a ticket stale
(or missing) forever.

## The real round trip

The fake proves the protocol; only the real repository proves the wiring. The run is one server and
a handful of calls, and each part of it has a reason.

A stand-in also has to name itself. The fake learns the port the kernel gives it and writes that
host into every issue address it answers with, so a ticket it mirrored never carries a `github.com`
link that resolves to nothing: the port in the address is the one fact that says the row came from a
fake, and it survives in the table after the run.

```bash
# 1. the token, once per machine — `.gitignore` covers `.blong_*`
#    .blong_devrc:  ticket: {github: {auth: <sealed or literal token>}}

# 2. the server. The order is the mechanism, not a preference:
#    the rc file is named after the LAST intent, so `dev` must be last for the
#    token to be read; `playwright` must come before it, because `playwright`
#    empties the test watch list. The mirror test groups are not in the
#    `integration` list at all — a backend start activates it, and they push to
#    whichever GitHub the config names, which on a dev run is the real API.
#    They run from the tap entry (`index.test.ts`) against the fake instead.
#    `--gateway.port` because `dev` asks for an ephemeral one.
cd realm/blong-ticket
node --run blong-watch -- microservice integration playwright dev --gateway.port=8080

# 3. enable the mirror AFTER the server is up: the seed ships the row disabled, so a dev run with
#    no token cannot reach GitHub by accident. A deployment says so in its own configuration and
#    the seed writes that answer instead:
#      ticket: {mirror: {enabled: true, default: github}}
blong-dev sql --database blong-ticket-kalin \
  "update ticket_mirror set mirrorEnabled = 1 where mirrorId = 'github'"

# 4. the exchange — the same calls the board, an agent and a person make
blong-dev call ticket.ticket.add --server local \
  --payload.ticket.ticketTitle="…" --payload.ticket.ticketTypeId=issue \
  --payload.ticket.mirrorId=github
blong-dev call ticket.event.add --server local --payload.ticketId=<id> \
  --payload.eventKind=comment --payload.eventText="…"
blong-dev call ticket.ticket.edit --server local --payload.ticketId=<id> \
  --payload.patch.stateId=done
# `add` pushes as it creates; `edit` pushes what it changed
blong-dev call ticket.sync.push --server local --payload.ticketId=<id>
blong-dev call ticket.sync.pull --server local --payload.ticketId=<id>
```

What the first real run proved, in both directions: `ticket.ticket.add` created the issue with the
ticket's body and its status set to **Todo**; a comment event reached it as an issue comment; the
move to `done` **replaced** the status with **Done** and closed the issue; a reopen and a comment
written on GitHub pulled back as `stateId: backlog` and `externalState: open` (GitHub resets the
status to Backlog on a reopen); and the next `done` closed it again. The calls take dotted
`--payload.<path>` flags rather than a JSON body: a positional payload is read as the params object,
and a nested `{ticket: …}` written that way arrives empty.

One thing this does **not** cover: a free tunnel hands out a new URL on every start, so a hook
created against one silently stops working when the tunnel restarts; a reserved domain is what makes
it stable.

A pull brings the issue's **comments** in as well, because no field of the issue carries half of a
real conversation. Each is matched by the mirror's own identifier against the events this realm
already holds, so a comment it posted is not copied back, a second pull inserts nothing, and the row
arrives already `synced` so the next push does not post it again. The author is the login the mirror
named, which is what the timeline shows beside it.

## The webhook, end to end

The receiving side needs an address GitHub can reach, and it is **not** the gateway's: the hook
adapter opens its own listener on **8097**, so a deployment publishes `<hook host>/ticket/github` on
a host of its own — the plan takes that host from the deployment, and the provision CR carries the
same placeholder the chat hooks use, because every path on a host shares its Ingress, its
annotations and its one certificate. In a dev run the adapter listens on `18096` instead and a
tunnel forwards that port. The hook subscribes to `issues` and `issue_comment` only; anything else
is understood and dropped.

Its two secrets come from the configuration system, never from a mirror row and never from an
environment variable of the realm's own: a deployment seals `ticket.github.auth` and
`ticket.githubWebhook.secret` in the rc file it mounts, and a test names its fake through the same
mechanism — the rc convention, `blong_<trailing intent>_ticket__github__baseUrl`.

A delivery caused by this realm's own push changes nothing, and the test is the **revision** it
reports: the push stores what it wrote as `externalUpdatedAt`, so a delivery whose
`issue.updated_at` equals it is that write coming back. `selfLogin` remains only as a fallback for a
delivery with no usable revision, and it is off when empty — which is how the token's account can
also be the account a person edits a ticket with, because an edit made later is a different revision
and pulls. There is no loop either way: a pull never pushes.

What the tunnelled run and its A/B showed: with `selfLogin` at a login that was not the sender's, a
delivery from the token's account pulled — a reopened issue turned the ticket back to `todo`; with
`selfLogin` set to that account the same delivery left the ticket alone while another login's
delivery still pulled; and after a push, the delivery that push causes left `syncedAt` and
`externalUpdatedAt` untouched, so no pull ran. The revision test does the same job for a delivery
that carries no account at all, which is what the tap suite now asserts.

## The board

A board is **one sprint**, drawn as columns of workflow states crossed with **lanes** of a facet.
The lane field is the reader's choice: the `plan-host:<host>` tag by default — what
`blong-dev plan claim` writes — and ticket type, assignee, tag or external system otherwise
(`@@D-1114`).

- **The lane field and the values shown come from the toolbar**: a select picks the field and a
  multiselect ticks which of its values the board draws. The choice lives in the address
  (`?lane=type&show=task`), so a board is a link somebody sends and the choice survives leaving the
  page; the portal switches pages in state rather than in the address, and `ticketBoardPage` writes
  both into `history.replaceState`.
- **The backlog is not a lane.** It is the tickets whose `sprintId` is null, listed beside the grid.
  Putting a ticket on the board sets `sprintId`; taking it off sets it back to null.
- **The sprint is a filter, and it starts cleared.** With none chosen the board draws every ticket a
  sprint holds; picking one narrows it. A card dragged from the backlog onto a board with no sprint
  chosen is refused with a sentence rather than guessed into a sprint (`@@D-1118`).
- **Not planned is not a column.** `failed` is GitHub's Not planned: work nobody will move, so the
  board leaves it out and does not report a card in it as a stray; Browse still lists it.
- **Dragging between columns moves the state**, and the board asks `boardAllows` first, so a move
  the workflow refuses never travels.
- A ticket with no state the board draws is reported rather than dropped: a lane says how many of
  its tickets are in a state this workflow no longer has.

The two gestures are two different writes and must not be confused: one is `stateId`, the other is
`sprintId`.

The lane extraction is a pure module (`src/pages/ticketBoard.ts`): `laneValuesOf` reads the tag's
host out of `plan-host:<host>`, `boardSectionsOf` places a card in the column its state names and
the lane its value names, and a ticket with no value lands in the `none` lane last. Its own test
pins those three rules without a browser.

## Rendering a ticket

The pages are generated from `meta/model/ticketTicketModel.ts`, with four things a table cannot
draw:

- the list opens on the **backlog** (`listParams: {backlog: true}`), newest activity first
  (`browser.sort`), and a column header sorts the read (`ticket.ticket.find` honours the `orderBy`
  the table sends);
- the tags are one `chips` field (`tagText`) joined with a newline rather than a space, because a
  mirror label such as `autorelease: pending` holds a space and must stay one pill;
- `details: [{object: 'assignee'}]` gives the Open page its “Who holds it” card — the mirror's
  logins and the local names, with the local rows editable;
- `ticket.event.timeline` is a `component` widget on `ticketId` — the history, drawn by
  `src/pages/ticketTimelinePage.tsx`, with a composer that posts `ticket.event.add`;
- `ticket.session.list` is a `component` widget on the `sessionId` mount point, with `params`
  resolving the ticket id from the form — the agent sessions the ticket was worked in, drawn by
  `src/pages/ticketSessionsPage.tsx` from `agent.session.find`. A ticket nobody ran draws nothing,
  and a deployment with no agent realm answers the route with `remote.bindingFailed`, which the
  widget **declares** as expected (`$meta.expect`) so the proxy does not raise the global error
  dialog over every ticket page; the error is still thrown and the card draws nothing. A row opens
  the session's transcript through `useAction('agent.session.open', 'page')` — a page is a page
  action, resolved from `component/<name>` the way the menu resolves it (`@@D-1119`). The factory
  caches the component it binds per ticket id: a factory that returned a fresh closure on every call
  would be a new component type on every render, and `ComponentWidget` would remount the card before
  its rows were drawn.

The description is a `markdown` widget: the portal's `Markdown` reader draws it as prose, and a
click swaps in the textarea holding the markup. The browse page's detail panel is the same reader —
a selected ticket shows its title, state, tags, rendered description and mirror link — with no field
titles, so each value takes the panel's width: a panel is a record somebody reads, not a form nobody
can save. The card's `widgets` entries are objects there — the property plus what **this panel**
changes about it (`widget: {hideLabel: true}`) — because a property's schema is its default and each
place may override a detail of it (`@@D-1120`). The link is a `link` widget that shows the address
itself and opens it in a new tab; it is on the Open page too, and a local ticket, which has none,
does not show the row at all. The panel's other values are plain text rather than disabled inputs or
a select whose chosen state is bold: a detail panel is a record somebody reads, not a form nobody
can save.

A mirrored ticket has two identities, and the browse table draws the mirror's as columns of their
own: `mirrorId` under **Mirror** and `externalId` under **Issue**. The number is then readable as
data, and a row says which system holds it without a click — an address is evidence of where the
issue lives, not the way to find out whether there is one.

A ticket is removable from the browse page: the toolbar's Delete calls `ticket.ticket.remove`, which
deletes the issue on the mirror first (the GraphQL `deleteIssue` mutation) and then the ticket with
its tags, assignees and history. A mirror delete uses the db handler directly, and removing an id
that is already gone answers `{removed: false}` rather than an error. The suite's Playwright spec
therefore cleans up after itself with the marker it created.

## Plan tickets

A plan can be tracked as a ticket, so its progress is a row somebody else can claim:

```yaml
tracker: blong-ticket
ticketId: 01J…
ticketUrl: https://chat.feasible.one/ticket/ticket/open/01J…
```

- `tracker: blong-ticket` is what makes `blong-dev plan init` publish a ticket instead of calling
  `gh`.
- `plan init` writes `ticketId` and `ticketUrl` into the plan's front matter; `plan sync` edits the
  ticket's body, and `plan status` prints it.
- `blong-dev plan claim <ticket>` **rebuilds** `plans/<slug>/plan.md` from the ticket, claims the
  file for this host, and moves the ticket to `inProgress` with `plan-host:<host>` and the account's
  GitHub login as assignee — one edit that keeps the tags and assignees it found (`@@D-1113`).
- `blong-dev plan release` moves the ticket to `review` once every task is closed; a plan that has
  to hand the work back early releases it as `inProgress` with `--force`.
- The publish goes through `.blong_callrc`'s `plan.tracker` route, so a deployment points it at its
  own gateway rather than at a hard-coded address.

These two commands are the agent path's only state writers: a session works the plan through
`blong-dev plan` rather than through the ticket API, so the board always says what the plan says.

See the [plan tracking pattern](planning) for the board's own commands.

## Configuration

The realm reads its deployment's settings from the suite's config block, never from the source:

| Key                              | What it decides                                    |
| -------------------------------- | -------------------------------------------------- |
| `ticket.github.auth`             | the API token, from the environment or a Secret    |
| `ticket.github.baseUrl`          | the API host, so a fake can stand in for GitHub    |
| `ticket.githubWebhook.secret`    | the HMAC key the signature is checked against      |
| `ticket.githubWebhook.selfLogin` | the login whose own deliveries change nothing      |
| `ticket.schedule.intervalMs`     | how often a mirror is pulled when no delivery came |

A mirror row's `mirrorConfigJSON` carries its non-secret settings — today the sync tag that marks
its issues (`{"syncTag": "blong:sync"}`).

## Tests

Three layers, and each proves something the others cannot:

- **The ticket suite** (`realm/blong-ticket/index.test.ts`) runs the server groups — a ticket is
  added with tags, listed, moved through the workflow, claimed and released, mirrored to an
  in-memory GitHub fake and pulled back — plus the state/status table and its round trip
  (`test.status`), the `backlog` read, the `orderBy` a column header sends, the `search` text the
  browse box sends, tags that hold a space, the import of a tagged issue, a delete from either side,
  and the workflow definition. The mirror groups run here and only here: this entry starts the fake
  and loads the suite with the `tap` intent, while a backend start lists the local groups alone so
  it cannot push to the real GitHub. `node index.test.ts`, 63 subtests.
- **The agent's queue is proved in its own suite** (`realm/blong-agent/index.test.ts`): a busy host
  and an account inside a peak window each tag the ticket `queued` and start nothing, the claim
  clears the mark, and the start prompt is the deployment's template rendered. The claim itself and
  the mirror's status travel are asserted in the ticket suite, where the fake GitHub answers.
- **The board's arithmetic** is a pure module (`src/pages/ticketBoard.ts`) with its own test: the
  columns are the states in order except Not planned, the lanes are the facet values present (the
  plan host by default), a stray state is named while a hidden one is not, and a drop is refused
  where the workflow says so.
- **Playwright** (`test/ticket.play.ts`, `test/ticketBoard.play.ts`) draws the pages against a live
  suite and compares the screenshots. The board spec picks the lane field and ticks one value, and
  proves the choice survives leaving and reopening the page. The sessions card needs the agent realm
  beside the ticket pages, so its capture lives in `realm/blong-agent/test/ticketSessions.play.ts`,
  where the suite composes both. Its baselines are written on the first run, so a spec that has
  never run describes the flows without being a regression test yet. Two things make a ticket
  picture stable, and both are worth knowing before writing another: the spec **filters** the table
  by a marker it seeded, so the backlog nobody controls cannot leak in, and it names the volatile
  values once — the marker, the ULID a history card prints for an actor, and the moment, whichever
  of the platform's two date shapes renders it. A form field's text is its `value` rather than a
  text node, so a value a pattern names is masked too and restored after the picture, which is what
  keeps the marker out of the search box without losing what the save then writes.
