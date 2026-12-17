# Decisions — realm/blong-gateway

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`realm/blong-gateway`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-209 — The gateway capture writes the artifact only when a call was drawn

> _2026-09-17 · realm/blong-gateway · active · sha256:526301c1df57_

realm/blong-gateway/test/observedFlow.play.ts selects the newest execution, asserts the diagram
rendered, and writes docs/observedFlows.md only when the mermaid it received contains an arrow;
otherwise it skips with the reason and the text the service sent. A participant-only diagram
committed as the artifact would say a flow was observed as a sequence of calls when nothing called
anything, and the screenshot baseline would freeze that as the expected state - the same failure
mode as regenerating baselines over error panels. The moment it waited for has arrived, and the
artifact has been regenerated on each ruling since: the caller rule restored (D-210), the public
surface named apart from the namespace (D-244), and the caller moved out of the arrow's label (a
decision retired with the semantic-log package). It now reads
`public->>gateway: gateway.bundle.find` - the method alone on the arrow, the two ends on its ends -
then that call's answer, then the hop this realm makes to `db`, and its answer.

### D-210 — Legs, not services: the credit is keyed on the leg

> _2026-09-17 · realm/blong-gateway · active · sha256:2be52ec9b65a_

Implemented on the user's instruction that a service must never be a logical condition - one service
can host many realms, adapters and orchestrators, so the deployment split cannot decide whether a
call was answered. Two edits in core/semantic-log's ledger: a record with no declared target is the
receiving side of its leg and credits it whatever service wrote it (the service stays on the
aggregate as information), and the caller of an edge is the unit the declaration names rather than
the emitting service - with the service consulted nowhere, not even as a fallback. Measured on a
monolith dev server driven through blong-dev proxy, read over plain HTTP: access.role.find reports
ends `[{caller: gateway, callee: access, count 2, observed 2}]` and the diagram draws a solid arrow
from gateway to access - the same code path in monolith and microservice, since nothing in it looks
at a process name. Cost, recorded honestly: two ledger tests still asserted the removed rule ('the
call that aimed at the answering receiver is the answered one', 'a receiver that logs three records
about one call answered it once') and failed until they were updated to the new rule; and the
committed docs/observed-flows.md was stale and needed regenerating with
SEMANTIC_LOG_UPDATE_DIAGRAMS=1, then reading before it was accepted. One real narrowing to decide
later: when one leg is reused toward two receivers and only one answers, the receipt no longer says
which namespace it was addressed to - the receiver's record could carry that as information (not as
a condition), which is the honest way to keep the distinction.

Restored 2026-09-21 on the owner's ruling, after it had been reversed once by a decision that was
never written down ('the caller is the emitting service again', pointing at a decision id that
exists in no memory file - so the reversal itself was unrecoverable from the repo, and the entry
that recorded it pointed at a dangling id). The rule is now implemented on both sides rather than in
the ledger alone: the ledger and the diagram take the caller from the identity the declaration
carries - at first the head of the leg id, and later a field of its own beside the method - and
core/blong-gogo declares legs the way the rule needs them - the calling port's _namespace_ (`login`,
`db`) instead of its port id (`login.loginDispatch`, `srv.db`), and the call's _wire_ name
(`access.permission.list`) instead of the handler name it was written as (`accessPermissionList`),
because the method's first segment is read as the namespace the call was aimed at. One identity was
chosen rather than derived, and then renamed: the HTTP route declares the public surface as `public`
(D-244) - a logical unit of its own, not the process (`blong`) and not the namespace it happens to
be serving - because `gateway`, the name it first carried, is the namespace the gateway realm
answers as, and one name for both drew the surface and the realm as a single participant. The
framework realm's own read therefore draws `public->>blong` (the hop visible again) instead of
collapsing to `blong->>blong`. Verified on a live blong-gateway run: login.token.create draws the
participants gateway, login, access and db, nested by position. The fixture's shared hub was
parameterised at the same time, because it runs as `hub` in one scheme and `hubB` in the other and
its ids have to name the unit that makes the call - and, once the caller had moved out of the label,
the two mounts declare the same method ids and differ by the caller they state.

### D-237 — The tap cleanup runs first, and only in the server group

> _2026-09-21 · realm/blong-gateway · active · sha256:db756763b4c9_

The tap suite's leftovers (a registered application is one more active subscription on the browse
page) broke the Playwright subscription capture, so the suite cleans them - but only the server
group (test.meter.flow) does it, and only at the start of its run. Placing it in both groups was
rejected: the two groups start in parallel in one process, so two cleanups would race over the same
rows, and the group could not tell a leftover from the row the other group had just registered.
Placing the whole thing in the browser group was rejected because the Playwright backend loads the
server platform only, so the browser group never runs there - and it is that boot which must leave
the capture clean. Cleaning at the end instead of the start was rejected because a run that fails
halfway skips its own cleanup; cleaning first means every run repairs whatever the run before it
left, including a crashed one.

The applications are recognised by the suite's own names - test-app for this group, and http-rate /
http-credit followed by a timestamp for the browser group - through gateway.dropdown.list, which is
the one lookup that carries core_resource.resourceName (the entity rows do not), and each
application's subscriptions are removed before the application itself.

Verified 2026-09-21: the first run removed 29 applications and their subscriptions; the counts are
stable across runs (6 subscriptions and 5 applications before and after a fourth tap run, where a
run previously added three subscriptions and two to three applications); the subscription spec
passes 4/4, the realm's Playwright suite 17/17, the tap suite 21/21 with the new cleanupRegistered
step running first, and the realm lints clean.

## Superseded
