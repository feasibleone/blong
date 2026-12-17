# Frictions — realm/blong-ticket

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `realm/blong-ticket`; anything cross-cutting belongs in the repository-root
memory.

## Open

### F-892 — A YAML seed cannot insert a ULID-keyed row

> _2026-12-03 · realm/blong-ticket · open · sha256:971d05fe2e1b_

A YAML seed cannot insert a row whose primary key is a ULID. `type.ulid()` is a `binary(16)` primary
key, and the adapter discovers the binary columns for Buffer conversion _after_ the seed pass, so
`meta/dbTest/ticketTicketMerge.yaml` failed with `Data too long for column 'ticketId'` on its
26-character string. The test seed for tickets therefore had to go: a ticket is created through
`ticket.ticket.add`, which converts the id itself, and only string-keyed lookups (a sprint) are
seeded. A future fixture that wants a ticket row needs an explicit handler that buffers the id, not
a YAML file.

Two smaller things the same run taught: `blong-dev sql` has no default database, so a DDL statement
must name the schema (`drop table if exists \`blong-ticket-kalin\`.\`ticket_tag\``); and a table
created by an earlier scaffold is _not_ altered by a later `upgrade` — the schema sync adds columns
and constraints, so a changed primary key means dropping the empty table first.

Finally, `memory close --plan` again printed `no plan task names …` for both tasks whose plan links
had been wrapped, and `plan sync` ticked them; the gap is the same one `F-891` records.

### F-893 — A schema table's method is answered by the db adapter, not an orchestrator

> _2026-12-03 · realm/blong-ticket · open · sha256:bb606451538e_

Three things cost a cycle each while wiring `ticket.ticket.add`, and none of them is discoverable
from a skill's summary.

First, an orchestrator handler named after a schema table's method does not answer it:
`ticket.ticket.add` is dispatched by the subject orchestrator to the `db` adapter, whose generic
table handler inserted exactly the params it was given
(`Field 'ticketId' doesn't have a default value`). The override belongs in
`adapter/db/ticketTicketAdd.ts` — the same shape blong-feedback uses — and the orchestrator copy was
deleted.

Second, inside `qb.transaction(...)` the `trx` builder is not the adapter's wrapped builder, so a
ULID string written to a `binary(16)` column is not converted
(`Data too long for column 'ticketId'`). Ids are converted explicitly with `idBuf` (26-char
crockford, hex, UUID and base64 all accepted) before the insert, and `workflowAllows`/the event
writes take Buffers rather than strings.

Third, a read returns a binary column as a Buffer (`{"type":"Buffer","data":[...]}` after JSON),
while the write's answer had the id as base64 — so a test comparing a find result to an add result
failed with two different renderings of the same 16 bytes. Every handler now normalises ids on the
way out with `idStr` (Buffer → base64), and `strToBinary` accepts that base64 back, so an id a
caller holds round-trips.

### F-894 — Chain steps receive promises and typed errors arrive as rows

> _2026-12-03 · realm/blong-ticket · open · sha256:2f25847e8547_

Two habits of this realm's test harness cost a cycle each. The steps of a `group(...)` chain receive
their named dependencies as **promises of the step's result**, not as the step function:
`const {ticketId} = await expired` is right, `expired.ticketId` is an empty object, and calling
`await create` a second time does not create a second ticket because `create` is already the first
step's resolved answer. A step that needs two records creates both itself, with a tag or title
unique to the call — the `newTicket` closure in `testClaim.ts` is the shape that works.

The other is the failure's shape. A typed error thrown from a `db` handler reaches a test as a list
of the rendered error rows (`[{type, message, statusCode, params}]`), and by the time the adapter
has logged it, `JSON.stringify(error)` can be `{}` or only `{method: [...]}` — so an assertion on
the message is a test of the logger, not of the refusal. Assert the behaviour (the call did not
succeed, the state did not move) or read `error[0].type`; do not assert on `String(error.message)`.

One more, from the ids: a ticket id can arrive at `idBuf` as a Buffer, a base64 string, a
26-character ULID or the `{type: 'Buffer', data}` a JSON boundary leaves behind, so the converter
accepts all four and refuses the rest with the value printed.

### F-898 — A JSON-suffixed column arrives parsed, not as text

> _2026-12-03 · realm/blong-ticket · open · sha256:b247360d1b1c_

A column whose name ends in `JSON` is stored as text and handed back parsed: `ticket.ticket.claim`
returned `externalJSON` as `{workspaceSource: '/srv/elsewhere'}`, not as the string that was
written, although the column is `longtext` and the add handler returns the string it was given. A
reader that only tries `JSON.parse` on a string sees nothing and takes the wrong branch.

Read both shapes: a string is parsed, an object is used as it is. The access realm's
`credentialParamsJSON` is the mirror image — there the handler parses the text itself — so the
convention is the adapter's, not a guarantee a handler may skip.

### F-901 — The board needed two reads that did not exist

> _2026-12-03 · realm/blong-ticket · open · sha256:bc780694fb9f_

A board is one page of its own because no browse page draws one. The crossing of a sprint's tickets
with a workflow's states is a pure module (src/pages/ticketBoard.ts) with its own unit test, so the
page is only drawing and gestures. The two gestures are deliberately two different writes: a card
between columns moves the state and is asked against the workflow's transitions before the write,
while a card on or off the board sets or clears the sprint. The reads grew to serve it:
ticket.workflow.get answers the states in sortOrder with the moves and the initial state, and a
ticket page carries its tag names, because a board that read every card again would turn one query
into a card's worth of them. The backlog is a named backlog filter rather than a null column filter
(D-1081). Playwright baselines for the two board specs are outstanding (T-892).

### F-903 — A params schema with additionalProperties strips the route's auth

> _2026-12-03 · realm/blong-ticket · open · sha256:2d2d7b3b4194_

A gateway validation whose params object declares additionalProperties loses the route's auth when
the gateway registers it: routeDecodesMle is Boolean(config.auth) and the schema's own flag ends up
as the config, so an unauthenticated route then refuses every encrypted body with
gateway.mleUndecoded. The symptom is a page whose save fails with JOSE Header missing in the browser
and mleUndecoded on the server, while every other route of the same realm works; bisecting the
validation file back to its previous shape restores it, which is the tell. Extra properties are
allowed anyway because TypeBox only forbids them when asked, so the flag buys nothing and costs the
route its auth.

### F-904 — A dbTest seed cannot write a BINARY(16) key

> _2026-12-03 · realm/blong-ticket · open · sha256:9445f44c8a9a_

A dbTest seed row cannot write a BINARY(16) primary key: the merge writer inserts the YAML values as
given, so a ticketId spelled as a ULID string is 26 bytes into a 16-byte column and the seed fails
with ER_DATA_TOO_LONG. The failure is worse than a missing row because it happens at boot, in the
process that serves the portal, so the webServer never comes up and Playwright reports a 60s timeout
rather than the SQL error. A seed belongs to the tables whose ids are strings (a sprint id is
varchar); for a ULID-keyed table the row has to be made through its add handler, which is what the
Playwright specs now do.

### F-905 — The boot seed resets the mirror row, so an enabled mirror is silently disabled

> _2026-12-03 · realm/blong-ticket · open · sha256:448fcb832cef_

Enabling the github mirror for a real run looked like one UPDATE, and it was silently undone: the
realm's boot seed merges the mirror row, so every server start writes `mirrorEnabled: false` back
and the push answers `mirror-disabled` with no error, no log line and `syncAttempts: 0`. The push
was called twice before the row was read again and the reset noticed, and the first diagnosis went
the wrong way because the row had been enabled minutes earlier by a Playwright run. Enabling has to
happen after the server is up, and the check that follows must read the row rather than trust the
UPDATE. Two smaller costs sat in the same path: the gateway port is ephemeral under the `dev` intent
so nothing can be called until `--gateway.port` is passed, and the `/rpc` probe that answered 404
belonged to the observer rather than to the gateway, which made a working server look dead.

### F-906 — A tunnelled webhook test fails silently on the wrong port or a stale URL

> _2026-12-03 · realm/blong-ticket · open · sha256:3e22efeaf964_

A webhook test driven through a tunnel has three traps that cost a round trip each. The tunnel
targets a port, and the webhook is not on the gateway's: a tunnel to 8080 answers GitHub with 404
while the hook it is supposed to serve listens on 18096. The tunnel dies with its agent and a free
ngrok account hands out a new URL on every start, so a hook created against one URL silently stops
working — the first real delivery of this test went nowhere and looked like a handler fault until
the agent was checked. And the repository's deliveries cannot be read back with the token at hand
(`gh api repos/owner/repo/hooks` is 403 without the hook scope), so the only record of what GitHub
sent is the tunnel's own inspector, which is also what showed the hook's `ping` arriving as 502
while the local port was down — a useful signal that the wiring is right and only the listener was
missing.

### F-913 — Two concurrent boots of one suite die on the webhook's fixed port

> _2026-12-03 · realm/blong-ticket · open · sha256:a6bc323774df_

The agent suite went red in CI while every test in it passed alone: `index.test.ts` and
`test/lukaot.reach.test.ts` each boot the whole suite, tap runs the files concurrently, and the
ticket realm's `githubWebhook` adapter listened on the fixed port 8097 in every intent. The second
boot died with `Error: listen EADDRINUSE: address already in use 0.0.0.0:8097` before any test ran —
one file then left the run with `expired: index.test.ts` and the other with `exitCode 1` and no
failing assertion, which is why the bundle named the tests but not the reason.

The fix is `integration: {server: {port: 0}}` on that adapter: a test run names no port and takes
the one the kernel picks, which the adapter supports. A deployment keeps 8097 because its Ingress
names it, and a dev run that wants a known port names one in its rc file — the live webhook test
earlier ran the ticket suite on 18096 from its own `dev` block, so nothing that exists depended on
8097 outside a deployment.

Verified: `blong-dev test --timeout=120` in `realm/blong-agent` 262 of 262 (was 260 of 261 with the
collision), and the ticket suite 41 of 41.

### F-915 — A second activation block fails unless the adapter declares its keys

> _2026-12-03 · realm/blong-ticket · open · sha256:e34a0d754548_

Adding `integration: {server: {port: 0}}` to the ticket webhook's activation failed the type-check
with `TS2353` on `server`: an activation block is checked against `Partial<Config<T, C>>` where T is
the adapter's own type parameter, and `IComponentK8sContribution` declares only the `k8s*` keys, so
the webhook's `listen`, `server`, `path`, `mode` and `secret` are unknown there. The `default` block
had carried the same keys for months, which is what made the second block look like the problem
rather than the declaration.

A realm cannot import the runtime's `IConfig` to reuse it, so the keys go in the type parameter: the
adapter is declared with an object of its own config keys intersected with
`IComponentK8sContribution`. `realm/blong-chat`'s Slack and Viber activations are the working
example, and the shape they declare is a hand-kept copy of
`core/blong-gogo/src/adapter/server/webhook.ts`.

### F-923 — Publishing a plan to a ticket needs the CLI account to hold a ticket role

> _2026-12-05 · realm/blong-ticket · open · sha256:573d90936596_

Publishing a plan to its ticket needs the account `blong-dev` call reads to hold a ticket role. The
first `plan init --tracker blong-ticket` created all 23 todos and 9 decisions, trimmed the plan and
then stopped with `Authorization denied: method "ticket.ticket.add" not allowed` — the capability is
seeded in the realm (`ticketManage` and `ticketMaintain` both hold `ticketTicketAdd`), so the error
says nothing about the realm and everything about the deployment's access rows.

Two lessons. A grant is a deployment fact, not a code fact, so the message a reader sees names the
method and not the fix; the owner has to know that a role holding `ticketManage` is what is missing.
And the failure arrives after the entries are written, which is the right order — the plan keeps its
memory and a retry skips what exists, so re-running `init` after the grant published the ticket,
rewrote nine provenance sentences and opened the channel on the second pass with no cleanup.

### F-924 — A plan that renames a vocabulary must move the tests in the same group

> _2026-12-05 · realm/blong-ticket · open · sha256:acbe4e7b716f_

The plan orders its tests after the vocabulary change they depend on. Group 1 rewrote the workflow
seed and the claim, and the suite went red inside Group 1 — `testTicket` expecting `todo` as the
initial state, `testTransition` dragging through `claimed`, `testClaim` asserting a `claimed` state,
and `testPush` claiming a ticket that now opens at `backlog` — while the plan's Group 5 is where
those updates were listed. Keeping a group green means each group's fixtures move with it, so the
rename half of Group 5 belongs in the group that renames.

Two smaller things the same effort taught. A fixture that needs to be claimable must name
`stateId: 'todo'` at creation: a ticket now opens at `backlog` the way an issue does, and the pool
only hands out planned work. And a Playwright baseline that fails is not necessarily a layout
regression — the create spec's `new-saved` capture changed only because the state buttons changed
labels, and the edit spec failed afterwards because its row search ran against a create test that
had already been aborted; refreshing the baselines left both green and needed no code change.

### F-936 — an expired lease made a finished ticket claimable again

> _2026-12-08 · realm/blong-ticket · open · sha256:4e554d3b4f75_

The first question the deployment asked was about work that had finished days earlier: the ticket
was in review, its last session had been left running by a process that died, and the worker claimed
it again and asked whether to continue. The pool was the cause. A claim is a ticket in todo with a
free lease, or one whose lease has run out — and that second branch had no state condition at all,
so an expired lease made a ticket a candidate whatever state it was in, review and closed included.
The expiry now only returns a ticket from todo or inProgress, which are the two states that mean the
work is still open.

## Resolved

### F-919 — A page method needs a gateway route and a capability, not only a handler

> _2026-12-05 · realm/blong-ticket · resolved · sha256:32b384bbc290_

Adding ticket.ticket.remove needed three things, not one: the db handler, the capability in
meta/db/accessAuthorizationMerge.yaml, and a gateway/ticket/ticketTicketRemove.ts validation.
Without the validation file the gateway has no route for the method, so the page's encrypted call is
refused as gateway.mleUndecoded before any handler runs, and the same happened a second time after
only the capability was added. The trap is that cleanupModel in the Playwright helper passes while
the delete fails: it breaks out of the loop when the row count does not drop and asserts nothing, so
a red feature looked green. The lesson is to check the gateway route (validation file) and the
capability together whenever a page gains a method, and to read the WebServer log for
gateway.mleUndecoded rather than trusting a passing cleanup.

ticketTicketRemove now has gateway validation, the capability and the handler, and a Playwright test
asserts the row leaves the table.

### F-928 — A page screenshot includes the region nobody seeded, and it drifts

> _2026-12-05 · realm/blong-ticket · resolved · sha256:163ee9518091_

A screenshot of the whole page includes every region the page happens to show, including the ones a
test does not seed. The board's `ticket-board-plan-host` capture drifted by 1% of its pixels on the
second run, and the diff was entirely the **backlog** beside the grid: it lists every ticket without
a sprint, which is whatever earlier runs left in the dev database. Redacting the run's marker cannot
help, because the region's _row set_ changes. Mask the region instead —
`toHaveScreenshot(name, {mask: [page.getByTestId('board-backlog')]})` — and keep the redaction for
the marker the spec itself typed. `captureWith` in `core/blong-browser/src/playwright/model.ts`
carries redaction but not a mask, so the spec composes the two with `redactPageText` and
`toHaveScreenshot` when it needs both.

The board capture masks the backlog and redacts the marker; the ticket Playwright passes twice in a
row.

### F-929 — An ungrouped OR in the pool query let two workers take one ticket

> _2026-12-06 · realm/blong-ticket · resolved · sha256:945c4a4641ff_

`ticket.next.claim`'s candidate filter was written `stateId = 'todo' OR leaseExpiresAt <= now`,
which is what the arrow of intent said but not what a claim means: a `todo` ticket with another
worker's live lease still matched the first branch. The conditional update could not notice either,
because its guard compares against `leaseExpiresAt` **as it was just read**, and the second poll
reads the fresh lease the first claim wrote — so the guard matched and the second claim took the
same ticket. `eachWorkerTakesADifferentTicket` had passed since the lease work landed because the
two seed rows share a one-second `updatedAt` and the claimed row is only moved to the back of the
queue when `updatedAt` crosses a second; CI's faster machine stayed inside one second and the test
finally failed, locally it was luck. The fix groups the two conditions —
`(stateId='todo' AND (lease null OR expired)) OR expired` — exactly as `ticket.next.peek` already
had it, and a step now claims a pool of one twice and asserts the second answer is empty. A lesson
for any conditional-update claim: the guard must compare against a value that
changes **when the row is taken**, and the read that chose the row must exclude the rows it means to
exclude rather than rely on ordering.

The pool query groups the state and the lease, as ticket.next.peek already did; a step claims a pool
of one twice and asserts the second answer is empty; ticket 65/65, agent 38/38.
