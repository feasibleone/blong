# Decisions — realm/blong-ticket

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`realm/blong-ticket`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-1066 — The ticket realm reuses blong-server's subject orchestrator

> _2026-12-03 · realm/blong-ticket · active · sha256:6140fde60610_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`orchestrator/subject/init.ts` names the namespace `ticket` and the tables arrive through
`adapter/db/` + `meta/`; there is no realm-local `adapter/db.ts` and no dispatch orchestrator. The
claim and the sync are the realm's own orchestrators because they coordinate, not because the realm
wants a namespace of its own.

### D-1069 — Workflow states and transitions are rows, not code

> _2026-12-03 · realm/blong-ticket · active · sha256:302edcd309ef_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

A ticket keeps `workflowId` and `stateId`; the definition lives in `ticket.workflow` as JSON and is
seeded from YAML. A later dynamic workflow editor is a data change, and the four board columns are
whatever the `plan` row says they are.

### D-1070 — Sync is a three-way merge with field ownership, and a conflict is an event

> _2026-12-03 · realm/blong-ticket · active · sha256:ec948f774c4b_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

Every ticket keeps the shared fields as they were at the last successful sync (`syncBaselineJSON`).
A field identical to the baseline on one side takes the other side's value; a field changed on both
sides keeps the remote value and appends a `conflict` event carrying the local one. Local ownership
is the state and the lease, remote ownership is the assignee list and the open/closed flag, so
neither direction can move the other's fields. A silent overwrite is the one outcome the design
forbids.

### D-1071 — A GitHub event pulls the ticket, and the tick repairs what a missed delivery left

> _2026-12-03 · realm/blong-ticket · active · sha256:f4b9b301dfbe_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

An `issues` or `issue_comment` delivery calls an unauthenticated webhook route that verifies the
`X-Hub-Signature-256` HMAC against the mirror's secret, maps the payload to `externalId` and pulls
that one ticket. A delivery whose actor is the mirror's own account is ignored, so the push's own
comment does not come back as a change; the interval stays as the repair path for a delivery GitHub
never sent.

### D-1072 — A failed mirror never costs the local ticket

> _2026-12-03 · realm/blong-ticket · active · sha256:7dedd0c57f81_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`ticket.ticket.add` answers with the created ticket and `syncState: 'failed'` plus the reason rather
than throwing; the sync tick retries, and a ticket that keeps failing is visible to a person. The
alternative — refusing the create — turns a token problem into lost work.

### D-1075 — Actor columns are resource ids, with the external identity beside them

> _2026-12-03 · realm/blong-ticket · active · sha256:5c79a7343acb_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`ticket.ticket.authorResourceId`, `ticket.assignee.assigneeResourceId` and
`ticket.event.actorResourceId` reference `core.resource.resourceId`; a local actor's id is the
token's `$meta.auth.actorId` in crockford form, so it lands in the graph with no lookup. What the
other system says about the same actor is a separate, prefixed column — `externalAuthorId`,
`externalAssigneeId`, `externalActorId`, each with its `…Name` — and the mirror writes only those.
One column per owner keeps a local identity and a GitHub login from ever standing in the same
column, which is the confusion a single `author` string invited.

### D-1076 — A board is one sprint, and the backlog is what has no sprint

> _2026-12-03 · realm/blong-ticket · active · sha256:b597e3a79c49_

The board and the backlog are different things, and neither is a state. A board is one sprint: the
columns are the workflow states of the tickets whose `sprintId` names that sprint. The backlog is
every ticket whose `sprintId` is null, whichever state it is in — the pool a person picks the next
sprint from — so an unassigned `todo` ticket that belongs to a sprint is on that sprint's board, and
a ticket taken into a sprint does not change its state.

The consequence for the schema is a `ticket.sprint` table (name, status `planned`/`active`/`closed`,
start and end) and a nullable `ticket.ticket.sprintId`; for the API, `ticket.sprint.find` answering
the active sprint first so a board opens on it; for the UI, a board that is filtered by sprint with
the backlog as a separate list. Putting a ticket on a sprint writes `sprintId`; moving it across
columns is a workflow transition, and the two gestures are separate writes.

### D-1078 — A ticket id is a ULID, because it names a workspace directory

> _2026-12-03 · realm/blong-ticket · active · sha256:87f62dd21920_

A ticket id is handed to a caller as a crockford ULID, not as base64. Base64 of sixteen bytes
carries `+`, `/` and `=`, none of which is a directory name, and the agent's workspace derives a
directory from the ticket id: `workspaceRootPath` refuses such an id, so roughly half the tickets
would have no workspace at all.

The stored column stays `binary(16)`, `idBuf` already reads a ULID back, and every read that renders
an id (`idStr`) and every add (`ticket.ticket.add`, `ticket.event.add`) use the same form. The form
is part of the realm's contract: an id that leaves the realm is a ULID, and a caller may keep it.

### D-1080 — The sync operations live in the db group, because that is where the subject dispatch reaches

> _2026-12-03 · realm/blong-ticket · active · sha256:426736220d9a_

The shared subject orchestrator forwards every `ticket.*` method to the `db` destination, so an
orchestrator file in `orchestrator/sync/` would never answer `ticket.sync.push`; it would answer
nothing at all. The realm reuses that dispatcher rather than shipping its own (D-1066), and every
authoritative ticket operation in this realm already lives in the `db` group — the release runs a
transaction, checks the workflow and writes the events.

So the sync operations live in `adapter/db/ticketSyncPush.ts` and its siblings, where the dispatcher
reaches them. The rule that adapters do not call adapters is honoured in intent: the push is this
realm's coordination of its own stores and one external system, and the external system is reached
through the same handler proxy a person's call uses.

### D-1083 — The devrc carries only the ticket GitHub token, never the block's other keys

> _2026-12-03 · realm/blong-ticket · active · sha256:4e359edad930_

The machine-local `.blong_devrc` carries the ticket realm's GitHub token and no other key from the
`ticket.github` / `ticket.githubWebhook` blocks. An rc file merges over the suite's own source
config, so a key written there also wins in a test run: setting `github.baseUrl` would defeat the
fake address `BLONG_TICKET_GITHUB_URL` supplies, `githubWebhook.secret` would defeat the
`test-secret` the webhook test signs its deliveries with, and `githubWebhook.selfLogin` would defeat
the `blong-bot` whose own echo that test expects ignored — each of those turns a green suite red for
a reason nothing in the code suggests. The repository needs no entry at all: it is the `mirrorScope`
of the `ticket.mirror` seed row, already `feasibleone/blong`. A key a real run needs beyond the
token is passed on that run's command line (`--ticket.githubWebhook.selfLogin=kalinkrustev`), never
parked in the rc file.

### D-1084 — The real round trip runs microservice integration playwright dev, in that order

> _2026-12-03 · realm/blong-ticket · active · sha256:73d81ce823bb_

The real round trip is served by the suite entry started with the intents
`microservice integration playwright dev --gateway.port=8080` and called through blong-dev call with
the `local` alias. The order is the whole point. An rc file is named after the last intent (`blong_`
plus that intent), so `dev` has to be last for `.blong_devrc` — where the token lives — to be read
at all; `playwright` has to come before it, because the `integration` block lists the test watch
groups and the `playwright` block empties them, so an `integration` run that is not followed by
`playwright` pushes every test group's tickets to the real repository the moment the process boots.
`--gateway.port` is needed because the `dev` intent sets the gateway port to 0 so two framework
processes on one machine never fight over it, and the port it lands on is not printed anywhere a
caller can read it.

### D-1085 — A delivery is the realm's own echo when its sender login is selfLogin

> _2026-12-03 · realm/blong-ticket · active · sha256:cfc27e4a3993_

A delivery is recognised as the realm's own echo by one comparison: the message hook drops it when
the sender login equals the webhook's `selfLogin`, before the ticket is even looked up. Proved by an
A/B where the payload, the signature and the answer were identical and only `sender.login` differed:
with `selfLogin` at the default `blong-bot`, a delivery from the token's account pulled (a reopened
issue turned the local ticket back to todo); with `BLONG_TICKET_GITHUB_LOGIN=kalinkrustev` the same
delivery was accepted and dropped (the local ticket stayed todo while the issue was closed), and a
delivery from another login still pulled, which is what says the guard decided rather than a broken
listener. The push echo test follows: after a push recorded syncedAt and externalUpdatedAt, the
delivery that push causes left both columns byte-identical, so no pull ran. The limit is worth
stating: the guard is about the account, not about the write, so an edit made with the same token
outside the realm is ignored too, and a deployment that leaves selfLogin wrong simply pulls after
every push — wasteful, never a loop, because a pull does not push.

### D-1086 — A realm reads its config, never its own environment; the echo test replaces selfLogin

> _2026-12-03 · realm/blong-ticket · active · sha256:1a64c1165ae6_

The realm reads its own settings from the configuration system and never from the environment. Both
suites used to name `BLONG_TICKET_GITHUB_TOKEN`, `_URL`, `_SECRET`, `_WEBHOOK_SECRET` and `_LOGIN`,
which is a second, undocumented configuration surface beside the one the framework has: an rc file
is merged over the source by `rc`, and `rc` already reads the environment with its own convention —
the prefix of the rc file a run reads plus one path segment per double underscore, case preserved
(`blong_dev_ticket__github__baseUrl` for a run whose trailing intent is `dev`). A test names its
fake that way through `pointTicketConfigAt` beside the fake, and a deployment seals
`ticket.github.auth` and `ticket.githubWebhook.secret` in the rc file it mounts. The second half of
the same decision is the echo test: a delivery is recognised as this realm's own write by the
revision it reports against the `externalUpdatedAt` the push stored, not by the account that sent
it, because the token's account is the account a person uses to edit a ticket on GitHub and those
edits have to come back. `selfLogin` survives only as a fallback for a delivery carrying no usable
revision and is off when empty.

### D-1087 — The ticket webhook owns the path and the port; the deployment owns the host

> _2026-12-03 · realm/blong-ticket · active · sha256:0c3678cb7d4a_

The ticket webhook serves 8097 in a deployment, and the host it is published on is the deployment's
to name. 8096 was the adapter's own default and it collided: the agent deployment carries the chat
realm in the same process, whose viber hook already listens on 8096, and two listeners on one port
is a pod that starts one of them and dies on the other. The port is the realm's, declared beside the
path in `k8sPorts` and `k8sIngresses`, so a deployment that hosts the realm alone still gets a
number it owns. The host is not the realm's: the plan resolves an ingress host as the deployment's
override, then the contribution's, and only a same-origin path falls back to the portal, so a
webhook with neither reaches every host and carries no certificate name. The provision CR therefore
carries a `ticketGithub` entry with the same host placeholder as the chat hooks — the hooks share
one host, one ingress and one certificate, and an ingress annotation applies to every path on its
host — while the path and the port stay the adapter's.

### D-1089 — A pull brings the mirror's comments in, matched by the mirror's own id

> _2026-12-03 · realm/blong-ticket · active · sha256:af03b6a2533b_

A pull brings the issue's comments into the ticket's timeline, because no field of the issue carries
half of a real conversation: the merge owns title, body, labels, assignees and the external state,
and a person's remark lives nowhere in those. The match is the mirror's own identifier. Every event
this realm posts already holds `externalEventId`, so a comment it wrote is recognised and skipped
rather than copied back, and the row a pull inserts is written `synced` so the next push does not
post it again — the two directions cannot bounce a comment between them. The author is the login the
mirror named, stored in `externalActorName`, which is what the timeline shows because the local
actor column is a node in this realm's own resource graph and a GitHub login is not. Reading the
comments sits before the sync record: a pull that could not read them must not move `syncedAt` past
the ones it never brought in, and the answer carries the count so a caller can see what arrived.

### D-1097 — The ticket realm declares its own dispatch orchestrator

> _2026-12-04 · realm/blong-ticket · active · sha256:a83eadb9de5c_

The ticket realm now declares `orchestrator/ticketDispatch.ts` — `extends: 'orchestrator.dispatch'`,
namespace `ticket`, `destination: 'db'`, `imports: ['ticket.ticket', 'ticket.sync']` — and
`orchestrator/subject/init.ts` is gone. Every method the realm serves is answered by the layer named
after its folder: `orchestrator/ticket/ticketTicketAdd.ts` is `ticket.ticket.add`, and
`orchestrator/sync/ticketSyncPush.ts` is `ticket.sync.push`.

The move that could not land before needed this file, not a different file name. The shared subject
orchestrator forwards `<realm>.*` to the `db` adapter, whose generic table dispatch answers what it
can and fails everything else with a `no operation for` error, so a handler in `orchestrator/` is
loaded and never reached.

Coordination now sits where the framework allows only the orchestrator layer to be: `add`, `edit`
and `release` store through `db/ticketTicketStore`, `db/ticketTicketChange` and
`db/ticketTicketSettle` (the persistence handlers, renamed so the public names are free) and then
push; `ticket.sync.push` and `ticket.sync.pull` read through `db/` and speak through the github
adapter. The groups are named one by one, because a wildcard belongs to a shared orchestrator that
must pick up whatever any realm contributes — a realm's own port serves exactly what it lists.

This supersedes two earlier notes: the scaffold task's "keep `orchestrator/subject/init.ts`, do not
add a realm-local dispatch orchestrator" (true for a realm that only persists, false once a method
coordinates two adapters), and D-1096, which concluded the move was impossible. The framework
evidence for both is F-893 and the `no operation` error. F-916 stays open: its remaining half is the
deployment proof, which needs a release that carries this code.

### D-1098 — A ticket is removable, and a mirror delete removes it

> _2026-12-05 · realm/blong-ticket · active · sha256:3d1471735490_

The user asked for a ticket to be removable from the browse page and for an issue deleted on GitHub
to delete its ticket, which reverses half of D-1081. A ticket carries a history, a mirror and an
agent's work, so the removal is a hard delete behind a confirmation: `ticket.ticket.remove` deletes
the ticket's tag, assignee and event rows with the ticket in one transaction, and answers
`{removed:false}` for an id that is already gone so a mirror delivery that arrives twice is not an
error. The lookups (type, workflow, sprint, mirror) are reference data and stay. A mirror delete is
the same method, which is why the tombstone decision D-1081 recorded (keep every ticket, never
delete) can no longer hold: a ticket deleted upstream that stays here would be re-imported by the
next pull.

### D-1099 — The github mirror row is a test fixture, not a deployment seed

> _2026-12-05 · realm/blong-ticket · active · sha256:94e912d94ba9_

The github mirror row declares which repository the realm mirrors, and the seeded one names the
repository the tests use. A release that applied it would mirror a repository nobody chose for that
deployment, so the row belongs in meta/dbTest with the other fixtures, where the dev and ci
activations load it and a release does not. The consequence is deliberate: a deployment provisions
its own mirror row (the release rc's ticket.db.mirror.enabled only overrides a row that exists), and
a fresh release database has no mirror until one is created. The tests seed the row themselves
through ticket.mirror.merge, so moving the fixture changes no test. The syncTag that makes an issue
importable is part of the same row config.

### D-1100 — A push stores the revision the mirror reports, not a local clock

> _2026-12-05 · realm/blong-ticket · active · sha256:c9833563d264_

The echo guard compares a delivery's issue.updated_at with the externalUpdatedAt the push stored, so
the stored value has to be the mirror's own revision rather than a locally invented instant. The
create path already stored GitHub's answer, because githubIssueAdd returns the issue; the update
path invented new Date() after PATCHing, which only matches when the two clocks agree to the second
and cannot match when the same push also posted a comment, because a comment moves the issue's
revision again. Now the PATCH's own answer is stored, the issue is read once more after any comment
is posted, and when nothing was edited the stored revision is left alone (pushedAnswer skips the
external columns when it has no issue). An echo the guard still misses costs one extra pull, never a
loop: the pull writes through ticketTicketChange, which is persistence and cannot push.

### D-1101 — Tags are newline-separated, and the mirror tag marks the issue

> _2026-12-05 · realm/blong-ticket · active · sha256:03940e76a6b0_

Two tag decisions follow from GitHub labels. First, the chips field's value is newline-separated
rather than space-separated: a label such as autorelease: pending holds a space, and splitting on
spaces turned one tag into two pills. The separator is a widget option (widget.separator) so the
chips widget keeps its space default for other fields, and ticket_ticket_get, find and change join
and split on a newline and sort the set so two reads of one ticket are alike. Second, the mirror's
sync tag (blong:sync by default, mirrorConfigJSON.syncTag per mirror) is a GitHub-side marker: the
push adds it to every issue it writes and the pull and webhook use it to decide that an unseen issue
is ours, but it is filtered out of the local tags. Keeping it out of the local set means a person
cannot remove it by editing the ticket, the three-way tag merge does not see it as a local change,
and the portal does not show an integration marker as if somebody had typed it.

### D-1102 — The sync tag decides which issues are ours to import and remove

> _2026-12-05 · realm/blong-ticket · active · sha256:9b555396f2f8_

An issue belongs to this realm when it carries the mirror's sync tag, and that one rule drives the
ticket's life at the mirror's edge. A push adds the tag to every issue it writes, which is what
makes an issue it created recognisable later. A pull or a webhook delivery for an issue no ticket
names imports it: the ticket is created from the issue title, body, labels (minus the tag and the
status labels) and assignees, and the full pull imports every unseen tagged issue, which is what
repairs a delivery nobody received. Deletion travels both ways: an issue deleted on the mirror
deletes its ticket through the db remove handler, and a ticket deleted in the portal deletes its
issue. GitHub's REST API has no endpoint that deletes an issue — DELETE calls answer 404 for every
issue — so the adapter removes it with the GraphQL deleteIssue mutation, reading the issue by number
first when it has no node id; a 404 or a 410 there means it is already gone. The mirror hears first
and the local row goes only when the issue is gone, because a local-only delete leaves an issue that
still carries the tag and the next pull imports it again with a new identity; a failed remote delete
keeps the ticket so a person can retry. Pull requests are skipped, since GitHub's issues listing
answers them too. Assignees split by ownership: a pull replaces only the rows carrying an
externalAssigneeId, so a local assignment survives, and a mirror login becomes the row's display
name until somebody gives it another one.

### D-1104 — The mirror test groups run only in the tap entry, against the fake

> _2026-12-05 · realm/blong-ticket · active · sha256:ed25c8785ebc_

A backend start activates dev+microservice+integration, so anything in the integration watch list
runs on every boot. The mirror groups (test.mirror, test.push, test.pull, test.webhook) push to
whatever ticket.github.baseUrl names, which on a dev run is the real API with the rc token, and that
created a stream of real issues. Only the tap entry points the config at the fake, so those groups
moved to a tap config block: index.ts lists the local groups in integration and all of them in tap,
and index.test.ts inserts tap before the trailing dev/ci. The order matters twice: blocks merge in
order, so tap must come after integration to win the array, and the trailing intent is still dev or
ci, which is the rc file and env prefix every run already uses. The Test runs console's serverGroups
follows the same split, so a dev console does not offer a group that would push to the real
repository. Playwright already emptied the list in its own intent.

### D-1105 — A stand-in service names itself in the addresses it issues

> _2026-12-05 · realm/blong-ticket · active · sha256:af17cc78d877_

A stand-in service must answer with addresses that name itself. The GitHub fake borrowed the real
host, so every issue it issued carried `https://github.com/feasibleone/blong/issues/<n>` with a
number it invented in a six-digit range — a link that looks genuine, resolves to nothing, and sat in
the ticket table beside the links real pushes had written. Reading the portal, the difference
between the two was invisible, and the numbers were reported as a bug in the mirror.

The fake now learns its own origin when the kernel picks its port and writes that host into every
issue address, and the fixtures reach the same helper rather than spelling a host. The path keeps
GitHub's shape so the realm stores a realistic address; only the host says which system produced it.

The browse table draws both identities a ticket may have, `mirrorId` under Mirror and `externalId`
under Issue, so the number is readable as data rather than only as the tail of a URL. A row's
address is evidence, not the identifier — a reader who wants to know whether the mirror holds a
ticket reads a column, and one who follows the link reads the same number the column showed.

### D-1106 — `stateId` and the issue's status are one value, mapped by one table

> _2026-12-05 · realm/blong-ticket · active · sha256:959ae044c48f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

A realm-root `stateStatus.ts` (beside `mirrorTag.ts`) holds the pairs and nothing else:
backlog↔`Backlog`, todo↔`Todo`, inProgress↔`In progress`, review↔`In review`, done↔`Done`,
failed↔`Not planned`, and `Duplicate` read as `failed` because a duplicate has no workflow meaning
of its own. Push, pull and the tests all call it, so the two directions cannot drift. The name is
not stored on the workflow row: the row is a deployment's data (`@@D-1069`) while this table is the
realm's contract with GitHub, and a deployment that renamed a column would otherwise change what it
pushes.

### D-1107 — The claim is a lease on a host, and no state says it

> _2026-12-05 · realm/blong-ticket · active · sha256:bf1b1c22fbd2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`ticket.ticket.claim` and `ticket.next.claim` write `workerId`, `claimedAt` and `leaseExpiresAt` and
a `claim` event with no `toStateId`; the pool selects `todo` with no lease, and a lease that has run
out is handed to `review` with the `expired` tag (`@@D-1269`). A status has to mean what GitHub says
it means, and "who is running this" is a different column that already exists.

### D-1108 — The initial state is `backlog`, and `failed` is GitHub's Not planned

> _2026-12-05 · realm/blong-ticket · active · sha256:1188078c6a8c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

GitHub gives a new or reopened issue the Backlog status, so a local ticket that started at `todo`
would push a status change nobody made. `todo` therefore means planned — the state a person moves a
ticket to when it is ready to be claimed. The owner confirmed the full alignment at review, so the
alternative — Backlog mapping onto `todo`, which would leave five states and drop the seed half of
the first two tasks — is recorded here as the choice that was not taken.

### D-1114 — Board lanes are a named extractor over a ticket row, defaulting to the plan host

> _2026-12-05 · realm/blong-ticket · active · sha256:6bfc35c63d73_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`BOARD_LANES` names the fields a reader may lane by — plan host, type, assignee, tag, mirror — and
each is a pure function of a row, so the arithmetic stays in `ticketBoard.ts` and is tested without
a browser. `planHost` reads the `plan-host:` prefix off `tagName` and shows the host alone. The
chosen field and the chosen values go in the page's query string, so a board is a link a person can
send.

### D-1115 — The workflow governs a person's move, not the mirror's

> _2026-12-05 · realm/blong-ticket · active · sha256:f6521423c4d0_

The workflow's transitions govern what a person may drag; they do not govern what another system
reports. A pull writes the state its issue's status names, and GitHub lets an issue move between any
two statuses — a board that only declared `todo → inProgress` would refuse a legitimate mirror move
with `ticketTransitionInvalid` and leave the ticket where it was while the issue had moved.

`ticket.ticket.change` therefore takes `fromMirror: true`, which the pull sets whenever it writes a
state, and skips `workflowAllows` for that write. The flag is on the change handler rather than on
the gateway: a page or a board never sets it, so the rule a person is held to is unchanged, and the
one caller that may bypass it is the sync orchestrator that read the other system's answer.

### D-1118 — The board hides Not planned and starts with no sprint chosen

> _2026-12-06 · realm/blong-ticket · active · sha256:96c39936a73c_

The board draws the workflow's states except **Not planned** (`failed`). That state is not work the
board tracks: nothing is going to move it, and a column of parked work is what the browse table is
for. `BOARD_HIDDEN_STATES` in `ticketBoard.ts` names it, the columns skip it and `boardCellsOf` does
not report a card in it as a stray — the board knows the state and chose not to draw it, which is a
different fact from a state the workflow no longer has. The sprint is a **filter**, not a
requirement: the page opens with none chosen and draws every ticket a sprint holds, and picking one
narrows it. The tickets no sprint holds are the backlog beside the grid either way, and a card
dragged from the backlog onto a board with no sprint chosen is refused with a sentence rather than
guessed into a sprint.

### D-1120 — A property reference may override the schema for one occurrence

> _2026-12-06 · realm/blong-ticket · active · sha256:dbca85f1e324_

A property's schema is its definition and its **default** drawing; the same property appears in a
card, a detail panel and a table column, and each place may need something else. A reference to a
property is therefore either a plain name — the default widget — or an `ICardWidgetEntry` object
that names the property and only what that occurrence changes: `name`, a render `id`, and optionally
`title` (with `''` meaning none), `widget` (merged over the schema's, e.g. `{hideLabel: true}`),
`readOnly`, or `widgets` (a table's column subset, which is that idea's first case). `useLayout`
turns such an entry into `fieldOverrides['name#id']` — the same key the column overrides already
used, so two occurrences of one property cannot collide — and the two renderers, `FieldRow` and
`WatchFieldRow`, both apply it through `applyFieldOverride`, which is asserted on its own. The
ticket's browse detail panel uses it per property to draw its values without titles; a card-level
"hide all labels" flag was tried and rejected, because the panel is not the rule — a property's
title is its default, and hiding it is a choice of one place.

### D-1132 — The ticket realm's interval timer is left alone here

> _2026-12-08 · realm/blong-ticket · active · sha256:0f86b881e6fc_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

Migrating it means changing what `ticket.sync.pull` is triggered by, in a realm with its own tests
and a deployment that sets `intervalMs`. The base is useful before that migration and the migration
is a task of its own; both running is prevented by `intervalMs: 0`, which is the default in a test
run.

### D-1269 — An expired lease goes to review with an expired label and is cleared when work starts

> _2026-12-15 · realm/blong-ticket · active · sha256:e44beb4b61d9_

An expired lease is not a free ticket: the worker may have stopped mid-work. The ticket realm sweeps
expired leases to review with the expired tag and clears the holder; ticket.next.claim and
ticket.next.peek only consider todo tickets with no lease, and a named claim refuses a lease that
was expired so the ticket reaches review first. Starting work clears queued, error and expired, the
same way a failed release leaves error on the ticket in review.

### D-1479 — The board backlog is the `backlog` workflow state, drawn as a left rail and not a column

> _2026-12-21 · realm/blong-ticket · active · sha256:cf03e5b64167_

Planned in [the plan](https://github.com/feasibleone/blong/issues/589).

A ticket belongs to the rail when its `stateId` is `backlog`, whichever sprint it names; the grid
draws every other non-hidden state. `BOARD_HIDDEN_STATES` gains `backlog` beside `failed`, and the
rail moves before the grid in the DOM and CSS. This supersedes `@@D-1076` and `@@D-1118`, which
defined the board's backlog as `sprintId IS NULL`. The sprint selector stays a filter of the grid,
while the rail remains the realm-wide backlog pool.

### D-1480 — Every board drag writes only `stateId`, with the rail a backlog target

> _2026-12-21 · realm/blong-ticket · active · sha256:09fe1eb5162e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/589).

Both card and backlog payloads are state cards; dropping on a column writes that column's `stateId`,
and dropping on the rail writes `stateId: 'backlog'`, each guarded by `boardAllows`. The
sprint-writing helpers `dropOnBoardPatch` and `backlogPatch` are removed, because a board gesture
that assigned a sprint is the conflation this plan removes. Assigning a sprint stays on the
Browse/Open forms.

### D-1481 — The board stops using `ticket.ticket.find`'s `backlog: true` flag for its rail

> _2026-12-21 · realm/blong-ticket · active · sha256:5398fba0fb03_

Planned in [the plan](https://github.com/feasibleone/blong/issues/589).

The rail reads `filterBy: {stateId: 'backlog'}` and the grid query is partitioned in the page, so
the handler flag keeps its Browse meaning (`sprintId IS NULL`) and no API contract changes. This
keeps the fix inside the board page and its pure model.

### D-1492 — A sync bookkeeping write does not move the ticket's Updated time

> _2026-12-23 · realm/blong-ticket · active · sha256:48a26f8867db_

A pull or push records its outcome with `ticket.sync.record`, which writes the sync columns on every
exchange, and it stamped `qb.audit($meta, 'update', 'ticket', 'ticket')`, whose stamp writes the
audit pair and the legacy `updatedAt` mirror. The pull also put `remote.externalUpdatedAt` into the
edit patch, so a pull with any revision called `ticket.ticket.edit` even when the merge changed
nothing. The browse model's Updated column reads `updatedAt`, so the ten-minute `ticket.sync.pull`
schedule (from the agent deployment) made every mirrored issue returned by GitHub look freshly
edited: `syncedAt`, `updatedAt` and `ticketUpdatedAt` all carried the pull time and `merged` was 0
with no `ticket_event` written. The sync columns already say when the exchange happened and
`externalUpdatedAt` is among them, so the handler no longer stamps the audit columns and the pull
leaves `externalUpdatedAt` to the sync record; `updatedAt` moves only on the writes that actually
change the ticket. Verified in the dev cluster on 2026-12-23: fifteen tickets shared identical
`syncedAt`, `updatedAt` and `ticketUpdatedAt` values after two consecutive pulls with no events.

### D-1493 — ticket.assignee.sync returns rows read back from the database

> _2026-12-23 · realm/blong-ticket · active · sha256:fecc55acbc67_

The audit stamp from qb.audit carries knex's CURRENT_TIMESTAMP Raw object. Returning the rows built
for the insert put that object in the gateway response, where the MLE serializer failed with a
circular JSON error. Re-reading the ticket's assignee rows and mapping the binary ids through idStr
keeps the returned shape plain and matches ticket.ticket.get.

## Superseded

### D-1081 — Browse defaults ride listParams and sort, and a ticket is never deleted

> _2026-12-03 · realm/blong-ticket · superseded · sha256:e290544d5eb2_

The browse page's defaults are declared on the table widget's listParams and on browser.sort, not on
browser.filter, because the model resolution reads browser.sort (it turns it into
listParams.orderBy) while nothing in the generated browse reads browser.filter at all; a spec field
nobody reads looks like the way to do the job and is the trap. The backlog itself is a named backlog
boolean on ticket.ticket.find rather than filterBy.sprintId being null, because a column filter is a
string on the wire and the table strips an empty one, so null has no spelling there. The Playwright
spec also loses its cleanup test: ticket.ticket.remove does not exist and should not, since a ticket
carries a history, a mirror and an agent's work, so each run names its own marker and the rows it
creates stay.

Superseded by `D-1098`.

The sort/listParams half still stands; the no-delete half is replaced by D-1098.

### D-1096 — The ticket realm cannot answer a method from its orchestrator layer

> _2026-12-04 · realm/blong-ticket · superseded · sha256:889f0f58768b_

The mirror's coordination lives in `adapter/db/` — `ticket.sync.push` and `ticket.sync.pull` call
the github adapter, and `ticket.ticket.add`/`release` push — which the layering rule forbids: an
adapter must not reach another adapter. Moving them to `orchestrator/` was tried twice and cannot
work in this realm. The shared subject orchestrator forwards the `ticket` namespace to the `db`
adapter, whose generic table dispatch answers `{subject}.{object}.{predicate}` and answers
everything else with `no operation for <predicate>`; that error is what both attempts produced —
with the files under `orchestrator/ticket/` and again flat in `orchestrator/` — so an orchestrator
handler of that name is never reached. Restoring them under `adapter/db/` answered again (41 of 41).

Two ways out, and neither is free. A realm can give itself a dispatch orchestrator, which is what
`realm/blong-agent` does with `agent.agentDispatch` — the ticket realm would gain
`orchestrator/dispatch.ts`, take `ticket.*` itself, and forward what it does not implement to `db`;
the guardrail says not to create a realm-local dispatch orchestrator, though the agent realm is the
precedent for one. Or the shared `srv.subject` learns to fall through to the realm's orchestrator
layer when the db adapter has no operation for the method, which fixes every realm at once and is
the smaller change to review. Until one of them lands, the deviation is recorded here rather than
hidden: the mirror path is the one place a db handler coordinates another adapter.

Not part of that question, and still true: the mirror's configuration (`ticket.mirror.enabled` and
`ticket.mirror.default`) and the restore of a ticket's mirror after a reboot are separate fixes and
shipped.

Superseded by `D-1097`.

The dispatch orchestrator makes the move possible; the reasoning moved to D-1097.
