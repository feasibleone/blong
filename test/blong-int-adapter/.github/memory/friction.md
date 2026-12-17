# Frictions — test/blong-int-adapter

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `test/blong-int-adapter`; anything cross-cutting belongs in the repository-root
memory.

## Open

### F-530 — A package whose ci-test fails before its tests produces no report

> _2026-10-15 · test/blong-int-adapter · open · sha256:7b38bc23a421_

`blong-int-adapter` has produced no test report in CI for a long time — the published page for run
620 is a 404, `ci-report.md` from run 557 lists it as "—" with coverage only, and the committed
`metrics.json` from the same run carries `coverage` for it and no test counts. Its `ci-test` gated
the whole run behind `test/integration/wait.sh && blong-dev test`, so whenever the waiter gave up
(it waits for _all seven_ deployments in a job that runs every project's tests on one runner, budget
180s) the tests never started and `.ci-report/` stayed empty. Nothing downstream could tell that
apart from a package that has no tests: the CI report aggregates the packages that _did_ report and
counts the rest as "produced no test report", so a package whose e2e suite silently never ran looked
exactly like 38 packages that legitimately have nothing to report.

A second way in is Rush's own behaviour: a bulk command skips the dependents of a project that
failed, so `blong-gogo`'s failing spawn test in runs 618 and 619 also kept every package depending
on it, this one included, from running any test.

The chain now reads `rc=0; wait.sh || rc=$?; blong-dev test || rc=$?; exit $rc`: the tests run
whatever the waiter decided, so the package always publishes a report, and a waiter that timed out
still fails the package (its own output names the deployment that never became ready). The second
half — a package that reported nothing being indistinguishable from one that has nothing to run — is
closed by the report naming every project that has a `ci-test` script and no report for the run,
with the two ways in told apart: the command ran and stopped, or Rush never started it.

### F-831 — A stream-mode Kafka port answers topic calls with its own codec, so the assertions were vacuous

> _2026-11-24 · test/blong-int-adapter · open · sha256:ac68fefed1db_

`test/blong-int-adapter`'s Kafka group attaches `broker`, a **stream** instance, so
`brokerTopicList` and `brokerTopicFind` never reached the adapter: a stream-mode port encodes the
call, produces it and reads its own message back, and the codec's answer carries no `items`, so the
assertions `Array.isArray(result.items ?? [])` passed over an empty array while the log said `1..0`
— a group that tests nothing and looks green. The new operations need `exec`, so the measurement
gets its own `telemetry` instance in admin mode; the older two tests are still vacuous and are a
todo (T-806). The lesson: a port in `stream` mode routes _every_ triple through the broker, so a
topic operation has to name an admin instance, and a test whose assertions can pass on `undefined`
is not a test.

## Resolved

### F-120 — `NoSuchBucket` after a cluster restart was an ephemeral MinIO volume

> _2026-09-10 · test/blong-int-adapter · resolved · sha256:829eb251f1ea_

`test/blong-int-adapter/s3.test.ts` failed with `NoSuchBucket` for `blong-integration` while the
terminal showed only `Alarm clock` and exit 142. Neither the test nor the restructure was at fault:
`minio-deployment.yaml` declares no `volumeMounts` and no `persistentVolumeClaim`, so `/data` is
container-ephemeral (mysql, mongodb and keycloak do have PVCs). The k3d cluster had restarted, the
MinIO container had died uncleanly (Exit 255, Reason `Unknown`) and came back with an empty `/data`
holding only `.minio.sys`, and the one-shot `minio-bucket-init` Job was still `Complete` from 2d19h
earlier, so nothing recreated the bucket.

Re-running the documented init job fixed it and the suite passed 15/15: delete the
`minio-bucket-init` Job in the `blong-integration` namespace, then
`kubectl apply -k test/integration/`.

Exit 142 is SIGALRM, not a process error: here the harness timeout fired because the first failing
group left `Watch: operation "run test groups" still running (progress 1/3)` hanging, which buried
the real error. When an integration test fails right after a cluster restart, check the backend's
data (`kubectl exec deploy/minio -- ls /data`) before suspecting the test.

### F-121 — The Kafka seed Job needed a message probe, not a topic probe

> _2026-09-10 · test/blong-int-adapter · resolved · sha256:5358d07b88f6_

Making the seed Job idempotent took three attempts. Guarding on the question 'does the topic exist?'
looks right and silently skips re-seeding after a reboot: `kafka-deployment.yaml` has a
`lifecycle.postStart` hook running `kafka-topics --create --if-not-exists`, so every container start
recreates an empty topic, and the topic exists while the seed message is gone. The guard has to test
for the message.

Probing with `kafka-console-consumer --from-beginning --timeout-ms 3000` reported zero messages even
though messages were there: it exited with `TimeoutException`, because `--timeout-ms` maps to the
request timeout and a group-based consumer must first wait out the broker's
`group.initial.rebalance.delay.ms` (3000 ms by default), so the probe looked like 'no seed' and
seeded a duplicate on every run.

`kafka-console-consumer --partition 0 --offset 0` reads the partition directly with no consumer
group, and is therefore fast and deterministic; that is the form the Job uses now. Verified both
ways: after `kubectl rollout restart deployment/kafka` (an empty topic, the real post-reboot state)
the Job seeds exactly one message, and a second run logs 'Seed message already present' with the
count still 1.
