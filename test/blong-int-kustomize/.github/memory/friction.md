# Frictions — test/blong-int-kustomize

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `test/blong-int-kustomize`; anything cross-cutting belongs in the
repository-root memory.

## Open

### F-474 — The kustomize e2e asserted a pass's work before any pass read the switch

> _2026-10-10 · test/blong-int-kustomize · open · sha256:b388309b6993_

Three CI runs read `0 obsolete, 0 deleted` from the operator and treated it as a prune that never
happens. Those passes were reconciling the declaration from _before_ the switch, because the runbook
applies the switched-off tree and asserts the operator's removal in the same run: the operator reads
the CR at the start of a pass, which is up to a resync interval later. The artifact settled it -
`status.deployments` still named mysql and the CR carried `services: {mysql: false}` two seconds
after that pass's own timestamp. The lesson is that a check of a reconciler's outcome has to wait
for the reconciler's precondition first, and to say which of the two it was waiting for; otherwise a
whole investigation chases a defect that no run has exercised.

### F-478 — Nothing applies a split tree's declaration, so the operator kept a stale one

> _2026-10-11 · test/blong-int-kustomize · open · sha256:17c28f69618c_

Moving the declaration to `example/` (D-507) took it out of every kustomization, and the runbook
that used to declare a suite by applying the tree stayed green: it applied base and overlay, the
pods rolled out, the login round trip answered, the exit code was 0. What it no longer did was tell
the operator what to run, so the operator reconciled the declaration an earlier run had left —
`spec.services: {mysql: false}` — and the run verified only the objects the tree itself carried. The
trail was in the cluster and nowhere in the log: the suite's Deployments had no `envFrom`, the
credentials Secret was missing from the tenant namespace, the reconcile line said
`obsolete: 7, deleted: 0` where a converging pass deletes. Read the CR's spec against what the
generation was given before trusting a green deploy.

### F-479 — A local cycle rewrites the committed tree, so the checkout is never clean

> _2026-10-11 · test/blong-int-kustomize · open · sha256:6bcc6b8948a5_

The runbook's `TREE` defaults to the suite's committed `system/kustomize`, because that tree is the
runbook's own output and a reader compares it between revisions (D-475). A cycle that published an
artifact therefore leaves the base's templates with the concrete version where the committed form
has `PLACEHOLDER` — with no digest the version _is_ the artifact identity, so the placeholder rule
covers every occurrence of it — plus the digest and the spec hash in the example declaration. Two
files and a CR, on every run, in a tree whose committed form is the artifact-free one. Set
`TREE=/tmp/...` for a cycle whose point is verification.

### F-482 — A runbook variable that only worked when it was the default

> _2026-10-11 · test/blong-int-kustomize · open · sha256:03a9be40d9a1_

The runbook deletes its tree and applies its overlay, and both use `TREE` — but the generation it
runs between them never passed that path to the framework, so the two agreed only while `TREE` was
`system/kustomize`, the directory the CLI defaults to. Pointing it elsewhere emptied a path nobody
then wrote, and the apply answered that the directory does not exist after a generation that
reported success: a run whose point was to keep the checkout clean failed in the apply instead, and
the tree it _did_ write landed in the committed path, which is how a scratch run dirties the
repository. The output directory is an argument, and a variable that deletes and applies a path has
to be the one the generator is told to write — `suiteTreeGenerate` passes it now.

### F-483 — The deploy half of the runbook needs the suite's folder as its cwd

> _2026-10-11 · test/blong-int-kustomize · open · sha256:e464ed236a0f_

`suite deploy --cluster=…` resolves its entry — `SUITE_ENTRY`, defaulting to `./index.ts` — against
the caller's working directory, and leaves the process there because the framework reads a package's
configuration relative to where it was started. Run from the repository root it asked the framework
for `/home/kalin/work/blong/blong/index.ts`, which does not exist:
`No entry point found in /home/kalin/work/blong/blong`, after the artifact had been fetched and the
tree written. The whole-run entry hides it because its machine half stands in the suite; the pattern
doc now says where to stand, and `SUITE_ENTRY` is the way to say it from elsewhere.

### F-614 — The migration check waited on the oldest failed attempt

> _2026-10-27 · test/blong-int-kustomize · open · sha256:89568978a75e_

migrationStepRan took the first migrate-named Job from kubectl get jobs -o name, which is the oldest
attempt, and waited ten minutes on one that had already failed while the current attempt was
Complete. The run must pick the newest by creationTimestamp and hand kubectl the job.batch/name
spelling; the selection is now a pure latestMigrationJob with a no-cluster test.

### F-708 — A framework change needs BUILD_IMAGE, a suite change does not

> _2026-11-10 · test/blong-int-kustomize · open · sha256:1fd1d582aee5_

A cycle run with BUILD_IMAGE=0 ships the suite artifact and reuses the framework image, so a change
in core/blong-gogo never reaches the cluster: the realm's own files come from the suite volume under
/opt/deploy/suite, while the runtime that reads them is baked into /opt/blong inside
docker.io/library/blong-gogo. The symptom is the worst kind — the same intent list, the same config
and the same database gave a correct pass locally and complete silence in the cluster, because the
pod was running the older port code, which had no start-up pass and therefore no log line to miss.
Nothing in the runbook output says the image was reused, and the deploy still reports done. The
lesson: when a local run behaves differently from the cluster, check the path of the file the stack
trace names, and pass BUILD_IMAGE=1 whenever the change touched core/blong-gogo or another package
the image carries. The port now logs one line per pass naming the account store and the accounts it
resolved, which turns the same difference into a visible one.

### F-711 — A local cycle run fills a deployed database with the dev seeds

> _2026-11-10 · test/blong-int-kustomize · open · sha256:2e50e87d4049_

The three suites were first brought up with a local cycle run, whose fill step carried the dev
intent, so the database adapter's dbTest layer ran against the deployment's own schema: six fixture
users with testPassword, the ACL-matrix personas and service accounts, and eight gateway
applications with client secrets — all of them values in git — landed in blong-sport, blong-chat and
the suite database. The current CRs carry only the release intent, so a re-fill adds none of them,
but what was there stayed until it was purged by hand. Two of the operator's own accounts were swept
up by that purge and had to be restored: the delete set was inferred from the password pattern and
the seed names, not from the seed that creates each principal, and an account that no seed declares
is somebody's. The lesson is that a cycle run writes to the schema the deployment owns, and that a
purge names the principals to remove rather than the ones to keep.

### F-863 — A derived database name and a forward nobody closed

> _2026-11-27 · test/blong-int-kustomize · open · sha256:d001e810d155_

The runbook's login step asked MySQL for the database `blong-suite-runner` and, when the server
refused it, the step stayed silent for 71 minutes until the workflow cancelled the run — twice at
the same point. Two causes, one line apart. `blong-dev user add` was given no `--database`, and with
none it derives a dev name from the suite and the local account (`<suite>-<user>`, here `runner`)
and tries to create it; the tenant's rc names no database either, because the folder stopped
inventing one after the previous failure. And the port-forward the step opens was held in the
options object _after_ the tool call, so a failure left it unassigned, the caller's cleanup saw
nothing to close, and a live `kubectl port-forward` kept the process alive after the verdict — the
step then waits for its own budget instead of failing, which is what a timeout looks like from the
outside. So the login step now refuses a connection with no database and says which line answers it;
the forward is held before the call, and the caller closes it when provisioning throws; the tenant
names the database it owns, which is the tenant's answer to give; and `blong-dev user` says out loud
when it derived a name rather than take one.

## Resolved

### F-809 — A workspace tool is not on PATH unless npm run put it there

> _2026-11-22 · test/blong-int-kustomize · resolved · sha256:b63e6593db3e_

The e2e runbook provisions its own login with `blong-dev user add`, and CI started failing with
`blong-dev is not on PATH` even though `@feasibleone/blong-dev` is a declared devDependency of the
package. The dependency was never the problem: `node_modules/.bin` is put on `PATH` by `npm run`,
and CI starts the cycle as `node bin/blongIntKustomize.ts`, so nothing ever did it. Locally the same
call worked because the tool is also linked into the developer's own `PATH`, which is why the
regression could not be seen by running the cycle.

Two things were wrong, not one. The child was spawned with the runner's `PATH` inherited unchanged,
so `blong-dev` could not be found; and the availability gate answered from `process.env.PATH` while
the child it guards was given something else, so even a fixed spawn would have been refused by the
check in front of it. The fix builds the `PATH` a child gets — this package's `node_modules/.bin`
directories, found by walking up from the file, then the caller's — and answers both questions with
that one value.

Worth keeping: a hand-rolled `spawn` is a hole in the seam. Auditing the package for `child_process`
found a second one, the `blong-dev proxy` that makes an MLE answer readable, which would have failed
right after the provisioning stopped failing. And the message the gate printed ("run the cycle from
the repository, where the workspace binary is") was advice that could not work, because the cycle
was already running from the repository.

Fixed in lib/exec.ts: runPath() builds the PATH a child gets (the package's node_modules/.bin
directories, then the caller's), spawnCommand sets it on every child, onPath answers with the same
value, and the hand-rolled blong-dev proxy spawn in lib/checks.ts passes it explicitly. The new
test.script.paths group proves the seam, and the package suite passes under PATH=/usr/bin:/bin where
no blong-dev is installed.

### F-1020 — Published artifact answered 403 because kubectl cp kept 0600

> _2026-12-21 · test/blong-int-kustomize · resolved · sha256:176166b8c582_

The artifact server answered 403 to every fill Job because `kubectl cp` preserved the archive's
`0600` mode from the caller's umask while the nginx worker runs as an unprivileged user. The publish
step now changes the mode of the copied archive to `0644`.

artifactPublish changes the nginx html archive mode to 0644 after kubectl cp; fill jobs download
successfully.

### F-1021 — MySQL liveness restarts failed the suite migration during redeploy

> _2026-12-21 · test/blong-int-kustomize · resolved · sha256:74c658e52a2d_

The integration MySQL pod's liveness probe restarted it repeatedly during the suite redeploy, which
timed out connections and left the `d27841c7` migration Job Failed. After MySQL stayed up, deleting
the failed Job let the operator recreate it and the migration and `BlongDeployment` reached Ready;
this was environmental contention during repeated rollouts, not a suite code failure.

After MySQL stabilised, deleting the failed migration Job let the operator recreate it; migration
completed and BlongDeployment reached Ready.
