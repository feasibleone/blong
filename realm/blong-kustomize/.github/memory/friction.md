# Frictions — realm/blong-kustomize

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `realm/blong-kustomize`; anything cross-cutting belongs in the repository-root
memory.

## Open

### F-362 — the per-namespace Service targeted the gateway port instead of the RPC port

> _2026-10-05 · realm/blong-kustomize · open · sha256:4bfbb6cd2620_

The first generated Service for an orchestrator namespace published 8080 with targetPort
http-jsonrpc. Namespaces are served by RpcServer and discovered by GatewayCodec as `rpc-<namespace>`
through IResolution, so the Service has to publish the RPC port, 8091 by default, and the resolver
has to strip the rpc- prefix. The wrong port was found only by reading
GatewayCodec.\_discoverService and RpcServer registration; no doc states it. Recorded so a later
manifest change does not reintroduce it.

### F-363 — an adapter namespace was emitted as a Kubernetes Service

> _2026-10-05 · realm/blong-kustomize · open · sha256:9fa14a23b57b_

blong-kustomize derived a Service for every port that declared a namespace, so adding the realm
Kubernetes adapter produced a Service named cluster for a handler group nothing dials. Only a
dispatch orchestrator owns a namespace another process calls; an adapter is local. The planner now
requires port.config.type to be dispatch. Found by regenerating after adding adapter/cluster.ts,
which moved the service count from 1 to 2.

### F-364 — a one-shot prefetch as the only DaemonSet container crash-loops forever

> _2026-10-05 · realm/blong-kustomize · open · sha256:78194f36c5b5_

The nodeLocal backend generated a DaemonSet whose only container fetched and unpacked the artifact.
The fetch succeeded, the container exited 0, and the DaemonSet restarted it immediately:
CrashLoopBackOff with no logs at all, which reads like a broken command rather than a completed one.
A DaemonSet restarts any container that exits, so the fetch is now an init container and the main
container is a placeholder that keeps the pod and its hostPath on the node. Found by applying the
generated tree to the real 2-node cluster.

### F-365 — An adapter that registers only exec answers any prefix-matching method name

> _2026-10-05 · realm/blong-kustomize · open · sha256:5e9d5933f828_

core/blong-gogo/src/adapter/server/k8s.ts registers one handler, exec, and reads the middle word of
the triple it is called with to pick an API and a method. Tracing how clusterDeploymentFind reaches
it took several reads: AdapterBase.handle falls back to imported.exec, and handlerProxy resolves any
name the port handles, where handles() is a prefix match against the namespace list. The convention
is provable from test/blong-int-adapter/k8s/test/test/testK8sPodLog.ts, which calls clusterPodFind
and clusterPodLog. Start there next time: one grep for a working call site beats reading the
runtime.

### F-367 — The portal gates every page behind a login the realm does not have

> _2026-10-05 · realm/blong-kustomize · open · sha256:cae5049e4012_

Running the rewritten Playwright spec failed after 5s waiting for .blong-portal-menubar, and the
failure snapshot showed the app fully up with a login form as its first paint. The portal renders
nothing behind that form, so a realm that loads no login realm cannot reach any page in a browser
run, and D-363 removed login and access with the reason that they need a database. Checking the
premise: realm/blong-login has no adapter/db and no meta folder, and realm/blong-access-mock
substitutes the access realm with hard-coded credentials, so the pair needs no database at all.
Lesson: when a page is unreachable, read the page snapshot in the Playwright error context before
assuming the page code is wrong.

### F-377 — kubectl exec truncates a large stdin stream, kubectl cp does not

> _2026-10-05 · realm/blong-kustomize · open · sha256:c68961f81559_

Publishing a 1.2 GB suite archive with kubectl exec -i -- sh -c "cat > file" < /tmp/suite.zip wrote
192 KB and exited cleanly, so the artifact server served a truncated zip and the prefetch unpacked
half a suite with no error of its own. kubectl cp moved the same file in seconds and the size
matched byte for byte. For anything large, copy with kubectl cp and check the size on the far side
before believing the upload, because a short stream is indistinguishable from a successful one by
exit code alone.

### F-381 — A list answer without kind made every live object obsolete

> _2026-10-05 · realm/blong-kustomize · open · sha256:6b1e84be111e_

The reconcile compared desired objects against live ones by kind, namespace and name, and the live
side arrived with only metadata, spec and status, so every key began with a question mark and
nothing matched: the pass reported eighteen creations beside eighteen obsolete objects of the same
kinds, which reads like a broken diff and is really a missing field. The fix was one line once the
probe printed the object's own keys, and the probe would have answered it on the first run; add the
keys to the diagnostic before reading the diff code again.

### F-384 — The generate command wrote a second tree under the working directory

> _2026-10-05 · realm/blong-kustomize · open · sha256:a9e7b03b6efa_

The pattern doc said to run blong ./suite/blong-suite/index.ts k8s from the repository root, and the
default outputDir is a relative path, so the run wrote a whole tree at the repository root beside
the suite real one. The doc now changes into the suite first and the stray tree was removed; a
relative outputDir nobody pins is the trap, and it is silent because both trees look correct.

### F-387 — describe() reports framework components as realms

> _2026-10-06 · realm/blong-kustomize · open · sha256:7e1b500033eb_

The plan for blong-suite carried a deployment named codec, and there is no such realm or package:
the loader creates a component named codec for every process (the protocol layer under
core/blong-gogo/src/codec), and registry describe reports that component as a realm, so the planner
read infrastructure as a business realm and gave it a process and a Service. blong is the same
shape, a component whose realm is the reference realm package. The lesson is that describe().realms
is the set of loaded modules, not the set of business domains, so anything derived per realm has to
classify what it finds rather than trust the list; the role model is that classification.

### F-388 — A static role name left its binding pointing at nothing

> _2026-10-06 · realm/blong-kustomize · open · sha256:74bd15a082d3_

Making the auth-review ClusterRole a cluster constant renamed it to auth-review, but the
ClusterRoleBinding that binds it kept naming the suite-prefixed role, so the pair pointed at a role
that did not exist. Nothing failed loudly: the tree was valid YAML, a test only looked for a file
ending in -role.yaml, and the mistake was found by reading the generated binding while making an
unrelated naming change. The lesson is that a name and every reference to it are one edit, not two,
and that a generated tree makes that cheap to miss because no compiler sees the string. Worth a test
that resolves every roleRef in a tree against the roles it declares.

### F-389 — A grep for a path name missed the source that composes it

> _2026-10-06 · realm/blong-kustomize · open · sha256:96caf2fb5e6c_

Looking for what reads rc files, I grepped for blongrc and releaserc and concluded nothing in the
framework read one, when blong-config has always called rc with a composed name, blong plus the
intent suffix and blong plus the suite plus the suffix. The names never appear as literals, so the
grep could not see them, and the wrong conclusion went into the plan as a landed note before it was
corrected. Two things would have caught it sooner: reading the config package itself, which is small
and is where the answer was, and treating a grep that returns nothing as weak evidence when the
thing being searched for is a name that has to be built at runtime. The correction cost one honest
sentence in the plan and one question from the user.

### F-390 — A third rc source was added for a name the suffix already produced

> _2026-10-06 · realm/blong-kustomize · open · sha256:43707ad991ff_

Implementing the release rc pair, the first working version pushed an extra rc call named
blong*releaser. It looked right and did nothing: rc appends rc to whatever name it is given, so that
name resolves to blong_releaserrc, while the mounted path blong_releaserc is already read by the
line that was there all along, rc with blong* plus the trailing intent. The test passed for the
wrong reason, because the existing line supplied the value, which is the kind of evidence that makes
a redundant implementation look verified. The user spotted the extra logic in review. What would
have caught it sooner is asking what the name maps to before adding it — the library is ten lines
and its candidate list is the whole answer — and preferring the convention over a new source, since
an existing mechanism that already produces the required path is the strongest signal that nothing
new is needed.

### F-391 — The bundle path was assumed and was wrong

> _2026-10-06 · realm/blong-kustomize · open · sha256:225e6cc45ec2_

Writing the deployment UI's static root, I used the path the plan describes,
/opt/deploy/suite/browser/dist. The real one is /opt/deploy/suite/suite/blong-suite/dist: the
artifact root is the mount, a deploy mirrors the repository's category folders, the suite package
therefore sits at suite/blong-suite inside it, and a suite's own build is vite build, which emits
dist beside the entry. The mistaken path would have been harmless in the way that matters least and
misleading in the way that matters most: the static plugin tolerates a missing root, so a released
suite would have served no page and reported only a warning while the configuration looked
deliberate. The entry path was already written three lines above the line I added, which is the
lesson: the artifact's shape was documented in the very file being edited, and reading it would have
answered the question the plan's prose got wrong.

### F-393 — A new required plan field surfaces as a runtime failure in cast fixtures

> _2026-10-06 · realm/blong-kustomize · open · sha256:609f00571bde_

Making portals a required field of IDeploymentPlan broke four tree tests with TypeError plan.portals
is not iterable rather than with a compile error, because those fixtures build a plan literal and
cast it with as never, so the compiler had nothing to check. The lesson is not to avoid the cast,
which is what keeps a fixture readable, but to expect a plan shape change to be a runtime discovery:
the suite names the tests and the field, so the fix is mechanical, and a grep for the old field name
across the realm plus the suite config is what finds the sites before the run does. A second, larger
lesson came with it: the ui field gated two objects and not one, so a suite that declared no ui had
no gateway Service at all and not merely no Ingress, which is why the item looked like a
configuration question and was half a generator one.

### F-394 — A CLI entry point imported by a loaded module deadlocks its own load

> _2026-10-06 · realm/blong-kustomize · open · sha256:44c88ef75224_

The realm CLI ended in Node's unsettled top-level await warning and no output, and the diagnosis
recorded last time was wrong: it blamed orchestrator/layer.server.ts gating its layer to the k8s
intent, while that file says default true and loads in every intent. The real cause is a module
cycle. The loader imports every module under a layer folder on every load, cli included, because
recording handler folders is what Registry.describe reads; one of the realm's test groups imported
the CLI entry itself to test its command mapping; the entry is mid-evaluation because its own
top-level await runKustomize is what started the load; so the loader awaited a module that awaited
the loader. Node reports that as an unsettled top-level await and exits 13 with nothing printed,
which reads exactly like a hang and is why two probes were needed to find it. The probe that settled
it: the same runKustomize call deferred by one setImmediate works, because by then the entry module
has finished evaluating; the same call from a probe module works for the same reason; and kukum's
CLI works for contrast because nothing in that package imports its bin. The fix is to keep
everything worth testing in a module beside the entry (bin/kustomizeCommand.ts) so the entry has no
inbound import, and the trap is worth knowing because the framework advertises importing a bin from
a test as supported.

### F-395 — A camel-cased call name silently becomes a different method

> _2026-10-06 · realm/blong-kustomize · open · sha256:ae52212119d9_

The volume prune handler asked the handler proxy for clusterPersistentVolumeClaimFind, which reads
correctly and dispatches nothing of the sort: a method name has exactly three parts, so the proxy
splits what it is handed on the capital letters and sent cluster.persistent.volumeClaimFind to the
adapter, whose middle part is now persistent and which answered no verb matched for
cluster.persistent.volumeClaimFind. The framework's own note in k8s.ts says the adapter answers
resource plus verb, and the realm's testClusterApply spells every compound kind as one word
(clusterPersistentvolumeclaimFind), so the right spelling was already in the package - in a test
file, about a kind nothing else called. What made it expensive is the shape of the failure: the
first run reported that the adapter is not loaded, because a missing proxy method looks like an
absent adapter, and only the run after that surfaced the adapter's own complaint. Both were one
command away, but nothing had run the handler since it was written, which is exactly what was
recorded and why the CLI was worth building before anything else on this list.

### F-396 — One deployment walked the deploy path and found six defects

> _2026-10-06 · realm/blong-kustomize · open · sha256:d2092ec6b37b_

The user asked for a test deployment of the latest changes on the dev cluster, and walking the whole
path once was worth more than any of the individual fixes in this session. In the order the run met
them: the operator's install tree fetched curl -fsSL empty because operator-entry.ts nested
suiteVolume inside suite, where the plan config does not declare it (the volume is a sibling), so
the realm's own artifact URL was dropped without a word; the suite's CR was written and never
applied because the root kustomization listed folders only, while the comment beside that code
claimed a root document is listed directly; the deployed processes ran microservice alone, so the
portal answered 404 and the two rc files the tree mounts were never the ones the loader read,
because the release block is what names them and what carries the static root; the operator dialled
rpc-cluster for its own adapter, because canSkipSocket is set by the framework for a browser and an
integration run and a deployed process is a third case; and the generation child inherited
BLONG*CONTROLLER*\* from the operator pod, so a k8s run started a nested reconcile loop, failed on a
cluster-wide watch, and took the operator process down with it. Each of those is invisible from the
source: every file involved reads correctly, and only the cluster said otherwise. The lesson is the
one this realm keeps teaching (F-360, F-376): a deployment test is not a smoke test, it is the only
reader that checks the assumptions the code makes about its own environment.

### F-397 — An object method's arrow body is a parse error wearing a type's clothes

> _2026-10-06 · realm/blong-kustomize · open · sha256:8edf52034bff_

Writing a handler method inside the returned object literal with an arrow body is a syntax error: a
method's body is always a block, so the arrow is where TypeScript stops, and it stops in a way that
reads as a type problem. For the method kustomizeGatewayKeysEnsure tsc reported TS1005 expected
curly plus TS1136 property assignment expected on the return type's own line, which sent me
bisecting the type instead of the body through several probe files; the neighbouring handlers that
parse are the ones whose methods use a block body. The package's tsconfig also sets jsx react, so
the same file reported an eslint Parsing error too, which made the type look guilty twice. The
lesson is to compare a failing signature with a neighbouring one character by character before
theorising: a single grep for the arrow body in the layer showed the only file with it was mine.

### F-398 — A lookup that matches nothing reads as a timeout

> _2026-10-06 · realm/blong-kustomize · open · sha256:88bee73bcaf2_

The CR-driven pass reported one failed step for forty minutes and the message was the step did not
finish within 300s, which sent the reading towards the Job and the API server: both Jobs were
Complete, so the obvious next question was what the API was answering. It was answering nothing. The
wait looks a Job up by labelSelector on the name label and the object's own name, and that label
carries the suite on every generated object while the object's own name is on the instance label, so
the selector matched no object at all and the loop polled an empty list until the deadline. The
message could not say so, and that is the defect worth remembering: a timeout reported without what
it looked for and what it saw is indistinguishable from a slow cluster, and the reader goes and
checks the cluster instead of the selector. Two changes came out of it: the lookup uses the instance
label, and the timeout now reports how many objects the lookup answered. The probe that settled it
was a local pass on the CLI (reconcile --from=cr) printing the failure array with its message,
because the operator's own log records the counts and the status records only the first key. Getting
that probe to run found a second defect on the way: the tree generation child re-runs
`process.argv[1]`, which for the realm CLI is the CLI itself, so it answered with the realm's usage
text.

### F-399 — A JSON-patch path one level too shallow replaces the whole member

> _2026-10-06 · realm/blong-kustomize · open · sha256:27ce431f6dcd_

Rehearsing the CI job's notify step against the dev cluster showed the release patching
/spec/suiteVolume where it meant /spec/suiteVolume/artifact. In JSON patch an add on a member that
exists replaces it, so the operation worked, the answer said updated true, and the suite's volume
lost backend and retention — the CRD's defaults filled the gap, which means a node-local suite
silently became auto because a release happened. Nothing failed and no log line mentioned it; the
only reason it was seen is that the harness printed the CR's spec before and after, which is the
habit worth keeping: a patch's success says nothing about what it replaced, so an assertion belongs
on the _other_ fields. The fix is the nested path, and the paths are now built by an exported
function with a test of its own, because a path is the kind of contract a reading accepts and a test
does not. Found by wiring the pipeline rather than by reading it — the same lesson this realm keeps
teaching about deployment runs.

### F-400 — A comment can trip a static scan

> _2026-10-06 · realm/blong-kustomize · open · sha256:2b9e8c76ff8e_

The semantic-log package guards its emit path with a text scan: any shipping module whose source
matches node:net|http|https|dns|tls|dgram|http2 or the word fetch followed by an opening parenthesis
is treated as network code and must be in a declared allowlist. A comment I added explaining that a
payload reference is not something a reader of a release's stdout was meant to fetch, written with a
parenthetical, failed the guard for a module that has no network call at all — the scan reads the
file, not its syntax tree, which is deliberate (it fails the moment such a call is written) and is
why the wording of a comment is part of the contract. The lesson is cheap and reusable: in a package
with an import-graph guard, keep the guarded words out of prose as well as code, and if a scan fails
on a file you only edited comments in, read its regex before reading the file.

### F-403 — A local reconcile with apply wrote junk into the live namespace

> _2026-10-06 · realm/blong-kustomize · open · sha256:7729f08d3ce5_

To see why an apply was failing, the realm CLI was run from the repository as 'bin/kustomize.ts
reconcile --apply --name=blong-suite --namespace=blong-suite'. The from option defaults to registry,
so the pass planned from that process's registry - the realm alone, with no suite around it - and
its deployments are named after the realm's own ports (blong, codec, kustomize). It created three
Deployments and a Service in the live blong-suite namespace, and they had to be deleted by hand. A
registry pass is only meaningful inside the suite's own process; a CR pass needs --from=cr. The
realm could refuse a registry pass whose plan does not match the namespace it is applying into,
which would have said so instead of deploying nonsense.

### F-404 — A stale CR shaped the tree, and the realm believed it

> _2026-10-06 · realm/blong-kustomize · open · sha256:8756519fb10c_

externalServices changed from a list to a map keyed by the name the suite resolves. A CR created
before the change kept the old shape, and an apply of the new one across the type change left the
live object holding a list with an empty object in it. The plan then read Object.entries of that
list, produced an entry named 0 with no externalName, and the generator wrote
external-services/0.yaml - an ExternalName Service that addresses nothing. The apply failed with
'Missing key value for ?key?', the reconcile reported one failed step, and the message named neither
the field nor the CR; the only way to see it was to generate the same tree locally from the CR's
spec. Fixed by resolving the declaration through resolveExternalServices, which refuses a list, a
nameless entry and an entry with no externalName, so the failure now names the field. What is still
open is the migration: a CR whose shape changed needs a story, because kubectl apply will not tell
anyone.

### F-407 — The artifact's readiness marker was written before the artifact was whole

> _2026-10-06 · realm/blong-kustomize · open · sha256:43a891e1533d_

artifactReady looked for create-links.js in the cache directory, and the fetch command was curl,
unzip, then run that script. The file is not a marker at all: it is a root entry of the archive, and
unzip writes in archive order, so it appears early - measured, the directory held create-links.js
and extractor-metadata.json while suite/ was still absent. A pass that arrived in that window
treated a half-unpacked artifact as ready and handed its entry to the child, which answered 'No
entry point found in /cache/blong-suite/1.13.0'. Two things were wrong at once: the marker was not
written by the step it was standing for, and two passes could fetch into one directory concurrently,
which is how the window opened (a watch pass and the interval behind it both saw an absent
artifact). Fixed with a marker of our own that the fetch removes first and touches last, and an
in-process map that makes a second caller wait for the first fetch instead of starting its own.

Recurred in Kustomize E2E #324 (run 51054694520): the operator cache was filled directly into its
target, so the old and new operator pods overlapping during the runbook's rollout restart could
replace the tree around the marker, and the generator answered 'No entry point found in
/cache/blong-suite/1.24.4' while the cluster and suite pods were healthy. The cache now fills into a
per-process staging directory and renames the whole tree over the target, and a cache hit requires
the entry point to exist so a marker without its tree is treated as a miss and refetched. The
in-process map never covered a second pod, which is why the atomic swap is the part that holds.

### F-416 — The operator regenerated the tree and applied nothing

> _2026-10-07 · realm/blong-kustomize · open · sha256:fb39abd7403c_

Clearing the caches made the operator regenerate the tenant tree with the corrected command line —
the file on disk was blong-suite-migrate-1.13.0-16eec6e1.yaml — yet the pass reported 0 to create, 0
to update and 14 unchanged, so the cluster kept three stale attempts and a first deployment would
have run the Job that cannot work. The current attempt appeared only after the stale Jobs were
deleted by hand, while the same pass printed 4 obsolete and 0 deleted: it knows they are stale
without removing them. Whatever it compares against, it is not the tree it just wrote.

### F-418 — A realm's own config block must sit inside default, not beside it

> _2026-10-07 · realm/blong-kustomize · open · sha256:4926c2edf02b_

D-433 moved a realm's k8sRealmRole out of the suite and into the realm's own server.ts, and the
first version wrote the block beside default rather than inside it. A realm's config keys are intent
names, so a sibling block is merged only while that intent is active, and the operator runs release
— the declaration would have been invisible in exactly the process that reads it, with no error and
no warning. The answer belongs under default because it is the same in every intent. Second lesson
from the same edit: the planner has to read the nested k8s block of the recorded config rather than
a flat k8sRealmRole, and ??= on a cast whose property is optional is a tsc error — the left-hand
side of an assignment expression may not be an optional property access — so cast to a required
property and coalesce from a non-optional object.

### F-419 — Regenerating a tree by hand loses the flags the e2e script passes

> _2026-10-07 · realm/blong-kustomize · open · sha256:6ec904a59d5b_

Regenerating either tree outside scripts/k3d-e2e.sh changes more than the edit: the operator tree
reverted suite.frameworkImage to the published ghcr image, so the new operator pod went
ImagePullBackOff on a cluster whose image is imported as docker.io/library/blong-gogo:1, and passing
an empty artifact URL wrote curl -fsSL with no argument into the cache init container, which is
F-396 exactly. The install tree's default outputDir is relative to the process working directory,
which is why a run from the repository root writes a system/kustomize tree there and leaves the
intended one stale. Regenerate the operator tree with the flags the script uses: outputDir,
suite.frameworkImage, suite.minFrameworkVersion, and the artifact URL only when it is non-empty.

### F-420 — Rebuild the image after a framework change

> _2026-10-07 · realm/blong-kustomize · open · sha256:a93a4b0f3471_

The publish cycle has an ordering rule that looks like a formality and is not: a framework change
has to be in the image and in the artifacts before the workloads restart. Here the image was rebuilt
first, the registry fix landed after it, and the artifacts were republished while the image stayed
at the earlier build, so the operator kept planning with the old loader and reported the wrong tree
as unchanged. The generous check is to compare the running pod image id with the digest the build
printed and to grep the published artifact for the changed line, rather than trusting the order of
the steps.

### F-422 — BLONG_ENV carried the namespace, so no deployed pod read an rc file

> _2026-10-07 · realm/blong-kustomize · open · sha256:ae145fd89f61_

Two cluster cycles went into a warning that looked like a mount problem: the file was in the pod and
rc reads exactly that path, but the generated Deployment set BLONG_ENV to the suite namespace and
blong-config prefers BLONG_ENV over the intents it is handed, so the rc app-name became blong suite
rather than blong release and no rc file a deployment mounts was ever read. The lesson: when a file
a deployment mounts has no effect, print the name the reader looks for, not only the path. It also
means the release rc files the generator already mounted predate this change and never worked in a
deployment.

### F-434 — A fixture library cannot call its own builders, and an interface is not a Record

> _2026-10-08 · realm/blong-kustomize · open · sha256:0381345f7bdf_

Two mistakes in the new fixture file, both caught by the type checker and neither by the reader. A
builder written as a property of the object a `library()` returns cannot call a sibling property,
because the properties of an object literal are not in scope inside it: `installPlan` answered with
`suitePlan(...)` and the name did not resolve, so the builders became module-level `const`s and the
library returns them. And a helper typed `Record<string, unknown>` cannot be handed an
`IDeploymentPlan`, because an interface has no index signature: the parameter is typed `object`,
which is what a plan is assignable to. The second one is the trap worth remembering, since the same
signature is what a configuration merge helper naturally wants.

### F-436 — A merge patch cannot remove a key, so a probe left a path on a live CR

> _2026-10-08 · realm/blong-kustomize · open · sha256:09a936fe6702_

scripts/reconcile-local.sh patched the CR artifact to a local path and restored it with a merge
patch carrying the saved value; merging source: url back over source: path left the path behind, so
the CR named a laptop directory while it also named the artifact URL. The restore now replaces the
field with a json patch, and removes it when the CR carried none. Lesson: restoring a field a probe
invented must be a replacement, never a merge, or the field it added survives the restore.

### F-439 — A rebuilt image under the same tag never reaches a pod that already exists

> _2026-10-08 · realm/blong-kustomize · open · sha256:81e6fce7576d_

The framework image is imported into the k3d nodes under a fixed tag
(docker.io/library/blong-gogo:1), and a pod that already exists keeps running whatever that tag
resolved to when it started: an unchanged spec makes `kubectl apply -k` a no-op, so the Deployment
is not rolled, and a container restart reuses the image id recorded in the pod's status instead of
re-resolving the tag. An operator stuck in a crash loop therefore stays on exactly the code that put
it there, even after the build and the import have replaced the image on that node, which is how a
cycle that had already published the fix sat on "Waiting for deployment blong-operator rollout to
finish: 0 of 1 updated replicas are available" until the rollout status check before REFRESH timed
out after 300s and failed the run — before the REFRESH step that would have restarted the pod could
be reached, leaving the tenant processes on an artifact that still had the ENOTFOUND the fix was
for. Deleting the pod is what resolves it
(`kubectl -n blong-system delete pod -l app.kubernetes.io/part-of=blong-operator`, whose label
selector also takes the cache DaemonSet pods, which are recreated by their own controller), and the
lesson is that every publish step needs a restart of whatever already runs what was published. F-420
records the ordering half of the same trap.

### F-440 — A kustomization namespace field rewrites every object in the tree

> _2026-10-08 · realm/blong-kustomize · open · sha256:aabb2bf188c7_

The suite root kustomization carried `namespace: blong-suite`, and that field is not a default for
objects that forgot one but a rewrite: kustomize sets `metadata.namespace` on every namespace-able
object, overwriting whatever the object declared, and renames every Namespace object in the tree to
it. A tree that carries a second namespace therefore cannot keep the field at all — adding the
services namespace made the build die with `namespace transformation produces ID conflict` because
`blong-services` was renamed onto the suite's own Namespace, and had the two not collided the
generated workload would have been pulled back into the suite's namespace, which is the failure the
feature exists to avoid. No annotation opts out (`kustomize.config.k8s.io/behavior: none` changed
nothing), which was worth testing against the binary rather than trusting to memory. The lesson: the
field belongs in a kustomization only while the tree holds one namespace, and a tree that grows a
second one says so per document — including the folders whose objects are built by a generator (the
secrets and assets folders), which carry no namespace of their own and therefore need theirs named
in the folder kustomization so removing the root field does not move them into whatever namespace
the caller applies from.

### F-441 — A pod is Running while its container is in a crash loop

> _2026-10-08 · realm/blong-kustomize · open · sha256:95d547b09b3f_

The e2e picked its probe pod with `--field-selector=status.phase=Running`, and a pod whose container
keeps crashing satisfies that: its phase is Running because the pod is scheduled and its container
is being restarted, while `kubectl exec` answers
`unable to upgrade connection: container not found`. The guard that follows a `kubectl exec` failure
is an `if`, so the dial the section exists to make was skipped with a printed note on exactly the
cluster that needed it — a check that fails open, which is worse than no check. Selected by
container readiness instead:
`-o custom-columns='NAME:.metadata.name,READY:.status.containerStatuses[*].ready'` and an awk that
keeps the first row whose READY is true. The general shape is worth remembering for any e2e that
wants a process to talk to: readiness is a property of the container, and phase is not it.

### F-443 — A base's header comment was read as a use of a placeholder

> _2026-10-09 · realm/blong-kustomize · open · sha256:64fe926812f4_

Every base opens by listing the placeholders a base may use, and the renderer substitutes over the
whole file text — so the header of a base for a service with no credentials asked for
${credentialsSecret}, which that service has no value for, and the generation of a file that would
have applied failed with an error naming a comment. The new step that renders every descriptor with
its own base is what found it: the six bases written in one sitting were all correct as documents
and one was wrong as a template, which is exactly the class of mistake a header cannot check for
itself. Fixed by substituting per line and skipping the ones that open with a comment, because a
header should describe what a base may say rather than depend on it — the same reasoning as the
placeholder list itself, which exists so a base names nothing the plan decides.

### F-445 — Three shell-runbook defects that only a rewrite could show

> _2026-10-09 · realm/blong-kustomize · open · sha256:76c22c786ec9_

Rewriting the k3d runbook in TypeScript exposed three faults the bash version had carried without
ever reporting them. A resource and its name passed as one argv entry means kubectl is asked for a
type called 'ingress shop-test', so a jsonpath read answers empty and an assertion reads a missing
host rather than a wrong call — the shell hid it because a command substitution that fails is also
empty. A spawned tool started with --target=URL rather than --target URL reads the value as nothing
and answers on its own default port, which looks like a timeout. And a background tool whose stderr
is sent to /dev/null leaves a wait that times out with no reason at all; keeping the last lines and
printing them turns a mystery into one line.

### F-447 — A handler needs a port namespace to be callable

> _2026-10-09 · realm/blong-kustomize · open · sha256:33b307647a44_

A layer folder is discovered and its handlers are attached, but a method is only reachable through a
port that names a namespace: without one the framework answers 'unknown method' while the handlers
sit registered and inert, and nothing says which of the two is missing. The tap groups are a
different path — they are read straight from server/test/test/ — so the assertions passed for an
hour while every command failed, which is the evidence that sent the search the wrong way. Two more
facts from the same hour: a custom top-level folder is not discovered at all (the deployment realm
says so in its own server.ts, and its answer is to keep the steps in orchestrator/), and a custom
layer needs the cli intent's layers named in the component config because cli appears in no entry of
the well-known layer table, plus a logLevel for the intent or the dispatch events land in the middle
of the command's stdout.

### F-448 — A one-shot migration step ran while the artifact volume was being replaced

> _2026-10-09 · realm/blong-kustomize · open · sha256:42372bd6f2e2_

The prefetch DaemonSet replaces the suite volume in place — it removes the marker, wipes the
directory and unpacks the archive — so a pod scheduled in the same moment reads a half-written tree.
Nothing in the generated tree waited for the marker, and the migration Job has one attempt
(`backoffLimit: 0`), so it died on ERR_MODULE_NOT_FOUND for a module that unzip had not reached yet,
while the same file was in the archive, in the local install and in the volume a minute later. Two
costs: the failure reads like a broken package rather than a race, and it only appears when the
volume is being filled or refilled, which a long-lived cluster hides until a run happens to lose.

### F-450 — A re-applied fill Job is refused once its template moves

> _2026-10-09 · realm/blong-kustomize · open · sha256:10eb8c5c6efa_

kubectl apply of the operator tree failed on the two fill Jobs with
`spec.template: field is immutable` after the generator changed their pod spec, because a Job's
template cannot be patched. In steady state this is invisible: the Job's name carries the artifact
identity, so a new artifact is a new Job and the old one is pruned by retention. It bites only a
developer who regenerates a tree for an artifact the cluster already filled, where the remedy is to
delete the completed fill Job first. Worth knowing before reading the error as a broken tree.

### F-451 — A realm change is only in the cluster once the artifact is rebuilt

> _2026-10-09 · realm/blong-kustomize · open · sha256:2bb31ee830a6_

After the generator gained the second mount, a full cycle run went green and every workload rolled
out, which looked like proof that the fix worked. It was not: the reconciled suite Deployments still
mounted the old version-only path with no second mount, and the pods only stayed healthy because
that stale host directory is a self-consistent tree left by the previous in-place fill, whose links
point at /opt/deploy/suite and resolve. Two facts combine. A tree the CLI applies is overwritten
within a minute by the operator's reconcile, because the operator owns those Deployments (spec-hash
label). And the operator renders them in a short-lived child that loads the _tenant's artifact_ — so
it runs the realm code in the published zip, not the repository. With BUILD_SUITE=0 the zip is not
rebuilt, so the child kept rendering the old tree and the cluster validated code nobody had changed.
The lesson is that a cluster check on this realm is only about the published artifact: rebuild and
publish it, or read the generated tree the operator holds
(`/cache/generations/<suite>/deployments/<name>.yaml`, beside the CR spec in `<suite>-spec.json`)
and see which identity and which mounts the applied tree actually carries.

### F-453 — A patched list element moves to the front of its list

> _2026-10-09 · realm/blong-kustomize · open · sha256:3e81368155f1_

The instantiated overlay composed to the flat tree everywhere except one thing: the fill container's
environment, where the identity came back first instead of second. Kustomize's strategic merge does
not replace a list element in place — the element a patch names is placed at the front of the list,
in the patch's order, with the patch's own entries leading. So a patch that names one entry of a
list reorders it, which is invisible to Kubernetes (env order means nothing) and visible to anyone
diffing two trees, which is how it was found: the acceptance check is a byte comparison of kubectl
kustomize output against the flat tree, and it caught a twelve-line difference. The fix is to have a
patch carry the whole list it touches (the fill environment does), or to patch the entry the
generator writes first (the suite volume, which every workload writes first) — and to keep the byte
comparison, because it is the only thing that sees this class of difference.

### F-461 — A drop that deletes a namespace takes the rights with it

> _2026-10-10 · realm/blong-kustomize · open · sha256:286864aec860_

The dev script's DROP_SERVICES deletes the blong-services namespace so a switched-off service does
not sit in the cluster, and the namespace holds the operator's tenant Role and RoleBinding as well
as the service. The operator may not re-create them, because the RBAC kinds are install-owned by
design, so after the first drop every pass failed to read the leftovers there, the CR stayed Failed,
and the next cycle's wait for Ready timed out — the script reported a failure with a message about a
step in a namespace that looked empty. A destructive convenience that removes a namespace owns
everything in it, including the RBAC somebody else granted; either re-apply what the drop took or
delete by kind and leave the grants.

A listing that fails is now reported as a step of its own — the failure names the namespace and the
kind — rather than ending the pass before it writes a status (D-499), so this state is readable from
the CR instead of only from the operator log.

### F-468 — A namespace-scoped listing made a healthy suite look broken

> _2026-10-10 · realm/blong-kustomize · open · sha256:a66b4070714b_

The failure was named after the wrong half of the pass. The CR said
`Failed ... first: PersistentVolumeClaim/blong-services/mysql-data` while every workload of the
suite was `Available`, and the operator log showed a 422 on the claim's _replace_ — a PUT, which a
bound claim refuses — because the pass had decided that claim was `to create` on every pass: it
listed live objects in the tenant's namespace only, so the suite's five objects in the services
namespace (workload, claim, Service, init ConfigMap, credentials Secret) were invisible to it, and
applying an object that already exists is a PUT. Two things made it findable and both are worth
keeping: the cluster-state dump the job collects puts the CR status next to the workloads, and the
status counts were the tell — `mysql available: 0` reported beside a mysql Deployment that was 1/1
Available can only come from reading the wrong namespace. The lesson: when a pass wants to create an
object that plainly exists in the cluster, suspect the scope of its listing before its apply path,
and read the counts it writes about itself as claims about where it looked.

### F-472 — The reconcile diff was described from its caller, not its code

> _2026-10-10 · realm/blong-kustomize · open · sha256:f54826fa1d37_

The todo asserted that the reconcile's diff compares the desired object with the live one whole, and
that a server-owned `volumeName` therefore read as a change on every pass. The diff does no such
thing: `diffResources` compares the `spec-hash` label the tree stamps on each manifest with the
label the apply wrote onto the live object — plan against plan, not object against object, which is
exactly why a field the server owns cannot affect it. The claim came from the numbers beside it
(`updated: 1` for a tree nobody had edited) and from the call site in the reconcile, rather than
from reading `diffResources` and `stampSpecHash`, which would have taken one file open and would
have shown the permanent update for what it was: the failed apply never writing the new label. The
lesson is the one this repository keeps teaching — read the function before describing its
behaviour, and treat a count as evidence to explain rather than as proof of a mechanism.

### F-475 — The split's third half was missing from two of its readers

> _2026-10-11 · realm/blong-kustomize · open · sha256:9e0324330cf8_

Two wires were missing from the split's third half, and no test could see either. The pass applies
what `kustomizeSuiteGenerate` composes, and that composed `base` + `local` only, so an opted-in
service's objects were absent from the tree the pass reconciles: it never applied them and read
every live one as obsolete, which would have pruned the alias and the credentials copy the runbook
had just written, and the switch-off assertions would have passed for the wrong reason. Merging the
folders in exposed the second: the overlay's own objects were missing too - the namespace a service
runs in and the operator's rights there, which D-504 moved out of the base - so the composed set was
still two ids short. Both were found by adding a service to the plan in the materialization test;
every existing test used a plan with no service. The lesson is that a layout with three halves has
three readers (kustomize, the JavaScript materializer the pass applies, and the composition the test
checks), and a change to the halves has to be made in all of them.

### F-476 — Three kustomize constraints found by composing the overlay

> _2026-10-11 · realm/blong-kustomize · open · sha256:63a396f2331a_

Composing the two-level overlay taught three kustomize constraints, each of which cost a rewrite
cycle and none of which is stated where the generator looks. A parent kustomization's `namespace:`
field is applied after its children are built, so it rewrites the namespace a child declared: a
field on the overlay's root pulls a service folder's workload into the tenant's namespace, which is
what forced the overlay to become a namespace-free root with two namespace-declaring children. Two
objects of one kind and name in one kustomization are one resource id and are refused
(`may not add resource with an already registered id`) — which is what stripping the namespace
exposed, because the alias collided with the workload's own Service and the credentials copy with
the workload's Secret, both differing only by namespace. Moving each into the suite's child fixed
it, because a child's namespace transformer runs during its own build. And a patch must live below
the directory of the kustomization that names it (`security; file … is not in or below …`), so the
overlay's patches and instances both moved under `local/suite/`. The lesson is to compose a minimal
two-namespace tree with `kubectl kustomize` before writing the tree that needs it, rather than
reasoning about the semantics.

### F-477 — A skip guard turned a missing requirement into a green run

> _2026-10-11 · realm/blong-kustomize · open · sha256:792f4b45354d_

Two composition steps were written with a
`try { execFileSync('kubectl', …) } catch { return {skipped: …} }` guard, and the guard was the
defect rather than the safety net. A step that reports a skip when its dependency is missing turns a
missing requirement into a green run: the report says the group passed, the half of the contract
that only that binary checks was never exercised, and nothing distinguishes it from a run that did
check it. The crux is that a guard belongs around a _choice_ — the repo's own `BLONG_TEST_APPLY=1`
gate, where skipping is the point — and not around a _requirement_, whose absence is a failure the
message has to name. The test is whether the machine can reasonably be expected to have the
dependency: `kubectl` is on a developer's machine and on the CI runner, so its absence is a broken
environment rather than an unsupported one. The mistake is easy to repeat because a skip reads as
defensive coding.

### F-484 — A folded YAML scalar flattens a generated program

> _2026-10-11 · realm/blong-kustomize · open · sha256:a69515b9d084_

A multi-line string in a ConfigMap data value is written as a folded block scalar, so its line
breaks become spaces and it is re-wrapped at the width. A three-hundred-line program arrives that
way and does not parse, and because kustomize re-emits the value it parsed, the flattening survives
into the cluster. The fill module travels as binaryData instead: base64 is one line, no style folds
it, and the kubelet decodes it back into the bytes the realm wrote. The companion trap is that the
split-versus-flat comparison failed on the label set alone: every object the generator writes
carries the suite labels itself, so an object built by a helper that forgot them differs from its
composed counterpart in nothing else and the identity map both sides are keyed by still matched.

### F-489 — The operator serves the page, but the portal cannot render it

> _2026-10-11 · realm/blong-kustomize · open · sha256:2b4d53c11f80_

The last mile works and the page stops one call short. Giving the realm a real build script (it was
literally true, so there was no bundle), naming that bundle as a static root in the operator's
release block, and running a cycle put the page on the operator's gateway: the browser gets
index.html and the module graph, the portal logs in with a service-account token, and the menubar
renders — the screenshot shows Blong Kustomize, the Kustomize menu item and the profile menu. What
stays empty is the content area, because the portal asks the same gateway for the model schema and
gets 401 (missing authorization header, from the bearer hook in jwt.ts) and then 500 (TypeError
fetch failed, with no host named). So the operator answers a call the page needs by reaching for
something it does not serve, and the page fails silently rather than showing an error. Driving the
deployed page with Playwright is what found it: curl sees a healthy page and no unit test asks a
browser to render one.

### F-491 — A framework realm is shipped and resolvable but its orchestrator never activates

> _2026-10-11 · realm/blong-kustomize · open · sha256:b829e1f4903f_

After the page's missing method was traced to the framework realm, everything about shipping it was
verified: blong-server is a declared dependency of the realm, it travels in the operator's artifact
(core/blong-server, linked into realm/blong-kustomize/node_modules), it imports inside the pod, and
the pod's own operator-entry.ts is the current one with the srv child and both selectors on its
command line. It still does not activate: the deployed process logs no server.subject at all, while
the realm's own CLI logs server.subject with the identical config key. So the two mechanisms
available for turning a layer on for a process do not reach this realm when it is attached by the
framework: a parent config key (server: {orchestrator: true}) works for the realm CLI and not for
the operator, and the command-line selector (--server.orchestrator) has no visible effect in the pod
either. What the next reader should look at is the activation path in core/blong-gogo/src/load.ts
for a realm the framework attaches itself (frameworkRealms) under a release intent, with T-238 as
the map: the realm answers to two spellings, and a selector that misses activates nothing and says
nothing.

### F-492 — Activating a realm and denying its adapter must share one name spelling

> _2026-10-11 · realm/blong-kustomize · open · sha256:e8c533500153_

In the operator pod `--srv.orchestrator` does activate the framework realm (the log then shows
`srv.subject` and `srv.db`), but the `--server.adapter=false` passed beside it matched no realm, so
the db adapter dialled host `db` (`Error: getaddrinfo ENOTFOUND db`) and every
`/rpc/subject/object/schema` call answered 500, which the page shows only as an empty table. The
loader keeps whichever name a realm loads under (T-238), so an activation selector and the deny that
must undo its side effect have to be spelled the same way — passing both spellings is the form that
works whichever one lands. The same asymmetry makes the realm CLI (which answers to `server`) and
the deployed pod (which answers to `srv`) need different spellings for the identical intent.

### F-496 — The realm test run dies of tap's global timeout

> _2026-10-11 · realm/blong-kustomize · open · sha256:b6b34245c677_

node --run test on this realm spends minutes in the cluster groups and hits tap's 240 second global
timeout, which reports the whole run as 'expired: index.test.ts' and turns every group that had not
started into a failure. A run that looked like seven broken tests was one slow run plus the two real
failures inside it. TAP_TIMEOUT raises the bound and the same suite finished in six seconds with the
cluster groups skipping, so read the per-step lines and not only the summary line.

### F-502 — A registry pass that applies hangs on a fill Job it never created

> _2026-10-12 · realm/blong-kustomize · open · sha256:07c78a0f768b_

A pass with `apply: true` from the registry origin builds its tree before the artifact is
materialized, so the volume identity is empty and the plan names
`blong-operator-fill-0.1.0-k3d-dev-cluster-agent-0` where the cluster holds
`blong-operator-fill-0.1.0-7b132846-k3d-dev-cluster-agent-0`. The apply then waits for that Job
through `waitForStep`, and a Job that was never created never completes, so the pass answers nothing
at all: the page waits 60s for a response that never arrives and a curl times out after 180s. The
same call with `apply: false` answers in 40ms with the same tree, which is what told the two origins
apart. Diagnosing it needed the MLE proxy (`blong-dev proxy`) to call the gateway with plain JSON:
neither the browser nor the operator log says a pass is blocked.

### F-503 — A cycle builds the framework image and never imports it into the nodes

> _2026-10-12 · realm/blong-kustomize · open · sha256:2d6acdc8cf8d_

Five cycles in a row produced a new operator pod in ImagePullBackOff while the same command had
worked before, and two things were wrong together. The image is built and tagged
(`Successfully tagged localhost/blong-gogo:1`) but nothing puts it into the k3d nodes:
`lib/images.ts` owns that step (`podman save`, `podman cp` into each node,
`ctr -n k8s.io images import`) and it did not run, while `k3d image import` cannot do it either
because it insists on the docker daemon this machine does not use. Then the applied Deployment
carried `imagePullPolicy: Always`, so a node that already has the image still tries Docker Hub and
fails, where an earlier pod of the same Deployment was defaulted to IfNotPresent. The workaround
both times was to tag, save, copy into both nodes, import there, and JSON-patch the policy back to
IfNotPresent — with a merge patch refused because a container entry needs its image repeated.
VERIFYING A DELIVERY IS THEREFORE NOT JUST RUNNING THE CYCLE.

### F-506 — A cycle serves the realm dist and never rebuilds it

> _2026-10-12 · realm/blong-kustomize · open · sha256:c0095eea6257_

The Reconcile test kept failing with a 60s timeout and the operator log showed the registry shape,
so both the action params and the handler looked wrong — neither was. The served bundle was the one
built the previous day: the realm `dist/` is a build output, the cycle builds the _framework image_
and packs the suite artifact, and nothing in that path runs `vite build` for the realm. A
browser-side change therefore looks exactly like a change that was never applied, and the only way
to tell was to read the served chunk out of the running pod (`grep -A 2 method:` under
`/opt/deploy/suite/realm/blong-kustomize/dist/assets`). Running `node --run build` in the realm and
cycling again fixed it at once: the page went from a 60s timeout to RECONCILE 200 in 2.8s.

### F-511 — A comment sweep rewrote the realm's own memory files

> _2026-10-13 · realm/blong-kustomize · open · sha256:3d3571e8ae12_

The mechanical conversion walked every tracked file under the realm, including
`.github/memory/*.md`, and rewrote bare ids there into `@@` — wrong, because a memory file's own ids
are meant to stay bare (the CLI owns those files). It was caught by diffing the memory tree and
recovered with git checkout. A whole-tree sweep must exclude the memory tree, and any file whose ids
the CLI owns, before it writes; the sweep script's file filter is the place to put that rule.

### F-513 — A suite entry path must name the folder the artifact carries

> _2026-10-13 · realm/blong-kustomize · open · sha256:28f4713d06d2_

`rush deploy` mirrors the repository's category folders into the artifact, so the operator's file
sits at realm/blong-kustomize/operator-entry.ts and an entry has to carry that prefix — the same
rule the suite's own entry follows, suite/blong-suite/index.ts inside the suite's mount. Without it
the install tree named /opt/deploy/suite/operator-entry.ts, a file no artifact has. The framework
then fell back to looking in its own working directory and the operator exited with "No entry point
found in /opt/deploy", which names the directory rather than the entry and sends a reader to the
wrong place. The entry is absolute for the reason SUITE_MOUNT gives: a path is absolute inside the
artifact, not inside the container.

### F-517 — A comments-only sweep changed an artefact embedded from source bytes

> _2026-10-13 · realm/blong-kustomize · open · sha256:7060cf0892a2_

The prose sweep trimmed the comments in realm/blong-kustomize/fill.ts and CI failed in the same
package for a reason that had nothing to do with prose: fill.ts is embedded byte for byte into the
fill-script ConfigMap, and two committed artefacts are built from those bytes — the install tree
under system/operator and the tap snapshot of the generated tree, whose spec-hash is a hash of the
module. Nothing regenerated them: the snapshot expected the pre-sweep bytes and the tree still held
them, so a comment-only edit failed a test in a package nobody touched. The class is what matters: a
derived artefact needs a command that regenerates it, and a source that is embedded rather than
imported has to be embedded in a form prose cannot change.

### F-518 — A base ConfigMap applied with -f landed in the context namespace

> _2026-10-13 · realm/blong-kustomize · open · sha256:3ea3e2c58cf2_

Verifying the minified fill on the k3d cluster took three cycles and the first two proved nothing.
The object a probe pod mounts lives in `blong-system`, but `kubectl apply -f` and
`kubectl replace -f` on the generated `system/operator/base/configmaps/fill-script.yaml` never
changed it: a base file carries no `namespace`, so the update goes to the context namespace
(`blong-suite` here), and the copy the pod read stayed at the module from before the prose sweep.
Both commands print a success line, so the run that followed looked like a pass while the pod was
running the old bytes.

What changed the object was naming it: `kubectl -n blong-system patch cm fill-script --type=merge`
with a `--patch-file` holding the module in `binaryData` and the same label hash the tree carries.
What proved it was fingerprinting the mounted artefact inside the pod rather than trusting the exit
code: print `wc -c` and the first characters of the file, so a stale mount is visible as 19292 bytes
of commented source instead of 6354 bytes of minified code.

Lesson: a generated base is applied with `-k` (which supplies the namespace) or with the namespace
pinned on the command, and a cluster probe asserts on what the container actually mounted, not on
its own success message.

### F-519 — A staged ignored file failed the pre-commit lint gate

> _2026-10-13 · realm/blong-kustomize · open · sha256:8552674c6cc8_

The commit could not be made, twice, and both times the blocker was the same thing: a generated file
that has to be committed. The derived module `fill.min.mts` sits in the package's source tree, so
the staged linter picked it up as source and eslint reported 57 errors against minified output —
`prefer-const` and `no-unused-expressions`, style the minifier will never honour. The package's own
`eslint.config.mjs` now ignores it, using the shape `core/blong-kukum` already uses for its
committed fixture: a global-ignore object first, then the shared config.

Only after that did the second cause show. Naming an ignored file on the eslint command line makes
eslint warn that the file is ignored, and `blong-dev lint` runs eslint with `--max-warnings 0`, so
the warning failed the run: `0 error(s), 1 warning(s)` and a failed package. `core/blong-lint` now
passes `--no-warn-ignored`, which skips such a file exactly as a whole-package run does; real
diagnostics still fail, because the flag only silences that one warning.

Lesson for the next derived artefact: excluding a generated file from the formatter is not enough,
the staged linter has to be told as well, and at zero warnings an ignored-file warning reads as a
lint failure rather than as nothing to check.

What the artefact needed in total: `.prettierignore` for the formatter, the package's eslint config
for the linter, and nothing for tsc, which never sees it because the package include is `**/*.ts`
and `**/*.tsx` and `.mts` matches neither.

### F-563 — The operator crashed on a devDependency imported by a test handler

> _2026-10-17 · realm/blong-kustomize · open · sha256:c3fc21c5c4d0_

The operator CrashLoopBackOff on the kustomize end-to-end run: ERR_MODULE_NOT_FOUND for @swc/core
imported from scripts/minifyFill.ts, at /opt/deploy/suite/realm/blong-kustomize, five restarts deep,
so the CR never reported a phase and wait-operator.sh timed out after five minutes. The cause is
that the loader imports the files of a layer before it decides whether the layer is active: every
process that loads the realm executes server/test/test/testFill.ts, whatever the intent, and that
file imported the minifier at module scope. @swc/core is a devDependency, so rush deploy --scenario
operator leaves it out of the tree. Local runs hid it because the repo has the package installed.
Reproduce without a cluster: rush deploy --scenario operator --target-folder
/tmp/deploy-operator --overwrite, node create-links.js create, then blong /tmp/deploy-operator/
realm/blong-kustomize/operator-entry.ts release; a temporary stub at realm/blong-kustomize/
node_modules/@swc/core that logs its import stack names the importer. Fixed by resolving the
minifier inside the one case that needs it, so the release process never touches it. The realm suite
is 117 passed.

### F-615 — The CR example is the file the runbook applies

> _2026-10-27 · realm/blong-kustomize · open · sha256:f3f545c75d5f_

The declaration a split ships beside its base is not merely a sample a reader copies:
declarationApply applies example/blongdeployment.yaml, so writing a placeholder into its portal host
— the obvious way to keep a deployment's domain out of a committed file — put host PLACEHOLDER into
the live CR and left the portal certificate on the old issuer with no error anywhere. The real
declaration is now written to local/declaration/blongdeployment.yaml, which is ignored, and the
example stays the sample; a generator change to a committed file that a step reads has to be traced
to that step first.

### F-620 — A committed kustomize tree rots because nothing regenerates it

> _2026-10-27 · realm/blong-kustomize · open · sha256:6a750444bbb8_

The committed kustomize trees rot silently: nothing regenerates them and nothing compares them, so a
generator change reaches only the tree the person who made it happened to rebuild.
suite/blong-suite/system/kustomize was a whole version behind (version labels 1.14.0 while the
package is 1.15.0), still carried an Ingress in the base that the address rule moved into the
overlay, and its core Deployment was missing a layer flag the realm had since gained — three
separate drifts, none visible in review, and the first two of the kind that make a release deploy
something nobody chose. The lesson is that a committed generated tree needs a gate, the way docs
check has one, and that any change to the generator is a change to every tree in the repository: the
rule belongs in the change, not in the memory of whoever made it. Regenerating is cheap once you
know the command; knowing that a tree exists at all is the hard part, so the enumeration is git
ls-files | grep system/kustomize.

### F-687 — a generator change is invisible until the suite artifact is republished

> _2026-11-04 · realm/blong-kustomize · open · sha256:3c9da512eec8_

npm run deploy republishes only the operator artifact. The tenant pass runs the suite artifact's own
entry point in a child process, so the kustomize realm code that regenerates its tree is the copy
cached under `~/.blong/artifacts/<suite>/<identity>` — and a generator change sat in the operator's
volume while the cluster kept regenerating from a cache published two hours earlier. The operator
reported 0 to update, which looks like a converged cluster. Republish the suite artifact (the cycle
without OPERATOR_ONLY=1) and check that a new identity directory appeared before trusting the pass.

### F-707 — Removing spec.services plans the service, it does not disable

> _2026-11-08 · realm/blong-kustomize · open · sha256:26dabbc8a6f3_

Disabling a service is `services: {mysql: false}` in the CR, not the absence of the key. With the
key removed the reconcile does not read "no services": it falls back to what the suite's own
declaration opts in, recreates the `mysql` ExternalName in the suite namespace within thirty-three
seconds, and the next pass fails with
`5 step(s) failed, first: blong-services/persistent_volume_claim` if the namespace it plans into has
been deleted by hand. A switched-off service stays declared on purpose — the cleanup sweep is added
from what the declaration names — so the operator is right and the CR was wrong. The lesson is cheap
to apply: read `spec.services` as a map of switches whose values are booleans before patching a key
out, and expect a `Failed` phase to name the first step it could not run rather than the mistake.

### F-726 — Generating the base deletes the local overlay beside it

> _2026-11-13 · realm/blong-kustomize · open · sha256:989b3f70543f_

Regenerating the committed base is one `blong` run from the suite folder — the entry, then `k8s`,
`--kustomize.deploy.layout=base` and an output directory — but it deletes the whole output directory
first, the `local` overlay beside `base` included (`writeKustomizeTree`, the `layout !== 'local'`
branch). The overlay is gitignored and is regenerated by `deploy.sh`, so the loss is recoverable,
yet a run that only means to restate the base silently takes away the tree a developer was applying
locally, and nothing says so. The base half should remove `base` and `example` and leave a sibling
`local` alone.

### F-860 — A local verb failed on an import it never used

> _2026-11-26 · realm/blong-kustomize · open · sha256:6be287fa1548_

The tenant verbs of blong-kustomize exited with ERR_MODULE_NOT_FOUND for
`@feasibleone/blong/dist/types.js` in CI, before doing anything: bin/kustomize.ts imported the realm
entry statically, and the entry imports the framework, whose package map points at a build output
(`./dist/types.js`) under the default condition. The CI job applies a tenant in a step that runs
before `rush build`, so no dist existed — and the same command on a tenant's machine has no build at
all, which is the state `npx` exists for. `local` already skipped `load`; what it could not skip was
the import, because a static import is evaluated when the module graph is built. The fix is in the
framework: CliOptions accepts `resolveSuite` instead of `suite`, and runCli calls it at the last
moment, after help, a usage error and every `local` verb have answered. bin/kustomize.ts now passes
that and imports the realm, and the child entry, inside it. The lesson is that "answers without the
realm" is a property of the module graph and not of the call path, so a runtime skip is not enough.

### F-861 — The tenant rc file overrode the database the suite declares

> _2026-11-26 · realm/blong-kustomize · open · sha256:bc31e2bb938d_

The tenant step went green and then five suite pods went into CrashLoopBackOff for twenty minutes
while the migration Job failed, and the artifact the job uploads on failure held the integration
namespace's events and the MySQL pod's log rather than the suite's: the reason was in a later
section of cluster-state.txt, in the migration Job's own output — "Access denied for user
'blong-test'@'%' to database 'blong-suite'". The cause was init writing `database: <suite>` into the
rc file the folder applies, and the rc merging over the suite's declared `blong-integration`: the
installation grants that user one database, the suite already names it, and the tenant file replaced
the answer with a name the user cannot reach. The lesson is that a generated answer is not a
harmless default: a file that merges over a declaration makes every value it writes an override, so
a value the command cannot know belongs in a comment (D-1026 said so; database was the line that did
not obey). The diagnostics script also earned a todo: a failing step should collect the logs of the
workloads the step waited for, not only the backends it started.

### F-868 — The tenant was applied by piping its kustomization

> _2026-11-28 · realm/blong-kustomize · open · sha256:903ec36165dd_

The service phase left the CR at Failed with five failed steps — all of them reads — while the mysql
workload it brought was running: `k8s.forbidden` on `find` for secrets, services, deployments and
claims in `blong-services`. The folder that grants the operator in that namespace existed and had
been written by `init` (the log shows `namespaces/blong-services/namespace.yaml` and its pair), but
the workflow applied the tenant with `kubectl kustomize system/provision | kubectl apply -f -`
instead of running the command that owns the folder. Those objects are deliberately outside the
kustomization — its root `namespace:` field renames everything it composes, so a second Role would
collide with the tenant's (D-1031) — and only `provision apply` applies them, namespace first. So
the extras were never applied, the runbook (running as a human's kubeconfig) created the workload
anyway, and the operator was refused every read of it. The step now calls `provision apply`; a new
step after the install tree runs `provision verify`, which now exits non-zero on the first answer
that is not what a pass needs — it used to print yes/no and return 0, which is a message rather than
a check. The lesson: a folder whose contents a plain `kubectl kustomize` cannot apply has to be
applied by the command, and the command has to have a check that can fail.

### F-869 — init honoured --dir and provision did not

> _2026-11-28 · realm/blong-kustomize · open · sha256:67d620dc53c1_

The tenant step died on its second command: `init` had written the folder under
`suite/blong-suite/`, and `provision apply` then reported "no provision folder at
…/blong/system/provision" — the repository root. The two commands found different folders because
only `init` honoured `--dir`: `provision` used the context its caller built from the working
directory, and `detectSuite` walks up to the first `package.json`, which at a repository root is the
repository's own. A tenant who stands in the suite never notices; a pipeline that stands at the root
always does. Every verb now resolves `--dir` the way `init` does — seal, apply, verify and restore,
and the key check with them — and the missing-folder message names the flag instead of only saying
that `init` writes one. The workflow passes `--dir` on both `provision` calls as well, because the
explicit form is what a reader can follow and what a moved step cannot silently lose.

### F-871 — A release left every suite un-deployed because the operator's role was stale

> _2026-11-28 · realm/blong-kustomize · open · sha256:c9749bf4164b_

The 0.3.0 release deployed three suites and two of them never started: their pods failed
CreateContainerConfigError with secret blong-master-key not found, and the operator reported three
failed steps per deployment with only k8s.forbidden as the reason. The cause was the operator's own
namespaced Role: blong-suite, blong-sport, blong-services and blong-chat still carried the older
rule set, without serviceaccounts and without roles and rolebindings, so every reconcile pass there
died reading the objects it had to apply, and nothing after it ran — including the Secret the pods
needed. Applying the missing rules was not enough: the applies then failed on roles and rolebindings
because the operator lacks escalate on roles (a Role may grant what the writer does not hold) and
bind on roles (which is where a RoleBinding to a Role is checked, not on rolebindings).
OPERATOR_NAMESPACED_RULES now carries both, and the committed install tree is regenerated, but the
deeper defect remains: the role is applied once by provision and never refreshed, so an upgrade that
changes what the operator may do leaves every existing namespace behind, and the only signal is K8s
forbidden with the API server's sentence discarded — the message now carries it. The blong-agent
migration failure was separate: the topic declaration made the Job the only provisioning door, the
create inside it failed, and the thrown message said the topic was not present rather than what the
broker refused; topicProvision now reports the failure, and the topic was created.

### F-872 — A cross-product rule made the escalation verb look redundant

> _2026-11-28 · realm/blong-kustomize · open · sha256:fc29d63ac3ad_

The escalation refusal looked unnecessary: `kubectl auth can-i` answered `yes` for every one of the
nine kinds the suite's Role grants, and the operator still failed `cluster.role.apply` with
`k8s.forbidden`. An RBAC rule is the cross product of its API groups and its resources, so the pairs
that name nothing (`networking.k8s.io/deployments`, `networking.k8s.io/services`) are compared by
the escalation check as well, and `can-i` is never asked about them — a resource-by-resource sweep
is therefore not a test of the grant. The deployed operator drops the API server's message, so the
answer only appeared after rendering the same Role out of the operator's own cache and applying it
as the operator with impersonation, where the refusal lists the impossible pairs one per line.
Reading a rule as a matrix rather than as a list of resources is what would have saved the
patch-and-wait cycle.

### F-1031 — Operator release failed on slow fill pull and weekday-sorted jobs

> _2026-12-22 · realm/blong-kustomize · open · sha256:2e5a56903ca0_

The 0.20.1 operator release failed twice in one pass: a cold pull of
`ghcr.io/feasibleone/blong-gogo:v1.73.0` took 9m59s, so the 300s step deadline expired and the
release approve answer reported both fill Jobs as timed out. The CR pass that ran immediately
afterwards then deleted those two in-flight fill Jobs: the Kubernetes client returns
`creationTimestamp` as a Date, and sorting `String(Date)` compares the leading weekday, so the old
October Wednesday jobs outranked the new December Tuesday ones in `fillJobsPastRetention`. The
stuck 0.20.1 pod then had no hostPath directory to mount.

The release pass now skips waiting for Jobs (the caller polls status), and timestamps normalize Date
values before sorting. Verify an operator rollout where the framework image is not cached: the
approve call must return before the pull finishes and the status poll must see the new version once
the fill completes.

### F-1037 — Operator release lost its layers and its tree raced the rollout

> _2026-12-23 · realm/blong-kustomize · open · sha256:62484aac47c5_

The Kustomize E2E workflow went red after the conformance rollout (`1fbcef39`), which made
`discoverLayerFolders` skip a well-known layer folder whose activation names no active intent
(`@@D-1168`). The operator process runs the kustomize realm with the `release` intent alone and no
plan hands it `--<realm>.<layer>` flags — its install tree is written from `operator-entry.ts` — so
the `error`, `lukaot`, `adapter` and `gateway` folders were skipped and the pod died at handler
creation with `Error 'errorKustomizeReleaseTokenMissing' not found`. The realm now names those
folders in a `release` config block beside the `cli` one it already had.

A second E2E failure (`#333`) came from two operator pods reconciling during the runbook's rollout
restart into one per-suite generation directory: one pod's `rmSync(outputDir)` removed the other's
overlay after its base copy, and the compose saw a base with no overlay — objects with no namespace
at all — which the pass then applied into the `default` namespace (16 failed steps, 23 objects
deleted). `kustomizeSuiteGenerate` now writes into a per-process staging directory, composes the
tree from it and swaps it over the target once complete, the same fix the artifact cache got for
`@@F-407`.

### F-1051 — A stalled rollout's status said which Deployment, never why

> _2026-12-24 · realm/blong-kustomize · open · sha256:6946e476b0da_

The suite release that did not converge said only
`applied; waiting for access, assets, core, login, marine` for fifteen minutes: a count and a name
list tell a rollout that is still starting from one whose pods cannot be placed or keep exiting
exactly as well as each other, and the workflow's wait step printed nothing else. The operator
already lists the Deployments and can list pods (`clusterPodFind`), so the missing piece was
composition rather than access. The status message now carries each waiting Deployment's available
and desired replicas plus the not-ready pod's own words, and the wait step prints them when the
message changes. What the run could not answer without the cluster's kubeconfig is whether the pods
were pending or crash-looping; a status that says which is the answer the next run gets.

### F-1055 — A converged suite said Progressing until the wait timed out

> _2026-12-25 · realm/blong-kustomize · open · sha256:61181a7fb39f_

A release timed out on a suite that had converged: the wait polled the status route for fifteen
minutes while it said `applied; waiting for assets 1/1, blong-sport 1/1`. Both numbers were right
and both pods were Ready a minute later. Nothing ever ran another pass for that CR — the watch
triggers on a change to the spec and the timer's pass reconciles only the first CR in scope — so the
`Progressing` written while the new pods were starting was the last word, and the status route reads
the CR status and nothing else. The same state was sitting in the local cluster: sport's pods 1/1
Ready, its CR still waiting since twenty minutes earlier while the operator log showed every timer
pass on blong-agent. A pass that ends mid-rollout now returns what it left waiting and the loop arms
a follow-up for that CR, doubling up to the interval, until one finds nothing waiting. Two things
made it hard to see: the pod lookup that would have explained a real stall was a 403 because the
operator's namespace grant never named pods, and a running-but-not-ready container had no phrase in
the reason at all.

### F-1057 — A waiting reason named no pod, so it could not be checked

> _2026-12-26 · realm/blong-kustomize · open · sha256:008b23de5bf6_

The release of 25 December waited 900 seconds on `assets 1/1 (asset: ContainerCreating)` for sport
and four more for the suite, and the person who looked at the cluster at the time through the
editor's Kubernetes view saw no pod in that state. That view follows the active kubeconfig context —
the local k3d cluster, where everything was Running — while the operator serves the deployment
cluster behind `DEPLOY_ENDPOINT`, so the pods being reported were never on the screen. The phrase
was read from a pod's own container status and was true of _a_ pod: a Deployment keeps the pods of
the rollout in flight beside the old ones, and a reason that names neither the pod nor its age
cannot be found in a view or told apart from an earlier attempt's leftover. The reason now opens
with the pod's name and age (`assets-7b7f899984-x2k9d (12m): asset: ContainerCreating`), reads the
newest pod first, and skips pods that are terminating or already terminal. A status line that is a
claim about cluster state has to name the object the reader will look at, and a reader has to be
sure which cluster they are looking at.

### F-1058 — A fix committed as chore: never reached the operator

> _2026-12-26 · realm/blong-kustomize · open · sha256:99f682a48086_

The follow-up pass that looks again at a rollout was committed under `chore: operator permissions`,
and release-please releases what a `fix:` or `feat:` commit touches and nothing else, so no
`blong-kustomize` release was ever cut: the operator kept running artifact 0.22.1 for a day while
main carried the fix. What that looks like from outside is the fix not working — a release waited
fifteen minutes, the CR said `assets 1/1 (asset: ContainerCreating)` for a rollout whose pods were
Running two minutes later, and the operator log showed one pass and no follow-up. The deployed
artifact is the thing to check first when a behaviour main has does not appear: the operator
Deployment's suite volume names its version, and `git tag --contains` on the commit says whether any
tag carries the change. A fix committed as `chore:` ships in the next release somebody else earns.

### F-1060 — A watch-triggered pass armed no follow-up, so a converged release timed out

> _2026-12-26 · realm/blong-kustomize · open · sha256:938a71aacad8_

A release of blong-sport and blong-suite left both CRs at phase Progressing carrying the
ContainerCreating reason the pass that applied them had written, and the workflow's wait step polled
that stale status until DEPLOY_TIMEOUT while every pod was Running. The follow-up that looks at an
unfinished rollout again lived only in operatorLoop's timer pass, which reads the first CR in scope
(blong-agent on a cluster declaring three), while the pass that actually applies a release is the
watch-triggered one in kustomizeWatchRun and armed nothing; the watch listing only triggers on a
generation change, so nothing looked at those CRs again. Restarting the operator cleared it, because
a fresh watch lists every CR with an empty generation map. Fixed by arming the same follow-up from
the watch-triggered pass: watchFollowUp (followUpDelay with a ceiling taken from the loop interval,
which operatorLoop now passes as intervalSeconds) arms a per-CR look while the pass reports a
waiting list. Related gap: the operator's Role in blong-agent was provisioned before the pods read
was added to OPERATOR_NAMESPACED_RULES, so pod reasons there 403 until that namespace is
re-provisioned.

## Resolved

### F-371 — The browser login fails while the same handler authenticates the token

> _2026-10-05 · realm/blong-kustomize · resolved · sha256:c0f59d0ec8d0_

The client never sent the request. `authLogin` reported
`remote.bindingFailed: Method binding failed for req request login.token.create`, the trace showed
the MLE session handshake and no `/rpc/login/token.create` after it, and the page showed nothing at
all because `authLogin` returns rather than throws when a response carries no token. The earlier
`invalid bearer token` was a red herring: the form was filling correctly and no credential ever
reached the cluster.

A realm that answers `login.token.create` itself has to register that namespace in the front-end
orchestrator, in `browser/orchestrator/subject/init.ts`, beside its own subject —
`namespace: ['kustomize', 'login']`. The folder name `subject` stays literal: a declaration file
under a folder named after the namespace does not bind, which is where the first attempt went. A
second attempt loaded the port and its handler group on the browser as well, which did bind the call
and then ran the handler in the browser, where the cluster adapter does not exist (the error moved
to `cluster.token_review.create`); both attempts were reverted before the working one.

Two diagnostics stayed, both at warn level, because each failure this cost was a silent one:
`authLogin` warns with the error type and message in the message text — a pino object prints as
`Object`, which is how the reason stayed invisible — and the login handler warns with the refusal
reason and the length of the token it was given, never the token itself, so a truncated credential
cannot pass for an unknown one. Verified: the Playwright spec passes with a fresh service-account
token, and the realm suite is 17 of 17.

### F-374 — A deploy artifact needs a link step and an absolute entry

> _2026-10-05 · realm/blong-kustomize · resolved · sha256:b8417812376b_

Two things the first live deployment proved about the artifact. Rush deploy writes create-links.js
rather than links, because an archive cannot carry symlinks, so the prefetch has to run it after
unpacking or every import of a realm resolves to nothing: the fetch script now does, which is
generated code. And the runner imports the entry exactly as given, so a relative entry resolves
against blong.ts rather than the working directory and has to be absolute, which is F-360 seen from
inside a container. The image needs the same link step for its own deploy folder.

Both halves are in the tree now. The prefetch fetch step runs the artifact link script after
unpacking, and every entry the generator emits is an absolute path, because the framework imports
the target as written and a relative one resolves against the framework directory; the default entry
was still relative and is now absolute too. The realm snapshot holds the absolute default.

### F-392 — A plausible file read was taken as the diagnosis

> _2026-10-06 · realm/blong-kustomize · resolved · sha256:879b9073298b_

The realm CLI ended in Node's unsettled top-level await warning with no output, and this entry
originally recorded the cause as orchestrator/layer.server.ts gating its layer to the k8s intent,
because the realm's server.ts says so in its opening comment. That comment is stale: the layer file
itself reads default true. The real cause was a module cycle, found only by probing - the loader
imports every module under a layer folder on every load, cli included; one of the realm's test
groups imported the CLI entry; the entry was mid-evaluation at its own top-level await, which is
what started that load. The lesson is about evidence rather than about loaders: a comment that names
a mechanism is a claim, not a reading, and the file it points at is one grep away. The second lesson
is that the first fit between symptom and story is not a diagnosis - the gate theory explained the
silence and was wrong, and only the probe that deferred the call by one setImmediate settled it.

Superseded by the real cause in F-394; the comment in server.ts that misled this reading is now the
thing to fix.

### F-406 — The attempt's name did not cover the command line the step runs

> _2026-10-06 · realm/blong-kustomize · resolved · sha256:f9e3ed952a49_

jobName hashes what a deploy-time Job runs, so a changed attempt arrives as a different name and
nothing has to be updated - that is the reason a Job is immutable and the pass leaves an existing
attempt alone. The hash covered the kind, the suite, the version, the image, the minimum framework
version, the entry, the intents and whether the suite has a database, but not the argv those inputs
produce: moving db in front of the intents and the name d7aca82b did not move with it. The live
cluster therefore held an attempt running the old command line while the tree carried the corrected
one under the same name, and after a Job was made un-updatable the difference was invisible - the
pass reported 15 unchanged and the CR said Ready over a step that no longer matched the tree. Fixed
by extracting migrationArgs and hashing the argv itself. Lesson: a name that stands in for a spec
has to hash the spec, not the inputs the spec is derived from, or a derivation change is a silent
no-op.

The argv is hashed and the intents field no longer is (F-410); confirmed live on dev-cluster where
the tenant tree and the operator name one attempt (1f770a10) and a pass reports 0 to update, waiting
for it rather than replacing an immutable Job

### F-410 — A CRD default that reaches an attempt name splits one step into two

> _2026-10-07 · realm/blong-kustomize · resolved · sha256:a1c7d3ff77f4_

A fresh cluster therefore had two migration attempts for one step, the first of which ran before its
node volume was seeded and failed with 'No entry point found in /opt/deploy'. The lesson
generalises: once a CRD declares a default, every hash over the CR fields differs between the
declared file and the live object, so hash resolved values rather than optional inputs.

jobName now hashes the argv alone; the defaults omitted and the defaults spelled out produce one
name, pinned by theAttemptNameIgnoresHowTheIntentsWereSpelled

### F-411 — A realm fix needs the suite artifact rebuilt, not only the operator

> _2026-10-07 · realm/blong-kustomize · resolved · sha256:392daa342ec8_

The staged copy is the one that produced the name, and the string plan.suite.intents alone proves
nothing because the argv fallback reads it too (three occurrences in the fixed file as well). So a
change to this realm reaches a running cluster only after the suite artifact is republished and the
operator's cached copy of the suite is cleared: the runbook warns about the cache, not about which
of the two copies runs. The name grid that identified the three attempts (a49b82e7 old without
intents, ebc5b94d old with them, 1f770a10 new) is the check that separates code that did not run
from a hash that did not move.

The runbook now names which of the two copies generates a child's tree and why a fresh kustomize.zip
is not enough.

### F-414 — A positional after a --flag is swallowed by the parser

> _2026-10-07 · realm/blong-kustomize · resolved · sha256:9d1cf2d8c8b6_

The migration step's argv put the selectors before the intents, so the trailing release
followed --marine.orchestrator; minimist reads that as the flag's value, the release intent never
reached the config, and the step spent four attempts dialling the adapter's default 127.0.0.1:3306
while every pod beside it connected to db. Every hand-run repro used the other order and connected,
which is what hid it: a positional is only positional when no flag precedes it. The intents are
emitted before the flags now, and the tree generator's own test asserts that no positional follows a
flag.

### F-417 — A route hunt that was really a missing listener

> _2026-10-07 · realm/blong-kustomize · resolved · sha256:ef2b8da3e190_

An earlier reading sent the reader into the registration path — the port imports patterns, the
registry register call, the localOnly guard, the route builder in the rpc server — and none of it
was the cause: the operator process runs no gateway at all, and the path the docs name is a gateway
route, so every kustomize route 404s while the tenant answers 401 on a route of the same shape. The
measurement that settles it takes one line and was available from the start: read the listening
ports out of the process log and the Service, then ask which of the two servers owns the documented
path. The entry had already observed 404 and had reasoned about which string a pattern is matched
against instead; a probe of a sibling route would have shown it was not a pattern question at all.
Lesson: a 404 whose body names the server that answers is evidence about the listener, not about the
handler.

The listener question is answered and the fix landed; the lesson stays in the body.

### F-425 — Pruning dangling images threw away the build cache and made every build cold

> _2026-10-07 · realm/blong-kustomize · resolved · sha256:f0e5520d8e4b_

The first version of the retention line in `k3d-dev-cycle.sh` ran
`podman image prune -f --filter dangling=true` after importing the image. Buildah leaves its stage
images dangling, but they are also the layer cache: the manifest and source copies, `rush install`
and `rush deploy` all live in them, so the next build re-executed everything. The build log showed
four cache hits in a sixty-six step build, with `rush install` (the 3 GB dependency tree plus the
native build of `node-rdkafka`) and `rush deploy` both running from scratch — the ten to fifteen
minutes F-411 measured, paid on every cycle. Retention has to be per generation rather than blanket:
the epoch is taken before `podman build` and the prune runs with `--filter until=<elapsed>s`, which
drops the superseded generations and leaves the chain just built standing, so the cache stays warm
and disk stays bounded to one generation. Lesson: a dangling image is not automatically garbage here
— on this builder it is the cache, so prune by age relative to the current run, never by dangling
alone.

fixed by pruning by age relative to the build start; the next full cycle reused the cache (58 of 66
steps, install and deploy both cached) and the store fell from 9.281 GB to 8.522 GB with one fresh 4
GB generation kept for the run after it.

### F-430 — The operator portal login has never been reachable in the dev cluster

> _2026-10-08 · realm/blong-kustomize · resolved · sha256:f31a27551f7b_

The cluster-backed login creates a TokenReview with the operator service account, and the operator
ClusterRole has no rule for it, so every portal login answers `Kubernetes Access Forbidden`. A
temporary ClusterRole proved the handler and the readable separator naming both work — the log leg
is `cluster.token_review.create` and the answer carries the token — which is how the gap was told
apart from a naming failure: a wrong name reaches the adapter error, not the API server. The suite
own login (the blong-login realm) is what the cycle exercises, so nothing noticed.

resolved by the same change; the tree test now asserts the operator's two review rules, so the gap
cannot come back unnoticed.

### F-432 — The generated steps ran BestEffort while the processes were sized

> _2026-10-08 · realm/blong-kustomize · resolved · sha256:6d5730f15e93_

Every process a suite serves carried `resources` from the plan default, and every container the
generator emitted around them — the seed and migration Jobs, the node prefetch and the placeholder
that keeps its pod — carried none, so the scheduler treated them as BestEffort and a cluster that
enforces limits would refuse them. Nothing in the tree said so: the migration Job shipped that way
from the day it existed, and it was visible only by reading a running pod. The fix is one helper
beside the plan default, used by every emitted container, and the tree test now walks every pod spec
and fails when one is unsized.

fixed in this change

### F-444 — A prune that only looks up the kinds its tree names

> _2026-10-09 · realm/blong-kustomize · resolved · sha256:2bcfc3a7a10b_

The pass builds one lookup per resource type from the tree it applies, so a kind that leaves the
tree is never looked up and its objects stay behind. The credentials copy a switched-off service
wrote into the suite namespace is a Secret, and a tree with no Secret left builds no secret group,
which orphaned the copy by the pass that was meant to remove it. The runbook applies its own tree
with kubectl apply -k before the operator converges, so the copy existed on the cluster and looked
like the operator had applied it.

fixed by the sweep in D-464

### F-446 — A forgotten cluster variable becomes a second cluster

> _2026-10-09 · realm/blong-kustomize · resolved · sha256:0d91df44921c_

The k3d runbook defaults CLUSTER to blong-e2e while the developer's cluster is dev-cluster, and the
cycle creates the cluster it does not find — so a run that forgot to pass CLUSTER did not fail, it
started building a second cluster beside the running one. That build then stalled with its agent
node and load balancer left in Created and never started, which is a podman stall rather than a k3d
error, and the script waited for it for eighteen minutes with no output to read. Two lessons: the
steps that create infrastructure should refuse to do so unless the caller asks, and a create with no
timeout waits forever on a host that has wedged.

the runbook now refuses to create a cluster it did not find (CREATE_CLUSTER=1 is the explicit ask,
and CI passes it) and the dev cycle asks before creating one; a command that hangs past its timeout
says which one and stops

### F-449 — Rush links are absolute, so the fill must run where readers mount

> _2026-10-09 · realm/blong-kustomize · resolved · sha256:2b30195e4a0d_

The k8s intent generates a nodeLocal volume by filling a per-node directory on the host, and Rush's
create-links.js writes _absolute_ links taken from the directory it runs in. A reader that mounted
that directory at /opt/deploy/suite therefore failed its first import with
`Cannot find package '@feasibleone/blong'`: the link carried
`/var/lib/blong/suites/blong-suite/<identity>`, a path the container did not have, and the operator
plus four suite pods crash-looped while kubectl reported nothing worse than
`exceeded its progress deadline`. The diagnosis is cheap once an old volume is inspected directly:
listing its links shows the path they carry. Two shapes were tried before the right one — a second
read-only mount of the node root (D-472, superseded), and mounting the artifact at its own identity
path (D-474, superseded) — and both only arranged for the container to have the path the links
named. The resolution is to remove the coupling: the fill rewrites the links as relative ones, so
the artifact reads from wherever it is mounted (D-476).

### F-452 — The operator planned from the first artifact it ever fetched

> _2026-10-09 · realm/blong-kustomize · resolved · sha256:7c2ce69b3481_

The artifact cache in the operator was keyed by suite and version, and a hit was answered by the
marker file alone: once an archive had been fetched for 1.13.0 the ready marker made every later
fetch for 1.13.0 a no-op, so a rebuilt artifact under an unchanged version never reached the
planning child. The symptom is subtle — the CLI applies a tree carrying the new identity and the
operator reverts it to the old rendering within a minute, while the pods stay healthy on an older
directory that is still whole — so it reads as a generator that ignored the change rather than a
cache that never refreshed. The key now carries the artifact identity, the same name the volume gets
(D-468), so two artifacts of one version are two cache directories and a rebuild is a fetch. The old
directories are left behind: a long-lived operator accumulates one per published artifact, and
nothing prunes them yet.

Fixed: artifactDir now appends the artifact identity, so the operator's cache is keyed by suite,
version and digest rather than suite and version. Verified end to end — the republished artifact was
fetched into a new cache directory, the child rendered 1.13.0-2f56fe0e with both mounts, and the
reconciled Deployments carry it. Pruning the cache is still open.

### F-456 — The materializer's round trip found three split defects

> _2026-10-10 · realm/blong-kustomize · resolved · sha256:1d4327380367_

Building the round trip — a materialized base plus overlay against the flat tree — failed before it
passed, and every failure was a defect rather than a test artefact. A patch file is named after the
object's basename, so deployments/access.yaml and services/access.yaml claim the same patch name: a
reader that matches by file name merges a Deployment patch into a Service, which is why the
materializer matches by what a patch targets (apiVersion, kind, namespace, name) the way kustomize
does. The Deployment branch of the split patched every Deployment, so a service's own Deployment —
with no suite volume to replace — got a patch carrying a null volume, and now stays in the base. And
with no digest the artifact identity _is_ the version, so placeholderize destroyed every label that
merely read it while the instance patch put back only two: the patch now carries the object's labels
whole, because a value substitution cannot be undone label by label.

All three defects are fixed in generator.ts and pinned by the round-trip step (84 of 84 realm tests
pass): the instance patch carries the object's labels whole, only a Deployment with a suite volume
is split at all, and the materializer matches patches by target rather than by file name.

### F-457 — A CR pass could not list nodes, so no generation succeeded

> _2026-10-10 · realm/blong-kustomize · resolved · sha256:d6bacd130d1d_

The operator's install grants cluster-scoped rights in one place, and the node read was not among
them. The plan is made per node — a fill Job for each, over the node-local volume behind it — so a
pass handed a CR whose spec names no nodes has to list them, and every generation answered nodes is
forbidden: no pass could converge on the local dev-cluster, while the CR went on reading Ready,
because the status is only written once the tree materializes. The install now grants get and list
on nodes. The same experiment showed the second half of the trap: CI's wait for the CR phase is
satisfied by a stale Ready, so a job that asserts the phase alone can pass while the operator is
failing.

Fixed. The operator's ClusterRole grants get and list on nodes, the plan is made per node, and the
end-to-end cycle now generates from the shipped base and reaches apply (pass from cr: 5 to create,
16 unchanged, 3 deleted).

### F-458 — The operator read objects in a namespace it held no rights in

> _2026-10-10 · realm/blong-kustomize · resolved · sha256:0401cd38e719_

A pass discovers what a suite owns by its labels, so it reads every object that carries them
wherever it sits, while the operator's Role was granted only in the suite's own namespace. The
generated workloads run in a namespace of their own by default (blong-services), so the first pass
that got past generation reported five read failures — first
PersistentVolumeClaim/blong-services/mysql-data — and converged nothing. The tree now carries one
Role and RoleBinding pair per namespace a pass touches: the suite's, each backing service's, and the
namespace the deployment asked for. The lesson is the same one the node rule taught: rights a pass
needs are not visible in unit tests, they are visible in one run against a cluster, so an end-to-end
run belongs at the end of a change like this rather than in a follow-up.

Fixed. One operator Role and RoleBinding pair per namespace a pass touches. Verified on the
dev-cluster: the pair is created in blong-services by the suite's own tree, and the pass then reads
and applies there.

### F-459 — Two fill DaemonSets went on running from the previous approach

> _2026-10-10 · realm/blong-kustomize · resolved · sha256:3a68c01b33af_

The fill is one Job per node now — a template in the tree, instantiated per node by the overlay — so
nothing the realm emits is a DaemonSet. Two cache DaemonSets nevertheless ran for twenty hours, one
in the suite's namespace and one in the install's, each with its two pods, because the generation
that created them was the last one written before the switch. What made the residue cost more than a
delete was the prose: ten places still named a prefetch or cache DaemonSet — two generator comments,
a resources note beside it, the operator entry's artifact comment, three files in the harness lib,
and two suite config comments — so a report of the end-to-end run could read the cluster's leftovers
as the tree's own objects and describe a fill DaemonSet that no file contains. The user spotted it
and asked for the drop. The lesson is that a change of resource kind needs two sweeps: the cluster,
for objects no tree names any more, and the prose, which is what a reader trusts when the cluster
disagrees.

Dropped by hand on the dev-cluster: both cache DaemonSets deleted and their pods gone, with no
DaemonSet left in the cluster. The eleven prose sites that still named one now name the fill Job,
verified by prettier and by the lint runs of realm/blong-kustomize, test/blong-int-kustomize and
suite/blong-suite plus the realm's 85 tests.

### F-460 — A caller that relied on the layout default

> _2026-10-10 · realm/blong-kustomize · resolved · sha256:1e992ed4c707_

The operator's child generation named a layout only when the artifact shipped a base, so the realm's
new base default reached the other path: an artifact packaged before the split would have had the
child write a design half, and the pass would have applied placeholder values — PLACEHOLDER labels,
a hostPath of the mount, a claim named after the suite. Nothing tested that child: a grep for a spec
of kustomizeSuiteGenerate finds only its implementation, so the question the user asked was the only
thing between the change and a broken pass on an old artifact. Both paths now name their layout, and
every launch of a generation in the repository does — the operator's child, the runbook's two suite
halves, and its operator install tree, which a grep for the k8s argument confirms.

Fixed: the operator's child names the layout on both paths — local when the artifact ships a base,
flat when it does not — and the two documents that read a bare generation as split now say it writes
the design half. Verified: realm specs 85/85, realm and markdown lints clean, and a grep for every
launch of a generation shows each naming its layout.

### F-480 — A switched-off service was read from a namespace nobody named

> _2026-10-11 · realm/blong-kustomize · resolved · sha256:7a73cd2b4eb3_

A pass over a switched-off service read `service/mysql` with no namespace at all, so the Kubernetes
client used `default`, the operator's service account was refused there, and the whole pass ended
`Failed`: five objects it planned to create never were, `status.deployments` kept the service, and
the runbook's wait for the switch to be observed timed out after five minutes. The declaration stops
naming the services namespace exactly when the last service is switched off — the field travels with
a generated service — so the one case that must find a retired object is the case that has nowhere
to look. Read the CR's status and the operator's log before believing a tree assertion: the tree
said the switch was honoured and the cluster said the pass never ran.

The switch now reaches the operator's composition and the shared namespace: kustomizeSuiteGenerate
leaves a switched-off service's folder behind instead of copying it, materializeGeneratedTree
composes only the folders the overlay's backing child names, and listingScopes adds the services
namespace for generated credentials so the label's exception can take one back. The
SERVICE_OFF=mysql run is green end to end: the plan drops mysql, the alias and the credentials copy
go from the tenant's namespace, the generated Secret goes from the shared one, and the workload, its
claim and its Service stay there as obsolete (D-461). The earlier closure of T-321 asserted that
removal from a wait while the pass could not reach the object — the assertion was right and the code
was not.

### F-481 — The declaration never named the namespace the operator retires from

> _2026-10-11 · realm/blong-kustomize · resolved · sha256:5fd1a55144d6_

A pass over a suite whose declaration carried no `servicesNamespace` read `service/mysql` and
`persistentvolumeclaim/mysql-data` with no namespace at all, so the Kubernetes client used
`default`, the operator's service account was refused there, and the pass ended `Failed` with the
five objects it planned to create never applied — mysql kept its place in `status.deployments` and
the runbook's wait timed out after five minutes. The generator writes the field only when the
deployment overrides the default, and its own objects default to `blong-services`, so the omission
reads like tidiness: the operator resolves the namespace of an object it managed before from the
declaration rather than from the plan's default, and a field nobody wrote is a read in the wrong
namespace. The cluster kept a stale declaration from an older generator that carried the field,
which is why the defect appeared only once the runbook began applying the declaration it generates
(F-478).

Fixed in the generator: the declaration now carries the effective services namespace (the
deployment's own override, or the blong-services the workloads default to), so the operator resolves
its own objects there instead of falling back to its client's namespace, where its account is
refused. Pinned by a test in testServiceCatalog and verified on the cluster: the pass reports Ready
with no failures and the plan names mysql and its four siblings.

### F-486 — The mounted fill module started as a no-op

> _2026-10-11 · realm/blong-kustomize · resolved · sha256:e03212427552_

The program guard compared import.meta.url with `pathToFileURL(process.argv[1])`, and that can never
match for a copy mounted from a ConfigMap: the kubelet publishes a mount as a symlink to a versioned
directory, so the module url names the versioned path while argv names the path the Job typed. The
fill Jobs reported Completed seconds after starting and published nothing, and every reader stayed
Pending on a hostPath of type Directory that nobody created — which reads as a slow rollout and
looked like the process ignoring SIGTERM. Not one unit test could see it, because they all call
fillFromEnvironment directly rather than starting the module as a program. The guard matches by
realpathSync now, and a test spawns the module through a symlink.

Fixed by matching the program entry with realpathSync against fileURLToPath(import.meta.url), and
testFill now spawns the module through a symlink to a versioned directory, which is the shape a
ConfigMap mount has. The realm suite is 111/111.

### F-487 — The fill unpacked a 653 MB artifact into memory

> _2026-10-11 · realm/blong-kustomize · resolved · sha256:4ccdf0a4dd10_

unpackZip read the whole archive with readFileSync and inflated each entry in one go, while the fill
Job template gives that container 512Mi — and this suite's artifact is 653 MB. The unpack was
OOMKilled part-way, leaving a half-written .staging directory on both nodes, so the identity the
deployment reads never appeared and the suite rollouts timed out with one old replica pending
termination. The reader walks the file through a descriptor now and streams each entry through
inflate into its file, and a test pins the resident memory an unpack spends, which is the one part
of this a unit test can reach.

Fixed: unpackZip walks the archive through a file descriptor and streams each entry through
createInflateRaw into its file, and a test pins the resident memory an unpack spends. The realm
suite is 111/111 and a cluster cycle filled both nodes and started the whole suite.

### F-493 — Port-forward shadowed by a local operator

> _2026-10-11 · realm/blong-kustomize · resolved · sha256:f38ae37a62b9_

An operator process started locally in an earlier turn held port 8098, so the port-forward of 8098
to the operator pod never bound and every request meant for the pod was answered by that local
process instead, with its own defects, its own gateway port and its own build of the UI. Hours of
evidence came from the wrong process, including a pod log that looked silent because the pod was
never asked and a page whose shell came from the local `dist`. The lesson: prove the tunnel before
trusting what answers at its far end, by asking who owns the port after starting the forward (a
`kubectl` process, not a node process) and by probing the pod for a line the local process could not
have written.

### F-494 — Every authenticated call dies in the codec handshake

> _2026-10-11 · realm/blong-kustomize · resolved · sha256:1d19d44e3c9a_

The 500 is not the method being called: it is the gateway codec reaching the `login` service. The
gateway error carries the cause `EAI_AGAIN` for hostname `login.default.svc.cluster.local`;
`ResolutionK8s` builds that name from the service and the namespace, and `busGateway` is the ky
caller that posts to the identity endpoints of the target. This realm replaces blong-login but
answers only `login.token.create`, so any call needing a bearer makes the codec resolve a `login`
method the local port cannot answer, the call leaves the process for the `login` service that does
not exist, and DNS fails — which is why every method 500s, invented methods included, while
`login.token.create` (auth login, no handshake) answers with its own typed error. The layer and
model wiring is fine: the loader loads `meta` and the model reaches the subject orchestrator.

The codec transport and the framework HTTP helper now raise errors that name the address, the method
and the resolver code, and the gateway logs the cause of an unhandled error, so an unreachable
dependency names itself instead of reading as a bare fetch failed. The unreachable call was the
identity discovery of the login service, now switched off.

### F-499 — The realm CLI loads a database nobody asked for

> _2026-10-12 · realm/blong-kustomize · resolved · sha256:cf803367e5c5_

The realm CLI now dies with Unknown database and it is not caused by the framework changes in
flight: the same command fails with the committed Remote restored, so it is the working tree or the
environment around it rather than canSkipSocket. The command is enough to see it, from the realm
directory: node --conditions=development bin/kustomize.ts keys-ensure --namespace=blong-system, and
adding --server.adapter=false makes it succeed, which says the difference is the framework realm db
adapter starting inside a CLI that has no database and no reason to open one. The deny is written as
server.adapter false in the realm index default block, which is the spelling that reaches the
framework realm from a parent config, so something between the two is losing it. The delivery cycle
runs exactly this command in its machine prepare half, so the whole cycle stops there: build and
deploy never happen.

### F-500 — One cluster token, many browsers, one recorded handshake

> _2026-10-12 · realm/blong-kustomize · resolved · sha256:1a3077f45174_

The session a realm answers is keyed by the identity the cluster gives the caller, and a
service-account token is the same identity for every browser that presents it. Two Playwright tests
in one file log in one after the other under that one token, the second login overwrites the first
pair, and the first page's still-open session then signs with a pair the gateway no longer holds:
the call is refused as a signature failure and the test that passed alone fails in a suite. Seen
exactly like that with the reconcile test, which failed in the file and reached its handler when run
by name. The durable fix is the one D-530 points at, letting the caller keys travel with each call;
until then the realm entry is honest about its bound, and the handshake is one per identity, not one
per session.

Fixed and verified. The login no longer hands back the cluster token: it mints a session of its own
(`sessionToken.ts` + `orchestrator/login/sessionTokenMint.ts`) signed with the gateway sign key and
carrying the caller MLE pair as `enc`/`sig`, a `ses` claim so the framework skips its session step,
the `sub` the caller logged in as, and the verified cluster identity as `clusterUser`. The realm
serves the issuer discovery document and key set as public routes, and the deployment writes the
private pair into the same generated rc document as the gateway pair. The whole cluster spec now
passes — 3 passed — where before every test in the file failed with
ERR_JWS_SIGNATURE_VERIFICATION_FAILED as soon as two logins shared the service account. The
per-process registry (mleHandshake) is left in place for a caller that presents the cluster token
itself; nothing records into it for a browser any more.

### F-501 — One setting, two names: config nodes vs spec nodeSource

> _2026-10-12 · realm/blong-kustomize · resolved · sha256:ff4154f77767_

The node source is `nodes` in the realm merged config (`IPlanConfig.nodes`) and `nodeSource` in a
`BlongDeployment` spec, deliberately, because the spec file the tree writer reads carries `nodes` as
the resolved names. Writing the spec name into `operator-entry.ts` type-checked, passed the
114-strong realm suite and every snapshot, and reached the cluster only as a silent no-node plan:
the reconcile refused with "the plan names no nodes". Both names with the reason now sit next to
each other in the entry, but the lesson is that a rename between the two shapes is invisible to
lint, tests and snapshots and appears only as a runtime refusal from the process that read the wrong
one.

Resolved by documenting both names where they meet: `operator-entry.ts` now names `nodes` (the realm
config, a selector or a list) and the CR field `spec.nodeSource` in adjacent comments, with the
reason — the spec file the tree writer reads carries `nodes` as the resolved names. The delivery
path proved the lesson the hard way: the wrong key type-checked, passed 114 tests and every
snapshot, and appeared only as a runtime refusal from the operator.

### F-504 — A realm cannot read the private signing key out of the gateway config

> _2026-10-12 · realm/blong-kustomize · resolved · sha256:2230a0d6572e_

The first session mint read `gateway.config().sign` and failed with
`The "key.d" property must be of type string. Received undefined`: `mle.ts` deliberately writes
the **public** half back over `gateway.sign`/`gateway.encrypt` so private material never sits in
readable configuration (D-448), so a handler scope can never reach the private half. The key has to
be the realm own configuration (`kustomize.login.session.key`), which is also how the framework own
login realm is given its key, and the deployment writes it into the same generated rc document as
the gateway pair (`kustomizeGatewayKeysEnsure.gatewayKeysConfig`).

Resolved by design: the private sign key reaches the realm as its own configuration
(`kustomize.login.session.key`), written into the same generated rc document as the gateway pair,
because `mle.ts` writes the public half back over `gateway.sign` by design (D-448). The realm suite
pins the mint and the published key set.

### F-505 — A port reads its own config slice and a gateway route folder is the subject

> _2026-10-12 · realm/blong-kustomize · resolved · sha256:97bcc3847686_

Two address mistakes, each costing a cycle. First: the session config was written under
`kustomize.deploy.session.*` while the mint lives in the login port, and a dispatch port reads
`mergedConfig.<realm>.<namespace>` — so the mint refused with `sessionUnconfigured` although the
block was in the entry all along; it had to move to `kustomize.login.session.*`. Second: a gateway
file folder is the _subject_ and the file name is the rest of the method, so
`gateway/session/oidc.getConfiguration.ts` is `session.oidc.getConfiguration` at `/rpc/session/...`,
while `gateway/kustomize/session.oidc.getConfiguration.ts` resolves to a namespace whose handler
does not exist. A _method with no handler_ registers no route at all, and an unknown path under
`/rpc/` answers 401 `missing authorization header` from the bearer hook rather than 404 — which
reads exactly like `auth: false` not working.

Resolved: the session config lives at `kustomize.login.session.*` (the port that mints reads it),
and the two public routes live at `gateway/session/oidc.getConfiguration.ts` and `oidc.getKeys.ts`,
which makes them `session.oidc.*` at `/rpc/session/...` — the shape whose method the session port
actually serves. The lesson is in the friction: a method with no handler registers no route, and an
unknown `/rpc/` path answers 401 rather than 404.

### F-507 — A stale visual baseline neither fails nor gets rewritten

> _2026-10-12 · realm/blong-kustomize · resolved · sha256:5ae5bfb37ffb_

The user spotted that a committed-looking baseline
(`test-cluster/deployments.play.ts-snapshots/kustomize-deployment-browse-linux.png`) still showed an
error: an empty Deployment table and an `Error / Not Found` dialog, which is the pre-fix state from
when the read method had no route (F-497), with an mtime a day old. The comparison was running all
along — with the baseline moved aside Playwright failed and wrote the actual — and it passed because
the framework budget is `maxDiffPixelRatio: 0.01`, a share of a 1600x900 image, while the difference
between the error page and the healthy one measured 12316 pixels (0.86 percent), just inside it.
Resolved by asking for `maxDiffPixels: 50` in the cluster config and redacting the one volatile cell
(the `Created` timestamp) through the helper own `redact` option, then regenerating the baseline
from the running operator: with the old baseline the run now fails at the same 12316 pixels, with
the new one it passes, and the whole cluster spec is 3 passed. See D-534.

### F-617 — The suite version fallback answers with the generator's own package

> _2026-10-27 · realm/blong-kustomize · resolved · sha256:f3b30bde5952_

`suiteVersion(plan)` asks the _generator's_ own manifest first — `import.meta.url` of `generator.ts`
is the kustomize realm's file, which always exists — so the `plan.suite.entry` fallback after it
never runs, and its comment ("never required, so no suite repeats a value its package holds") is
wrong. With `kustomize.deploy.suite.version` removed from `realm/blong-sport/index.ts` and the
kustomize package temporarily set to 9.9.9, the generated tree carried 9.9.9: the realm's version,
not the suite's. A suite therefore keeps naming its version in its own config, and making that
automatic needs the suite's manifest to reach the plan — the registry reporting its `pkg`, or the
runbook passing `--kustomize.deploy.suite.version` from the package it was told to deploy — rather
than another fallback. The `pkg` field in the definition is the opposite case: the loader fills
`mod.pkg` from the manifest for a server suite, so declaring it repeats two values the package
already holds.

Resolved by D-646: the plan takes the suite version from the loaded package's manifest, so the
generator's fallback — which asks the kustomize realm's own package — is no longer reached for a
loaded suite.

### F-619 — A cleanup-only sweep asked a namespace the deployment never used

> _2026-10-27 · realm/blong-kustomize · resolved · sha256:576e460660d7_

The operator logged "Kubernetes Access Forbidden" twice per reconcile for blong-sport, and the pass
never failed: the sweep that retires credentials a switched-off service left behind was added for
every deployment from the default services namespace (blong-services), and a suite that brings no
backing service names nothing there and is granted no RBAC there. The API server answers forbidden
rather than not found for a namespace the caller may not read, so a namespace that does not even
exist for this deployment looks exactly like a real one holding a Secret it may not see. Two
lessons: a cleanup-only scope still costs a listing per pass and the adapter logs a thrown error at
error level with a stack, so a question not worth asking dominates the log; and the default for a
shared namespace is not evidence that the deployment uses it — the tree and the declaration are, so
the scope is now added only when the tree names that namespace or the declaration mentions a service
at all.

listingScopes takes servicesInUse and the reconcile call site answers it from the tree (an object
placed in that namespace) or the declaration (spec.services, which still names a switched-off one);
a deployment that mentions neither no longer lists there. Verified with kubectl auth can-i: no
rights in blong-services, yes in blong-sport. Test added
(aNamespaceTheDeploymentNeverUsedIsNotSwept); the fix reaches the cluster with the next operator
image.

### F-621 — The realm's own release moved every tree its tests pin

> _2026-10-28 · realm/blong-kustomize · resolved · sha256:593bbfce17d6_

A release-please bump of `realm/blong-kustomize` from 0.1.0 to 0.2.0 turned its own test group red —
`versionLabels`, `realmDeclarations` and `operatorInstall`, 122 passing and 3 failing out of 125,
the same set CI run 644 failed on, reproduced locally by setting the package to 0.2.0. The cause was
not the release but what the tests pinned: a plan built by `lib.suitePlan` that named no suite
version fell through to the generator's own manifest, which is the kustomize realm's `package.json`
— so the version label, the cache directory names, the mount paths and the spec hash derived from
them were all a function of the version release-please owns. Two mechanisms were already in place
and neither covered it: the realm's `integration` config pins `kustomize.deploy.suite.version`,
which is why plans the _registry_ answers stayed at 0.1.0, and the fixtures pin everything else they
care about, so the missing default was the single gap. The fix is the fixture default (`suitePlan`
now names `pinnedSuite.version`) plus `theVersionLabelIsTheSuitesOwn` asserting the fallback as a
relation instead of pinning the number. The same fault was found one package away in
`planIsDeterministic`, whose plan snapshot carried `suite/blong-suite`'s own 0.1.0 and would have
moved on that package's next release. The lesson is that any version the release pipeline can change
must not be a literal in a pin — assert the relation, or take it from the fixture — and that a
package's own release pull request is a CI input like any other change, so a group that pins its
package's version fails on the one pull request nobody edited by hand.

Fixed at the source: the fixtures pin the suite version and the version-label step asserts the
fallback as a relation; blong-kustomize now passes at 0.1.0, 0.2.0 and 0.3.7 with one set of
snapshots.

### F-683 — The operator OOM was only visible in cgroup counters

> _2026-11-03 · realm/blong-kustomize · resolved · sha256:5fc5c69b034e_

The OOM took a full investigation because the pod was the only evidence: no metrics-server in the
cluster, and the crash came about sixty seconds after start, so every fresh pod lost its history.
What found it was running the same entry locally against the dev cluster while sampling /proc RSS,
then raising the live Deployment to 1Gi and sampling /sys/fs/cgroup/memory.current and memory.peak
from inside the container: a 250-277MB baseline plus generation children of about 160MB each, three
at once. The plain 404 the release job reported is the far end of the chain: Traefik skips an
ingress whose Service has no endpoints, so a crash-looping operator reads as a missing route rather
than an unhealthy pod. The local reproduction was itself misleading for a while, because without
/cache the pass died on EACCES before it generated anything and the process sat at a comfortable
250MB.

### F-684 — An expected refusal was logged like a real one

> _2026-11-03 · realm/blong-kustomize · resolved · sha256:80348c7f5d52_

Every reconcile logged two k8s.forbidden errors with full stack traces for the services-namespace
sweep, and the code below them caught and ignored them, so an expected refusal and a real rights
failure were the same lines in the log. The framework already answers this: AdapterBase.error logs a
failure at debug when $meta.expect names it, which is the mechanism tests use to declare a call that
is meant to fail. A cleanup-only listing now says so on the call, and what remains of the refusal is
the pass's own one-line tally at info, marked cleanup only.

Resolved: a cleanup-only listing declares k8s.forbidden and k8s.notFound on its , so the adapter
logs at debug and the pass keeps one info line marked cleanup only.

### F-685 — A release pass pruned the install tree's Ingress

> _2026-11-03 · realm/blong-kustomize · resolved · sha256:12b5f1839816_

The first live operator release deleted the operator's Ingress. The pass that answers a release
plans the install tree the process holds, and that tree names no Ingress at all: the host is the
installer's, read from the .blong_k8src rc file, which the deployed operator's own configuration
does not carry. So a live Ingress the tree did not mention was read as obsolete and pruned, and the
public host answered 404 with a healthy pod behind it: the same symptom as the OOM an hour earlier,
from the opposite cause. What a release pass may delete is now its own step attempts and nothing
else. The lesson is about the generic reconcile being pointed at an install tree: it prunes what the
tree does not name, and an install tree is not a complete statement of what the installer created.
Reproduced deliberately after the fact by reading the pass tally, which said ingress +0/-1.

Resolved: a release pass prunes only its own Job attempts (mayPrune), and the deleted Ingress was
restored by applying the install tree.

### F-739 — A suite-declared secret is listed but never written

> _2026-11-14 · realm/blong-kustomize · resolved · sha256:835b495fdb7f_

Declaring `secrets: {blobSecrets: {envs: ['blob.env']}}` under `kustomize.deploy` in
`realm/blong-sport/index.ts` produces a tree whose root `kustomization.yaml` lists
`secrets/kustomization.yaml` while no `secrets/` folder is written — and adding a `literals` entry
to the same block changes nothing, so the folder is listed from one view of the plan and written
from another. The same suite's `deployments/blong-sport.yaml` does carry both `BLOB_CBC_KEY` and
`BLOB_COOKIE_SECRET` from the companion's `k8sEnv`, so the realm's half works and only the generator
entry is lost. `planFromRegistry` over a synthetic view carries the entry correctly (the new case in
`testPlanFind`), which places the fault in the `k8s` run's path from config to plan rather than in
the plan itself. What would settle it: print `plan.secrets` and the tree keys in
`kustomizeTreeGenerate` for one run, or check whether `mergedConfig.kustomize.deploy` is the block
the port is handed in that intent.

Obsolete with T-686: the suite no longer declares a secret generator entry at all. The blob key is
generated by the operator into blong-secrets, which every pod mounts as an rc file (D-856), so there
is no secrets/ folder to write and nothing to list.

### F-752 — A committed tree generated with a local rc is not the tree CI regenerates

> _2026-11-16 · realm/blong-kustomize · resolved · sha256:2e79f818f629_

The k8s e2e went red on the drift check I had added the day before: `suite/blong-suite` and
`realm/blong-sport` "keep a tree its plan no longer produces". Both trees were regenerated on this
machine and committed, and regenerating them here changed nothing — so the check was comparing CI's
tree against mine, and the difference was a file CI does not have: `.blong_k8src`, gitignored, in
the folder each generation is started in. Mine supplied `kustomize.deploy.portal.web` (host and
`cert-manager.io/cluster-issuer`) and `services.mysql: false`; CI's checkout has none of it.

What it cost is not the change itself but the hunt: the failure named files and line counts, not the
values, and every local reproduction was clean. The steps that found it were, in order —
`gh run view --log` for the stat, then `gh pr view 268 --files` to see the release-please bumps,
then `git fetch origin refs/pull/268/merge` and generating on the merge commit (still clean), and
only the thought that `rc` reads the _working directory_ led to `ls -a` in the package folders. Four
wrong hypotheses before that: the release version, `CI=true`, a built `dist` differing from sources,
and key-order nondeterminism.

The lesson is a rule rather than a guard: **a committed artifact may read a host from the deploy's
rc and nothing else.** Everything that had leaked — the issuer annotation, `services.mysql: false`,
the services a cluster brings — belongs to the suite's declaration in source, and once it is there
the sample only has to name each host `PLACEHOLDER` and keep the annotations beside it. A base
generated with the rc is then byte-for-byte the one generated without it, which a test pins by
building two plans that differ only in who named the hosts. I first answered it with a
`k8sLocalRcCheck` that refused to write a base beside a `.blong_k8src`; it was removed, because the
rule makes the refusal unnecessary and a guard that blocks the honest local regeneration is a cost
with nothing behind it.

Left open, and it is the next one of these: a _tenant_ whose CR turns a backing service on gets a
base generated from the artifact's declaration, and the overlay patches images, volumes and labels
but not `envFrom` — so the wiring a service brings cannot change at deployment time.

Resolved by the rule rather than by the guard: the k8s rc carries hosts only, every other value the
generation read moved into the suite declaration in source, and the sample names each host
PLACEHOLDER while keeping the annotations beside it — so a base generated with the rc is
byte-identical to one generated without, which a test pins. k8sLocalRcCheck was removed; the drift
check stays as the net.

### F-753 — A one-name databases value became one schema per character

> _2026-11-16 · realm/blong-kustomize · resolved · sha256:986982bc5098_

Diagnosing the k8s e2e switch-off failure, I needed a run that _brings_ the backing service before
the run that switches it off, and the only channel the runbook has is a command line. I tried the
obvious flag — `--kustomize.deploy.services.mysql.databases=blong-integration` — and the generation
succeeded, the tree looked right, and the tree carried eleven databases: `b`, `l`, `o`, `n`, `g`,
`-`, `i`… because `applied()` spread the value into an array and a string spreads into its
characters.

What makes it a friction rather than a typo is that nothing complained. The init ConfigMap is
generated text, so it read as eleven `CREATE DATABASE` lines — plausible output for a plan that
named several schemas — and the failure would have arrived much later, in a migration that found no
database called `blong-integration`. Every other shape bug in this realm is refused where it is read
(`resolveNamedEntries`, F-404); this one was not.

The rule now: `databaseNames` takes a string as one name, a list of strings as the list, and refuses
anything else by naming the field and what it got instead. The command line then has a faithful form
for both cases — one flag per database, because repetition is the only list a command line has — and
the e2e's `serviceOnArguments` writes it that way.

The second half of the same lesson: the switch-off phase had been relying on the
_suite's declaration_ bringing MySQL. It never had to be that — the phase is about a pass leaving a
tenant's workload alone — so it now has a phase of its own that brings the service first
(`SERVICE_ON`), which also restored the only coverage of a generated service running end to end.

Fixed where it is read: databaseNames takes a string as one name, a list of strings as the list, and
refuses anything else by naming the field; the command line's faithful list is a repeated flag,
which the e2e's serviceOnArguments writes.

### F-801 — Every Service of a process published all its ports

> _2026-11-21 · realm/blong-kustomize · resolved · sha256:8fd899acd843_

Every Service of a process published the process's whole port list, so in a monolith the login
Service advertised Slack and Viber webhooks and the log receiver's UDP port, because all of them are
the same pod's ports. Reading them off the Deployment was the shortcut: a Service points at pods,
and the deployment is the only thing the generator had that knew its ports. The consequence is a
tree that names an address twice — a destination could be pointed at login:9999 and would work,
which is true of the cluster and false about the design, and the noise grows with every realm that
opens a port. The plan now gives each Service the ports its own realm contributed, an absent list
meaning the process's whole set (the Service named after the deployment, which is the address an
Ingress reaches a webhook through) and an empty list meaning the realm contributes none. Narrowing
is safe because a Service's selector was never narrowed: the pods still listen on every port, the
tree simply stops offering them under names they do not belong to.

Done: plan.ts gives a namespace Service portsOf(owner) and the generator prefers them over the
deployment's; chat and sport now publish each realm's own ports only, and the split profile's tree
is unchanged. Pinned by aRealmContributesItsOwnAddress, which asserts the realm Service carries its
UDP port and the companion's carries none.

### F-802 — A generated Service nothing dialled: the process address needs its condition

> _2026-11-21 · realm/blong-kustomize · resolved · sha256:146f72c66df6_

The second Service in a monolith tree was generated for every deployment that declared ports, and
nothing said what it was for. The rule exists for one case: an Ingress backend must be a Service,
and a webhook path falls back to the process name when no Service carries the namespace that port
claims — the chat Slack adapter answers `slack`, which no realm is. Every other port is published by
the Service named after its realm, so the process name was a second address, that nothing dialled
for the same pods; the tree had a `blong-sport` Service that nothing referenced. It also cost a
false lead: the file looked like an important object because it carried the deployment's own ports.
The lesson is that a generated object needs the condition that justifies it, written in the plan
beside it, and a test that fails when that condition is not met — the narrowed rule reads the port's
own namespace and the Ingress serviceName override, and runs after the realm Services so it can see
what is already published.

Resolved in plan.ts: the loop runs after the realm Services and emits the process Service only when
a port it carries has no Service of its own — a namespace no realm answers (the chat Slack adapter)
or an ingress naming the process in serviceName. aRealmContributesItsOwnAddress asserts the absence,
aWebhookIsReachableFromOutside the fallback; blong-sport lost the file, blong-chat kept it, the
suite tree is unchanged.

### F-852 — A namespace that has never held a tree needs its RBAC applied by hand, and a failed Job sticks

> _2026-11-25 · realm/blong-kustomize · resolved · sha256:0e47b12d4e31_

The first deployment of a new suite needed two repairs by hand, and neither was in the runbook. The
first pass answered `Kubernetes Access Forbidden` for every kind in the tenant namespace, because
the operator deliberately does not apply the tree's `rbac/` objects — it reports them as skipped
with "the install grants the rights; an operator that could rewrite them could widen them", and the
ServiceAccount with "the framework k8s adapter names no verb for a ServiceAccount; the install
applies it". Applying `system/kustomize/base/rbac/` by hand unblocked the listing.

The second: with the roles in place the pass created the fill and migration Jobs in the same pass
that created the `db` Service, and the migration pod started before DNS answered —
`getaddrinfo ENOTFOUND db` — and the Job exhausted its backoff while the Service it needed already
existed. The operator then treated the Failed Job as unchanged, because a Job is compared by name
and never updated, so the only repair was deleting it and restarting the operator: a pass is
triggered by a change of `metadata.generation`, and neither deleting a Job nor annotating the CR
moves it.

Two defects for the operator, then, and one for the runbook. The runbook now says to apply the RBAC
first; the jobs-versus-services ordering and the sticky Failed Job are what the todo beside this
entry has to settle. Both are cheap to fix in the pass — apply Services before Jobs, and replace a
Failed Job of the same name — and both are invisible in a re-converge, which is why they surfaced
only on a namespace that had never held a tree.

The runbook now says to apply the tree's rbac/ first; the two operator defects are T-830.

### F-855 — A folder rename left a path-prefix routing rule pointing at nothing

> _2026-11-26 · realm/blong-kustomize · resolved · sha256:ae37b7a8f0b5_

Moving the operator's grants from `rbac/` to `grants/` broke the tree silently. `isServicePlumbing`
in `generator.ts` decided which files belong to the overlay by testing `path.startsWith('rbac/')`,
so a renamed pair stayed in the base, and a split tree then carried two Roles both named
`blong-operator` with no namespace of their own — the composition refused them with
`may not add resource with an already registered id` and that suite's tree could not be built at
all. The prefix was a coupling to a folder name nothing declared: the folder is a reader's
convenience, and the routing rule is what made it load-bearing. A folder rename has to name every
special case that reads the folder, and a composed tree (`kubectl kustomize <dir>`) is the check
that finds the ones it missed — the tests that rendered single files stayed green throughout.

isServicePlumbing reads grants/ now, and the composed tree plus the split-layout tests cover the
routing

### F-907 — Two master keys on one machine, and unauthenticated sealing hides the wrong one

> _2026-12-03 · realm/blong-kustomize · resolved · sha256:b6f450ae0458_

Two keys live on this machine and nothing tells them apart. The shell exports `BLONG_MASTER_KEY`
with the dev key that opens `.blong_devrc`, while the tenant folder holds its own `.master_key` and
the cluster's `blong-master-key` Secret holds it too; `masterKey()` prefers the environment, so the
provisioning pass compared the dev key with the cluster's and refused with a message that names the
key rather than the file it came from. The worse half is that the rc file had already been sealed
with the dev key, and seal/decrypt is **unauthenticated**: `k secret open` with the wrong key exits
zero and prints binary rubbish, so the tenant rc "opened" under the cluster key and looked fine
while the deployment would have sent that rubbish to GitHub as its token. A length or a printability
check is what separates a real open from a wrong key, and that is what finally settled it — the
tenant key yields a 93-character token and the dev key yields 86 bytes of noise. Lesson: before
trusting a sealed value, seal a known probe with one key and open it with the other; and run
provisioning with `BLONG_MASTER_KEY` unset so the folder's own key is used.

Provisioning reads only the tenant system/provision/.master_key now (init mints it and never copies
an exported key), the cluster conflict names both fingerprints and the file, and sealed values are
authenticated — a wrong key throws instead of printing bytes. Verified by opening the blong-agent rc
with its own key, with the dev key (refused), and by a load through blong-config.

### F-918 — A regenerated declaration and a keyless migration Job stopped a deploy

> _2026-12-04 · realm/blong-kustomize · resolved · sha256:d0ec61882ea4_

The agent deployment failed after a release, and two separate faults were behind it. The tenant had
to add config entries to its rc (the ticket realm's token and webhook secret), so they regenerated
the provision folder and re-applied it — which is the documented three-command flow, and which
rewrote `blongdeployment.yaml` with a fresh draft. That draft carries `PLACEHOLDER` hosts,
`version: PLACEHOLDER` and `draft: true`, so applying it replaced a live deployment's real hosts,
and the operator then refused every pass with "the portal `web` shares host `PLACEHOLDER` with
`/ticket/github` … the host's annotations are the controller's" — a generation error, reported as a
converge timeout. `--force` was documented as keeping the rc file and the key; it never kept the
declaration, which holds the tenant's hosts and whatever the last release named, and that asymmetry
is what cost the deploy.

The second fault was underneath it: once the hosts were restored the pass reached the migration Job,
which failed with `ReferenceError: decrypt is not defined`. The Job runs the same suite entry and
mounts the same rc as the deployment, but the deployment container was the only one given
`BLONG_MASTER_KEY`; nothing noticed while the tenant's rc was plaintext, and sealing the new ticket
values made the Job the first thing to render a sealed value. A Job built by hand from the fixed
tree — same image, rc, args and volumes, plus the key — ran the step to completion, so nothing else
in the migration was wrong; the release that carries the fix is the only way to move the operator,
because patching the generator it extracts changed the plan hash without reaching the tree it
applied.

Four changes, all in `realm/blong-kustomize` and `core/blong-lib`: `init` keeps an existing
declaration unless `--force-declaration` asks for a fresh draft (`--force` is about the derived
manifests); the migration Job gets the master key, through a `masterKeyEnv()` the deployment uses
too; the render context always carries `encrypt`, `decrypt` and `open`, so a process with no key
throws a sentence naming `BLONG_MASTER_KEY` and its Secret instead of leaving the template engine to
report `decrypt is not defined`; and `provision rc` is the verb for a config-only change — it seals
the file and applies the folder's own `secretGenerator` output for the rc Secret, leaving the
declaration and the grants alone, and prints the pod deletion that makes a running process read the
file again. A value whose name is not one this tool knows (`ticket.github.auth`) needs the `# seal`
marker, which the help and the README now say.

Lesson: on a deployment whose live state lives in the cluster (hosts, version, artifact), a command
that re-applies a _draft_ is a release-shaped operation, not an edit — the file a tenant changes
should be the rc alone, and every other file the folder holds is either derived or the cluster's.

Deployed: blong-agent converged on 0.6.2 with the framework v1.60.2 image, the migration Job
carrying the key, and the rc resealed to ${open(…)} (7 values, same fingerprints, Secret matches the
file). provision rc published it and the restarted pod started every adapter — db, ticket github and
webhook, engine accounts — with no render error.

### F-982 — Operator install tree sync needs a live cluster and base-only layout wipes the tree

> _2026-12-17 · realm/blong-kustomize · resolved · sha256:6530906cd276_

npm run sync-install-tree failed with ECONNREFUSED to 0.0.0.0:6443 until the dev k3d cluster was
started, because operator-entry.ts resolves nodes through a selector. Trying layout=base against
outputDir=system/operator first also removed the whole output directory and wrote only base
kustomization/templates, deleting the committed deployment, CRD, RBAC and service from the working
tree; restored with git checkout and reran the real split script once the cluster was up.

Started the dev k3d cluster and reran npm run sync-install-tree; operator tree regenerated with
watch command.

### F-997 — A missing gateway method shows JOSE Header missing

> _2026-12-19 · realm/blong-kustomize · resolved · sha256:32d8b4329190_

Clicking a deployment name on the operator opened `component/kustomize.deployment.open`, whose
loadAction `kustomize.deployment.get` had no gateway validation. The gateway therefore had no route
that requires auth for the method, refused the portal's encrypted params as `gateway.mleUndecoded`,
and the page showed only `JOSE Header missing`, which names neither the missing method nor the
validation. Naming the method in `gateway/kustomize/kustomize.deployment.get.ts` and adding the
orchestrator handler resolved it; the open page still needs a live check because the missing call
only appears after login.

Added gateway/kustomize/kustomize.deployment.get.ts plus
orchestrator/deployment/kustomizeDeploymentGet.ts; verified live that clicking a deployment opens
its read-only details.

### F-1018 — Suite volume was read-only and root-owned when fs writes arrived

> _2026-12-21 · realm/blong-kustomize · resolved · sha256:b22b16fed405_

The suite artifact volume was mounted `readOnly: true` and the hostPath fill Job left the tree owned
by root, so `/rpc/fs/<pod>/write/suite/...` answered EACCES even after the watch command was
present. The generator now makes the mount writable exactly when `node.watch` is true, and the fill
script changes ownership of a root-filled tree to `node` (1000:1000) with tests for both.

Generator mounts suite volume writable only when node.watch is true; fill script changes hostPath
ownership to 1000:1000; tests pass.

### F-1019 — Operator rejected plain blob key in blong-secrets

> _2026-12-21 · realm/blong-kustomize · resolved · sha256:a15be16303a8_

The suite secret written by `kustomizeSecretsEnsure` carried a plain `blob` key, and an operator
that does not load the blob realm refused its whole config with `unknown key 'blob'`. The key is now
`blob?` and an existing plain `blob` block is migrated to it while keeping its values.

suiteSecretsConfig writes blob? and mergeSuiteSecrets migrates an existing plain blob block;
operator starts with secrets unchanged.

### F-1024 — Operator release hung 10m and installed a dead operator

> _2026-12-22 · realm/blong-kustomize · resolved · sha256:d9a144e7a714_

The release request waited ten minutes at the ingress and then got an SSL EOF because the operator's
serialised pass queue was saturated: the periodic timer kept enqueuing passes while the step wait
bought 300s from each pass for fill and migrate Jobs that had been running for hours. The pass
eventually ran and filled the filtered operator artifact with the fill-script ConfigMap written by
the old running operator, which predated framework linking, so the new operator failed with Cannot
find package `@feasibleone/blong`. The node watch supervisor kept the pod Ready and serving nothing.
The new entry also refused the legacy plain blob key in blong-secrets and the TOKEN key that rc
derives from BLONG_RELEASE_TOKEN under the blong_release_ prefix. The first self-contained artifact
then failed because the artifact excludes `dist` for non-main projects while the package exports
resolve to `dist/types.js`; the operator scenario now keeps that `dist` too.

Fixes: the operator scenario keeps `@feasibleone/blong` and `@feasibleone/blong-fn` with the built
`dist` so its artifact boots under any fill script; the step deadline is measured from the Job's own
start time; the interval timer does not enqueue while a pass is running; the operator Deployment
carries TCP probes; the token env var is BLONG_OPERATOR_TOKEN with the legacy name read as a
fallback; and operator-entry carries legacy blob and TOKEN keys so an upgrade pod starts and lets
its next tree and ensure pass migrate them.

## Retired

- F-405 — pruned 2026-10-13 — duplicate of F-404, same title and body
- F-865 — retired 2026-11-28 — id already held by the root friction file; re-filed under the next
  free one
