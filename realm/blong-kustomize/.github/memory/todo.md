# Todo — realm/blong-kustomize

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`realm/blong-kustomize`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-209 — Exercise rollback and a registry-based image variant on the cluster

> _2026-10-05 · realm/blong-kustomize · open · sha256:a38081c37cba_

The live k3d run proved the deploy, the seed and the read-only mount across two nodes. Re-applying
an older tree to roll back, and a registry-based image with imagePullPolicy Always, are still
unproven.

### T-233 — Confirm the operator shape before the RBAC manifests move

> _2026-10-06 · realm/blong-kustomize · open · sha256:0d882d14f10c_

Phase 15 A1, the operator's manifests (blong-operator in blong-system, cluster-scoped rights for the
CR and its status, a Role and RoleBinding per tenant), is blocked on the confirmation described in
D-395. Until it is answered the tree keeps emitting one operator per suite, and A2, the static
names, cannot decide whether the operator's name is fixed or derived from the suite.

### T-258 — The operator serves the read API; the page is the half left

> _2026-10-06 · realm/blong-kustomize · open · sha256:d66f996ead2e_

Decided by the user: the operator serves the deployment realm's read API, because it already runs
the realm and holds the namespaced read rights. Landed: the operator's container declares its RPC
port (declared because a Service has to name something to send to) and the install tree publishes
services/blong-operator.yaml - ClusterIP on 8091, selected by the operator's own instance and
part-of labels, so another namespace's operator is not selected by it. The address therefore belongs
to the cluster rather than to a tenant, which is the same reason the operator is installed once, and
it is the only shape that works: an Ingress backend has to be a Service in its own namespace and a
selector is namespace-local, so a suite's portal cannot front the operator and an ExternalName alias
is not routable as an ingress backend. The tree asserts the Service, its selector and its port. What
is left is the browser half rather than the API half: the page that reads that address needs a
bundle (the realm has index.html and a browser entry, so the vite build exists as a step) and a
static root served by the operator, and a tenant reaching it needs either an install-level host or
the page served by the operator's own gateway.

### T-270 — A released suite cannot be logged into by a human

> _2026-10-07 · realm/blong-kustomize · open · sha256:1232196ae4a1_

The e2e login check needs a credential a deployed cluster was seeded with, and nothing seeds one:
the production seeds the upgrade intent runs create no admin whose password anybody knows, and the
service-account route does not work either because the login realm's OIDC configuration does not
name the cluster's issuer, so a TokenReview token is refused with rpc.oidcBadIssuer, OpenID issuer
https://kubernetes.default.svc.cluster.local is not supported. Either seed a production admin
credential through the owning realm or configure the issuer for the operator and the suite, so that
the deployment page and the portal are reachable by a person.

### T-271 — Deployments whose rc files were never read need checking after the BLONG_ENV fix

> _2026-10-07 · realm/blong-kustomize · open · sha256:52fc95b78ed4_

The generator now sets BLONG_ENV to the deployment intent list, so rc files a deployment mounts are
read for the first time. Anything that was written expecting the namespace to be the config name,
and any behaviour that silently fell back because the pair or the cross-deployment settings were
absent, should be re-checked on a cluster: the migration Job in particular, whose own env has no
BLONG_ENV at all.

### T-273 — A relative gateway.static.root crashes the port

> _2026-10-08 · realm/blong-kustomize · open · sha256:44b060f816f8_

Found while adding the static-root accessor. `@fastify/static` requires an absolute `root` and
throws FastifyError "root option must be an absolute path" at start, so a suite that names `dist` or
`./dist` in its release block takes the whole process down rather than serving nothing, while the
plugin own default (`path.join(process.cwd(), "dist")`) is absolute and works. Either the plugin
should resolve a configured root against the process working directory, the way its default already
does, or the config schema should refuse a relative one with a message that says so; the first is
one `path.resolve` in `core/blong-gogo/src/static.ts` and the second is a schema change. Nothing
names a relative root today — the suite absolute path is what the e2e covers — which is why it was
found by a test fixture rather than by a deployment.

### T-278 — The operator rollout wait runs before the restart that would fix it

> _2026-10-08 · realm/blong-kustomize · open · sha256:b7d8957e01fc_

k3d-e2e.sh waits for the operator's rollout right after applying the install tree, to keep the stale
pod from writing the key pair it knows over the one just renewed, and REFRESH — which is what
replaces that pod — comes later. A pod already in a crash loop therefore blocks the run for the full
300s timeout and fails it before REFRESH is reached, even though the tree, the image and the
artifacts are all current, which is the trap F-439 records. The wait is worth keeping and worth
reordering or softening: the meaningful assertion is the one after REFRESH, since that is the pod
the tenant tree is generated by, so a failure before it can report what the restart was about to
fix. Either restart the operator as part of the apply (the refreshed image is already imported by
then) or tolerate the timeout here and let the post-REFRESH wait be the one that fails.

### T-283 — A changed Job cannot be re-applied over a failed one

> _2026-10-09 · realm/blong-kustomize · open · sha256:80ef4a0df474_

A Job pod template is immutable, so `kubectl apply` refuses a tree whose migration container changed
while the previous attempt is still there, and the run fails at the apply instead of retrying the
step. The operator has an update path that knows how to replace an attempt; the runbook applies
plainly. The smallest fix is `kubectl delete job --ignore-not-found` before the apply, and it should
be decided together with whether a failed attempt keeps its pod for a reader.

### T-284 — The artifact volume is replaced in place; an atomic swap would remove the race

> _2026-10-09 · realm/blong-kustomize · open · sha256:9340f4a48f1b_

The prefetch unpacks into the version directory itself, so a reader that is already attached can see
a tree being rewritten, and the marker only narrows that window. Unpacking into a sibling directory
and swapping it in with two renames would hand readers either the old complete tree or the new one,
and a consumer whose hostPath type is Directory would hold its pod until the swap lands. It needs a
decision about the leftover directory on each node (retention, disk), and it changes the volume
layout the operator and the CRD describe.

### T-292 — Two entries share a title, so the index and audit read them as one

> _2026-10-10 · realm/blong-kustomize · open · sha256:240937f5f9b9_

memory audit reports the duplicate title 'a stale cr shaped the tree, and the realm believed it'
held by two entries (F-404 and F-405) in the blong-kustomize friction file, which is why one of them
is invisible in the index and why either lookup lands on the other. Give each entry a title that
says what its own failure was, through memory edit --title, and re-run memory audit to confirm the
count of duplicate titles falls to zero. Found while recording the seed policy (D-487); unrelated to
it, and the audit's 43 dangling references are a separate matter, since closing a todo removes it
and leaves every reference to it dangling by design.

### T-299 — Let the suite's own pass read the base it ships, not only a CR pass

> _2026-10-10 · realm/blong-kustomize · open · sha256:38cfbb7d4511_

kustomizeSuiteGenerate — the child a CR pass runs — now copies the base the artifact carries and
generates only the overlay, materializing the two into the objects the pass compares. The other
origin inside kustomizeReconcileRun, a suite's own realm running against a cluster, still builds its
tree from the registry in-process, so it derives the design from the image it runs rather than from
what was deployed. Give it the same treatment when a case needs it: read the base beside its own
entry, generate the overlay for this deploy, and materialize.

### T-300 — A pass whose generation fails leaves the previous status standing

> _2026-10-10 · realm/blong-kustomize · open · sha256:d2a06900492a_

The operator's passes were failing on nodes is forbidden while the CR kept reading Ready from the
pass that last succeeded, because the status is written only once the tree materializes. Report a
generation failure in the CR's status — the phase and the reason — so that a reader, and CI's own
wait for the phase, sees the failure rather than the last success. Until then, an assertion on the
phase alone cannot distinguish a converging operator from a stalled one.

### T-302 — A bound PersistentVolumeClaim cannot be applied a second time

> _2026-10-10 · realm/blong-kustomize · open · sha256:c31a47e0efec_

A pass that owns a claim the cluster already bound fails with spec is immutable after creation,
because the generated spec differs from the bound one — volumeName and storageClassName, which only
the cluster can fill. Decide how a pass should treat an existing claim: skip it when the spec
differs only in fields the cluster writes, or report it as a divergence rather than as a failed
step, so one claim cannot hold a whole pass in Failed.

### T-320 — A fill that dies leaves a reader waiting with nothing to see

> _2026-10-11 · realm/blong-kustomize · open · sha256:f8863f2a7ed8_

The fill template gives its container 512Mi, a constant, while the suite artifact is 653 MB, so a
reader that needs more room than the limit is killed part-way: it leaves a half-written .staging
directory, publishes no identity, and every pod that reads the volume waits with nothing to see. The
suite rollouts reported one old replica pending termination for as long as the run lasted, which
reads as a slow cluster rather than a failed fill — and a fill Job whose attempts are recorded as
Completed makes it worse, because the Job looks green while the node is empty. The reader streams
now, so this artifact no longer needs the room, but the limit is still unrelated to what it unpacks
and the failure is still silent. Two things to decide: derive the limit from the artifact, or make
the fill Job fail loudly when its identity is not on the node after it exits — and whether a reader
should wait on a hostPath of type Directory at all (T-284).

### T-324 — Serve what the portal calls, then commit the cluster page test

> _2026-10-11 · realm/blong-kustomize · open · sha256:6b96834d252a_

The page is served, logs in, and stops on one call. Landed and verified: the realm has a real build
(vite build emits dist, which the realm's build script previously did not), the operator's release
block names that bundle as its static root, blong-server is a dependency of the realm (it must be,
or the artifact cannot carry it), the container runs with --server.orchestrator
and --server.adapter=false, and a dev-cluster cycle is green with the page served from the artifact
through a port-forward. What remains is one call: the portal asks the gateway for
/rpc/subject/object/schema and the gateway answers 500 TypeError fetch failed, so the call is still
routed out of the process rather than resolved in it, and the content area stays empty. Three things
learned on the way, each worth knowing before the next attempt. An install tree's plan carries no
selectors for the operator (its deployments list describes a tenant's), so building the operator's
command line from plan.deployments produced an empty list and activated nothing — the selectors have
to be named. Activating the layer in the entry's config (server: {orchestrator: true}) did not take
effect for the framework-attached realm, while the command-line flag demonstrably changed behaviour
locally, so the flag is the working mechanism and the deny (server: {adapter: false}) is the one
that _did_ work in a config: it is what stopped the realm CLI's keys-ensure dying on Unknown
database. And the realm appears under two spellings (T-238), which is why the selector is spelled
server.orchestrator: that is what the plan computed and what the local run responded to. The replay
spec is playwright.cluster.config.ts plus test-cluster/deployments.play.ts.

### T-330 — An existing key Secret never gains the realm session key

> _2026-10-12 · realm/blong-kustomize · open · sha256:6fa0018c87e3_

`kustomizeGatewayKeysEnsure` reads the Secret first and creates it only when it is missing, which is
deliberate — a key that already exists is what keeps sessions alive across a redeploy — but it also
means a deployment whose Secret predates this change never receives `kustomize.login.session.key`,
and the mint then refuses with `sessionUnconfigured`. The dev cluster was fixed by deleting
`gateway-keys` so a pass recreated it. A real upgrade needs the ensure to notice a document that
lacks the field and rewrite it with the SAME pair (not a rotation), which is a decision worth being
deliberate about because the same code path would then be the place a future key rotation happens.

### T-331 — Rebuild the realm browser bundle as part of a delivery

> _2026-10-12 · realm/blong-kustomize · open · sha256:3132f29e61de_

`test/blong-int-kustomize` has a `--build-suite` step whose docstring promises the browser bundle,
yet a realm `dist/` a day old was served through two cycles, which cost two verification cycles and
sent me looking for a bug in the action params and the gateway validation instead of in the build.
Either the step does not run `vite build` for the realm or its output is not the `dist/` the
artifact carries, and either way a stale bundle is invisible: the server code in the same artifact
is current, so everything that can be checked from the server side passes. Next: make the cycle
build the realm bundle (or fail loudly when `dist/` is older than the sources), so a delivery cannot
ship a stale UI.

### T-452 — Gate the committed kustomize trees against the generator

> _2026-10-27 · realm/blong-kustomize · open · sha256:fe44aa743a28_

Nothing checks that a committed kustomize tree is what the generator would write today, so a tree
drifts by a version, keeps an object another rule moved to the overlay, and misses a flag a realm
gained — all of it invisible until someone regenerates by hand. The gate should mirror blong-dev
docs check: regenerate each committed tree (git ls-files | grep -E "system/(kustomize|operator)/" to
find them: suite/blong-suite, realm/blong-sport, realm/blong-kustomize/system/operator) into a
temporary directory with the same flags the package documents, compare the base half file by file,
and fail on a difference while naming the file and the command that would fix it. The overlay half
is ignored, so only base/ and the service folders are compared. Wire it into blong-dev lint-staged
for a change touching generator.ts, plan.ts, materialize.ts or any system/ path, and into CI so a
stale tree is red rather than noticed months later by a release.

### T-485 — Re-run the switch-off e2e step after the plumbing fix

> _2026-10-28 · realm/blong-kustomize · open · sha256:0d5806031420_

The fix for the switch-off composition (D-664) is proven by a unit case that generates a base with
the service brought and the overlay from the switched-off declaration: it failed with the exact
error the runbook's operator log carries and passes now. What has not been re-run is the live path —
`SERVICE_OFF=mysql node test/blong-int-kustomize/bin/blongIntKustomize.ts suite deploy` against a
k3d cluster with a published artifact. Run it once before trusting the workflow green, and watch for
the second half the unit case cannot see: the pass that follows must now prune the mysql credentials
copy from the suite namespace and keep the workload, claim and Service in blong-services.

### T-607 — Harden the install tree generation and the operator image default

> _2026-11-03 · realm/blong-kustomize · open · sha256:011c6cbf1ef9_

Two gaps are left around the operator's deployment, both found while making its release deploy
itself. First, `npm run sync-install-tree` rewrites `system/operator/local` as well as `base`, and
the overlay carries the working copy's version plus the in-cluster file-server URL, so regenerating
the base silently moved the running operator's artifact identity from 0.4.0 to 0.5.0. Either the
command should write the base alone, or the local overlay should be written only by
`npm run deploy`, where the deploy's own version and artifact are the point. Second, the operator's
plan carries no suite.frameworkImage, so a registry pass falls back to the ghcr default and a
release must name the image or the tree it applies silently moves the operator onto another image;
the release path does name it, but a pass that names nothing should refuse rather than default.

### T-609 — tenant UI pages whose realm is not deployed answer 404 or 500

> _2026-11-04 · realm/blong-kustomize · open · sha256:231ed7ccd55b_

The live suite's Kustomize → Deployments page calls kustomize.deployment.find and receives 404
because the tenant plan deploys no kustomize process, and Observe → Flow calls blong.flow.find and
receives 500 (socket closed) because the blong namespace has neither a process nor a Service. Both
are pre-existing: the browser bundle carries the pages, the deployment does not carry the server.
Decide whether the suite's k8s/release blocks name those realms, or whether the menus come from the
bundle by realm rather than by deployment.

### T-610 — the marine species page answers 500 from a missing fixture handler

> _2026-11-04 · realm/blong-kustomize · open · sha256:20bd730117c6_

Browse Species answers 500 "Knex Error: no operation for (none) in marine.fixture": the model
declares mock: true in demo/blong-marine/meta/db/db.ts, so the browser calls marine.fixture, and the
deployed process carries no meta/fixture handler — the call crosses the gateway and lands on the DB
adapter. The page was already in this state before the asset server; verify whether the mock belongs
to the browser build only, or the release config has to turn it off.

### T-645 — A deployment still has no semantic-log service to read

> _2026-11-13 · realm/blong-kustomize · open · sha256:217d76b35f1f_

A deployed suite runs no semantic-log cluster service, so `blong.*` has nowhere to read from: the
`semlog` adapter falls back to `127.0.0.1:9455`, which no pod serves, and the Observe pages answer
500 even now that the namespace has a process, a Service and an `/rpc/blong` path (@@D-833). The
framework's `release` block says a deployed process never runs the service itself and that it is
deployed once beside the processes whose records it assembles, so the missing piece is that
deployment — `core/semantic-log` ships a service binary and a port, and nothing in the plan emits a
Deployment, Service and volume for it. Decide whether `realm/blong-kustomize` plans it as an
ordinary backing service (the catalog in `services.ts` is where a third-party service is described,
and the plan would then also write the address every pod needs), or whether a suite declares it.
Until then point `blong.semlog.url` at whichever instance a deployment runs, or the pages stay
empty.

### T-830 — Apply a tree's Services before its Jobs, and replace a Job that failed

> _2026-11-25 · realm/blong-kustomize · open · sha256:dd426e4ea916_

Two ordering faults in a reconcile pass, both visible only on a namespace that has never held a tree
(`@@F-852`).

The first is done. A pass writes Services and Jobs together, and the first migration of a new suite
died with `getaddrinfo ENOTFOUND db` while the `db` ExternalName Service it needed was created in
the same second; `APPLY_ORDER` in `apply.ts` now puts Services before Jobs, and `testReconcileGuard`
holds the whole order — identity, then volume, config and secrets, then Services, then the steps,
then the processes, then the Ingress.

The second is a decision rather than a repair. A Job is compared by name and never updated, which is
right for an artifact-named Job and wrong for one that failed: the operator kept reporting
`BackoffLimitExceeded` and never retried, so recovery meant deleting the Job and restarting the
operator, because a pass is triggered by a change of `metadata.generation` and neither action moves
it. But the pass deliberately keeps the failed Job — its events and its logs are what a failed
deploy is read from — and replacing it would delete that evidence every time a pass ran. What is
left is to choose: retry a Failed Job of the same name (losing the evidence, gaining a self-healing
step), or keep it and make the recovery explicit — a verb that deletes and re-creates the step, or a
status that says which command does. The second is closer to what the operator already does
everywhere else, and the entry stays open until that is answered.

### T-834 — Release blong-kustomize so a pass applies the suite's identity

> _2026-11-26 · realm/blong-kustomize · open · sha256:b93e1f2af4c0_

The operator change behind `@@D-1020` reaches a cluster only with a `blong-kustomize` release: the
process that reconciles a tenant runs the realm's artifact, so until that release a pass still skips
the suite's ServiceAccount and the ordering that puts it first. That release now has a second half,
and the provisioning step made it visible: the CRD is install-owned, so a release skips it, and the
installed 0.13.0 schema has no `spec.draft` — a structural schema prunes a field it does not
declare, so a draft declaration applied against it would converge a suite that names no artifact.
`provision` refuses that now and names the two commands that fix it — `npm run deploy` from the
realm, or an apply of `system/operator/base/crd/` (`@@D-1028`). So the release is two steps on a
cluster that already has an operator: publish and let the operator move itself, then apply the
install tree so the CRD carries `draft`. Until then a tenant's declaration stays out of its
`kustomization.yaml`, commented or not listed, because applying it is what the pass refuses. The
tenant's own half needs nothing else: `provision` applied the namespace, the grants, the rc Secret
and `blong-master-key` to the dev cluster, and `kubectl auth can-i` answered yes for the operator's
identity.

### T-847 — Apply the narrowed grant after the new operator image is deployed

> _2026-11-28 · realm/blong-kustomize · open · sha256:7273889ef993_

The code now ships an operator whose `Role` has no `serviceaccounts`, `roles` or `rolebindings` verb
and no `escalate`/`bind`, and a tree that carries no identity, because `provision` writes the
suite's ServiceAccount, its `jobs` Role and the binding into every granted namespace (`@@D-1045`).
The dev cluster still holds the wider grant in `blong-agent`, `blong-suite`, `blong-sport`,
`blong-services` and `blong-chat`, and it has to keep holding it until an operator image built from
this tree is the one running: that image still generates the identity objects, and a pass without
the verbs fails `role.apply`. The order is apply the install tree first (new operator), then run
`blong-kustomize provision` in each tenant folder — it writes the three identity files and narrows
the operator's role in one pass — and then confirm with `provision verify`, which now also asks for
`serviceaccount blong` in every namespace it grants. The local folders under `system/provision/`
were already regenerated with the narrowed rules but nothing was applied.

### T-1339 — Metrics read one backend per Service

> _2026-12-19 · realm/blong-kustomize · open · sha256:ff72d451f532_

The metrics handler resolves the Deployment's Service and fetches `/metrics/history` through cluster
DNS once per page refresh. A Service with more than one ready pod load-balances that request to one
pod, so ring histories from the other replicas are missing. Covering every replica needs either
reading EndpointSlices or pod IPs through a cluster grant for endpoints or pods, then merging the
histories into `sources`; the page and answer already render multiple sources.

### T-1341 — Cluster browse baseline still names dev namespaces

> _2026-12-19 · realm/blong-kustomize · open · sha256:728edecc3d01_

The cluster Playwright baseline (`test-cluster/deployments.play.ts`) is captured against a live
operator, and the spec is skipped unless `BLONG_TEST_TOKEN` is set; `playwright.cluster.config.ts`
is not part of the kustomize workflow. The refreshed baseline selects the blong-suite namespace so
the table rows are the suite deployments the CI kustomize job creates, but the namespace navigator
still lists whatever managed namespaces the developer's cluster holds, including blong-agent and
blong-sport that CI does not have. Regenerate the baseline in CI or pin the cluster's CR set before
relying on it as a CI comparison.

## Done

### T-264 — The suite artifact is 682 MB and carries test output

> _2026-10-07 · realm/blong-kustomize · done · sha256:949ebdd3e47f_

Work out which of those categories the suite's runtime actually needs, exclude test output from the
deploy scenario, and record the resulting size, so the rebuild cycle that verification depends on is
a minute rather than ten.

Closed by the suite artifact policy: sport tree measured about 83 MB (from 1.9 GB) and agent about
63 MB with test output excluded; scenario checks and workflows prevent regression.

### T-277 — The plan resolves no databases, so the init script creates none

> _2026-10-08 · realm/blong-kustomize · done · sha256:40af135ec031_

The generated init ConfigMap is written and mounted, but its content is a comment: the plan reads a
connection's database from the port's config, and blong-suite names its database (blong-integration)
inside the release block of server.ts, which a k3s planning run does not merge — the tree is planned
with the k8s intent while the database name lives in the rc the deployment is released with. A
deployment that points its connection at a generated MySQL therefore finds no database of the name
it dials, and the first thing that notices is the migration Job. Two routes, and the choice is worth
making deliberately: name the databases in the CR (the operator has them and could pass them into
the plan, which is the shape the descriptor's values.initScript already expects), or have the init
script read them at runtime from the rc the pod mounts. The second keeps one answer to what a
deployment connects to, which is the direction the rest of the config model goes in.

Resolved by the override the deployment owns: a service's config takes databases, merged with the
names the plan's connections resolved (deduplicated, connections first). blong-suite names
blong-integration in its kustomize config, the generated init ConfigMap carries the CREATE DATABASE
line, and the request travels in the CR so a reconcile keeps it. Kept rather than removed because
plan.md and the generator's comment cite this id (F-442).

### T-279 — The operator reports obsolete objects and never deletes them

> _2026-10-08 · realm/blong-kustomize · done · sha256:ee993c0e1f38_

A pass computes what the plan no longer mentions and reports the count in
status.lastResult.obsolete, and apply: true means it may change the cluster — but nothing deletes:
switching a service off leaves its Deployment, its Service, its claim and its namespace running, and
the operator counts them as obsolete beside a Ready. Measured on the dev cluster: after the switch
reached the CR, the objects stayed until they were deleted by hand, and two further passes created
nothing, so the plan was right and the cluster was stale. The namespace cannot go either, which is
why obsolete stayed at 1 once the rest was gone. This is a destructive action and a policy decision,
not a missing line: a reconcile that deletes what a declaration stopped naming is what makes a
switch mean something, and it is also what deletes a volume somebody was still reading. Decide the
policy (delete on reconcile, delete behind an explicit flag, or report only and document that a
switch-off is finished by hand) and say it in the CRD's field descriptions, because that is where a
tenant reads what a switch does.

Implemented as decided (D-461): a pass prunes the suite's namespace and nothing wider, prune travels
from the operator's Deployment (BLONG_CONTROLLER_PRUNE=true) through the loop to the pass, the
status reports the count it removed, and the alias a realm's config dials is deleted with the switch
while the workload in a namespace of its own is left and reported obsolete. Kept rather than removed
because three files cite this id, and the next entry would have taken it (F-442).

### T-280 — Generated workloads choose no node, and node-local storage needs one chosen

> _2026-10-09 · realm/blong-kustomize · done · sha256:f28f87d9374d_

The bases carry no nodeSelector, affinity or topology spread, so a generated workload is scheduled
wherever the cluster likes. That is right for a cluster whose storage is network-attached and wrong
for one whose storage is node-local: the claim binds on one node and the pod may land on another,
where the volume is simply not there. The dev cluster does not show it because it has one agent and
every generated claim so far bound there. Two ways to close it, and the choice is a deployment's
rather than a realm's: let a service's config name placement (a nodeSelector and tolerations through
values, which the base renders like any other placeholder), or document that a generated service is
for clusters whose class is portable and leave node pinning to an installation that needs it.
Recording it rather than picking, because the second answer is legitimate and the first is a schema
change to a descriptor that no deployment has asked for yet.

placement now reaches the pod spec, unit-verified and documented; the cluster path is the same one
the labels take

### T-281 — Decide how a deployment obtains a generated service's credentials

> _2026-10-09 · realm/blong-kustomize · done · sha256:662b5842a5f4_

The last piece between a generated service and a deployment that dials it. The alias answers (the
runbook dials mysql by name and connects) and the service is told which database to create, so what
is left is the credentials: a generated Secret lives in the services namespace, and a consumer pod
cannot read a Secret from another namespace, so the values have to travel — a copy the realm writes
into the suite's namespace, or a Secret the deployment already owns and the generated service reads
instead (which the descriptor's credentials.secret override already supports, and which is what an
installation with its own database would do). The first is a mirroring rule the realm would have to
state (which services, when, and what happens to a rotated value); the second needs nothing new and
asks the deployment to keep one Secret in two places. Also open: the realm's config has to name the
alias and the database, which is a suite's own edit rather than a realm change — worth writing down
as the recipe a deployment follows, whichever route is chosen.

the generated credentials Secret is written beside the suite as well, asserted by the runbook and by
CI (D-462)

### T-282 — A pass never sweeps the kinds its tree stopped naming

> _2026-10-09 · realm/blong-kustomize · done · sha256:b0cef996c001_

The prune builds its groups from the resource types the tree names, so a kind that leaves the tree
is never looked up and its objects stay behind. The credentials copy a switched-off service wrote
into the suite's namespace is the case that found it: a Secret, in a tree with no Secret left in it.
Sweep the kinds a suite can own instead, excluding the install-owned ones, and keep version-named
objects out of obsolescence pruning so the volume-retirement step stays the one that decides them.

the sweep covers the kinds a suite can own and version-named objects are left to the retention step
(D-464); verified on the dev cluster, where the credentials copy is now pruned with the switch

### T-317 — k8sVolumes is declared but read by nothing

> _2026-10-11 · realm/blong-kustomize · done · sha256:b3f20a547a88_

The contribution key is in IComponentK8sConfig and in K8S_KEYS, so a realm may declare it and the
planner picks it up, but no reader exists: the plan's deployment volumes come from the profile and
the test fixtures, never from a contribution. Either wire it into the deployments that carry the
realm (the entry already names a size, a mountPath and a storage class) or drop the key, and decide
between the two by asking whether a realm wants a volume of its own at all. Nothing breaks while it
stays unread, because no realm in the repository declares any k8s collection yet.

wired: planFromRegistry merges the contributions into IDeployment.volumes, and the generator's
existing claim and mount emit them; k8sEnv gained valueFrom so a credential can come from a Secret,
and test.plan.find asserts the merge and the field's absence

### T-444 — Carry the artifact digest and framework version in release-notify

> _2026-10-27 · realm/blong-kustomize · done · sha256:a06946f6f78b_

Extend release-notify with artifactDigest and frameworkVersion, patch the artifact member with url
and digest and patch minFrameworkVersion, and update the CLI usage and the testReleaseNotify shapes.

Done: IReleaseNotify and the CLI carry artifactDigest and frameworkVersion; releasePatch writes them
inside /spec/suiteVolume/artifact and as /spec/minFrameworkVersion, and testReleaseNotify covers the
digest-bearing artifact. 117 kustomize tests pass. The live CLI check is deferred to the token route
because the local CR names the locally imported framework image.

### T-445 — Add the token-gated operator release route

> _2026-10-27 · realm/blong-kustomize · done · sha256:f9fc36ed51fe_

Add the token-gated kustomize.release.approve gateway route and the kustomizeReleaseApprove
orchestrator handler, typed expected errors, the BLONG_RELEASE_TOKEN from a blong-operator-release
Secret on the operator Deployment, and the operator ingress with TLS at the host the installer
configures. Republish the operator artifact and install tree, and verify a wrong token is refused
before any cluster call.

Done: kustomize.release.approve is a plain JSON-RPC route (auth false; login would demand MLE),
gated by a constant-time token from BLONG_RELEASE_TOKEN and delegating to kustomizeReleaseNotify.
The three typed errors are declared; the operator Deployment gets an optional secretKeyRef to
blong-operator-release; the install tree is regenerated. A correct token answered 200 updated:true
and a wrong one 401 tokenMismatch with the CR version unchanged; 121 kustomize tests pass.

### T-449 — The committed base pins the image the CR is supposed to choose

> _2026-10-27 · realm/blong-kustomize · done · sha256:bc93bbcb125e_

The split keeps the artifact's identity, the node names and the addresses out of the committed base,
but not the image: `realm/blong-sport/system/kustomize/base/deployments/blong-sport.yaml` carries
`image: docker.io/library/blong-gogo:1`, because the suite entry declares that image and the tree
was generated from it. The operator composes the base the artifact ships with its own overlay, and
the overlay patches only the volume, so a release that names
`ghcr.io/feasibleone/blong-gogo:v1.43.1` in the CR is silently ignored: the first real release
(blong-sport-v0.2.0) fetched the new artifact, ran its migration and reported
`observedVersion: 0.2.0`, while the pod kept running the locally imported image. Fix it the way the
design already states — a base names nothing the plan decides, the image included: `splitWorkload`
should write `image: PLACEHOLDER` into the base and put the real image in the overlay patch
(`containers: [{name, image}]`, which strategic-merge matches by name), and the fill and migrate
templates should do the same so the instance patches carry theirs. Then the runbook's local cycle
patches `docker.io/library/blong-gogo:1` and the operator patches the CR's image, both from the same
rule. Update `aSplitTreeKeepsTheArtifactOutOfTheBase` and the snapshots, regenerate
`realm/*/system/kustomize` and `system/operator`, and prove it with a cycle: the pod must run the
image the CR names.

splitWorkload now writes image: PLACEHOLDER into the base and carries the plan's images in the
overlay patch as containers `[{name, image}]`, which strategic-merge keys by name; instantiate does
the same for the fill and migrate templates. Trees regenerated (sport with the v0.2.0 digest so the
version labels stay real: blong ./index.ts k8s
--kustomize.deploy.layout=split --kustomize.deploy.suiteVolume.artifact.digest=c698f9b1..., operator
with npm run sync-install-tree), snapshot pins
imagesInBase/frameworkImageInBase/frameworkImageInOverlay/deploymentPatch, and kubectl kustomize on
a tree generated with the CR's image renders ghcr.io/feasibleone/blong-gogo:v1.43.1 for every
workload. The live cycle needs a release that carries this generator, because the artifact ships the
code the operator's child runs.

### T-453 — A release publishes no operator artifact to deploy from

> _2026-10-27 · realm/blong-kustomize · done · sha256:fca243e4f60f_

A release publishes the framework image and the suite's artifact, but not the deployment realm's own
kustomize.zip, so the release form of realm/blong-kustomize/deploy.sh has to be handed an artifact
URL that nothing produced — the operator's artifact is only ever built by the CI e2e job into the
in-cluster file server. The work is to add it to the release pipeline the way the suite's zip is
added: build the operator scenario (rush deploy --scenario operator, the same command the runbook
runs), zip it, upload it as a release asset beside the suite's, and let the deployment record carry
its URL so the release form of deploy.sh reads it instead of asking. While there, name the artifact
after the package and its version so two releases cannot collide, and set OPERATOR_ARTIFACT_DIGEST
from the zip so the operator's cache and volume identity follow the artifact rather than the
version.

The realm is a release-please component now (realm/blong-kustomize in release-please-config.json),
so it gets `blong-kustomize-v<version>` tags; a new operator-artifact job in deploy.yaml answers
that tag, builds rush deploy --scenario operator, and attaches `blong-kustomize-<version>.zip`, its
.sha256 and the blong-kustomize.zip alias; .github/deployments.json carries an installer entry
(release prefix, package, scenario, artifact) that resolve skips and both the job and deploy.sh
read; deploy.sh's release form resolves the URL and fetches the digest, so OPERATOR_ARTIFACT_URL is
only needed for a release with no digest asset. Verified: the jq resolver still maps
blong-sport-v0.2.0 to sport and yields nothing for a kustomize or docs tag, the asset names derive
correctly from the record, bash -n is clean, and the workflow parses with four jobs. What only a
real release can prove: the job running, and an install from the published assets.

### T-511 — Honour adapter-contributed k8sIngresses in the plan

> _2026-10-29 · realm/blong-kustomize · done · sha256:1a4a30b47b9e_

planFromRegistry filters k8sIngresses to dispatch ports, so an adapter ingress is dropped in
silence. Resolve an ingress from any application port that declares one, binding serviceName to the
deployment of the realm that owns the port and servicePort to what it declared @@D-680.

planFromRegistry resolves an ingress from any port that declares one, so an adapter's contribution
is read; the same filter also sat in contributionFor and was removed, which is what made the
adapter's k8sPorts reach its deployment.

### T-512 — Publish contributed k8sPorts on the deployment Service

> _2026-10-29 · realm/blong-kustomize · done · sha256:77ca90ed02f5_

The Deployment takes contributed ports while its Service carries only rpc and http, so an Ingress to
a webhook port has no endpoints. Add the deployment ports to the Service beside those two, with the
port name as targetPort @@D-680.

A deployment with ports gets a Service named after itself unless a namespace Service already has
that name, and serviceResource publishes every contributed port beside rpc and http with the port
name as targetPort.

### T-513 — Test webhook reachability in blong-kustomize

> _2026-10-29 · realm/blong-kustomize · done · sha256:7a4ecd931b8d_

Extend testTreeGenerate and its snapshot: an adapter ingress lands on its host, the Service carries
the port, a dispatch-only plan is unchanged, and a webhook sharing a portal host is still refused.
Review the snapshot diff rather than accepting it.

testPlanFind gains aWebhookIsReachableFromOutside (adapter port to ingress to the deployment
Service) and testTreeGenerate gains aServicePublishesThePortsItsProcessOpens (the Service carries
chatSlack 8095); the suite is 128 pass, 0 fail and the pinned tree snapshot did not move.

### T-514 — Add the kustomize deploy block to the chat entry

> _2026-10-29 · realm/blong-kustomize · done · sha256:eceac859f263_

realm/blong-chat/index.ts declares the suite name, namespace, entry and the absence of a portal, and
reads the webhook host from the rc file of the k8s intent, so the realm can be deployed on its own.

index.ts declares kustomize.deploy for suite, namespace, entry and profile monolith with no portal;
the webhook host is named in the k8s rc file and the comment says so. The adapters' k8s keys moved
to activation.default because a k8s block is invisible to the operator's release pass (D-684).

### T-515 — Verify blong-kustomize after the reachability change

> _2026-10-29 · realm/blong-kustomize · done · sha256:3b40a1b5dcaa_

Run blong-dev test in realm/blong-kustomize and blong-dev lint --files on plan.ts, generator.ts and
the test; the change touches how every deployment publishes ports, so the whole suite must stay
green.

blong-dev test in realm/blong-kustomize is 128 pass, 0 fail; blong-dev lint is clean; the chat realm
lints and its test passes after the contribution move.

### T-608 — regenerate the suite tree and run the k8s cycle for the asset server

> _2026-11-04 · realm/blong-kustomize · done · sha256:abad9cd98d55_

The committed suite/blong-suite/system/kustomize tree was not regenerated in this change: generating
it needs the node names a nodeLocal volume is filled per, and the live cycle needs the k3d cluster,
the framework image and the artifact server. Regenerate with blong ./suite/blong-suite/index.ts k8s
once the cluster is up, then run test/blong-int-kustomize's suite deploy to assert the assets
Deployment becomes Available, /s/ answers through assets-http, and the login leg goes through the
/rpc/login backend rather than the page's Service.

Ran the cycle on the restarted dev-cluster, verified the assets Deployment, fixed the root Prefix
and the companion RPC catch-all it exposed, and exercised the live UI.

### T-639 — Regenerate the kustomize operator deployments baseline

> _2026-11-12 · realm/blong-kustomize · done · sha256:bfb5be42d2cc_

The operator Deployments page (`realm/blong-kustomize/test-cluster/deployments.play.ts`) keeps a
browser baseline whose layout changed with the model-system navigator work: the page had the empty
navigator panel removed, so `kustomize-deployment-browse-linux.png` no longer matches. It cannot be
regenerated locally because the spec is skipped unless `BLONG_TEST_TOKEN` is set and needs a
deployed operator to read the cluster's Deployments from. Regenerate it in an environment that has
that token, with `blong-dev playwright --update-snapshots` from the package, and check that the new
picture shows the table spanning the page.

Regenerated the operator Deployments baseline from the live operator on 2026-12-19; the new picture
shows the Namespace column and the table spanning the page.

### T-686 — One generated secret for the suite

> _2026-11-14 · realm/blong-kustomize · done · sha256:54274ac8bfdd_

The user's finding: the Secret the operator fills was named for one consumer (`gateway-keys`) and
only ever carried the gateway pair, so a released blob realm had no key at all, and a suite's
database password sat in source. One Secret, generated where it is missing and merged where it
exists, now carries everything a process needs and a tree must not: the gateway pair,
`remote.client.*`, `kustomize.login.session.key`, and the blob key and cookie secret (`@@D-855`
`@@D-856`). Credentials the operator does not own — an external database's password — are supplied
by the tenant in `blong-releaserc`, because a password it invents is one the server never learned
(`@@D-857`).

Done: `orchestrator/controller/kustomizeSecretsEnsure.ts` replaces `kustomizeGatewayKeysEnsure`
(wire name `kustomize.secrets.ensure`, called by the reconcile pass before the Deployments), the
Secret is `blong-secrets` labelled `blong.feasible.one/suite-secrets` with the volume named
`secrets`, the older name and label are still read so an existing deployment is filled rather than
duplicated, the blob port no longer declares an env pair, and `realm/blong-sport/index.ts` carries
no password. `test.secrets` (formerly `test.gateway.keys`) asserts the document's blob paths, that a
merge adds only what an older document lacks and keeps the pair it holds, and that an unreadable
document is left alone.

- verify: `blong-dev test` in `realm/blong-kustomize` (143/143), the blob realm's groups (256/256),
  and the sport tree mounting `secrets` → `blong-secrets` at the rc directory.

Shipped as described: the kind generalises the Secret rather than adding a second one, and nothing
rotates. Files: kustomizeSecretsEnsure.ts (new; merge + generators for the pair, the blob key and
the cookie secret), generator.ts (SUITE_SECRETS_SECRET, volume 'secrets'), apply.ts
(SUITE_SECRETS_LABEL + legacy), kustomizeReconcileRun.ts (calls kustomize.secrets.ensure, treats the
legacy label as held), bin/kustomizeCommand.ts, the operator manifest,
realm/blong-blob/orchestrator/blobDispatch.ts (env pair gone), realm/blong-sport/index.ts (no
password, no blobSecrets entry). Green: kustomize 143/143 with its tree snapshots re-pinned, blob
256/256 both backends, party 85/85, sport 17/17, all ci-lint clean, memory check 0 errors / 955
refs.

### T-693 — A tenant cannot turn a backing service on after the fact

> _2026-11-16 · realm/blong-kustomize · done · sha256:10f00388df73_

The base is the declaration and the overlay is the deploy, and one value cannot cross: a backing
service switched on or off decides the `envFrom` a Deployment carries (the `mysql-credentials`
secret) and the sample's `services` block, and the overlay's patch restores images, volumes and
labels but not the environment. The suite now declares `mysql: false` in its own source, so the
committed tree and the deploy agree and nothing drifts (`@@F-752`) — but a _tenant_ whose CR turns
MySQL on gets a base generated from the artifact's declaration and cannot get the wiring back. The
fix is the volume's rule one level up: the base carries the declared wiring, `splitWorkload` patches
the deploy's choice, and the sample's `services` block follows the same reasoning.

Done, and the two halves now differ only where they should: splitWorkload drops the container's
envFrom from the base and carries it in the overlay's patch beside the image and the volume source,
keyed by container name because that is what a patch on containers merges on. A base generated by an
artifact whose declaration brings no service therefore stays correct when a tenant's CR turns one
on, which was the direction apply-time patching could not repair. The suite's own declaration says
services.mysql: false — it dials db, the cluster's MySQL through an ExternalName — and the old mysql
block is gone from the source rather than patched by an rc. Pinned by
aBackingServicesEnvironmentIsTheDeploys, which asserts no base workload names the Secret and the
patch names it optional.

### T-738 — Deploy the log viewer from a BlongDeployment field

> _2026-11-20 · realm/blong-kustomize · done · sha256:ff084ad5f727_

`BlongDeployment` has no way to ask for a log viewer, so a tenant cannot deploy one. Add
`spec.logViewer` beside `assetServer` —
`{enabled?: boolean; host?: string; udpPort?: number; httpPort?: number; bufferSize?: number}` — and
have the tree writer emit a Deployment and a Service for `@feasibleone/blong-log` in the suite's
namespace, serving the built client from the image.

The half that decides whether it is useful is the writer reaching every process: a Deployment is
meaningless if nothing sends it records. That half is no longer open — `log.destination` takes the
collector's address and the loader builds the sink lukaot ships, so the tree only has to write
`destination: {host, port}` into every process's configuration with the Service it just generated
(@@D-930). No dependency moves into `core/blong-gogo`, and no suite repeats three lines.

Sizing: the CRD field and the manifests are small; the configuration block the tree writes is small.
Verify by deploying `blong-suite` to the dev cluster and reading its own records in the deployed
viewer.

Done in the tree: spec.logViewer (CRD + ISuiteSpec + plan request/resolved), resolveLogViewer with
the Service name as the default host, a hardened Deployment and a two-port Service (TCP page/API,
UDP records), and log.destination.host/port appended to suiteArgs and migrationArgs so every process
the tree starts sends its records. The image is a 'viewer' target in
core/blong-gogo/docker/blong-gogo.Dockerfile (a second rush deploy of @feasibleone/blong-log into
the same tree plus the client build) rather than a second Dockerfile that would repeat the generated
manifest block. Covered by a tree test (150/150 in the package). NOT verified against a live
cluster: no deploy was run here.

### T-739 — Watch a whole namespace's records, not one process's

> _2026-11-20 · realm/blong-kustomize · done · sha256:1261eabbf64f_

A viewer deployed beside a suite should show the whole namespace rather than one pod. The writer is
per process, so "everything in the namespace" is one setting reaching every pod: either the operator
sets it for the processes it deploys (see the deployment todo), or a DaemonSet collects from pods on
its own node over host networking.

Record what decides between them: (a) one env var or config key every deployed process reads —
smallest, no new component, but a pod started outside the operator (a `kubectl run`, a debug
container) is invisible unless whoever started it sets the same key; (b) a DaemonSet with
`hostNetwork` that receives records addressed to the node and forwards them to the viewer service —
catches everything on the node and needs no cooperation from the pods, at the cost of a
privileged-ish workload and one more thing to deploy. A third option, an agent per pod injected by a
mutating webhook, is the most complete and the most work.

Nothing is implemented. Decide (a) against (b) with a real case: deploy `blong-suite`, run a second
workload in the namespace that was not deployed by the operator, and see whether its records arrive.

Decided (D-942): one destination every process reads, written by the tree; the DaemonSet collector
is the follow-up for workloads the operator does not start. The live experiment the todo asked for
(a second workload in the namespace) was not run.

### T-747 — Retire the standalone log viewer deployment the realm replaces

> _2026-11-21 · realm/blong-kustomize · done · sha256:72475826b618_

The viewer is a realm now (`realm/blong-viewer`, `@@D-946`) and this tree still does the opposite:
`logViewerDeploymentResource` and `logViewerServiceResource` emit a second Deployment and Service
from the `viewer` image, and `core/blong-gogo/docker/blong-gogo.Dockerfile` still builds a `viewer`
stage for it. Retire both halves, keeping what the realm needs: the `logDestinationArgs` every
process is started with (they should name the Service of the process that carries the realm), the
`spec.logViewer` field, and the tree test in `server/test/test/testTreeGenerate.ts`, which has to be
updated to the new shape — the realm contributes its own UDP `k8sPorts`, so the field only decides
whether a suite points its processes at the viewer and at which host and port.

The one thing to decide while doing it: which process's Service the arguments name when the profile
splits the realm out. In a monolith it is the suite's own; `k8sRealmRole: 'service'` gives the realm
a Service of its own in the split profiles, and that name is what the destination needs then.

Done: the generator emits no viewer Deployment or Service and no logViewer field (grep is empty, the
regenerated CRD has none), the Dockerfile has one release stage, and the realm contributes its own
Service through k8sPorts. The destination is the suite's own log.destination config rather than
generated arguments, which is the same decision made in the place that owns it. Verified by a green
deploy cycle with the viewer pod ready and the page serving records.

### T-811 — The identity.yaml object needs its fixtures, docs and both committed trees regenerated

> _2026-11-24 · realm/blong-kustomize · done · sha256:d876deb80422_

D-529 makes the operator write services/identity.yaml, so the install tree is twenty-two objects and
the fingerprint steps of `test.tree.generate` and `test.plan.find` fail until the committed tree is
regenerated. The regeneration also touches the fixtures and the docs, so it is the owner's call
rather than an autonomous one: nothing here is broken, it is waiting on a person to accept the new
tree. When that person regenerates it, the fingerprint steps go green and this todo closes with the
commit that carried the new trees.

Regenerated every committed tree with the CI's own command — the operator install tree (npm run
sync-install-tree) and the base trees of suite/blong-suite, realm/blong-sport and realm/blong-chat —
and each produced no diff, so the tree, the fixtures and the fingerprints were already current:
test.tree.generate (tree generate, treeIsReproducible) and test.plan.find are green, and the
operator's install tree deliberately carries no services/identity.yaml because
identity.checkInternal resolves in the process that verified the token. What was actually stale was
the prose: D-529's claim that the install tree grows the file is corrected, and
docs/blong/docs/patterns/kustomize.md now says which tree gets services/identity.yaml and why the
other does not.

### T-837 — init grants the tenant namespace only, and a pass reads the others too

> _2026-11-26 · realm/blong-kustomize · done · sha256:f7f6aad25e1b_

The provision folder writes one operator Role and RoleBinding, for the namespace the declaration
lives in. A reconcile pass reads more than that: it finds what the suite owns by label in the
backing-services namespace (`blong-services` by default) and in the requested services namespace, so
rights limited to the tenant namespace fail on the read rather than on the apply — the failure that
made the pass report five errors and never converge. init cannot compute those namespaces from an
empty folder, but it does write the declaration it is provisioning, so it reads servicesNamespace
and the backing services a draft names and emits a pair per namespace; `--services-namespace` names
them when the declaration is somebody else's. So init derives the namespaces from the declaration it
wrote, the folder keeps what it was told, provision re-derives and applies each extra namespace's
folder ahead of the tenant's half, and verify asks in every namespace that was granted. Proven on
the dev cluster: the operator could create in both the tenant namespace and blong-services, and a
second provision run was a no-op (@@D-1031).

### T-838 — A release-notify that patched nothing exits 0

> _2026-11-26 · realm/blong-kustomize · done · sha256:ce282ab62511_

Running `blong-kustomize release-notify` against a namespace with no declaration printed
`error k8s.notFound: Kubernetes Resource Not Found` and exited 0, so a release announcement that
patched nothing reads as a success to anything watching the exit code — the CI step that announces a
release included. CliOptions has `exitCodeFor` for exactly this and the realm does not use it: the
handler's failure comes back as a result rather than as a throw, so the convention has to say what
counts as a failed announce. Decide the shape (an `error` member on the result, or the handler
throwing) and set it, the way `reconcile` and `volume-prune` already report their own diagnostics.

bin/exitCode.ts reads the answer of release-notify, reconcile and volume-prune; release-notify
against a namespace with no declaration now exits 1 instead of 0, the gitops seam still exits 0, and
the rules are pinned in testReleaseNotify.ts (@@D-1032).

### T-839 — The failure diagnostics collect the backends, not the workloads that failed

> _2026-11-26 · realm/blong-kustomize · done · sha256:ae18a5304fe1_

When the Kustomize E2E job failed at "Generate, apply and wait", the uploaded diagnostics held the
integration namespace's events, the MySQL pod's logs and the cluster's object state, but not the
logs of the workloads the step was waiting for: the CrashLoopBackOff suite pods and the failed
migration Job. The reason was there anyway, in cluster-state.txt's "what the Jobs said" section, so
the artefact was one lucky section away from being useless. ci-diagnostics.sh should collect, for
the namespaces the step waited on (NAMESPACE and the services namespace), the pod list, the events,
and `kubectl logs` for every pod that is not Running - including `--previous` for a restarted
container

- because that is the one thing a reader cannot get from a finished run. Keep the current backend
  sections; they answer a different question.

ci-diagnostics.sh now takes the namespaces a step waited on (the kustomize job passes blong-suite
and blong-services) and writes, per namespace, the pods, the events and the logs of every pod that
is not ready — current and previous container — plus the Jobs and their logs. The backends' sections
stay; the workflow's own cluster-state step is unchanged.

### T-846 — Move the suite identity from the tree into provision

> _2026-11-28 · realm/blong-kustomize · done · sha256:dab523d686ac_

The operator still applies a suite's identity — the `blong` ServiceAccount, `rbac/jobs-role.yaml`
and `rbac/jobs-rolebinding.yaml` — which is what keeps `serviceaccounts`, `roles` and `rolebindings`
write in `OPERATOR_NAMESPACED_RULES` and what keeps `escalate`/`bind` necessary on an operator image
built before the rules were split. The alternative is to move those three objects into `provision`
(`system/provision/grants/` and `namespaces/<ns>/`, beside the operator's own grants) and let the
pass write workloads only. A pass already refuses to create a `Namespace`, so every namespace needs
a provision run before a pass can write into it and the move adds no manual step; it would also
close the chicken-and-egg `D-1020` records. Answered only with a decision: the question was put to
`#blong-ask` (prompt dbf8d347-f670-4ef8-bee9-4e49ade7af5e) and is unanswered, so nothing has been
changed. Changing it touches `generator.ts` (three objects leave the tree), `bin/provision.ts`
(three files per namespace), `apply.ts` (`isSelfGrant` loses its identity clause), the reconcile
guard test, the install tree and the README.

done: the identity moved into the draft

### T-898 — Sealed values should fail loudly under the wrong key

> _2026-12-03 · realm/blong-kustomize · done · sha256:274f4e01f7c4_

Make sealed values self-identifying, because decryption cannot fail today. The cipher has no
authentication tag, so a wrong key produces bytes rather than an error, and every consumer —
`secret open`, `secret list`, the config renderer, a provisioning pass that compares keys — has to
guess from the shape of the output. Anything read with the wrong key then travels as a credential: a
token that is 86 bytes of noise rather than 93 printable characters is only visible to a human who
looks. Two changes make the failure loud: wrap the value in an authenticated envelope (AES-GCM, or
an HMAC beside the ciphertext) so a wrong key throws, and record a short fingerprint of the key
inside that envelope so `k secret open` can say "sealed with key ab12cd34, the environment holds
ef56ab78" before it tries. Until then, `secret seal` should at least refuse to seal a value that is
already `${decrypt(...)}`, and the provisioning refusal should name which of the environment and
`.master_key` supplied the key it compared.

Implemented: `${open('v1.<key>.<iv>.<tag>.<ct>')}` with AES-256-GCM and the sealing key fingerprint
in the clear, read by blong-config and loadServer; `${decrypt(...)}` still opens. `secret seal`
leaves anything already sealed or already a template alone. See @@D-1091.

### T-1131 — Carry watch from config and CR into the plan

> _2026-12-13 · realm/blong-kustomize · done · sha256:408352ef4662_

Planned in [the plan](https://github.com/feasibleone/blong/issues/511).

Add `INodeOptions {watch?: boolean}` and `node?: INodeOptions` to `IPlanOptions` (near `intents`),
`IPlanConfig`, `IBlongDeploymentSpec` and `IDeploymentPlan` — on the plan as `nodeRequest`, the
request rather than a resolution, the way `assetServerRequest` and `realmsRequest` already travel.
Map it in `planOptionsOf` (`node: config?.node`), in `planOptionsFromSpec`
(`if (spec.node !== undefined) options.node = spec.node`), and in the object `planFromRegistry`
returns, spreading it only when defined so a plan without it is byte-identical to today. Add
`FRAMEWORK_BIN = '/opt/blong/common/deploy/core/blong-gogo/bin/blong.ts'` beside `ASSET_BIN`, with a
comment that names the Dockerfile ENTRYPOINT as its source.

- verify: `cd realm/blong-kustomize && npm run typecheck`

INodeOptions/node added to plan options, config, spec and plan as nodeRequest; FRAMEWORK_BIN added;
typecheck passes.

### T-1132 — Start a watched Deployment under node --watch

> _2026-12-13 · realm/blong-kustomize · done · sha256:b8eff474992f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/511).

Add `suiteCommand(plan)` to `generator.ts` as above. Spread `command` into the `blong` container of
`deploymentResource` and the `operator` container of the install tree's Deployment; leave
`migrationContainer`, `seedContainer` and the fill Job untouched. Keep `args` and every env entry as
they are.

- verify: the step added below pins both containers and the no-command default

suiteCommand writes node --watch command on suite blong and operator containers only; absent leaves
command omitted.

### T-1133 — Declare node.watch in the CRD and the CR

> _2026-12-13 · realm/blong-kustomize · done · sha256:b72a698f3005_

Planned in [the plan](https://github.com/feasibleone/blong/issues/511).

Add `node: {type: 'object', properties: {watch: {type: 'boolean', description}}}`, with the
description saying it starts each process under node `--watch` (not the operator's
`controller.watch`) and defaults to false. Write no `default` at either level, so the API server
does not materialise `node` on a CR that never named it. Add to `blongDeploymentResource`'s spec
`...(plan.nodeRequest ? {node: plan.nodeRequest} : {})`, beside the `entry`/`intents` conditionals —
which also carries an explicit `node: {watch: false}`. The example needs nothing:
`exampleDeclaration` already copies the CR, and its early return for a tree with no portal or
ingress keeps the rest of the spec, `node` included.

- verify: the CRD walk below passes with a CR that carries `node: {watch: true}`

spec.node.watch declared in CRD with no default; CR carries node when nodeRequest is defined,
including explicit false.

### T-1137 — Set node watch in the operator install tree too

> _2026-12-13 · realm/blong-kustomize · done · sha256:12ef662a4fbc_

Planned in [the plan](https://github.com/feasibleone/blong/issues/511).

Add `node: {watch: true}` to the `kustomize.deploy` block of `operator-entry.ts` (beside `install`
and `nodes`) — the owner confirmed the operator watches too — then regenerate with the package
script:

`cd realm/blong-kustomize && npm run sync-install-tree`

Expect `command` on the `operator` container of
`system/operator/base/deployments/blong-operator.yaml`; no CR example exists for this tree.

- verify: `grep -c -- '--watch' realm/blong-kustomize/system/operator/base/deployments/*.yaml`

operator-entry sets node watch; sync-install-tree regenerated operator base with command on operator
container.

### T-1138 — Pin the command, the CR field, the example and the CRD

> _2026-12-13 · realm/blong-kustomize · done · sha256:dae77b067803_

Planned in [the plan](https://github.com/feasibleone/blong/issues/511).

In `server/test/test/testTreeGenerate.ts`, using `lib.suitePlan`, add one step that builds four
plans: `node: {watch: true}`, `node: {watch: false}`, no `node`, and `install: true` with
`node: {watch: true}`. Assert: (1) true and install-true Deployments carry
`command: ['node', '--watch', FRAMEWORK_BIN]` and the `args` they had; (2) false and undefined carry
no `command`; (3) the CR for true/false carries `spec.node.watch` with that value and the undefined
CR has no `node` key; (4) the example for true carries `node: {watch: true}`; (5) the no-watch
example has no `node` key. Extend `theCrOnlySaysWhatItsCrdDeclares` to put `node: {watch: true}` on
its plan so the walk covers the new spec object, and add an assertion that reads
`core/blong-gogo/docker/blong-gogo.Dockerfile` (the existing entry test already walks up to the
repository root) and checks `FRAMEWORK_BIN` is the ENTRYPOINT's script.

- verify: `cd realm/blong-kustomize && blong-dev test`

Added nodeWatchStartsTheProcessUnderTheSupervisor covering command, no-command, CR, example and
install plan; CRD walk includes node and Dockerfile ENTRYPOINT check pins FRAMEWORK_BIN.

### T-1183 — Make the operator's self-update accept a same-version artifact with a new digest

> _2026-12-17 · realm/blong-kustomize · done · sha256:73107e9c7c65_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

When only the framework changed, the operator's artifact version is unchanged while its URL and
digest and the framework image tag differ. Check `kustomizeReconcileRun`/`kustomizeReleaseNotify` so
the registry pass treats a changed artifact URL/digest or `frameworkImage`/`minFrameworkVersion` as
an update rather than comparing only the version, and the fill Job/volume identity follows the new
digest. Add a test in `server/test/test/` covering same version + new digest + new framework version
producing an updated Deployment and fill Job, and one where nothing differs producing no update.

- verify: from `realm/blong-kustomize`, `blong-dev test` is green and the new same-version case
  asserts the Deployment's framework image changed and the fill Job targets the new digest.

Added same-version/new-digest/new-framework update test and identical-plan no-update test; kustomize
release pass already compares generated trees.

### T-1184 — Report the running operator's versions on the release status route

> _2026-12-17 · realm/blong-kustomize · done · sha256:ecb82240527e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

`kustomize.release.status` reads a `BlongDeployment` and answers `Missing` for
`suite: blong-operator`, because the operator has no CR. Add an operator-self answer to the
token-gated route: when the suite is `blong-operator`, report the running process's artifact version
(its own package manifest) and framework version (the loaded framework package manifest), plus a
`Ready` phase once the server is answering. Keep the tenant path unchanged. Test it in
`testReleaseStatus.ts`.

- verify: from `realm/blong-kustomize`, `blong-dev test` passes the new operator-self case and the
  existing tenant cases.

kustomize.release.status now answers operator-self with artifactVersion, frameworkVersion and Ready
while keeping the tenant path unchanged; tests added.

### T-1218 — Guard kustomize secrets merge against prototype pollution

> _2026-12-17 · realm/blong-kustomize · done · sha256:905d60895968_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix `js/prototype-pollution-utility` at
`realm/blong-kustomize/orchestrator/controller/kustomizeSecretsEnsure.ts:152`. In `walk`, skip
dangerous keys (`__proto__`, `constructor`, `prototype`) when descending and assigning, preserving
the existing JSON merge and `added` path reporting for normal keys. Add a suite test in
`server/test/test/testSuiteSecrets.ts` (or the closest existing suite) that an existing/generated
config carrying `__proto__` does not pollute `Object.prototype` and ordinary secrets still merge.

- verify: `cd realm/blong-kustomize && blong-dev test`

Skipped dangerous keys in secrets walker; kustomize tests pass with regression coverage.

### T-1259 — Prove kustomize exposes the fs namespace and grants the pod proxy

> _2026-12-17 · realm/blong-kustomize · done · sha256:51fbe22916c3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Add a generator test that loads a suite carrying the fs realm and asserts: namespace `fs` is
included in every process that carries the companion, a Service named `fs` selects those pods, the
public `/rpc/fs` ingress prefix points at `fs:8080`, and no route is emitted when the realm is
absent. Confirm the suite pod keeps a writable image layer (`readOnlyRootFilesystem` absent) so
editing `/opt/blong/common/deploy/core/blong-gogo` reaches `node --watch`, and add that path to the
documented defaults shared with `fs.roots.gogo`. Add the `pods/proxy` rule (appropriate verbs for
GET/POST operations) to the suite grants in `generator.ts` (`SUITE_JOBS_ROLE_RULES`) and confirm
`bin/provision.ts` writes it into the provisioned role, with a test asserting the rule is present
and that the suite needs no new ingress declaration. Fix the generator only if the test finds
another gap. Verify with the realm's existing kustomize test suite.

- verify: `cd realm/blong-kustomize && npm test` passes the new generator assertion

Added pods/proxy to SUITE_JOBS_ROLE_RULES, exported provision grantResources, and added
test.fs.companion assertions; kustomize suite passes 194/194.

### T-1272 — Record deployment API docs in a generated ConfigMap

> _2026-12-17 · realm/blong-kustomize · done · sha256:c81851230da6_

Extend `realm/blong-kustomize/generator.ts` to write `configmaps/blong-api-docs.yaml` with one
inventory entry for **every namespace of every Deployment** in `plan.deployments`. Each entry
carries `docId` and `docName` equal to the namespace, `docDeployment` equal to the Deployment that
answers it, `docRealm` equal to the realm the namespace is served from (the namespace owner from the
same ownership rule that builds its Service, falling back to the realm whose port declares it),
`docVersion` equal to that realm's package version read from the registry view (`realmPkg`, not the
suite version), and `docUrl` equal to `/documentation/<namespace>`; sort entries deterministically
by Deployment then namespace. When no realm owns a namespace, omit `docVersion` rather than stamping
the suite version. The ConfigMap is generated for suite trees, not operator install trees. Mount it
read-only at `/etc/blong/api-docs` in every suite Deployment's `blong` container (directory mount so
ConfigMap updates reach a running pod; do not use a `subPath` file mount). Add assertions in
`testTreeGenerate.ts` for flattened namespace entries including a multi-namespace Deployment, each
entry's realm package version distinct from the suite version, the mount, the monolith/split cases,
and the operator exclusion.

- verify: `cd realm/blong-kustomize && blong-dev test`

planFromRegistry computes apiDocs rows (namespace, serving realm, deployment, realm package version,
`/documentation/<ns>` URL, sorted Deployment then namespace); generator writes
configmaps/blong-api-docs.yaml and mounts it read-only at /etc/blong/api-docs in every suite
Deployment blong container (no subPath); operator install tree excludes it; assertions added to
testPlanFind and testTreeGenerate

### T-1273 — Route `/documentation/<namespace>` ingress paths to namespace Services

> _2026-12-17 · realm/blong-kustomize · done · sha256:ad6e6ee58316_

In the portal ingress loop in `generator.ts`, add a `/documentation/<namespace>` prefix path beside
each `/rpc/<namespace>` path, pointing at the same namespace Service on port 8080. Keep the existing
`/documentation` path for the portal's own process. The existing `addPath` collision guard applies;
a realm-contributed ingress that already claims a docs path must be refused rather than shadowed.
Cover the monolith, multi-namespace Deployment, attached realm and non-portal Deployment cases in
`testTreeGenerate.ts`.

- verify: `cd realm/blong-kustomize && blong-dev test`

generator portal ingress loop adds `/documentation/<namespace>` prefix beside each
`/rpc/<namespace>` path to the same namespace Service on port 8080; addPath refuses a contributed
docs path collision; monolith, split, attached-realm and collision tests updated/added in
testTreeGenerate

### T-1403 — Link image-provided platform packages into the filled artifact

> _2026-12-20 · realm/blong-kustomize · done · sha256:dbbfb5bda5e5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/567).

Extend `fill.ts` with a dependency-free `linkFramework(target, frameworkRoot)` step that reads
`<frameworkRoot>/extractor-metadata.json`, creates `<target>/node_modules/<scope>/<name>` symlinks
to `<frameworkRoot>/<project path>` for every image project, and runs after `relativizeLinks` so the
absolute image links are not rewritten (F-449/D-476). Read the root from `BLONG_FRAMEWORK_ROOT`,
defaulting to `/opt/blong/common/deploy`; fail with a message naming the env override when the
metadata is missing and the artifact's projects no longer resolve their `@feasibleone` platform
imports. Update `scripts/reconcile-local.sh` to create the links with a workspace framework root (or
call the same exported step) before running a local reconcile. Regenerate `fill.min.mts` with the
package's sync script and keep it in step with the module (D-542/D-543); extend `testFill.ts` with a
temp framework root, relative-link preservation, and missing-root failure cases.

- verify: `cd realm/blong-kustomize && npm run sync-fill-module && blong-dev test -- Fill` exits 0
  and a filled artifact with platform projects removed loads `realm/blong-sport/index.ts` and
  `realm/blong-agent/index.ts` under `k8s`

Added fill.ts linkFramework after relativizeLinks, regenerated fill.min.mts, exported from
artifact.ts, updated reconcile-local.sh and workflow framework roots; testFill framework-link and
missing-root cases pass.

### T-1405 — Verify filtered artifacts boot and generate trees from the image

> _2026-12-20 · realm/blong-kustomize · done · sha256:c0c26147aed8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/567).

Extend the fill/generation tests and the local runbook proof so a filtered artifact (no platform
projects, no dev paths, no browser-only deps) filled with a framework root produces the `k8s` tree
through its own entry and loads the `sport` and `agent` server entries. Confirm the child process
resolves `@feasibleone/blong`, `@feasibleone/blong-lib`, `@feasibleone/lukaot` from the framework
root and that `blong` realm discovery still finds all seven framework realms from the stripped
manifests. Run the package's tests and lint.

- verify: `cd realm/blong-kustomize && blong-dev test && blong-dev lint`; the `Kustomize E2E`
  workflow's suite deploy and tree generation are green

Extended testFill for framework links, relative preservation, missing root and child resolution;
updated reconcile-local and local runbook artifact normalize/check; verified filled filtered sport
and agent artifacts generate k8s base/local trees (21/26 and 23/30 files, 7 and 9 services) and load
all seven framework realms; kustomize 188 tests and int-kustomize tests pass.

### T-1484 — Resolve the framework version from the framework root in kustomize

> _2026-12-20 · realm/blong-kustomize · done · sha256:d2b0bd2dd639_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

In `orchestrator/controller/kustomizeReleaseStatus.ts`, stop calling
`require.resolve('@feasibleone/blong-gogo/cli.ts')`. Read `core/blong-gogo/package.json` from
`BLONG_FRAMEWORK_ROOT`/the image default `/opt/blong/common/deploy`, keep the existing
`process.argv[1]`/cwd manifest fallback, and add tests for the override, the image default path, and
the fallback. No `blong-gogo` reference remains in deployed source.

- verify: `cd realm/blong-kustomize && blong-dev test && blong-dev lint`;
  `grep -rn "@feasibleone/blong-gogo" realm/blong-kustomize --exclude-dir=node_modules` lists only
  test, bin, and index.html entries

kustomizeReleaseStatus resolves the framework manifest from BLONG_FRAMEWORK_ROOT or
/opt/blong/common/deploy, falling back to argv/cwd; no blong-gogo reference remains in deployed
source; new override/default/fallback tests pass.

### T-1488 — Link only `@feasibleone/blong` from the framework image when filling an artifact

> _2026-12-20 · realm/blong-kustomize · done · sha256:bf88edfca77f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

Add `BLONG_FRAMEWORK_ROOT`/`DEFAULT_FRAMEWORK_ROOT` back to `fill.ts`, read the framework's
`extractor-metadata.json`, and create the absolute symlink only for `@feasibleone/blong` (kept in
one named list for any explicitly allowed small subpackage). Run it after `relativizeLinks` and fail
loudly when framework metadata is missing for a filtered artifact. Regenerate `fill.min.mts`, update
`artifact.ts` exports, extend `testFill.ts` for the single link, relative-link preservation, and
missing-root failure, and restore the workspace framework-root helper in
`scripts/reconcile-local.sh` and `test/blong-int-kustomize/lib/artifacts.ts`.

- verify: `cd realm/blong-kustomize && npm run sync-fill-module && blong-dev test -- Fill`;
  `cd realm/blong-kustomize && blong-dev lint`;
  `cd test/blong-int-kustomize && blong-dev test && blong-dev lint`

fill.ts reads BLONG_FRAMEWORK_ROOT/extractor-metadata.json, links only @feasibleone/blong after
relativizeLinks for filtered artifacts, fails on missing metadata; fill.min.mts, artifact exports,
testFill, reconcile-local.sh and int-kustomize helper updated; tests/lint pass.

### T-1490 — Verify filled filtered artifacts boot and generate trees from the image

> _2026-12-20 · realm/blong-kustomize · done · sha256:6916b966824d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

Deploy the sport and agent scenarios into fresh trees, normalize and check them, fill each with a
workspace framework root, and assert that only the `@feasibleone/blong` link is created and that the
filled artifact loads its server entry, resolves the runtime API, finds the framework realms, and
generates its `k8s` base/local trees through the framework CLI. Run the kustomize package tests and
lint, and record the resulting tree size and file/service counts for the docs task.

- verify: `cd realm/blong-kustomize && blong-dev test && blong-dev lint`; the filled `sport` and
  `agent` artifacts generate both trees; `blong-dev artifact check --tree` passes after
  normalization

Fresh sport and agent rush deploys carried no platform project, filled with the workspace root and
linked only @feasibleone/blong; both loaded their server entry and generated k8s base trees (sport
21 files, agent 23 files); measured 66MB/5207 files/11 services and 65MB/5035 files/12 services.

### T-1503 — Carry the prometheus option through plan, BlongDeployment spec and CRD

> _2026-12-21 · realm/blong-kustomize · done · sha256:20188b55e4e2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/585).

In `realm/blong-kustomize/plan.ts`, add `IPrometheusOptions {scrape?: boolean}` and
`prometheus?: IPrometheusOptions` to `IPlanOptions`, `IPlanConfig` and `IBlongDeploymentSpec`; copy
it in `planOptionsFromSpec` (only when named) and `planOptionsOf`; resolve the plan to
`prometheus: {scrape: options.prometheus?.scrape !== false}` and carry the request as
`prometheusRequest` when the caller named one. In `generator.ts`, write `prometheus` into the
generated `BlongDeployment` spec when `prometheusRequest` is present, and add the
`spec.prometheus.scrape` boolean (with a description naming the default true and the opt-out) to
`crdResource`. Regenerate the committed install tree with
`cd realm/blong-kustomize && npm run sync-install-tree` so
`system/operator/base/crd/blongdeployment-crd.yaml` and its `spec-hash` match the generator.

- verify: tests in `testPlanFind.ts` cover `planOptionsFromSpec({prometheus: {scrape: false}})`, the
  default resolved value `true` and the CRD schema field;
  `cd realm/blong-kustomize && blong-dev test` passes.

Added IPrometheusOptions and prometheus option through plan.ts spec/config/plan resolution, CRD
spec.prometheus.scrape field, regenerated install tree CRD and added testPlanFind coverage;
kustomize typecheck and tests pass.

### T-1504 — Annotate generated process Deployments for Prometheus scraping by default

> _2026-12-21 · realm/blong-kustomize · done · sha256:98dd2998e289_

Planned in [the plan](https://github.com/feasibleone/blong/issues/585).

In `deploymentResource` (`realm/blong-kustomize/generator.ts`), add the pod-template
`metadata.annotations` with `prometheus.io/scrape: 'true'`, `prometheus.io/port: '8091'` and
`prometheus.io/path: '/metrics'` when the resolved `plan.prometheus.scrape` is true, and omit the
annotation block when a declaration sets `spec.prometheus.scrape: false`. Keep the asset-server
Deployment unannotated. Add `testTreeGenerate.ts` cases asserting the default annotations on a
process Deployment, their absence when the plan/CR opts out, and that an opted-out `BlongDeployment`
still generates the rest of the tree unchanged; update the committed snapshots with
`cd realm/blong-kustomize && npm run sync-snapshots`.

- verify: `cd realm/blong-kustomize && blong-dev test` passes, and every changed snapshot shows only
  the added pod-template annotations on process Deployments.

deploymentResource writes prometheus.io/* pod-template annotations when plan.prometheus.scrape is
true and omits them on opt-out; asset server untouched; added testTreeGenerate coverage and
regenerated snapshots.

### T-1583 — Add Prometheus as an opt-in backing service in blong-kustomize

> _2026-12-21 · realm/blong-kustomize · done · sha256:729aae0f4b08_

Add realm/blong-kustomize/services/prometheus.yaml with empty kinds so resolveBackingServices
accepts explicit services.prometheus opt-in without an adapter kind, plus
services/prometheus/base/deployment.yaml and generator support for a descriptor config ConfigMap.
Add provision grant for the cluster-scoped pod read only when the declaration opts Prometheus in,
and test catalog resolution, generated tree and provision grant.

Added services/prometheus.yaml (opt-in only, empty kinds), its base workload, descriptor config
ConfigMap support, provision cluster pod-read grant when opted in, and catalog/tree/provision tests;
kustomize tests 225/225 pass.

### T-1587 — operator reconcile storm blocks the status route

> _2026-12-23 · realm/blong-kustomize · done · sha256:a84636139ebd_

The operator's reconcile loop ran a full pass every 1.5 to 3 seconds for an hour after the 1.74.0
batch deploy, applying 25 unchanged objects each time and reporting 9 obsolete, 0 deleted. While it
ran, kustomize.release.status stopped answering for ten minutes (curl recv timeout) and the Deploy
wait steps failed. Three fixes landed for the release failure itself (the plan naming ledger layers,
the gateway realm config key collision, and the rollout-aware Ready phase), but the storm itself was
not diagnosed. Next step: reproduce a pass on the kustomize realm with an obsolete object retained,
watch what nudges the controller (cluster.custom.watch renewals and the pass result), and stop the
re-apply when nothing changed. The status route must answer while a pass is running, so a status
request should not queue behind a reconcile pass.

The storm was the watch listing: `kustomize.watch.run` re-lists on every thirty-second renewal and
triggered a pass per item, so three CRs made seven passes a minute and each one rewrote the CR
status. The listing now compares `metadata.generation` (`listedNeedsPass`) and triggers only on a
change, a first sighting, or a retry after a failed pass, asserted in the `test.watch.trigger`
group; steady state is the sixty-second interval pass alone, and a burst is the deploy's real
triggers only. The status read never enters `serialisePass` and now has a test saying so in the
release status group. The ten-minute status hang itself was not reproduced in process: the workflow
poll is bounded at thirty seconds with a retry until its deadline, and the one-CPU burst it ran in
is gone.

### T-1628 — Generate HTTP health probes for process and operator Deployments

> _2026-12-26 · realm/blong-kustomize · done · sha256:97da3956a5a5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/627).

In `realm/blong-kustomize/generator.ts`, replace the `tcpSocket: {port: 'rpc'}` probe pair in
`deploymentResource` (around the `blong` container) and in `operatorDeploymentResource` with
`httpGet` probes on port `rpc`: liveness `/healthz` with `initialDelaySeconds: 3` and
`periodSeconds: 10`, readiness `/readyz` with `initialDelaySeconds: 2`, `periodSeconds: 5` and
`failureThreshold: 3`, matching `assetDeploymentResource`. Replace the comment that justifies the
TCP probe. Leave the asset server Deployment probes unchanged. Update
`server/test/test/testTreeGenerate.ts`: change the operator probe assertions to the new objects and
add assertions that a suite process Deployment carries the two HTTP probes on `rpc`.

- verify: `cd realm/blong-kustomize && blong-dev test`

generator probes /healthz and /readyz over HTTP on rpc in deploymentResource and
operatorDeploymentResource; testTreeGenerate pins operator and suite process probes; kustomize tests
pass

### T-1629 — Regenerate the operator tree, snapshots and committed suite trees

> _2026-12-26 · realm/blong-kustomize · done · sha256:b02cc1fa4727_

Planned in [the plan](https://github.com/feasibleone/blong/issues/627).

From `realm/blong-kustomize`, run `npm run sync-install-tree && npm run sync-snapshots` to refresh
`system/operator/base/deployments/blong-operator.yaml` and `tap-snapshots/index.test.ts.test.cjs`.
Regenerate every committed suite/realm tree with the loop `.github/workflows/kustomize.yaml` uses:
for each of `suite/blong-suite`, `realm/blong-sport`, `realm/blong-chat` and `realm/blong-agent`,
from the package directory run:

```text
node --conditions=development ../../core/blong-gogo/bin/blong.ts index.ts k8s \
  --kustomize.deploy.layout=base --kustomize.deploy.outputDir=system/kustomize
```

Confirm the diff is limited to the probe fields in the generated Deployments and the snapshot.

- verify: run the same regeneration loop a second time and `npm run sync-snapshots`;
  `git status --short` must show no further changes, and `blong-dev test` passes in
  `realm/blong-kustomize`

regenerated operator tree, snapshots and suite/realm trees; second loop and sync-snapshots produce
no further diff; kustomize tests pass

## Retired

- T-337 — done 2026-10-13
- T-836 — retired 2026-11-26 — probe entry from a command-shape test
