# Todo — realm/blong-commander

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`realm/blong-commander`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-067 — blong-commander no longer wires a pod log viewer for k8s items

> _2026-09-07 · realm/blong-commander · open · sha256:e214eca0ec7a_

In blong-commander the pod log viewer is no longer wired for k8s items — they use the generic
`document` viewer after the categories restructure. Re-wiring per-resource-type viewers (pods to
`podLog`) would be a follow-up.

### T-146 — Two explore shots list shared backend data none of their neighbours list

> _2026-09-24 · realm/blong-commander · open · sha256:b597c39d3e68_

The redis-keys shot was made deterministic by collapsing the drilled node, but two others still
capture an unfiltered list from a backend shared with every other suite, and both drifted while the
baselines were swept: explore-access-db-tables (0.46% of the shot, the table rows differ because
other suites create access tables) and explore-vault-mounts (0.75%, the mount rows). Every sibling
source filters to a seeded subset first - vault secrets filter to commander-demo, mongo to admin,
kafka to the seeded message - so the fix is the same shape: filter the access table list to a seeded
subset, and either filter or mask the vault mount list. Until then those two baselines bake whatever
the environment held on the day they were written.

### T-287 — The row filter is invisible in the observed flow

> _2026-10-10 · realm/blong-commander · open · sha256:2aaf80cf4b2d_

`commanderBranchList` reports `rows-listed` with the count the backend answered, before the level
whitelist/blacklist is applied, so a filtered branch draws exactly the same flow as an unfiltered
one. Adding a checkpoint for the selection would change the committed flow artifact that
`observedBranchList.play.ts` writes, which needs the cluster to regenerate, so it was left out of
the change that introduced the filter. Until then the shown count is observable only from the
returned rows.

## Done

### T-411 — Vault and Kafka explore trees list the other job's data

> _2026-10-25 · realm/blong-commander · done · sha256:2f414d877c17_

CI run 634 failed two explore shots in blong-commander, and neither is a UI change: the navigator
tree carries the other job's data. The vault-secrets shot drills into `secret/` and filters the
table to `commander-demo`, but the tree still lists the mount's children, and `blong-int-adapter`'s
Vault tests write `secret/blong-test` — so an extra key appears whenever those tests ran first on
the same cluster. The kafka-messages shot names the topic and filters the message table, but the
message level's tree nodes are labelled by offset, so the eight messages `blong-int-adapter`'s
producer tests append to `blong-integration` turn one child into ten.

The kafka shot had a second difference: two rows carry the seeded value, because the deployment's
`lifecycle.postStart` hook and the `kafka-topic-init` Job both seed the topic and both guard on
reading zero seed messages first — a read-then-produce race that breaks the one-message invariant
D-074 records. One seeder is enough: the postStart hook covers the first start as well as a restart
that recreates the topic, so the Job can create the topic and leave the seeding to the hook.

The shot-side fix follows D-262: collapse the drilled node after filtering, as the redis-keys shot
did, so the tree stops depending on who else wrote to the backend. Both changes need a baseline
sweep of `explore-vault-secrets.png` and `explore-kafka-messages.png`, which has to run where the
tests are compared.

Both shots collapse the drilled node (D-622), and the kafka-topic-init Job no longer seeds, leaving
the postStart hook as the only seeder. Verified with 8 extra topic messages and an extra
secret/blong-test key present: both shots pass. Baselines re-captured.

### T-828 — The s3-objects shot still lists a shared bucket's objects in the navigator

> _2026-11-25 · realm/blong-commander · done · sha256:f65a5c04840a_

`explore-s3-objects` filters the table to `commander/` before the shot, but the navigator is not
filtered by the same input: after `openFirstRowWithChildren` drills the seeded bucket, the tree
lists every object the bucket holds, and `blong-int-adapter` writes into that same bucket. The kafka
shots were hardened for exactly this — the topics table is filtered to the seeded name and the
message shot collapses the Kafka root, because a broker's topic list belongs to every realm that
publishes a feed — so the same two lines belong here: collapse the drilled bucket with
`collapseNodeByLabel` before `toHaveScreenshot`, and leave the breadcrumb as the evidence of the
drill. The other drilled trees were checked and are stable: `kube-system`'s pods, `admin`'s
collections, the `master` realm's users and the access schema's tables are not written by another
suite, and the vault and redis shots already collapse their expanded node.

explore-s3-objects now collapses the S3 root before the shot, so the navigator no longer lists the
shared bucket's objects (blong-int-adapter puts test/blong-test.txt in it) — one collapse hides the
bucket list and the objects under it, and the breadcrumb S3 (dev) / blong-integration stays as the
drill evidence. The bucket list itself needed no filter: no test creates a bucket. Baseline
regenerated and the whole file runs 10/10.

### T-1518 — Type commander gateway parameters and rows

> _2026-12-21 · realm/blong-commander · done · sha256:c89bc13ff2ae_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Replace the nine `type.Unknown()` sites in `realm/blong-commander/gateway/commander/*.ts` with
shared list/paging types, a scalar node record type (`string | number | boolean | null` values plus
an open record where raw rows can arrive), a `source`/`action` contract and typed `items` rows. Keep
the opened leaf content an explicitly documented open payload where the backend owns its shape, and
test the gateway schemas against the orchestrator handlers.

- verify: `node --run ci-test` in `realm/blong-commander`

All commander gateway validations use typed rows, source/action contracts and documented open leaf
records; 22 tap tests and lint pass.
