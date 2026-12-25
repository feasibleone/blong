# Todo — test/blong-int-adapter

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`test/blong-int-adapter`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-068 — A data module inside the s3 test layer makes the loader log an error

> _2026-09-10 · test/blong-int-adapter · open · sha256:e9cce7da3f16_

`test/blong-int-adapter/s3/test/fixtures/object.ts` is a plain data module sitting inside the
`test/` layer, so the loader logs
`Error loading ... probably a generic source code was put in a handler group folder`. It is benign,
because the module is imported directly by the CRUD test, and it pre-dates the restructure, but
moving it out of the layer would silence the warning.

### T-806 — The Kafka topic list tests assert nothing on a stream port

> _2026-11-24 · test/blong-int-adapter · open · sha256:c85517b2d234_

Inherited from `F-831`. `testKafkaTopicList`'s two steps call `brokerTopicList` and
`brokerTopicFind` on the stream-mode `broker` instance, where the call is produced and read back
through the codec: the answer carries no `items`, the assertions fall back to `?? []` and pass over
nothing (the tap log reads `1..0`). Point the group at the admin instance (`telemetry`, or an admin
`broker`) and assert that the list holds the topic the produce step wrote, so a broker that answers
nothing fails.

- verify: the group's tap log shows recorded assertions, and a deliberately empty answer fails it.

## Done

### T-667 — The MinIO integration test in the harness

> _2026-11-14 · test/blong-int-adapter · done · sha256:b8d10b05c113_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

A group under `test/blong-int-adapter/s3/test/test/` — `testBlobStorageS3`, beside `testS3ObjectPut`
and `testS3ObjectCrud` — wiring the blob realm's S3 backend into the suite's `adapter/storage.ts`
and exercising put, get, head, a range, a remove and a cleanup against the MinIO the harness starts
on `30009` (README table, `integration-test.sh`). The package is the place a real backend is tested,
so the realm keeps no env-gated group of its own and its tests stay runnable on a laptop.

- verify: `cd test/blong-int-adapter && blong-dev test` runs the new group green with the backend
  up.

test/blong-int-adapter/blob/ is a new harness area (BLONG_ENV=adapter.blob, MinIO, blob.test.ts
entry, listed in ALL_ADAPTERS and the README): the blob realm's child carries store:false + its
s3Store block, and blob/test/test/testBlobStorageS3.ts drives upload (prepare/write/commit), a full
read, the record via blob.blob.get, a remove that counts bytes, the not-found after it and a temp
sweep - 6 assertions green against the dev MinIO. It is a realm of its own rather than a group
inside s3/ because both the raw adapter and the store answer namespace storage (D-849), and two
ports claiming every storage.blob.* call made the one without the group answer them as unknown
object operations. A Range is not asserted here: a cross-realm dispatch does not carry a fabricated
$meta.httpRequest, so the range is proven in blob/blobServe.test.ts and the streaming-route group
instead.

### T-802 — A retention-capped topic of 12 partitions is provisioned for the test

> _2026-11-24 · test/blong-int-adapter · done · sha256:a3f185ec79d7_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

A setup step that creates `blong.perf.telemetry` through `{ns}.topic.create` — 12 partitions,
`retention.ms` short enough to bound disk, `cleanup.policy=delete` — and skips with a clear message
when the cluster is not reachable, the way the other backends in that package do. The topic is left
for retention to sweep rather than deleted: the CI cluster is disposable and a failed run's messages
are worth more than the bytes.

- verify: the group creates the topic once, is idempotent on a second run, and the topic's metadata
  shows 12 partitions.

blong.telemetry.perf through telemetry.topic.create: 12 partitions, retention.ms 600000,
cleanup.policy delete, left for retention. A second run answers created:false, matches:true without
reaching the admin API.

### T-803 — The producer and consumer paths are measured end to end

> _2026-11-24 · test/blong-int-adapter · done · sha256:9402be060cb3_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

Produce a large number of small keyed messages (the shape of a telemetry delta: ~200–400 bytes)
through the adapter's `message.send` and `topic.watch`, timestamping each; consume from the assigned
offset and compute throughput (msg/s) and p95/p99 latency from send to receipt. Six sessions are
interleaved so the key filter is exercised, and the consumer must not join a group.

- verify: `CI=1 blong ./index.ts integration kafka` prints the measured numbers and passes.

1800 messages over 6 interleaved sessions through telemetry.message.send, read back through
telemetry.topic.watch from the watermarks taken before the first send, filtered to session-0:
300/300 read, group green in 4.7 s.

### T-804 — The thresholds are recorded and asserted

> _2026-11-24 · test/blong-int-adapter · done · sha256:030581af2751_

`kafka-perf.md` beside this package documents the cluster, the message shape, the method and the
accepted numbers; the test reads them (from the file or a constant beside it) and fails above them,
printing the measurement so a regression is visible in the log rather than inferred.

- verify: the numbers in the report match the assertion; a deliberately slowed consumer fails the
  test in a scratch run.

Done: `kafka-perf.md` sits at `test/blong-int-adapter/kafka-perf.md` — moved out of `plans/`, which
is not committed — and records three scenarios (bursts with silence, produce-then-consume, and the
distribution report), the measured numbers and their thresholds. The group prints the report and
attaches it to Allure.

### T-808 — One produce per burst run takes 1.5 s and nothing explains it yet

> _2026-11-24 · test/blong-int-adapter · done · sha256:f73505126eef_

Every run of the burst measurement records exactly one `message.send` of about 1500 ms among ~600,
and it is not the first send after a silence: the report names its position
(`slowest send: 1503 ms (burst 4, position 19, session 0)` in the observed runs) while
`first send after silence` stays at 2–59 ms and the five sends right after it are under 5 ms. It is
counted (`sends over 100 ms`) and published rather than asserted, because one stall in 600 with no
cause is a fact to report, not a threshold to fail a suite on. Find it: compare a run with the
consumer watch removed (producer only), then with `message.send` replaced by a fire-and-forget
produce, then on a two-node broker, to separate the event loop, the producer's poll and the broker's
log flush. When it is explained, either it disappears or it becomes a threshold with the reason
written beside it.

Explained: the watcher stopped when its count was reached and closing the consumer blocks the
process for 1500 ms, which landed inside the send window. The reader is now closed after the last
send and topicWatch defers the close to the next tick (F-834); the burst run reports zero sends over
100 ms.

### T-1332 — Verify generated procedure round trip against real MySQL

> _2026-12-18 · test/blong-int-adapter · done · sha256:6673b21ccd8d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

Extend the MySQL integration suite (`mysql/meta/type/schema.ts`, a test model with
`storedProcedure: true`, its related table and the sql adapter imports) to cover schema sync
creating the procedure, generic `add`/`edit`/`get` through it with aggregate/envelope shapes,
generated ULID/UUID keys, binary and date columns, empty resultsets, host-scoped edit/delete
refusal, rollback and error resultset mapping, and idempotent second sync. Cover the core helper
paths too: a resource-backed model creates its `core_type`/`core_resource` rows via the helpers,
edit renames the resource, and an edge-bearing model reconciles `core_triple` and bumps the path
generation counter. Add an ad-hoc or custom chain integration case that creates, calls and drops a
random-named procedure. Verify the generated `.sql` matches the synced procedure definition and that
core helpers sync before generated procedures.

- verify: `cd test/blong-int-adapter && blong-dev test "mysql.test.ts"`

Added MySQL crud/doc/assign models, sqlMultiCrudProbe and testMysqlMultiCrud; mysql.test.ts passed
49 tests against real MySQL covering round trips, cleanup, artifact comparison, re-sync and ad-hoc
execution.

### T-1552 — Extend MySQL integration for CRUD, types and ACL

> _2026-12-21 · test/blong-int-adapter · done · sha256:7e0306bf0bba_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

In the existing `test/blong-int-adapter/mysql` suite, add scenarios for resource-backed rows, graph
edges, ulid/uuid keys, date/binary/JSON columns, ordering and pagination, display-name joins, audit
stamping/stripping, ACL filter/check predicates and not-found/duplicate failures. Assert stored
values and returned shapes against the real MySQL backend. Target the large unused `exec`/mapping
branches in `adapter/server/knex.ts` and `adapter/impl/acl.ts`.

- verify: `../../test/integration/wait.sh mysql && blong-dev test` in `test/blong-int-adapter`; run
  with `adapter.mysql`.

Extended testMysqlCrud with date/JSON column round-trip through generic CRUD; extended
testMysqlResource with duplicate ULID and missing-row checks; added sql.guarded ACL integration
(test.mysql.acl) proving allow/deny record checks and correlated filter against real MySQL;
adapter.mysql suite passes 54 tests.

### T-1553 — Cover generated multi-crud procedures in MySQL

> _2026-12-21 · test/blong-int-adapter · done · sha256:3c36f712f3bc_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

Extend the MySQL suite for schema sync and generated procedure bind/execute/response assembly,
including details, auto-increment keys, resource edges, missing-detail and failure cases. Cover
`adapter/schema/knex/multiCrud.ts`, `multiCrudExec.ts`, `procedure.ts`, `schemaMysql.ts` and the
knex procedure call path.

- verify: `../../test/integration/wait.sh mysql && blong-dev test` with the MySQL group; check the
  new procedure lines in the merged report.

Verified existing testMysqlMultiCrud (schema procedure sync/idempotent artifact compare, aggregate
add/get/edit, generated keys, empty details, host-scoped rollback, resource/edge models, ad-hoc
failure/drop) runs green against real MySQL in the adapter.mysql suite.

### T-1564 — Add fake GitHub server integration tests

> _2026-12-21 · test/blong-int-adapter · done · sha256:31d148d91448_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

Point the GitHub adapter at a local HTTP fake (CI has no GitHub token backend) and exercise issue
and release operations, pagination, missing parameters, and 404/410/401/403/422 mapping. Keep the
existing unit test's Octokit stub as a fast check, but make the integration path prove the adapter's
real start, baseUrl and error wiring.

- verify: `cd test/blong-int-adapter && blong-dev test` with the GitHub group; check `github.ts`
  uncovered branches.

Added local fake GitHub HTTP server and github.test.ts entry; covers issue/release CRUD, comments,
pagination params, GraphQL issue delete, auth header, missing parameters and
404/410/401/403/422/generic mapping through real Octokit baseUrl wiring.

### T-1563 — Add local webhook and Viber receiver integration tests

> _2026-12-21 · test/blong-int-adapter · done · sha256:e29872e4e423_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

Add a local fake HTTP receiver and `sim` layer to `test/blong-int-adapter` for `adapter.webhook`,
covering `mode: 'server'` versus `mode: 'reply'`, configured acknowledgement, challenge/
url_verification, duplicate request ids, signature identity, raw body, message and server hooks,
detached destination failure, body limits, and headers/query. Add the Viber message/ identity
handlers, because CI has no Viber backend. Issue #559 builds the scripted Slack person and drives
the real Slack webhook and Block Kit paths through `realm/blong-chat`; leave those scenarios
to #559, reuse its `slackSim`/`testSupport` helpers for any remaining Slack edge case, and do not
build a second Slack fake.

- verify: `cd test/blong-int-adapter && blong-dev test` with the webhook/Viber groups; check
  `webhook.ts`, `viber.ts` and `viber/*`.

Webhook and Viber inbound/outbound integration tests added in test/blong-int-adapter
(webhook.test.ts): 7/7 checks pass and lint passes.

### T-1562 — Extend real-backend adapters with failure and edge paths

> _2026-12-21 · test/blong-int-adapter · done · sha256:841394879a4b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

Extend the existing real MySQL/Mongo/Redis/S3/Kafka/Vault/Keycloak/k8s integration tests where the
merged report still shows whole functions unvisited: k8s watch, apply and error mapping; Kafka
rebalance, restart, timeout and feed paths; Keycloak token/auth and error responses; Vault
auth/error paths; and Redis/Mongo/S3 object or key edge cases. Prefer adding scenarios to an
existing capability over creating new packages. These are real backends, not sims.

- verify: `../../test/integration/wait.sh <service> && blong-dev test` for each changed capability;
  compare the adapter's lines/functions in the merged report.

Added edge-path integration tests for k8s (apply/watch/errors), Kafka (offsets/idempotent
create/headers/errors), Keycloak (token/auth errors/conflict), Vault (missing secret/mount
lifecycle), Redis (multi-key/publish/sub.watch/errors), MongoDB (collection
routing/projection/upsert/update/delete), S3 (stream/range/copy/bucket/errors). All seven
capabilities pass against the local backends.

### T-1456 — Verify HTTP and Kubernetes integration adapters against local backends

> _2026-12-20 · test/blong-int-adapter · done · sha256:21f0644a8a1e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

Run the HTTP adapter tests (sim-backed) and the Kubernetes adapter test (uses the local k3d cluster)
after all upgrades. If Keycloak is reachable, include `keycloak.test.ts` because its server adapter
also uses `got`; if a required backend is unavailable, report the skipped case with the missing
service rather than claiming it passed.

- verify: `cd test/blong-int-adapter && blong-dev test http.test.ts k8s.test.ts`

test/blong-int-adapter http.test.ts + k8s.test.ts passed (8 tests total) against local sim and k3d
cluster; keycloak.test.ts also passed 49 tests.
