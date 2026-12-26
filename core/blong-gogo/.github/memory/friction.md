# Frictions — core/blong-gogo

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `core/blong-gogo`; anything cross-cutting belongs in the repository-root
memory.

## Open

### F-165 — tableOptions implied resource: true from any edges binding

> _2026-09-16 · core/blong-gogo · open · sha256:31f49b9262ef_

resource was computed as spec.resource === true || edges.length > 0, so declaring edges on a table
silently switched on the resource-backed name machinery: edit then treats Name as virtual (stripping
it from the UPDATE and renaming core_resource.resourceName instead). Party tables have real name
columns and needed edges, which would have broken party edits. Decoupled to spec.resource === true
and added resource: {nameColumn} for tables whose real display column is not Name. Only access.role
declared edges before, and it set resource: true explicitly, so nothing changed for it.

### F-166 — Loader crashed on any module without a default export (no realm would load)

> _2026-09-16 · core/blong-gogo · open · sha256:efd9b507d611_

Watch.load read module.default and passed it straight to \_validateAndSetHandlerName, so a plain
shared module inside a handler folder (realm/blong-access/adapter/db/account.ts, accessModel.ts,
oidc.ts) threw TypeError: Cannot read properties of undefined (reading name) at startup. No realm
could be loaded and no test in the repo could run - it predates this work and came from the
core-split commit. Fixed by skipping such modules (returning an identity transformer), which is the
documented behaviour. Note the same pattern logs an ERROR line per file, which is noisy for an
expected case.

### F-173 — Deleting an ACL-guarded record must release its rules first

> _2026-09-16 · core/blong-gogo · open · sha256:e128ac38c645_

access_acl keeps FKs to core_resource on principalId/actionId/targetId, but the generic remove
deleted only detail rows, graph edges, the entity row and the resource. Deleting a role that owned a
rule therefore threw AFTER the access_role row was gone, leaving a resource-only ghost; because
core.resource.ensure matches by name and then skips the entity insert, that role could never be
created again under the same name - the matrix spec silently stopped working. remove now deletes the
rules naming the record before touching anything (aclReleaseResource, guarded by acl mode !== none).

### F-194 — Suite children never recorded their realm url, so every named realm loaded twice

> _2026-09-19 · core/blong-gogo · open · sha256:698e9648dafb_

The framework's frameworkRealms dedupe compares a resolved specifier against loadedRealmUrls, which
the wrapper around a suite's children filled from the value those children return. A child answers
with the realm _factory_ (a function), not the module namespace and not the module, so url was never
a string and nothing was ever recorded: every realm a suite named was loaded a second time by the
framework's own list. The visible damage was not the double handlers but the ordering: the second
blong-server copy registered server.subject.validation AFTER the realm's explicit gateway overrides
(access.access.validation), so Registry.\_validations() replaced the override and eight blong-access
Playwright specs failed with 'must have required properties capabilityId/roleId/userId' - the ids
those overrides exist to make optional. Found by printing what the wrapper sees, after reasoning
about URL equality and pnpm symlinks led nowhere. Fix: record the url inside loadRealm, where the
module exists, into a Set carried on the shared api so every nested load writes into the tree's one
set. Lesson: when a dedupe silently does nothing, print the value the comparison is made of - and
check the _registration order_ consequence, because a duplicated realm does not fail loudly, it
reorders.

### F-195 — A shared module that imports node:async_hooks kills the browser bundle

> _2026-09-19 · core/blong-gogo · open · sha256:49008d5acefc_

The new callTrace.ts imported AsyncLocalStorage from node:async*hooks at module scope. Vite resolves
that to a browser-external stub that throws on the named export, and callTrace is reached from the
\_shared* realm machinery (semanticContext, BrowserLog), so every browser suite in blong-access died
at load with 'does not provide an export named AsyncLocalStorage' - the spec failed immediately
after I had verified the server side. The framework already documents the pattern for exactly this
(semanticContext.ts attaches the emitter vocabulary instead of importing it); the file to check
before adding a Node-only import to anything reachable from load.ts is whether the _browser_
platform reaches it. Fix: callTrace.ts holds a CallTraceStorage handed in by attachCallTraceStorage,
and callTraceNode.ts (imported from the Node-only Log/SemanticLog init) attaches the real
AsyncLocalStorage. Consequence to remember: in a page there is no scope, so callsEnabled() is false
and a browser records no calls at all - which is the right default there anyway.

### F-197 — A shared-graph module must not import semantic-log values

> _2026-09-19 · core/blong-gogo · open · sha256:061856d1a3e8_

The browser bundle broke a second time, now from the refactor. callTrace.ts - reached by
semanticContext, which the browser loads - imported callPhaseMessage from the capability subpath,
whose module graph reaches Node's async_hooks; Vite resolved it to a browser-external stub and every
browser suite died at load, exactly as when callTrace.ts had imported AsyncLocalStorage directly.
The rule is sharper than the earlier version: a module on the shared path may import semantic-log
types (erased at runtime) and may reach behaviour only through the vocabulary the server bootstrap
attaches; anything else it needs has to be handed to it, which is why CallEvent now carries the line
the channel built. Checked before running this time: the only remaining value imports of
semantic-log in blong-gogo are Gateway.ts (server-only, behind vite-ignore) and the two log
implementations.

### F-198 — Two invariant tests of the target package decided the shape of the move

> _2026-09-19 · core/blong-gogo · open · sha256:0ba39bf71b87_

Moving the logger's lifecycle into semantic-log took two rewrites of the same file: the first draft
_extended_ the new base and the framework never instantiated it (load.ts identifies components by
'prototype instanceof Internal'), and the second had the emitter-side base import the service, which
test/emitter-entry.test.ts forbids even as a type. Both were discoverable before writing: the
package has emitter-entry, offline and parity tests that state exactly which modules each half may
reach, and the consumer's loader states how it detects a component. Lesson: read a package's
invariant tests and the consumer's loader before moving code across a half boundary, and prefer
options over inheritance when the consumer's base class is not yours.

### F-214 — The test-group flow observed nothing

> _2026-09-21 · core/blong-gogo · open · sha256:7aeafd39ad65_

Watch.start minted a flow around the dispatch that builds a test group's steps, then ran the steps
after runInFlow had returned - so the scenario's calls were made in no flow at all and /flows listed
nothing for a test group while every step passed. The flow now wraps the dispatch and the chain
together. Cost: the symptom ('tests pass, no flow observed') is indistinguishable from a realm with
no test groups, and it took a probe in Watch/AdapterBase to find, because the flow identity is only
visible on the records.

### F-215 — A rule restored in one package and left broken in the other

> _2026-09-21 · core/blong-gogo · open · sha256:3ea91be92772_

The caller of an edge is the leg id's first half - restored in core/semantic-log so the ledger and
the diagram read it there - and that alone changed nothing that a reader could see: the framework
kept DECLARING legs the old way, with a port id as the caller half (`login.loginDispatch`, `srv.db`)
and a handler name as the method half (`accessPermissionList`). A leg id is read by its two halves,
so a rule about what they mean is only half a fix if the site that mints them is not changed with
it: the leg has to be `<caller namespace>.<wire method>`, which meant the port's `config.namespace`
rather than its id, and `methodParts(name)` rather than the name the handler was written under.
Symptom while only the library half was done: the diagram still drew every arrow from one
participant, and derived participants from handler names (`accessPermissionList`,
`meterLimitMeter`). Lesson: when a rule about an identifier moves, grep for the code that MINTS the
identifier, in every package, before believing the rule is in force.

### F-261 — The codec login helper yields nothing outside the codec namespace

> _2026-09-25 · core/blong-gogo · open · sha256:43fdcc5f4340_

The codec realm's `testLoginTokenCreate` helper is the framework's own way to open a scenario with a
login, and it does not work from a suite whose scenarios live outside the codec namespace: the step
it returns calls `loginTokenCreate`, which resolves in the port of the namespace the step runs in,
so the call goes nowhere and the step yields nothing.

Nothing reports that. The helper's own subtest passes in under a millisecond, because the handler
that returns the chain is trivially fine; the nested login step is what fails, and a caller that
awaits it waits forever instead of failing (see the hang entry in core/blong-chain). The suite that
hits this learns it only by tracing which requests the adapter actually sent.

The demo now writes its own login step, which is three lines and reported properly. Worth
considering: the helper should either dispatch the login where the caller's namespace can reach it,
or refuse when it cannot, rather than yielding a silent nothing.

### F-275 — A static chain import broke the page in the dev server only

> _2026-09-26 · core/blong-gogo · open · sha256:a8f843fe7960_

The gateway realm's Playwright run failed with a SyntaxError that named only Vite's stub — it said a
browser-external module `does not provide an export named 'EventEmitter'` — and seven of its tests
failed because the login screen never rendered. Watch.ts had begun importing chain.ts for a value,
and the loader reaches Watch.ts through a dynamic import it executes at startup, so that value
import pulled @feasibleone/blong-chain and its named `node:events` import into the graph a dev
server links before any code runs. The same edge is harmless in a bundle build, which stubs the
builtin and leaves TestExecutor without a base, so no CI job could see it, and the bundle guard
cannot either, because Watch.ts is not in the built graph. Lesson: when an error names a stub rather
than the importer, list the modules the dev server actually requests — a Playwright request listener
plus a grep of the served text is enough — and remember that a production bundle is far more
forgiving than the dev loader. The same class of failure is recorded as F-195 for node:async_hooks
in a shared module; what differs here is that only the dev server failed, and that the bundle guard
could not see the module at all.

### F-279 — A tap-only package had no CI report because its entry had to remember an intent

> _2026-09-26 · core/blong-gogo · open · sha256:071eddbb6d7c_

Only the entries that passed `ci` in CI wrote Allure results, because `watch.allure.enabled` is off
by default and the `ci` block is what turns it on. Every package whose only runner is tap and whose
entry named the intent (kukum, handler-test-poc) or did not (blong-eip, blong-cucumber,
blong-sim-api, blong-sim-tcp, config-hot-reload, test/framework) therefore landed in the CI
summary's Report column as `—`, and `collectPublishable` had no `publish/` directory to link because
there were no results to publish. Fix: `activeConfigs` adds the `ci` intent when `isCI()`, so the
captured-run block applies to every module whatever the entry asked for — which also activates the
db adapter's own `ci` block (keep-alive plus retry) in CI, where the packages that needed it most
were the ones not asking. Verified on `demo/blong-eip`, `blong-cucumber`, `blong-sim-api`,
`blong-sim-tcp`, `config-hot-reload` (each now writes `allure-results-tap` and publishes), and on
`realm/blong-commander` that two producers still merge into one report. What made this cost time:
the cell is `—` both for a package that produced no report and for one that produced none because
nothing asked for one, the CI's `.ci-report` directories are not published so the reason is
invisible from outside, and the site lists only packages that published — so the only way through
was to reason from `collectPublishable`, then reproduce each package locally under `CI=1`.

### F-347 — A custom handler needs a validation to be reachable, and a three-word name

> _2026-10-04 · core/blong-gogo · open · sha256:a0ee756481c6_

Calling a new party read through the browser backend answered 404 Not Found twice before it worked.
A method is reachable over RPC when its table is declared in the realm schema (the generic CRUD) or
when a gateway validation file declares it; a handler of its own without one is simply not routed.
Once declared, the name mattered: methodParts in core/blong-gogo/src/lib.ts splits the leading word
group only, so a four-word handler name glues its fourth word onto the predicate -
partyAclFixtureGet became party.acl.fixtureGet. Renaming the file to partyFixtureGet fixed it. Both
failures read like a missing handler rather than a naming or exposure rule, which is why the work
took two cycles.

### F-351 — A declared expect was stripped by the JSON-RPC body schema

> _2026-10-04 · core/blong-gogo · open · sha256:472e0d0580d2_

Making the party suite's expected refusals quiet took six runs and a temporary console.error in the
gateway, because the feature looked implemented and did nothing. The route's body schema listed
jsonrpc, id, method and params only, so validation removed expect before the route read
request.body.expect; the configuration flag was on, the client was sending the field, and the route
simply never saw it. The diagnostic that settled it printed the keys of request.body at the route,
which is the check to reach for first: when a body field seems ignored, look at the schema before
anywhere else. Instrumenting the gateway is faster than reading the transport chain, which was the
wrong place to look for two runs.

### F-352 — An untyped error cannot be declared expected

> _2026-10-04 · core/blong-gogo · open · sha256:5a72c099f00c_

The RBAC refusal was built as a plain Error with statusCode 403, so isExpectedError (which matches
on error.type) could never demote it and a test could not describe the refusal it was probing. Every
expected-error declaration therefore depends on the failing side being typed, and the message has to
stay stable while the type is added, since the browser and playwright tests match Authorization
denied in a string.

### F-356 — The ACL SQL builder threw for a table with no scope edges

> _2026-10-04 · core/blong-gogo · open · sha256:d02c10360abb_

Trying to declare a guard for a table with acl: {mode: 'explicit'} and no scopes of its own made
aclCheckSql throw 'ACL SQL placeholder mismatch: 14 placeholders, 16 bindings' before any verdict,
so the read failed as a 500 rather than being refused. The cause is the branch it falls into when
there is no scope set: the SQL inlines the record column a correlated list filter passes, and the
bindings still added options.recordId on top. Nothing covers that shape because every other guarded
table in the repository declares scopes or selfScope, so the branch is reached by tests only. Fixed
by binding the record id only when there is a placeholder to bind, and pinned in
core/blong-gogo/src/acl.test.ts, which is the file's only unit test: the integration suites cannot
tell a mismatched bind list from a refusal.

### F-358 — resource: true names cannot be filtered, only matched

> _2026-10-04 · core/blong-gogo · open · sha256:214fefc8a556_

The unguarded case needed a table whose records could be identified by name, and two candidates
failed in ways worth remembering. core.resource has no model, so declaring it in meta/db/db.ts
creates the table but not the API and every call answers 404 Not Found. access.capability and
access.acl have models, but their names live in core_resource.resourceName and are attached after
the query: the access realm's own Browse page searches description for exactly that reason, so
filterBy on capabilityName or targetName returns nothing. The way through is to read the rows and
match the joined display name in code, which is what the matrix target's nameColumn does. The model,
not the schema declaration, is what exposes the CRUD over RPC.

### F-360 — bin/blong.ts passes a relative run target unresolved

> _2026-10-05 · core/blong-gogo · open · sha256:3d949e0dbd26_

core/blong-gogo/bin/blong.ts passes the run target through unresolved, so a relative target such as
./index.ts is imported relative to runServer.ts and fails with ERR_MODULE_NOT_FOUND for
core/blong-gogo/src/index.ts. The watch wrapper bin/blong-watch.ts resolves the target first, so the
same invocation works there. Use an absolute target for a one-shot run, or make bin/blong.ts resolve
like the wrapper.

### F-361 — a custom top-level layer folder is silently never loaded

> _2026-10-05 · core/blong-gogo · open · sha256:5839381505de_

discoverLayerFolders in core/blong-gogo/src/load.ts iterates only WELL_KNOWN_LAYERS, and a folder
the framework does not know is reachable only as a child realm (a folder with its own server.ts),
never as a layer. realm/blong-kustomize had a k8s/ folder with layer.server.ts plus a port and
handlers; nothing loaded and no error was reported, only the missing effect. Fix: put the layer in a
well-known folder and gate it with layer.server.ts, or make the folder a child realm with server.ts.

### F-366 — The k8s adapter had no batch API, so a generated Job could not be applied

> _2026-10-05 · core/blong-gogo · open · sha256:5d67a583cb81_

getApiForResource covered core, apps, networking and rbac only, so a Job or CronJob fell through to
the core API and would have been sent to a method that does not exist. The generator emits a seed
Job for the shared SuiteVolume backend, so the gap was one step from becoming a runtime failure.
Added batchV1Api plus the job and cronjob resource names. The same check is worth running before
assuming any generated kind can be applied.

### F-368 — assert.matchSnapshot throws though the type declares it

> _2026-10-05 · core/blong-gogo · open · sha256:40dfa7d8d7e7_

Writing the first golden test took three runs for two separate reasons. IAssert in
core/blong/types.ts declares both snapshot() and matchSnapshot(), but matchSnapshot throws Cannot
read private member from an object whose class did not declare it, because only snapshot() is bound
by the test executor; the working call is assert.snapshot(value, name), as the framework's own
core/blong-chain tests use. The second reason is that tap refuses to create a baseline implicitly:
the first run fails with Snapshot file not found unless TAP_SNAPSHOT=1 is set, which is correct
behaviour but worth knowing before assuming the test is wrong.

### F-369 — The k8s adapter missed every compound kind's method name

> _2026-10-05 · core/blong-gogo · open · sha256:e3b12cd0b0dd_

getMethodName built the client method by capitalising the first letter of the resource type, which
yields createTokenreview and createNamespacedDaemonset where the generated client has
createTokenReview and createNamespacedDaemonSet. The lookup is a typeof function check inside
callApi, so a miss throws Invalid Kubernetes Operation without naming either the method or the kind,
and nothing in the message points at the resource. Found because a live TokenReview failed while the
same call to a one-word resource worked. The blast radius was larger than the new code:
persistentvolumeclaim, daemonset, statefulset, replicaset, networkpolicy, rolebinding, clusterrole
and clusterrolebinding were all unreachable, which means the operator apply path added in Phase 10b
could never have created a DaemonSet or a PVC — the two kinds the nodeLocal and shared volume
backends respectively need. Fixed with a METHOD_RESOURCE map; the lesson is that a name-derivation
helper whose only failure mode is a generic runtime error has to be exercised once per kind.

### F-372 — Error parameters need the params wrapper, and the adapter does not use it

> _2026-10-05 · core/blong-gogo · open · sha256:c2ee4d9cacf4_

A parameterized error renders its placeholders as question marks unless the values arrive as params,
so `errors['x']({reason: 'y'})` prints 'could not be verified: ?reason?' while
`errors['x']({params: {reason: 'y'}})` prints the reason. The realm's login learned this the hard
way, and the k8s adapter still calls its own errors the flat way, which is why messages like Missing
key value for a key have always read as placeholders. The adapter's API-error path now uses the
wrapper, and the rest of its calls are recorded as a follow-up.

### F-375 — A relative target is accepted and then crashes the framework import

> _2026-10-05 · core/blong-gogo · open · sha256:3f4f3825b1ba_

bin/blong.ts decides whether the first positional is a target with existsSync(resolve(maybeTarget))
and then hands the unresolved string to autoRun, so runTarget calls import(target) with whatever was
written. A relative target passes that check yet resolves against runServer.ts rather than the
working directory, and the process dies on ERR_MODULE_NOT_FOUND with a path inside the framework,
which reads as a packaging fault rather than an argument one: the container that passed
./suite/suite/blong-suite/index.ts from a working directory that contained it looked correct and
could not start. Deployers must therefore write the entry as an absolute path. The framework should
resolve the target before importing it, which is a one-line change in the same place the check
already resolves it to test for existence.

### F-378 — A deployed monolith needs two settings before it can start

> _2026-10-05 · core/blong-gogo · open · sha256:75b681fcbae1_

A suite deployed into a cluster dies twice before it serves anything, and both symptoms name nothing
about the cause. First the framework resolves a service id as a local port, so the pod asks for the
hostname rpc-subject and dies on ENOTFOUND: the fix is resolution.impl kubernetes, which maps each
internal rpc name to the Service the generated tree creates. Then the process dispatches a startup
call to a namespace it serves itself over the network and is refused, because the resolver names a
Service with no ready endpoint yet and the server is not listening: the fix is remote.canSkipSocket
true, which is what the browser platform and the integration intent already set. Both are suite
config, and the second is only correct for a monolith profile, so a suite that deploys itself has to
know its own deployment shape.

### F-379 — A dockerignore is not a gitignore, and the bare fix for it was not one either

> _2026-10-05 · core/blong-gogo · open · sha256:65c58b2b70db_

The image build copies the repository's folders, so the context is whatever `.dockerignore` lets
through, and the file was written the gitignore way: bare names like `.vscode-test`, `node_modules`,
`.tap` and `coverage`. Podman does not read them that way. A pattern without a slash is matched
against the context root only — verified by building a scratch context whose `.dockerignore` held
the bare name `.vscode-test` and watching the nested `ext/rest-fs/.vscode-test` arrive in the image
anyway. So the first fix for this did nothing: `ext/rest-fs/.vscode-test` (fifteen downloaded VS
Code builds, about 15 GB), every package's `node_modules` (9.1 GB), `.tap` (2.0 GB) and `coverage`
(2.2 GB) all reached the builder, and each build left a 22 to 27 GB intermediate image behind as a
dangling one — three of them were sitting in the store, about 110 GB. Measured with a walker that
applies buildah's semantics: the context went from 19.6 GiB to 0.3 GiB once the entries carried a
`**/` prefix, with no other change. Lesson: a bare pattern in `.dockerignore` means the root entry;
write `**/name`, and prove an ignore file with a scratch context rather than by reading it.

### F-380 — A generic error wrapper hid the API message twice

> _2026-10-05 · core/blong-gogo · open · sha256:e0bff705da01_

The cluster adapter answered k8s.generic Kubernetes Error with no detail for a custom-resource read,
and the cause took a debug run and a probe to rule out. The same shape cost the earlier deployment
exercise its diagnosis: a refusal is only useful when it carries what the API said, and the adapter
has one path where it does and this one where it wraps everything the same way. What the wrapper
hides is which call failed and why, so the first thing to fix is the error, not the call it was
about.

### F-382 — The patch content type belongs to the generated client, not the caller

> _2026-10-05 · core/blong-gogo · open · sha256:cdf0f3670759_

A status write against a CRD came back as HTTP 400 'error decoding patch: cannot unmarshal object
into Go value of type []handlers.jsonPatchOp', because the generated client picks the first media
type it supports from its own list — json-patch, merge-patch, apply-patch — and that list starts at
json-patch. Neither an options.headers entry nor the older strategic-merge header changes it; the
parameter the old client honoured is ignored by this one, in silence. The body therefore has to be a
JSON patch for a custom resource, and the lesson is to read the generated method before guessing
which header wins.

### F-402 — The k8s adapter read the wrong field for an error status

> _2026-10-06 · core/blong-gogo · open · sha256:0900cf39935c_

k8s.ts mapped API failures with k8sError.response?.statusCode, but @kubernetes/client-node 1.4.0
rejects with an ApiException carrying {code, body, headers} and no response at all - verified with a
three-line probe against the live client. Every 404, 401, 403 and 409 therefore reached callers as
k8s.failed with status none, and the four typed errors the map declares were dead code. The visible
cost was an apply that treated any read failure as absence: the second reconcile pass over an
existing object created it again, answered 409 already exists, and reported an object that was there
all along as a failed step with a message naming the create rather than the read (F-404). Lesson:
when error handling branches on a library's error shape, print the shape once instead of trusting
the version's documentation.

### F-409 — node-gyp downloads headers the image already has, and stalls

> _2026-10-07 · core/blong-gogo · open · sha256:01eb0a02f6a2_

The image build hung for twelve minutes with no progress at all: 2.4 GB written into the pnpm store,
the node-rdkafka install running node-gyp rebuild, node-gyp blocked on a socket with no children and
write counters frozen. node-rdkafka vendors its librdkafka, so the only thing left to fetch was the
Node headers, which node-gyp downloads from nodejs.org unless it is told otherwise. The image has
them: the node base image ships 64 headers at /usr/local/include/node, and node-gyp reads
npm_config_nodedir. Two things made this expensive to diagnose: a stalled download looks exactly
like a slow one from the outside, and the build had been started in a terminal that was recycled, so
its own log was gone and the only evidence was the process table and the io counters. Fixed with ENV
npm_config_nodedir=/usr/local before the install step. The interrupted first build still produced a
tagged image, because pnpm carries on when a package install script dies - so the tag is not
evidence that the native addon was built, and the image has to be checked for it rather than
trusted.

### F-412 — A manifest-only image layer misses file: dependencies and rush.json comments

> _2026-10-07 · core/blong-gogo · open · sha256:c77bc34b5c30_

So the generator that writes the block (core/blong-gogo/docker/manifests.mjs, --write and --check)
also walks each package.json's file: specs and emits a copy for each target directory. The lesson
generalises: the set of files an install reads is not the set a lockfile names, and a fast failure
is worth more than a slow one — the two failures here cost under a minute each because they happened
before the native build.

### F-421 — A folder a realm names as a child is skipped by layer discovery

> _2026-10-07 · core/blong-gogo · open · sha256:0c90a6e5a28b_

The well-known layer table activates a folder only when discovery reaches it, and discovery skips
every folder the realm already lists in children. A realm that named orchestrator and gateway as
children therefore had to repeat them under each intent in its own config, because the table's k8s
column could never apply; removing the per-intent lists alone took the realm out of the generated
suite tree, since the plan attributes a namespace through the ports a realm contributes. The fix is
to name no children for folders the table knows, and the check is a fresh generation diffed against
the deployed tree.

### F-426 — A destructuring read hid the second consumer of config.public

> _2026-10-08 · core/blong-gogo · open · sha256:ae67e7ef05cc_

Concluding that `config.public` had one reader cost a wrong plan item and a correction after the
fact. The grep was for `\.public` over three directories, and it cannot see a destructuring read:
`realm/blong-login/orchestrator/login/token.ts` takes the pair as
`const {public: keys} = gateway?.config?.()`, a second and load-bearing consumer that would have
broken if the copy had been deleted outright. The path list was the second error — the accessor's
declared shape is a type in `core/blong/types.ts`, outside the three paths. Lesson: when the claim
is "nothing else reads this", search the property name on its own, whole tree, excluding only build
output, and include the packages that consume the accessor rather than only the one that defines it.
Here the shape had to survive even though the storage could go, which is the difference the missed
reader would have hidden.

### F-490 — A test layer travels in every browser bundle

> _2026-10-11 · core/blong-gogo · open · sha256:16532311e043_

core/blong-gogo/src/codec/browser.ts globs ./test/**/\*.ts beside ./adapter/**/\*.ts, and
import.meta.glob is expanded when the bundle is built, so the codec's test handlers are in every app
bundle this repository produces: the operator's page ships testCodecMle and testLoginTokenCreate
chunks that no user can reach, and nothing in the build says so. The layer is inert —
config.integration.test is what activates it and a released process does not activate integration —
so this is code shipped rather than a door left open, and it is the same shape as the fixture leak
the realm's own browser.ts documents. What fixed that one is a build-time stub plugin
(defineBlongViteConfig drops meta/fixture in an app build), so the codec's test glob wants the same
treatment or an intent-driven spelling.

### F-495 — A test handler reaches another namespace through a no-op

> _2026-10-11 · core/blong-gogo · open · sha256:e4eecc1a3105_

A tap group that calls handler: {name} resolves the name through the registry, which turns
identityCheckInternal into identity.check.internal and asks for ports.identity.request. A name that
belongs to another namespace than the one a test dispatch serves lands on a no-op that answers
undefined, so an assertion about a refusal reads as 'the refusal did not happen' and the real cause
is nowhere in the output (a green step became a red one only because the assertion was negative).
Call the handler file's own factory with the runtime it asks for when the contract under test is the
handler's, or assert on something the no-op cannot fake. The same resolution is what makes a live
session call to a namespace a process does not serve fail loudly instead of silently, because there
it reaches the port.

### F-498 — A dispatch port attaches its groups by realm.name

> _2026-10-11 · core/blong-gogo · open · sha256:8225a75c11ef_

The imports pattern of a dispatch port is tested against the name the realm knows the group by,
which is realm followed by namespace: the login port next door matches with a trailing pattern for
exactly that reason. A pattern anchored at the front, written for the method spelling that looks
natural from the outside, matches nothing and says nothing: the port starts, logs no warning,
answers every call with a null result, and the handler behind it is never reached. Each of those
nulls then surfaced three steps away as a TypeError in the session step or a Not Found from the
model, and the temptation is to debug the caller. When a port answers null for every spelling of a
name, suspect the attachment before the dispatch, and compare the pattern shape with a port in the
same realm that works.

### F-523 — Partial config schemas broke boot until the allow-list was composed

> _2026-10-14 · core/blong-gogo · open · sha256:3f854e4e8920_

Turning the declared `validation` schemas into a check cost several boot failures before settling:
codec's empty schema versus its own `k8s` key, adapter's `server: Boolean()` colliding with the
loader's `server` platform block, testClient requiring a `test` key its config never sets, a
`backend` port whose parent declares keys its own activation does not, and kustomize's `deploy`
port, whose name is only a legitimate realm-level key after the port has loaded. The lesson is that
the schemas describe the config only partially, so an enforcement pass has to be composed from the
module's structure (children, source keys, registered ports) and cannot rely on the schema alone.
Reading the config block after the children load - not before - is what makes the port names
available.

### F-524 — The config reload was never attached to the watcher

> _2026-10-14 · core/blong-gogo · open · sha256:5767a703d8ea_

The config-file reload path was dead, and no test or log line said so. load.ts called
api.watch.setConfigRuntime(configRuntime) near the top of the load, but the watch component is built
later by the same load's component loop, so api.watch was still undefined and the optional call was
a no-op; every change to a watched rc file was answered with "ConfigRuntime not attached; config
change ignored" and the reload pipeline the documentation describes never ran. It was found only by
verifying the reload validation end-to-end with --watch.enabled=true and a --config= file, because
the unit tests and the startup path both pass without the wiring. The lesson: a path described as
working needs one run of that path, and an optional call on a not-yet-built component fails
silently - the guard reads as correct because it is, right up to the moment the value it guards is
never there.

### F-527 — The config allow-list missed the keys the loader and the parent write

> _2026-10-14 · core/blong-gogo · open · sha256:16a9a828ccb7_

The config check shipped with an allow-list built only from what a module's own source declares —
its children, its ports, its own config blocks — and that was not the whole of what the loader puts
in a block. Three sources were missing, and CI found all three: a key the parent declared for its
child (`realm/blong-commander` and `realm/blong-access`, whose suites configure a child realm from
the root), a key the loader itself merged in while the children loaded (a handler group's own
`config.ts`, `test/framework/nscfg`), and the command line of a process that exists to run one
command (`demo/blong-cli`, whose `--value` and `--output` are the command's flags and not overrides
— 7 of its 14 tests). A fourth shape hid behind the first: the activation `{default: true}` a layer
folder without a `layer.*.ts` contributes, which failed `realm/blong-access` and
`realm/blong-gateway` at load with `unknown key 'default'`.

The realm-side reading — "a realm that reads a key must declare it" — looks reasonable and is wrong
here: `blong-login` declares the `login` keys its suite overrides, while `blong-browser` relies on
its suite declaring `ui.portal`, so no single source is the authority.

The lesson for a check built on an allow-list: enumerate every writer of the structure it is
guarding before tightening it, including the loader's own passes and the argv merge, and prove it
against the suites that exist rather than a fixture that shares the author's assumptions. A unit
test on the validator could not see any of this; only a boot of a real suite could, and the fastest
way to find which one broke is to disable the rule again and let the error name the key — the same
reproducer, run once per candidate suite.

### F-564 — The loader imports an inactive layer, and its devDependencies with it

> _2026-10-17 · core/blong-gogo · open · sha256:cd039c1965c1_

A release process imports the files of every layer folder in a realm, including the ones whose
activation does not match the running intent: the loader imports first and filters afterwards,
because a file is only known to be a handler once it has been executed. The consequence is not a
leak of behaviour but a leak of dependencies. A module in server/test that imports something the
deploy tree does not carry takes the process down at boot with ERR_MODULE_NOT_FOUND and no line
naming the file that pulled it in, which is what happened to the kustomize operator on @swc/core
(@@F-563). Two things follow: a test-layer file must not import a devDependency at module scope (a
dynamic import inside the case that needs it is enough), and a deploy scenario should be booted once
in CI for any realm that has a server/test folder, because no unit test in this repository can see
the difference.

### F-608 — A new primary key cannot be synced onto an existing table

> _2026-10-26 · core/blong-gogo · open · sha256:e396b05de328_

Adding a primary key to an existing table cannot be synced. core_translation gained translationId
(auto increment primary key) for the model pages, and the access realm's dev database still held the
older table whose key was the (resourceId, languageCode) pair, so the boot died with Multiple
primary key defined while issuing the ALTER. Nothing in the schema sync renames or drops a key, so
the only repair is to drop the table and let the sync recreate it — fine for a dev database holding
no rows, a migration on any database that does. Worth remembering when a schema change adds a key to
a table that already exists somewhere.

### F-645 — Slack dismisses a submitted modal only on an empty 200

> _2026-10-30 · core/blong-gogo · open · sha256:6207dee94052_

Slack's interactivity Request URL is answered by the same webhook receiver as the Events API, and
the port answered both with the configured `EVENT_RECEIVED`. For an event that is right; for an
interaction Slack's own client reads the body, and its modal docs are explicit that "your HTTP 200
response must be empty" for a submitted view to be dismissed — so a live multi-choice question
returned its answer to the caller while the person still had the modal on screen saying "We had some
trouble connecting. Try again?". The lesson is that a receiving port's single configured `response`
is only correct for one of the protocols a path carries: the webhook grew an `acknowledge` hook that
runs on the request before the realm and decides the answer per payload, Slack's version returning
`{response_action: 'clear'}` for `view_submission` and `{}` for any other interaction. A second
lesson from the cost: the answer was correct end to end and every assertion passed, so no test could
have reported it — what reported it was a person, which is the reason to read the platform's own
response contract before calling an ack done.

### F-657 — AI SDK 7 refuses a system turn inside messages

> _2026-10-31 · core/blong-gogo · open · sha256:242bd0beaf10_

The Vercel engine could not answer a real model at all: `agentVercel` mapped the transcript with the
system turn still inside `messages`, and AI SDK 7 refuses that ("System messages are not allowed in
the prompt or messages fields"), so every step failed before reaching the provider. The split is now
`vercelSplit`: system lines are joined into `system` (beside the engine's own instructions) and the
rest stay messages. Nothing caught it earlier because the sim kind never crosses the SDK and the
mapping test asserted `vercelMessages` in isolation. The lesson is that an adapter whose path is
never taken with a real client is untested however green its unit tests are.

### F-674 — Editing a file twice in a row by script left a duplicate declaration

> _2026-11-01 · core/blong-gogo · open · sha256:3b6e3d6a645a_

Two successive python replacements into the same new file silently applied only the second one, so
the file compiled with a duplicated export and the round trip was spent on a typecheck error instead
of the work. Rewrite the whole file with create_file when it is new, or use the exact-match editing
tool, whose failure is reported; a heredoc that asserts one anchor while other anchors may have
moved is only as safe as its first assert.

### F-678 — A browser child realm loads only with an entry config block

> _2026-11-02 · core/blong-gogo · open · sha256:951c3ff1ba61_

A browser child realm loads only when the entry's merged config carries a block under the child
name. The loader's child loop reads `mergedConfig[item.name]` and skips the child when that is
absent (`if (config)` in `core/blong-gogo/src/load.ts`), so naming `async function access()` in
`children` is not enough: the entry needs `access: {}` in its `default` block as well. The symptom
is misleading in every layer at once: the realm's chunk sits in the bundle and in the preload list
but is never fetched, a component handler answers `Handler 'component/<name>' not found` after a
round trip to the server, and a namespace method answers `remote.bindingFailed` because the port was
never registered. Two deployments shipped that way, each with a different story about the ingress,
before the config block was recognised as the cause.

### F-697 — An ISO date from a permissive validation reaches MySQL unconverted

> _2026-11-06 · core/blong-gogo · open · sha256:dcf3eac60cce_

A date written through a handler whose validation is a permissive additionalProperties object
reaches MySQL as the ISO string the datepicker sends, and MySQL answers Incorrect datetime value — a
message about a column, several layers away from the handler that caused it. The codec that would
have converted it only runs on the generated schema. The cost was two failing writes found by hand,
and the fix is at the database boundary, where every write converges.

### F-699 — A detail delete before the cascade breaks a two-level chain

> _2026-11-06 · core/blong-gogo · open · sha256:0ec02e894a70_

The generic remove deleted a master record's detail tables before running a cascade, and a two-level
chain cannot survive that: an edition is a detail of a competition, but it has participations of its
own, so deleting the editions first is refused by a foreign key — and the refusal is reported as
though the cascade had not run at all. The order is now cascade, then the detail delete (a no-op in
that path, and the non-cascade path is unchanged). The cost was a refused delete that looked like a
bug in the walk itself, and it only shows on a chain deeper than one level, which is why a
competition with a bare edition passed while a real one did not.

### F-715 — a realm change needs the image, the artifact and the digest

> _2026-11-11 · core/blong-gogo · open · sha256:c87f103e0d8e_

Deploying a change to the chat realm took three passes because two of the things that had to be true
were invisible: the framework image carries `core/blong-gogo`, so a change to the Slack blocks
survives an artifact republish and a pod restart and still does not run — the old image's copy wins
until `machine prepare --build-image=true` rebuilds and imports it. The mistake presents as a
gateway that answers `inlineForm is not a valid value`, which reads like a realm bug.

The second was permissions. `kubectl cp` published `chat.zip` with mode 600, because an earlier
command in the same shell session had set `umask 077` for a password file; nginx answered 403 to the
operator's fill Job, the Job failed, and the pod kept running the previous volume while the digest
in the `BlongDeployment` said otherwise. `wget` inside the artifact pod is the cheap check — a 403
there is the publish, not the operator.

The third is ordering: the digest patch has to be followed by a wait for the fill Jobs of that
digest to complete before the rollout restart, or the pod mounts the previous volume and the new
code is again not the code that runs. Grepping the fill Jobs by the first eight characters of the
digest is how the wait is written.

The lesson is that this deployment has three independent sources of code — image, artifact and the
volume named after the artifact's digest — and a change applies only when all three agree. Verifying
what is _running_ rather than what was published is the step that was skipped: `grep` inside the pod
for a string the new code introduces.

### F-718 — Eleven options is a control limit, not a long card

> _2026-11-11 · core/blong-gogo · open · sha256:fb1607ce5cb5_

A live ask with eleven options came back `invalid_blocks` and never posted, so the run of surfaces
stopped at eight. The assumption was wrong, not the code path: the limit that matters is ten options
per `radio_buttons` or `checkboxes`, not the ten child blocks of a container, so a card with three
children and eleven options is refused by `chat.postMessage` while the guard on child count never
fires. Slot and control limits have to be checked where the control is built.

### F-719 — A select option refuses the markdown a radio accepts

> _2026-11-11 · core/blong-gogo · open · sha256:6fa3673ca306_

The dropdown itself was accepted, but every option label was refused: a static_select option takes
plain_text and the builder sent mrkdwn, which the radios and checkboxes happily accept. That is the
second limit of the same shape — the control decides the shape of what goes into it — so the options
are built once, in plain_text and truncated to the 75 characters the platform allows, for all three
controls. Reading Slack's response_metadata messages is what found it: the typed error the adapter
raises only says invalid_blocks, and the reason is in the body.

### F-730 — bodyLimit is not enforced for a stream parser

> _2026-11-14 · core/blong-gogo · open · sha256:b09bdf5a51e2_

A route's `bodyLimit` does nothing once a catch-all stream parser is registered. Fastify enforces it
while parsing a body it holds; a stream is never held, so a route that declared 1 MiB accepted 2 MiB
and answered 200 in the first version of the raw-body test. The ceiling has to be enforced by
counting, which is `limitBytes` in `blong-gogo/src/rawBody.ts`. The plan's own task said "a route
without `bodyLimit` still refuses 2 MiB", so this was found by writing the assertion and watching it
pass when it should have failed — the shape of a test that encodes an assumption rather than a
behaviour.

### F-763 — A converted log site is silent wherever the log carries no vocabulary

> _2026-11-18 · core/blong-gogo · open · sha256:cf7e519acf79_

Converting a level call to a declared signal moves the line from "always written, at this level" to
"written only when the vocabulary is present". That is a real semantic difference and it bit
immediately: `Watch`'s "nothing to run" line became a signal, and the graceful-shutdown test — which
anchors its SIGTERM on that very line — then waited two minutes for a sentence that could no longer
appear, because the run used the semantic log implementation, which had no vocabulary attached.

So every log implementation the framework selects has to carry the vocabulary, not only the pino
one. `Log` and `SemanticLog` each build it for themselves: `Log` hands the host its pino logger,
`SemanticLog` hands a writer that asks its own base for the face of the record's level. A
component's `signal` is read through `Internal`'s getter, which answers from the `ILog` the class
already holds, so no component has to know which implementation it got.

The general rule: a site may only be converted to a signal where the vocabulary is guaranteed to
exist for every implementation a run may choose. Where that is not yet true, the line stays a level
call until the implementation that carries it is the only one left.

### F-764 — A converted log site lost the mtid and method the printer shows

> _2026-11-18 · core/blong-gogo · open · sha256:a58d573b5058_

Converting a framework log site to a declared signal dropped the `$meta` envelope —
`{$meta: {mtid: 'event', method: 'watch.config.reload'}}` — and that was not metadata. The pretty
printer lifts both members onto the header line (`pino-pretty.ts`, `withoutSlots` → `$metaSlots`),
so the visible shape is `<context> <mtid> <method> <message>`; eight converted sites lost two of
their four fields, nobody noticed, and every suite stayed green because nothing asserts the header.

The envelope is now **declared**: a log entry carries `mtid` and `method`, `createEmitter` copies
them onto the record, and `method` is interpolated with the same `{placeholders}` as the message —
which is what lets the watcher's `watch.reload.{event}` keep its dynamic event name.

The context column was a second, separate loss, and my first explanation of it was wrong: the
component name was not "in the record". The record carries the call _site_ (file and line) and
nothing about the component; the name only ever lived on the logger face the old call used.
Restoring it is not a matter of printing a field — it is a matter of
_writing through the right face_.

That is where the child-logger idea belongs, and it corrected the design. A proxy per component
would have built a registry per component — fragmenting exactly the coverage answer the plan wants
("which declared signals did this process reach, and from where"), since identifiers, policy,
counters and sites are properties of the process. So there is **one registry per vocabulary**, and a
_child view_ per writer: `signalView(registry, write)` is the same shape as `logger.child({name})`,
where the context belongs to the binding. `Log.signalFor(name, level)` and the semantic
implementation's equivalent return such a view, built from the face the framework already builds for
that component.

The line is back to what it was — `info Watch event watch.test.none no test groups configured …` —
and the counters and sites stay in one place. Two mistakes worth keeping: a review question caught
an output-visible loss that no test covered, and an "it is in the record" claim was made without
reading the record's shape.

### F-766 — A seam has no owner until both halves run in one process

> _2026-11-19 · core/blong-gogo · open · sha256:5e9975b1b1b0_

Verifying the reach of a declared signal — store, service, printed line — took most of a session
because four defects sat between the declaration and the reader, and each one hid the next: the
service dropped every framework record, so nothing downstream could be seen; the vocabulary never
reached a port, so nothing was declared as far as a handler was concerned; `lib.checkpoint` threw
outside a recording mode, so the first checkpoint of a tick failed; and a declared message printed
its `{name}` placeholders on the legacy `errors.errorXxx` path. Each was invisible to a unit test of
any single piece, and the framework's own 1230 assertions were green through all of it.

The lesson is about where a test of this kind has to sit. Every one of the four was a _seam_ — an
adapter between two components that are each right about their own half — and a seam has no owner
until something drives both halves in one process and then reads the far end back. That is why the
test asserts on the store directory and on the service's HTTP answer rather than on a mock, and why
it captures the printed line as text rather than rebuilding a reference and resolving that.

Two habits that made the investigation slow and are worth keeping: `setWriter` from lukaot captures
the printed line without replacing `process.stdout.write` (which would swallow tap's own output),
and a store is opened `readOnly` when inspecting it — a second writable open on a live directory
sweeps and can prune what the test is about to assert on, and it can block while the writer settles.

### F-771 — A capture read the live config and tripped the factory-phase guard

> _2026-11-20 · core/blong-gogo · open · sha256:cea91087186a_

Declaring the captures on and turning them off in `.blong_devrc` answered a config anti-pattern
error instead of capturing anything: the guard reported `'enabled'` read as a primitive off the
config proxy during handler factory initialization. Two facts made that fatal. The log copies its
configuration shallowly (`this.#config = {...config}`), so `#config.capture` stayed the runtime's
live proxy, and `#resolveCapture` read `policy.enabled` off it on every capture call. The loader
arms the factory-phase guard around every handler factory call, so any capture taken while a factory
was running — a port reporting during assembly, a schema factory exercising an adapter — read a
guarded leaf and threw.

The guard only complains when the key exists, which is why the error appeared with the disabling
block and not without it: with no `capture` entry there is no leaf to read. The policy is now copied
field by field when the log is built, like `level` and `format`, so no capture call touches the live
proxy and the answer cannot depend on when the first payload arrives. The test arms
`createConfigProxy`'s guard explicitly and asserts a capture taken inside it does not throw.

### F-784 — A realm adapter needs connect, namespace and imports

> _2026-11-21 · core/blong-gogo · open · sha256:5329a76b20e2_

An adapter that serves a handler group needs three declarations, and each one's absence fails
silently. `super.connect()` in `start()` is what creates the port's queue and settles `connected()`;
without it the platform's `start` waits on a promise that never resolves, while the log still shows
`adapter.start` and `adapter.ready` — the user pointed at this, and it is the same afternoon `F-651`
records. `namespace` must be the realm's own name (`viewer`): `_findMethod` walks the dotted method
down to the first registered port, and with no port claiming `viewer` every call leaves the process
— `POST /rpc/ports/viewer/request` answers 404 and the log says "remote method not found locally".
`imports` must match the group folder (`/\.log$/`), or the handlers are registered on no port and
the call that arrives finds no handler.

The cheap check is the suite, not the browser: `node index.test.ts` in the package fails in the same
second the gateway would. A fourth trap sat beside these: a tap step is invoked as a plain function,
so `this` is undefined and `this.log` throws — a test that needs a record writes it through
`getWriter()`, which is the sink `log.destination` installed, and thereby covers the batch, the
receiver and the buffer as well.

### F-829 — engine.account.check said only reachable:false when an account's token was missing

> _2026-11-24 · core/blong-gogo · open · sha256:c1a81c57c56c_

`runtimeTokenEnv` is the _name_ of a variable, an account carried a token value in it, and
`agentEngineKey` looked that value up in `process.env` rather than sending it: the runtime answered
`AUTHENTICATION_FAILED` and the adapter's catch threw the message away, so the check reported
`reachable: false` with no reason and the network, the runtime and the token all looked equally
guilty. The client now refuses to connect without a token on a non-loopback endpoint, naming the
field and never echoing what was written there, and the check returns `error` beside
`reachable: false`; a test covers both wordings. The probe that settled it was three lines of SDK
client — `forTcp(host, port, {connectionToken})`, `start()`, `ping()` — which proved both tokens
good and no-token rejected.

### F-830 — A consumer without a group id never becomes ready, and says nothing

> _2026-11-24 · core/blong-gogo · open · sha256:a79ddfcef9b2_

A `node-rdkafka` consumer config without `group.id` does not fail: `connect()` is accepted and the
`ready` event never comes, so the first thing that waits for it (here `whenReady`, 20 s) is the only
sign anything is wrong, and the caller sees a timeout that names nothing. Every consumer this
adapter makes for an offset read, a metadata look or a watch therefore carries a generated
`blong-<kind>-<base36>-<seq>` id, which costs nothing because a consumer that assigns its partitions
and never subscribes sends no JoinGroup. The lesson: a client library that validates its config
asynchronously turns a missing field into a timeout; give every consumer an id at the one place that
builds it rather than at each call site.

### F-832 — A parent adapter factory has no api.dispatch, and nothing noticed until telemetry

> _2026-11-24 · core/blong-gogo · open · sha256:3c3153fc3bdb_

`adapter/server/engine.ts` reached the realm with `api.dispatch(...)` and every feed answered
`api.dispatch is not a function`. The context an `extends` chain hands a parent factory carries
`utError`, `remote`, `rpc`, `local`, `registry`, `schema` and `manifest` — not `dispatch` — and this
module is always extended by a realm's own instance, so the call was never available. It went
unnoticed because the first thing to use it was the telemetry feed; a native engine's tool calls go
through the same function, so a copilot session's `askHuman` would have failed the same way. The fix
is `api.remote.dispatch`, which both contexts carry. The lesson: a parent factory's context is
narrower than an instance's, and `IApi` types the union, so only a runtime check finds it.

### F-835 — A watch's consumer outlives its reader when the reader stops without closing the iterator

> _2026-11-24 · core/blong-gogo · open · sha256:8da17e7e02fe_

The Kafka watch closed its consumer in the generator's `finally`, which only runs when something
resumes the loop. A reader that stops calling `next()` - a test that aborts and moves on, an
in-process consumer that drops the iterable - leaves the generator parked at a `yield`, so the abort
set a flag nobody read and the consumer stayed connected: three watches left twelve established
broker connections and the process never exited, which raised the exit code to 143 only because a
timeout killed it. The fix is that the abort closes the consumer itself, once, guarded by a flag the
`finally` also uses; the deferred `setImmediate` close stays, so the 1.5 s librdkafka disconnect is
still paid off the reader's path. Lesson: a resource a generator owns must be released by the event
that means its reader is gone, not only by the generator's own completion.

### F-862 — An index on a union is not the type a caller means

> _2026-11-26 · core/blong-gogo · open · sha256:58ba011f98c2_

Making CliOptions a union of "suite" and "resolveSuite" turned a required property into an optional
one at the index: `CliOptions['suite']` reads `suite | undefined`, so the cast every binary already
had — `cliSuite as unknown as CliOptions['suite']` — produced a value that no longer satisfied the
member requiring a suite, and the type error appeared in the binaries rather than at the union. The
fix is a named type, `CliSuite`, that the union is written in terms of; a cast then has something
stable to aim at. The lesson is that an index on a union is the union of the indexes, not the type a
reader means, so a type that a caller will cast onto has to be exported under its own name. The
earlier `blong-dev lint --files` over those same binaries did not catch it, which is worth knowing
when a type change is believed to be source-compatible.

### F-866 — A compound kind missing from the table is a wrong method name

> _2026-11-28 · core/blong-gogo · open · sha256:c2b36ac3609e_

The operator's pass reported the suite's `service_account` as its one failed step and the CR went to
Failed, so the readiness wait stopped the run — while the pods themselves were coming up normally.
The operator's log named the cause three layers down:
`k8s.noMethod: The Kubernetes client has no method listNamespacedServiceaccount for this request`.
The adapter resolves a caller's spelling through a table of canonical resource types and then joins
the words into the client's method name; `service_account` had no entry, so it stayed glued, and
`kindOfResource` capitalised one word instead of two. Nothing warned: the table's fallback returns
the glued name, which looks like a resource type. It took the first pass that applies a suite's
identity to reach it — a compound kind the realm had never asked for before. The entries are in the
table now, the table and its resolver live at module scope so a test can hold the invariant (every
canonical spelling, and its glued form, resolves to itself), and the client spelling is pinned
beside it.

### F-870 — A CI timeout was a Kafka watch consumer outliving the platform

> _2026-11-28 · core/blong-gogo · open · sha256:59f4943621d9_

The `realm/blong-agent` tap file failed on CI with `not ok 2 - timeout!` after every group had
passed and the platform had stopped: the process stayed alive for the whole 240 s budget. Locally it
took many attempts to see it, at roughly one run in three — and two theories before the right one
(topic provisioning, then the producer map) were wrong, each costing a change and a re-measure. What
identified it was bisecting the watch list: dropping `test.agent.feed` gave twelve clean runs, and
dropping only its `watchTail` step did the same, so the trigger was a watch consumer.
`_getActiveHandles`, `_getActiveRequests` and a Node diagnostic report all showed nothing holding
the loop, while `/proc/<pid>/task/*/comm` showed one `rdk:main` beside `rdk:broker1` — a librdkafka
client alive inside the addon, invisible to the loop's JavaScript accounting. The cause was
ownership: a watch's consumer was closed only by its reader, and a reader that stops without an
abort leaves the pump parked at an `await` that nothing resumes, so the `finally` that would close
it never runs (measured: `.return()` on an async generator parked at an `await` never runs its
`finally`). The adapter now closes every watch it opened in `stop()`, through a closer each watch
registers as it starts, and the watch drops its assignment before the deferred disconnect. Closing
synchronously instead of deferred is not the answer: a disconnect issued while the consumer is still
polling crashes librdkafka, which a ten-run trial showed as a crash on every attempt. A residual
stall remains at about one run in twenty, and there every tracked client is closed before `stop()`
returns — the surviving thread is librdkafka's own teardown, which no JavaScript change can force;
naming it needs the client's `debug`/`log_level` output or a thread dump from CI.

### F-873 — A missing topic was reported for a failed create

> _2026-11-28 · core/blong-gogo · open · sha256:e7dd901b7e4d_

The blong-agent migration Job failed with
`Kafka topic blong.agent.telemetry is required and is not present`, and the sentence is wrong twice
over: the declaration was not merely absent, it had been asked to be created by the `upgrade`
intent, and the create itself had thrown. The catch in `topicProvision` kept only the signal and
dropped the error, so the start reported a missing topic where the truth was a provisioning failure
— and it sent the reading in the wrong direction for a while. The error now travels with the outcome
and the refusal names it. The same run also showed the operator's own RBAC was stale per namespace
(no `serviceaccounts`, no `roles`/`rolebindings`, then missing `escalate` on roles and `bind` on
roles), which made every reconcile fail with a `k8s.forbidden` that carried no API message; the
deployment only looked Ready because old replicas were still serving.

### F-899 — The step simulator kept one cursor per account, so two sessions raced

> _2026-12-03 · core/blong-gogo · open · sha256:c6cfd275236e_

The step-mode simulator kept one cursor per account (the workspace half of the key was empty when a
session names no workspace), so two sessions of the same account used by tests that the chain runner
executes concurrently interleaved their turns. One test saw 1 step where its script holds 3, and the
run before it looked green only because nothing else consumed the cursor in that order. The lesson
is that a fixture with global state is a race waiting for a second consumer: the fix keys the cursor
by the session the turn belongs to, an optional sessionKey on IAgentStepRequest, which
agentSessionRun now sets from the session id and engineSessionClose resets with. A kind that keys on
a workspace, like the native sim whose reported id is built from the key, keeps its shape. Symptom
to recognise: an assertion on a scripted step count failing by one or two while every step's own
assertion passed.

### F-900 — A workspace listing of a missing ticket directory failed the scan

> _2026-12-03 · core/blong-gogo · open · sha256:0501b500e42c_

A recovery scan over the tickets a mirror holds asked the workspace adapter to list a ticket
directory this host had never created, and the raw ENOENT from readdir failed the whole pass with a
stack that names the adapter rather than the ticket. A listing of a directory that is not there is
an empty listing, not an error: only ENOENT is swallowed, so a permission or IO failure still
surfaces. Symptom to recognise: an ENOENT scandir naming a ticket id you did not seed in this run,
raised from a handler that reads the workspace rather than writes it.

### F-968 — Reproducing the DeepSeek reasoning 400 cost a proxy, a local runtime and a flaky provider

> _2026-12-13 · core/blong-gogo · open · sha256:ebaf17ad6ba3_

The error could not be reproduced from the agent's own dependencies because the runtime hosts deny
LAN egress — `copilot-runtime.sh` denies `192.168.8.0/24` — so a logging proxy on the developer host
was unreachable from nuc and minisforum. Running the SDK's own pinned runtime 1.0.124 inside the
agent pod solved both the sealed secrets and the reachability, and a proxy on the pod's network path
logged the exact chat-completions bodies.

What cost the most was the provider: a minimal tool-loop body without `reasoning_content` answered
400 in one run, while the runtime's own body of the same shape answered 200 in another, so a single
observation proves nothing. The deterministic reproduction is an injected 400 at the proxy; the
provider-facing rule was pinned by a matrix of message shapes (content `null`, empty and text, with
and without `reasoning_content`), and only that matrix should be trusted when revisiting this. A
post-tool hook cannot edit the outbound request, so "a hook after a tool call" was the wrong lever
and the rewind in `agentCopilot` is what does the work.

### F-996 — Deployed processes answered /metrics/history with no rings

> _2026-12-19 · core/blong-gogo · open · sha256:0964e65f12c8_

The metrics page was built and tested locally where the dev intent configures ring buffers, so
charts drew there; against the deployed operator the same handler returned histories with
`rings: []` because the release intent configured no `metrics.ring`. Reproducing on the live
operator and reading the release config block next to the dev block showed the omission; the release
defaults now carry the rings and the operator entry names them too.

### F-1003 — Caller round-tripped audit columns broke resource-backed edits

> _2026-12-20 · core/blong-gogo · open · sha256:546380404057_

The audit read joins core_resource audit columns into resource-backed rows, so an edit form posts
resourceCreatedAt/By and resourceUpdated/By back. The generic edit wrote them to the entity table
and MySQL rejected them as unknown columns. stripAuditFields now removes own-table and
resource-backed audit columns from write payloads before the stamp.

### F-1025 — npm token is rejected when publishing the node-rdkafka fork

> _2026-12-22 · core/blong-gogo · open · sha256:23ba73a6e3a8_

Publishing `@feasibleone/node-rdkafka` from the fork failed even though the package itself was
ready. `npm whoami` returned E401 Unauthorized and `npm publish` returned E404 on the PUT for the
new scoped package, while `npm publish --dry-run` passed. The `~/.npmrc` entry at registry.npmjs.org
has a token that npm rejects, so the registry authentication must be refreshed before the package
can be published.

### F-1032 — Child realm handler config slices stay stale after ConfigRuntime reload

> _2026-12-22 · core/blong-gogo · open · sha256:eeb455ad6dde_

A handler inside a child realm keeps the config values copied into its mergedConfig at load time:
Watch._reloadConfig updates the root ConfigRuntime snapshot and emits watch.config.reload, but the
handler's config slice is a plain child-realm merge rather than a root path proxy, so
configReloadMarkerGet still reads the initial marker. Testing reload through the watcher in
config-hot-reload therefore asserts the runtime snapshot and configChanged subscribers directly;
wiring child realm slices to the live root proxy is a separate fix.

### F-1033 — k8s watch built a broken plural URL and hit a TDZ before init

> _2026-12-22 · core/blong-gogo · open · sha256:aae6e157496e_

A real-cluster watch test failed twice before passing: the adapter built the watch URL from the
separator-free method name and /api/v1 for every kind (config_map instead of configmaps, apps kinds
under the wrong group), and the error callback closed over the const watch before its initializer
finished. Fixed both in k8s.ts by mapping API plural and group per canonical resource type and
declaring the watch handle before assignment.

### F-1034 — ut-bus is not installed so ResolutionDiscovery could not be unit tested

> _2026-12-22 · core/blong-gogo · open · sha256:3744be5e58ee_

ResolutionDiscovery.ts imports ut-bus/resolver.ts, which is not present in node_modules, so
importing the module in a tap test failed. The other low-cost unit targets (GatewayClient, timeout,
loadBrowser, JSON-RPC receive, OpenAPI load/ready) were tested instead.

### F-1039 — knex delete error path queried core_resource on a database without it

> _2026-12-23 · core/blong-gogo · open · sha256:96dd495e25c5_

CI failed mysql/test/test/testMysqlSchemaLifecycle.ts: assert.rejects got ER_NO_SUCH_TABLE for
core_resource instead of the foreign-key refusal, because existingResource ran for any binary key
and only the local shared DB carried core_resource from another package. existingResource now treats
ER_NO_SUCH_TABLE as no resource row; verified locally with the table renamed and focused knex tests
(839 pass).

### F-1042 — browser-check needs an explicit Chromium path and a running suite backend

> _2026-12-23 · core/blong-gogo · open · sha256:9feae2d8c647_

`node --run browser-check` only starts Vite and probes `/usr/bin/chromium-browser`, while the page
calls `/rpc/login/.well-known/mle` through the Vite proxy. Without `CHROMIUM_PATH` set to the
installed Playwright browser and the suite backend listening on 8080, the proxy returns 502 and the
MLE adapter throws. It also leaves Vite's child process behind after the summary. Run it with the
backend up and the browser path explicit, then clean up port 5173.

### F-1048 — release deploy of 1.74.0 dropped layers the plan never names

> _2026-12-23 · core/blong-gogo · open · sha256:23de4c768e41_

A Deploy run (51414134910) that shipped the blong-gogo-v1.74.0 batch left blong-agent 0.20.0 and
blong-sport 0.24.0 in CrashLoopBackOff while the BlongDeployment still reported phase Ready: the old
pods stay available under the rolling update and the CR only compares phase and observedVersion. The
regression is in the framework batch (commit 1fbcef39): discoverLayerFolders now loads a discovered
well-known layer folder only when a config block exists for it or its WELL_KNOWN_LAYERS activation
matches an active intent, where before 1.74.0 every discovered folder was pushed as a child and
loaded in every process. A release process runs with the release intent plus the
plan's --realm.layer selectors, which come from handler groups, so a vocabulary layer (lukaot, which
has no handler group) and any layer the plan never names (the gateway realm's
adapter/orchestrator/gateway, srv's db adapter) disappear: blong-agent fails with Error
errorAgentSessionNotFound not found at load because lukaot/error.ts never registers, and blong-sport
loses the gateway models and srv.db and dies on ENOTFOUND for the gateway service when
subject.validation falls back to a remote call. Both reproduce locally with the deployed pod's exact
argv through node core/blong-gogo/bin/blong.ts and the release intent, no cluster needed. The Deploy
job failure itself was the wait step: the operator ran a reconcile every ~1.5s for an hour and its
status route stopped answering, so curl hung from 19:15 to 19:25 and the step exited with the status
route could not be reached.

### F-1050 — A committed tree reproduced only on the machine that generated it

> _2026-12-24 · core/blong-gogo · open · sha256:f6b5c24b5922_

The Kustomize E2E drift check went red after the deploy fix: the suite's marine.yaml differed by one
insertion and two deletions, while the same generation in the checkout that produced the tree wrote
it clean. The cause was an empty directory, `demo/blong-marine/adapter`: git cannot store an empty
directory, so it existed only locally, and layer discovery counted any existing folder as a loaded
layer, so the selector loop that now reads the discovery ledger put `--marine.adapter` into the
committed deployment. The lesson is that a tree written from the ledger is only as reproducible as
the ledger itself, and a discovery rule that reads the filesystem (`existsSync` on a folder) can
hold on one machine and not in a checkout.

### F-1052 — Real TypeBox schemas expose Fastify serializer limits

> _2026-12-25 · core/blong-gogo · open · sha256:abf393b7e127_

Running the framework and kukum E2E tests after typing handlers and CRUD results surfaced three
Fastify JSON-schema failures that unit checks missed: Type.Undefined() from a return union is
rejected as invalid schema type, table-derived bigint branches from type.increment() are rejected
during response serialization, and a stream route's non-stream reply serializes the async iterable
handle so a strict frame schema with required fields fails with 'n is required'. The fixes normalize
undefined union branches to Type.Null, sanitize bigint branches to a string pattern in
jsonSafeSchema before exposing table fields, and keep stream frame result fields optional; the
lesson is to exercise route serialization after every schema shape change, not only Value.Check.

## Resolved

### F-094 — Knex `table.list` prefixed table names with the subject twice

> _2026-08-23 · core/blong-gogo · resolved · sha256:58266aaf8f36_

`access.{tableName}.find` with `tableName='access_user'` built `access_access_user`, and the list
also returned junk `$subject_*` tables and every visible schema's tables. The fix filters to the
connected database plus `{subject}_%` and the junk names, and strips the `{subject}_` prefix so
`{tableName}` is the object name.

### F-095 — tap's order-sensitive snapshots broke on an appended `id` field

> _2026-08-23 · core/blong-gogo · resolved · sha256:2fc9015524c8_

The mongodb adapter's `{...doc, id}` appended `id` at the END of the document, so a manually
inserted `id` right after `_id` failed tap's order-sensitive snapshot compare. Regenerate with
`TAP_SNAPSHOT=1` and then revert the unrelated snapshots, because the regeneration reformats ALL of
them.

### F-096 — A realm's async child loads only when its config block exists

> _2026-08-21 · core/blong-gogo · resolved · sha256:811a2eebb6f4_

A child declared as a function or async import
(`async function core() { return import('@feasibleone/blong-core/server.ts') }`) is NOT loaded
unless the realm config has a matching block for the child's name (`mergedConfig[itemName]`). The
symptom was `objectSchema` keys lacking the child (`['mysql']` only) and core tables never syncing.

Adding `core: {}` (or per-intent blocks) to the realm `config` fixed it. Cost ~28 minutes in the
blong-int-adapter mysql round and was root-caused by reading `core/blong-gogo/src/load.ts`.

### F-097 — Generic knex `add` returned an empty row for an explicit binary PK

> _2026-08-21 · core/blong-gogo · resolved · sha256:90822bd7f826_

The `add` case fell back to `inserted[0]`, whose auto-increment `insertId` is 0 for a
non-auto-increment PK, so a row added with an explicitly supplied `ulid`/`uuid` PK came back empty.
Prefer `insertCols[keyName]` (the explicit PK) before `inserted[0]`.

### F-098 — `prepareResultRow` mutates the row and masked a binary PK

> _2026-08-19 · core/blong-gogo · resolved · sha256:822c4d7e3d45_

In the generic knex exec `get` case, `masterKey = row?.[keyName]` was read AFTER
`prepareResultRow(row, binaryCols, table)`, which converts Buffer to base64 in place (documented
behaviour), so `Buffer.isBuffer(masterKey)` was false and the declared graph-edge attachment block
was silently skipped. Several debug runs did not spot it because the raw row (pre-mutation) IS a
Buffer and direct knex reproductions return Buffers — only the mutation ordering differed.

Capture `masterKey` from the raw `row` BEFORE calling the helper: never read the PK off a row after
passing it to a mutating 'prepare' helper, or have the helper return a copy. The technique that
worked was printing `JSON.stringify(row, (k, v) => Buffer.isBuffer(v) ? 'BUFFER:' + v.length : v)`
right after `query.first()` and again after `prepareResultRow`.

### F-100 — `blong --help` crashed instead of printing usage

> _2026-08-19 · core/blong-gogo · resolved · sha256:8d45497958b5_

The `blong` and `blong-watch` CLIs now short-circuit `--help`/`-h` and print usage with exit 0
before realm-create and `autoRun`, through the shared helper `core/blong-gogo/src/cliHelp.ts`, so
help works from any directory. The sibling `blong-dev` CLI also prints usage and exits 0 on
`--help`/`-h`/`help`; its usage list used to appear only through the unknown-command branch, which
exited 1.

### F-101 — The dev database had no documented name and was never created

> _2026-08-19 · core/blong-gogo · resolved · sha256:30f58be20a10_

The knex adapter auto-creates a missing database in `start()` when `knex.createDatabase: true` (the
default in the `dev` intent through the shared `srv.db` adapter; opt out with
`srv.db.dev.knex.createDatabase: false`). The dev naming pattern is documented in the blong-schema
skill and derived automatically by `blong-dev sql`, so nobody has to iterate to find the name.
`ensureDatabase` in `core/blong-gogo/src/adapter/schema/knex/database.ts` is covered by unit tests
with an injected connection.

### F-102 — The knex retry recursed because the wrapped `then` was called again

> _2026-08-21 · core/blong-gogo · resolved · sha256:65fdc2e78efb_

Verifying the intermittent `PROTOCOL_CONNECTION_LOST` behaviour in CI meant reading knex/tarn
internals: `QueryBuilder.clone()` builds a fresh builder from its `_*` fields and does NOT copy
own-property `then`/`insert`/`update` overrides (which makes it safe for retry re-execution), and
`then()` re-runs from builder state on each call. The first retry implementation recursively called
the wrapped `then` on the first attempt, because `builder.then` had just been overridden, and died
with 'Maximum call stack size exceeded'.

Capture `originalThen` before overriding and use it for attempt 0; use the clone's own prototype
`then` for retries.

### F-128 — MCP over Streamable HTTP took four attempts because every failure is a 500

> _2026-09-12 · core/blong-gogo · resolved · sha256:f4e8554171fe_

Sharing one stateless transport across requests made the second request fail, because the SDK
expects a per-request transport in stateless mode. Switching to per-request servers made
`tools/list` return `Method not found`, because the protocol requires `initialize` on the same
session and a fresh server has not been initialized. The working shape is the documented stateful
one: one `McpServer` plus one transport per `Mcp-Session-Id`.

Even then the tool list was empty, because `Mcp.init()` read `gateway.describe()` during load —
routes are published in `registry.start()`, so the read has to happen inside the fastify plugin
factory, which runs at `gateway.start()`.

`reply.hijack()` plus a transport that writes its own response hides every error as an empty 500:
wrap the call and log, and read the route table only after start.

### F-129 — Anchoring a caller's regex with `$` turned a pattern list into an exact match

> _2026-09-12 · core/blong-gogo · resolved · sha256:33598646afed_

`Mcp.routes()` appended `$` to each configured regex to 'anchor' it, so the default pattern
`^kukum\.` became `^kukum\.$` and matched nothing: the MCP endpoint answered `initialize` but
advertised zero tools. Do not normalize regexes the caller supplied.

### F-137 — An intent's config lost to a later `default` block

> _2026-09-12 · core/blong-gogo · resolved · sha256:c13a555db25a_

The `cli` intent's `gateway: false` and `rpcServer: false` had no effect: `blong cli` still logged
`Server listening at http://127.0.0.1:…` and `gateway listening at random port …`. Two
investigations went nowhere first — a grep found no `port: 0` anywhere, `ut-function.merge` handles
`false` correctly, and `ConfigRuntime.mergeConfigs` showed `loaded.gateway=undefined` (blong-config
contributes nothing, and `~/.blong_devrc` explains only the `watch.logLevel` that did apply).

The truth came from printing the `configs` array itself: the standalone-realm wrapper declares
`rpcServer: {port: 0}` and `gateway: {port: hasBrowser ? 8080 : 0}` in its `default` block, and that
block is pushed after the framework's intent blocks, so it wins. When an intent's config does not
take effect, check the order of the `loadedConfigs.push(...)` calls and not only the merge function:
`default` is not a low-precedence name, it is whichever `default` block is pushed last.

### F-138 — A green test suite proves nothing about types

> _2026-09-12 · core/blong-gogo · resolved · sha256:de9ee7dcac6b_

Adding the `cli` intent and the `exit` config key cost three extra debug cycles, all of them purely
about types: `tap` transpiles TypeScript without typechecking, so a suite could be fully green (261
passing) while `blong-dev lint` reported 3–4 `tsc` errors. The intent tables in
`core/blong-gogo/src/load.ts` are literals typed against `IBaseConfig` and `IActivationConfig`,
which had never been exercised with a new intent name or an unknown key — `IActivationConfig<T>`
enumerated only the five built-in names, and `IBaseConfig` is `additionalProperties: false`.

Run `blong-dev lint` in `core/blong-gogo` after touching anything in `load.ts` or `types.ts`; a
green `blong-dev test` proves nothing about compilation. A second trap lives in the same area:
`TOptional<T>` makes a key optional at the top level of a `TObject` shape but not inside a nested
`TObject` shape, where keys resolve as required — which is why `watch: {enabled: false}` failed to
type-check however the inner keys were annotated. Prefer a permissive `TObject` for config bags such
as `watch`.

### F-139 — A server-only `process.env` read in a shared module broke the browser

> _2026-09-12 · core/blong-gogo · resolved · sha256:a47a8a9441f2_

Adding `exit: Boolean(process.env.CI)` to `load.ts` made the whole Playwright leg fail: every
browser test timed out at 30 s and the suite took 410 s instead of 21 s. `load.ts` is shared by both
platforms — Vite serves the same file to the browser — and `process` does not exist there, so the
realm never finished loading: `ReferenceError: process is not defined at loadRealm`.

Before using `process`, `fs`, `os` or any Node builtin in `load.ts`, or in anything else the browser
bundle reaches, ask which platforms import it. Route it through an optional chain
(`globalThis.process?.env?.['X']`) and put it in a function rather than a module constant, so tests
that set `process.env.X` at runtime still work. Grep for existing uses first: `runServer.ts`,
`loadServer.ts`, `Gateway.ts` and `RestFs.ts` are server-only, which is why they were fine and this
was not.

### F-140 — A 'verified (do not re-derive)' note about `this` was an inference

> _2026-09-12 · core/blong-gogo · resolved · sha256:ecb5878dca84_

A plan carried a 'Verified mechanics (do not re-derive)' section asserting that `this` inside a
`library()` function is the port, so `this.platform` and `this.registry` would work 'with no
framework change'. It was derived from reading `layerProxy.ts:68-83` and seeing
`fn.apply(port, params)` — but that call sits behind a `??`, so it only runs in the not-yet-attached
fallback path. For a normally attached library function the proxy returns the raw function, and
`this` is the lib object.

An inferred mechanic labeled 'verified' is still an inference. The probe that settled it was a
temporary `library()` file whose handler threw `JSON.stringify(...)` of what `this` was, so the
value surfaced through the gateway's error message. Do that whenever a plan decision rests on a
claim about `this`, `arguments`, proxy behavior or load order, because the happy path is exactly
where reading gives the wrong answer. The probe also showed the fix was small — putting `platform`
and `registry` onto `lib` — rather than the design change the wrong note implied.

### F-141 — Every realm folder needs a `package.json` beside its entry

> _2026-09-12 · core/blong-gogo · resolved · sha256:5cb12d3309dc_

`Cannot find module './package.json'` from a realm's `server.ts` has nothing to do with the imports
in that file: the loader reads a `package.json` beside the realm entry, so every realm folder needs
one. The error names the consumer, not the missing convention — `blong-eip` carries
`eip/package.json` for exactly this reason.

### F-142 — A per-intent activation block with a different shape needs a generic

> _2026-09-12 · core/blong-gogo · resolved · sha256:359a851e4287_

A per-intent activation block whose shape differs from `default` fails to type-check unless the
orchestrator is given a generic (`orchestrator<Record<string, unknown>>(…)`), and the error does not
point at the cause. `blong-kukum` needed the same annotation.

### F-143 — `--output` defaults on `isTTY`, so a piped child gets JSON

> _2026-09-12 · core/blong-gogo · resolved · sha256:1090a000d63d_

The CLI's `--output` defaults on `process.stdout.isTTY` (`core/blong-gogo/src/cli.ts`), so a piped
child receives JSON where a terminal receives text. Tests that spawn the CLI must name the format
explicitly; the mismatch cost one debugging cycle.

### F-144 — Component logs go to fd 1 directly, so redirecting stdout misses them

> _2026-09-12 · core/blong-gogo · resolved · sha256:9e3bdbca7427_

Pino writes component logs to file descriptor 1 directly rather than through `process.stdout.write`,
so the CLI's stdout redirect does not catch them and they land in the result. Configuration, not
redirection, is what quiets them.

### F-220 — A declared call nobody recorded is only ever seen from the callee's side

> _2026-09-21 · core/blong-gogo · resolved · sha256:61b740b95554_

Declaring the dispatch orchestrator's hop (declareCall) made the ledger aware of the leg only
through the callee's receipt: the diagram drew 'received, no caller was observed' instead of the
arrow, because a leg is evidence only when a record is written inside it and the dispatcher's own
port record is written before the leg is declared. Declaring and recording are one act in the
handler proxy (declareCall around recordedCall); a caller that declares without recording buys a leg
nobody can see. Lesson: when adding a declaration to a new call path, check what record that path
writes inside the scope - the framework's tracing is the proxy's, not the ports'.

Fixed: the dispatch orchestrator records its hop through the call channel inside the leg it declares
(D-239, D-240). The gateway realm's observed flow now draws gateway->>db with its answer.

### F-259 — A login failure threw the encrypted envelope, not the reason

> _2026-09-25 · core/blong-gogo · resolved · sha256:2b7375534de5_

The MLE adapter hooks for the login endpoints delegated errors to the base receive with the body
still encrypted, so a failed login threw the ciphertext envelope and the server's actual error - a
404 for the access realm port, in the case that surfaced it - was unreadable to the caller that has
to act on it. Fixed in the same session: loginTokenCreateResponseReceive,
loginTokenRefreshResponseReceive and loginTokenRestoreResponseReceive now decrypt the error before
delegating, which is what the adapter receive does for every other response. Verified against the
demo: the failure reads Request failed with status code 404 (Not Found): POST
.../rpc/ports/access/request.

Fixed in this session and verified against the demo run: the failure now reads Request failed with
status code 404 (Not Found): POST .../rpc/ports/access/request.

### F-269 — Realm start and tap both pause for seconds before their first line

> _2026-09-26 · core/blong-gogo · resolved · sha256:4f0720f965bd_

Root cause found. The delay is the log cache in `~/.blong/log-cache`, not the loader.

Measured on this machine, the same command and the same tree: the realm reaches its first log line
at 9.0 s with the cache present and at 0.67 s with the cache directory moved away. A tap run in
`realm/blong-access` used to stay silent for about 36 s after `TAP version 14` and `1..1`; with an
empty cache the framework logs at 3.8 s and there is no gap at all. `cacache.ls` on the directory
takes 10,001 entries and 8,500 ms, and that call is the `loadIndexes` at open in
`core/semantic-log/src/cache.ts`, so every process pays it before its first line.

What is wrong with the directory. It holds 451,436 files under `index-v5` and 420,150 under
`content-v2` (1.9 GB), while only 10,001 entries are live (5,000 records, 5,000 payloads, the
marker), so the bound in `cache.ts` itself works. A sample of 3,000 index files ends with a
tombstone line in 2,930 of them: pruning calls `cacache.rm.entry(dir, id)`, which appends an
`integrity: null` line and leaves the file in place. Since a `cacache` key is hashed into its own
index file, the directory grows by one file per record ever written whatever the bound does, and
`ls` reads every one of them. `cacache.rm.entry(dir, id, {removeFully: true})` deletes the file.

Compaction is the other half. `cacache.verify` is what compacts the index and reclaims orphaned
content, and its only online caller is the sweep in `maintainOnOpen`, gated behind the
`__blong_retention_state__` marker once a day. The pino transport in
`core/blong-gogo/src/pino-cacache.ts` writes the same marker, and its own prune does not compact, so
either writer can refresh the marker and starve the other's compaction. That is how 441k dead index
files and 410k orphaned content files accumulated.

The lesson: a content-addressed store with a per-write bound still has to delete its index files,
and an "already swept" marker shared by several writers only works when every writer does the same
work.

Fixed: retention deleted the index file of a pruned entry (removeFully) and a bloated directory is
reclaimed when it is opened. Realm start 9.0s to 1.25s; the tap gap is gone.

### F-272 — A literal dynamic import bundled the Allure integration into browser builds

> _2026-09-26 · core/blong-gogo · resolved · sha256:3c45b5e8d1dc_

The three lazy imports of `@feasibleone/blong-allure` in `src/chain.ts` were written as literal
specifiers — `await import('@feasibleone/blong-allure')` — which the bundler resolves however
dynamic the import looks, so the whole node-only integration was in every browser build: 785 modules
whose module graph carried `blong-allure` with `node:fs`, `node:fs/promises`, `node:crypto`,
`node:url` and `node:child_process`. `core/blong-browser/src/browserBundle.test.ts` was failing on
exactly that list, under a name that did not say which package was at fault. Fixed by assembling the
specifier at runtime (`allurePackage()`), the trick `load.ts` already uses for the server half of
the platform map, and by adding `blong-allure` to that test's server-only list so the same
regression is reported by name rather than as a pile of builtins. Lesson: a `@vite-ignore` comment
does not stop the bundler resolving a specifier — only a specifier it cannot evaluate does — and any
node-only import from browser-reachable code should be checked with that bundle test before it is
believed.

Fixed in the same change: chain.ts imports the package through a runtime-assembled specifier
(allurePackage), and browserBundle.test.ts now lists blong-allure as server-only so the regression
fails by name. The browser bundle test passes with the package absent from the graph (785 modules
before, 766 after).

### F-299 — The CLI host could not create a nested or existing folder

> _2026-09-28 · core/blong-gogo · resolved · sha256:9b38ddc924d6_

Scaffolding more than one file into one folder through the kukum CLI failed: a missing parent was
refused, and a folder that already existed was an error, because IPlatformApi.mkdirSync was bound
straight to the node:fs mkdirSync, which is neither recursive nor idempotent. engine.apply calls it
as a make-sure-the-parent-exists before every write, so the contract callers expect is recursive and
idempotent; loadServer now passes a wrapper that calls mkdirSync with recursive true. Any future
call site should assume that contract.

Fixed: loadServer.ts now passes a wrapper that calls node:fs mkdirSync with recursive true, so the
parent is created and an existing folder is a no-op.

### F-370 — A CLI config override for a component key is dropped in silence

> _2026-10-05 · core/blong-gogo · resolved · sha256:468734397a28_

Running the k8s intent with a command-line override for the output directory wrote its 22 files to
the default system/kustomize instead, and nothing in the output said the override had been ignored:
the log line reports the directory it actually used, which is the only reason the mistake was
visible. Declaring the key in the port's own validation, with additionalProperties true, did not
change it, so the drop happens before the component sees the config or the key path is not the one
the CLI builds. Worth finding out, because a silently ignored override is the kind of thing a
deployment would do once and believe.

Root cause found: the port was addressed at the realm level (`--kustomize.outputDir`) while the
framework builds a port config from `mergedConfig[realm][port]`, and a key outside that slice is
dropped in silence — no validation error and no log line. Documented the path, declared the slice,
and recorded the missing warning as a todo in `core/blong-gogo`.

### F-373 — The framework Dockerfile cannot be built with podman

> _2026-10-05 · core/blong-gogo · resolved · sha256:1c887278b97a_

The realm runbook tells a reader to bring an image in with podman because docker is absent on this
machine and the k3d nodes are podman containers, and podman refuses the Dockerfile at its first real
step: COPY --parents is a BuildKit feature, so the build dies with COPY only supports the
--chmod --chown and --from flags. The deployment run needed a stand-in image built from the deploy
folder instead. A plain COPY per category folder plus the existing .dockerignore is portable to both
and needs no rush install at that step.

Closed by removing the BuildKit-only syntax rather than by giving up podman: the Dockerfile now
copies one folder per package category (rush.json plus common, core, realm, test, suite, demo,
tools, docs, ext) instead of one COPY per package.json with --parents, and the release stage copies
the whole deploy folder with the prune done by the builder (rm -rf .rush, find -type d -name
docker -o -name rush-logs) instead of --exclude. podman 4.9.3 built the image: 1.1 GB, imported into
both k3d nodes with ctr.

### F-413 — A release default resolved Services the tree never writes

> _2026-10-07 · core/blong-gogo · resolved · sha256:d950e3e94cfd_

And the Services the tree writes are named after realms: access, core, db, login, marine and
web-http, none of them a namespace. A process calling another namespace asks for the namespace name,
so the tree owes a Service per namespace the plan recorded, selecting the deployment that serves it.
The realm-named ones stay, because they are what the gateway port and the front-end ingress expose
(D-430). Where the deployment stands: the image and both artifacts are rebuilt and re-seeded, the
database block names host db and the credentials, and the tree regenerates with four deployments
whose args are release plus their own layer flags — but the pods still crash on this resolution, so
the live login proof is blocked here.

The tree writes a Service per namespace the plan recorded (subject among them) and the realm-named
ones stay for the gateway port and the ingress; the released process that asked for rpc-subject now
resolves.

### F-423 — A write-back through the config proxy made a path its own value

> _2026-10-07 · core/blong-gogo · resolved · sha256:876360d59097_

Resolving the pair by reading gateway.sign through mergedConfig and writing the result back crashed
the CLI with RangeError: Maximum call stack size exceeded inside ConfigRuntime. The proxy returns a
path proxy for any object read, so writing that value back made the path contain a proxy of itself
and the next read recursed. The lesson: on this proxy, read from configRuntime.rawSnapshot and write
only fresh values, since writing is delegated to the same backing object the proxy reads.

The resolution reads configRuntime.rawSnapshot instead, so the trap is no longer on the path; the
rule is recorded in D-442.

### F-427 — An unnecessary mle change, from reading a transport error as a key error

> _2026-10-08 · core/blong-gogo · resolved · sha256:45fcb479ae68_

An unnecessary change to `mle.ts` and `Gateway.ts` — removing the stored `config.public` and
deriving it in the route and in `Gateway.config()` — was made because a 400 from the login endpoint
carried jose's `Key must be one of type CryptoKey, KeyObject, or JSON Web Key` and read as a
key-configuration failure. It was not: that endpoint expects an MLE-encrypted request, and the plain
JSON the e2e script sends cannot satisfy it, so the same 400 comes back from a correct deployment.
The user spotted this and asked for the change to be reviewed. The review's evidence is a cluster
run of the unchanged code: `blong-dev proxy` in front of `svc/login`, then the same POST through the
proxy answers 200 with an `access_token` and no private member, while with the change deployed that
answer carried `d` for both halves, because the login then read the config's own pair instead of
public-only material. Two lessons. A jose key error can come from a malformed request rather than
from the process's keys, so reproduce through the transport the route expects before touching key
handling. And a refactor of "repetition" in a security-shaped path needs the exposure question asked
first: this one replaced a correct arrangement with a leak, and only the test added afterwards would
have caught it.

resolved: the change was reverted, the unchanged framework logs in through an MLE client and answers
no private member, and the leak guards are now in place.

### F-429 — A part of a handler name could not be more than one word

> _2026-10-08 · core/blong-gogo · resolved · sha256:3203c0b66141_

Writing a compound kind readably was impossible: `methodParts` splits camelCase, so
`clusterPersistentVolumeClaimApply` became `cluster.persistent.volumeClaimApply` and the k8s adapter
read a middle word that named no API (F-379). The workaround was a lump plus a `METHOD_RESOURCE`
table gluing it back into the client spelling, which is a naming rule that only splits and cannot
represent the shape a caller wants to write. The fix is a separator that joins: an underscore or a
hyphen glues the word after it to the one before, so `clusterPersistent_Volume_ClaimApply` is
`cluster.persistent_volume_claim.apply`, the separator stays in the name because it is the only
record of where the words are, and the adapter joins them again. A splitter used as a naming
convention needs a join, or every multi-word concept pays a table.

fixed in this change

### F-431 — Ignoring the envelope members left an empty meta printed

> _2026-10-08 · core/blong-gogo · resolved · sha256:4539a4c26f01_

The header lifts `$meta.mtid` and `$meta.method` onto the line, and the detail beneath it printed
both a second time, so the transport ignored the two keys. That cannot work: pino-pretty deletes the
_leaf_, so an envelope that held only those two members was left as `{"$meta":{}}` on every
framework record — one stray key became another. The printer now rewrites each line on the way in:
the two members move to a key the header reads and the detail ignores, and the record keeps
everything else the envelope carried. The trap worth remembering is the order inside pino-pretty:
`messageFormat` runs on the _unfiltered_ log and the filter runs after, so a rewrite that removes
the members before the formatter also removes them from the header — the first attempt did exactly
that and the header lost the two words it exists to print.

fixed in this change

### F-438 — A relative CLI target was found in cwd and imported beside runServer.ts

> _2026-10-08 · core/blong-gogo · resolved · sha256:365b51ae7db5_

Running `blong ./index.ts k8s` from a suite folder failed with
`Cannot find module core/blong-gogo/src/index.ts`, a path the caller never typed: bin/blong.ts
accepts the first positional as an optional target when `existsSync(resolve(target))` says it
exists, which resolves against `process.cwd()`, but autoRun handed that bare `./index.ts` straight
to `await import(target)`, and a relative specifier resolves against the importing module —
runServer.ts — not the working directory. The detection and the load disagreed about the base, so a
file that was just shown to exist was reported missing. Fixed by resolving the target against cwd in
autoRun before runTarget, which is what the fallback path (resolve(cwd, 'index.ts')) and the e2e
script (an absolute path made by cd && pwd) already did.

autoRun now resolves the target against cwd before runTarget imports it, and src/runServer.test.ts
covers it: a relative target that exists resolves and reaches the module (the assertion is the
missing-default-export message, which is only reachable once the path resolved), where before it
reported a file under core/blong-gogo/src that nobody had named.

### F-497 — The session dial is refused before any realm can answer it

> _2026-10-11 · core/blong-gogo · resolved · sha256:9387bda15da3_

GatewayCodec.session reaches a realm's identity namespace the way it reaches any namespace, over the
ports path on the rpc port, and that request carries no bearer because the caller is a process and
not a person. Every rpc path is guarded: isPublic names only the static and documentation paths, so
jwt.ts answers the dial with 401 missing authorization header, the client treats the refusal as a
null result, and session destructures that null into a TypeError that surfaces as a 500 on the call
the page was making. In a released suite nothing notices because every process holds a token it got
from its own login realm, so its internal calls are authenticated; the operator has blongLogin false
and no login realm to ask, which is why the missing-bearing case is only visible here. A realm
therefore cannot answer identity.checkInternal over the network, and any realm that answers its own
login needs one of: the ports dispatch made public on the rpc surface, a session step that resolves
in the process that verifies, or a way for the realm to name the method as a public gateway route.
The null result is the second half of the trap: a transport refusal should not reach a destructure.

### F-508 — The session check never passes the resolution, so its fix cannot live there

> _2026-10-12 · core/blong-gogo · resolved · sha256:fdbec7a9b9d8_

The split was planned to delete the identity.checkInternal special case from RpcClient.sender, on
the reasoning that a process serving a gateway now resolves locally in Remote.\_getMethod before the
transport. Reading the code showed the opposite: GatewayCodec asks for the caller's session from
inside its own verification and is handed RpcClient.sender directly, so that call never goes through
\_getMethod at all, and removing the branch would have re-opened F-497 even with gateway.skipSocket
set. The lesson is that the framework has two ways into the transport — the resolver, and a codec
that was handed a sender — and a rule about where a call runs has to be checked against both before
a special case is called dead. The cost was one plan reversal, caught by grepping who calls sender
rather than by the tests, which pass either way.

Fixed: the codec's session step is handed a caller that goes through the resolver (RpcClient), so
the process that verified the token answers identity.checkInternal itself. Verified in the cluster
with no identity Service present at all.

### F-509 — A module-level hand-over never reached the resolver

> _2026-10-12 · core/blong-gogo · resolved · sha256:2a72e5bc2e93_

The first version of the split handed the gateway answer to the resolver through a module-level
variable in Remote.ts, set by the loader. A review comment asked why it existed, and removing it was
the easy part; the interesting part is that it had never worked: the loader set the value in one
module instance while the resolver, loaded through another path, read its own undefined, so
gateway.skipSocket had no effect anywhere and every call kept resolving by canSkipSocket. The
kustomize realm suite passed 118 of 118 and the cluster Playwright spec passed 3 of 3 in that state,
with the operator's own remote.canSkipSocket doing the work, so the evidence looked like proof of
the split and was proof of nothing. The lesson is that process-wide state in a package that can be
loaded twice is not a bridge between two components, and that a mechanism can be verified only where
it is the thing that decides: when the derived config replaced it, the realm suite hung at ready
ports 1 of 4 immediately, which is what a working mechanism failing looks like.

Fixed by deletion: the module-level hand-over went away with the abandoned design, which the
codec-level skip replaced. The lesson stands and was the reason to prefer configuration the
components read over process-wide state.

### F-528 — A test serving on the default port reports a busy port as a shutdown failure

> _2026-10-14 · core/blong-gogo · resolved · sha256:e68b09490e2a_

The graceful-shutdown spawn test failed in CI builds 618 and 619 ("exit code 0 (graceful shutdown),
got 1") and passed locally every time. It was recorded as a timing suspicion, but the cause was the
port: the `blong-hello` fixture serves on the framework's default gateway port (8080), and the job
runs every project's tests on one runner (`rush ci-test --parallelism=max`), so a sibling project's
server holds 8080 often enough. Occupying 8080 locally reproduces the failure exactly — the CLI dies
of `EADDRINUSE` with exit 1, before its shutdown handler is installed, so it looks indistinguishable
from a graceful shutdown that did not happen.

Two things made it take a second investigation rather than a glance. The test asserted only the exit
code and the stderr marker, so the failure reported (`got 1`) carried none of the child's output;
and the CI job's log cannot be downloaded for this repository without admin rights (the API answers
"Must have admin rights to Repository"), so the published failure report is the only evidence — and
it keeps just the first failing assertion's message. The lesson: a test that binds a fixed port
asserts about whichever other process the machine happens to be running, and a test that spawns a
process should put that process's output in its failure message.

The test now asks for an OS-chosen gateway port, waits for the readiness line instead of a fixed
10-second delay before sending SIGTERM, forces an exit with SIGKILL if the teardown hangs, and
appends the child's stderr and the last stdout lines to the message. It also runs in under a second
instead of ten. A signal that arrives mid-start is no longer possible: the readiness line is logged
after `platform.start()` returned, which is when the handler is installed.

Resolved by the test rewrite in this change: OS-chosen gateway port, signal sent on the readiness
line, SIGKILL watchdog, and the child's output in the failure message. Verified by occupying 8080
and re-running (3/3, 0.8s) and by the full suite (782/782).

### F-604 — A resource.nameColumn table bypassed the name join

> _2026-10-26 · core/blong-gogo · resolved · sha256:277f6a25a07d_

The translated read was added to attachResourceName's core_resource branch and the sport pages still
showed Athletics in Bulgarian. The reason is the table spec: sport.sport declares resource:
{nameColumn: sportName}, so the row carries its own display column, the branch returned without a
join, and the grid reads that column rather than a name the adapter projects. Such a table still
needs the translation, and it must replace the column in place: the COALESCE selection is aliased to
the same column name and appended after table.\* so the duplicate resolves to the translated value.
When adding a translation to a read, check both shapes of resource-backed table before believing the
picture.

attachResourceName now replaces a declared nameColumn in place when a language is requested.

### F-647 — A group library member exists only if library() names it

> _2026-10-30 · core/blong-gogo · resolved · sha256:095308c9d197_

A named export in a group library file is not injected into `lib` unless the file's `library()`
default export names it: `slackPromptAnsweredBlocks` was exported and used by a new port handler,
every lint and type check passed because the port's `lib` destructuring is not typed against the
group, and the first sign was a test failing with only one message in the simulator. The runtime
does say so — "Lib property 'slackPromptAnsweredBlocks' not found" with the list of what exists —
but the message arrives through the port's log and the ask swallows the settle failure as a warning,
so it is only visible when the log is read. The lesson is that adding a library member means editing
two places (the export and the `library()` wrapper) and that a new port handler's first run should
be watched in the log rather than inferred from an assertion that happens to be about something
else.

Both places are edited together now, and the port test covers the renderer that was missing from the
binding.

### F-652 — Mastra publishes type declarations that do not resolve

> _2026-10-31 · core/blong-gogo · resolved · sha256:827ce267accd_

Mastra 1.81.0 ships dist/\_types copies of the AI SDK provider packages, and its own d.ts then
import them by relative path and ask for ProviderV3 and LanguageModelV3 while the copy it ships
declares ProviderV1. Neither ai 7 nor ai 6 changes it, so the errors are in the dependency rather
than in our code, and a global skipLibCheck would hide every other dependency's mistakes to
accommodate this one. The adapter loads Mastra through a computed specifier instead: TypeScript then
never reads those declarations, the blind spot stays on the single module that has the fault, and
core/blong-gogo keeps skipLibCheck off. The AI SDK stays on its current major (ai 7,
@ai-sdk/openai 4), which also compiles and passes.

agentMastra.ts imports Mastra through a computed specifier; tsconfig unchanged and the suite is
green on ai 7

### F-698 — A new exec case has no route: the gateway builds routes from validations

> _2026-11-06 · core/blong-gogo · resolved · sha256:78021c6e28d7_

Adding a case to the knex adapter's exec does not give the operation a gateway route: routes are
built from the gateway validation map, so a method with no validation answers Not Found with no log
line at all, which looks like a bug in the new case. The adapter operation is reachable only through
super.exec from a handler that does have a validation, which is the shape subject.deletion.scan
takes.

The route now exists: the validation generator declares subject.object.scan for every public model,
so the adapter's scan case is reachable over the gateway and an unknown exec case is still reachable
internally through super.exec.

### F-765 — A renamed link scheme is one-sided until the emitter swaps

> _2026-11-19 · core/blong-gogo · resolved · sha256:4ed31c61f2a8_

Renamed the printed reference scheme to `lukaot://` in `ext/rest-fs` and in the `blong-dev` prose,
and dropped `semlog://` from the terminal-link regex, reasoning that the old cache is dropped with
the rename so an old link could open nothing. A smoke run of `demo/blong-hello` then printed
`[semlog://t/4d123c704bff]` on every line: the runtime still logs through
`@feasibleone/semantic-log` — the emitter swap is T-715 — and both packages read the same
`~/.blong/log-cache`. A scheme rename is therefore one-sided until the emitter changes, and in
between a freshly printed line must still be clickable. The extension now matches and registers both
`lukaot` and `semlog`. Lesson: after renaming anything a printed line carries, run one real process
and read its output, instead of reasoning from the target state — the tests cannot see a scheme that
no longer appears in them.

The extension now matches and registers both `lukaot` and `semlog`; only prose keeps the old
spelling, in the cspell notes.

### F-769 — A probe reverted with git checkout -- took the uncommitted work with it

> _2026-11-19 · core/blong-gogo · resolved · sha256:4d50184d581f_

Reverting a probe with git checkout -- restores HEAD, so uncommitted work in the same file goes with
it. A `@@D-9999` token was appended to `core/blong-gogo/src/BrowserLog.ts` to prove the reference
linter reads the file, then `git checkout --` was used to take it out; the `signalFor` method being
written in that file vanished with it, and the loss surfaced only later when tsc reported the method
missing. The tool did report the probe (it parsed `@@D-9999` as `@@D-999`), so the probe had done
its job — the mistake was the cleanup verb. Undo a probe with the edit that added it, and re-read
the file to confirm both the probe and the work are in the state expected.

### F-772 — The per-instance capture selector the requirement named was not implemented

> _2026-11-20 · core/blong-gogo · resolved · sha256:c86f663decbb_

The capture requirement asked for per-instance scope in as many words — "the scope is the adapter
instance, not its type… the instance's alias is part of the selector
(`when: {instance: subjectHttp}`)" — and what shipped matched `method` and `phase` only. The gap was
invisible from the tests, because each of them scoped by method and none of them asked which adapter
a capture came through; it surfaced when an operator tried to turn a payload on for one instance and
found no key to say so.

Two things made it cheap to close once named. The instance identity already existed:
`AdapterBase.capture` builds the surface with `config.id`, which is `<realm>.<layer>` (`srv.db`,
`login.loginDispatch`), and that same name is the record's `context`, so the resolver only had to be
handed what it was already given. And the glob matcher the `method` filter uses works unchanged on
the id, so `srv.*` and `*.http` come free rather than as extra keys.

The lesson for a requirement of this shape: it named the selector family (`instance`, `adapter`,
`realm`) and the implementation kept the two it had code for. A checklist drawn from the
requirement's own YAML would have caught it at the first review of the `when` block.

Closed: when.instance added to the capture policy, matched on the port id and handed to the
resolver; documented in patterns/lukaot.md and pinned by two tests.

### F-780 — A grant never verified: the public half was refused

> _2026-11-20 · core/blong-gogo · resolved · sha256:453a1202ed8f_

The per-request grant never worked against a running gateway, and nothing noticed because no test
sent a header to a gateway. x-blong-grant was delivered, the token was genuine, and the request
recorded exactly as if none had been sent: the MLE plugin replaces config.sign with mle.keys.sign so
private material stays out of a configuration snapshot, and verifyGrant refused a key without a
private half - the guard was copied from the minting path, where it is right, into the verification
path, where a public key is the normal shape and all that a signature check needs.

The lesson is about where the guard came from rather than about keys: minting must refuse a public
key (a token nobody can verify is worse than an error), verifying must not, and the two paths shared
one resolution. Found by making the flow-diagram specs depend on the grant instead of on the
recording default, which is the arrangement that would have caught it the first time: a spec that
passes with calls off can only pass because the header worked.

Fixed: verifyGrant accepts a public-only JWK (minting still refuses one), with a unit test for the
gateway's shape; the three packages' specs now record only via a grant, which is what proved it.

### F-785 — A stream aborted itself: request close, not response close

> _2026-11-21 · core/blong-gogo · resolved · sha256:3549773e1d48_

Aborting a stream when the reader leaves is `response.on('close')`, not `request.on('close')`. A
request's `close` fires as soon as its body has been read — which for a POST is _before_ the handler
writes its first frame — so a stream that listened there aborted itself immediately: the handler
ran, the writer loop saw an aborted signal and produced nothing, the response ended empty, and the
client saw a 200 with no frames. It looked exactly like "the reader went away politely".

The HTTP test (`gatewayStreamHttp.test.ts`) caught it because it reads the body rather than only the
status: the status was 200 and the content type was right, so every assertion short of the frames
passed. Two habits made it findable — asserting on the payload rather than on the connection, and
logging the sink's writes (the log showed the handler running and not one write).

Verified in the code: Gateway.ts:477 aborts a stream on the response's own close
(raw.once('close')), and no request close listener remains. The HTTP stream test reads the body,
which is what caught it.

### F-786 — A conditional response schema broke every encrypted call

> _2026-11-21 · core/blong-gogo · resolved · sha256:7c3505c016c7_

Making the response schema conditional on "this route might stream" answered every encrypted call
with `FastifyError: Missing serialization function. Key "2xx"` and a 500 — including
`login.token.create`, so the portal could not log in. The stream branch itself never needed the
schema dropped: a streamed answer takes the response over (`reply.hijack()`), so nothing validates
it. What _did_ need it is the MLE codec, which calls `reply.serializeInput(result, '2xx')` and
therefore depends on the compiled serializer the response schema produces.

The lesson is about the blast radius of a route option: a flag that reads as "only affects streams"
changed every route's serialisation, and the failure appeared in a package unrelated to the feature
(`blong-login`). A Playwright run caught it in seconds because the portal could not log in; a unit
test of the gateway would not have.

Verified in the code: Gateway.ts keeps the 2xx response schema for every route and says why in the
comment at 747 — a streamed answer is hijacked and never validated, while the MLE codec's
serializeInput needs the compiled serializer. The portal logs in again.

### F-791 — A test group's import crashed a release pod

> _2026-11-21 · core/blong-gogo · resolved · sha256:d73d6dbadf08_

A deployed pod of `realm/blong-viewer` crash-looped on `ERR_MODULE_NOT_FOUND` for
`@feasibleone/lukaot`, imported from its own `server/test/test/testViewerFlow.ts` — a _test_ group,
in a process started with `--viewer.adapter --viewer.gateway` and the `release` intent. Nothing
about the test was meant to run there.

The cause is `discoverLayerFolders` in `load.ts`: it walks every well-known layer folder that exists
beside a realm and turns each into a child, so the realm's `server/test` module is _imported_ on
every platform load whether or not its `integration` activation is on — the import is how the loader
learns the child's config block, and the activation only decides whether its handlers register. A
group file that imports a package the realm declares as a devDependency therefore breaks every
deployed process that loads the realm: the artifact carries the realm's sources and the links of its
_dependencies_, and nothing else.

The lesson is about what a realm may import in a layer folder that is not the one the intent
activates: `server/test`, `sim` and `browser/test` are imported inside a release pod, so anything
they import has to be a real dependency. The viewer's fix was to move `@feasibleone/lukaot` from
devDependencies to dependencies — it is the writer the test uses, and the realm's own code loads it.
The alternative, a loader that reads a layer's activation without importing it, is the change worth
making if this bites again: it is the difference between a test import costing a dependency and it
costing a pod.

Verified: @feasibleone/lukaot is a dependency of realm/blong-viewer, and the deployed viewer pod has
been up since without an ERR_MODULE_NOT_FOUND.

### F-799 — A port serialised the iterable a stream route needs

> _2026-11-21 · core/blong-gogo · resolved · sha256:540c71615a83_

A streamed gateway route could not stream when the handler sat in a port, which in the viewer is
every route: the gateway reaches a handler through the port registry entry ports.namespace.request,
that entry is AdapterBase.request feeding the in-process loop, and the loop ran the handler through
the codec path: encode the params, exec the handler, decode the answer as one packet. An async
iterable came back out of that as a serialised value, the gateway saw no Symbol.asyncIterator and
threw gateway.streamNotIterable, wrote one error frame and closed. The browser page read one frame,
the subscription ended, LogViewer fell back to its intervalMs timer and re-subscribed five seconds
later, and every subscription re-sent the buffer cursor as a wake, so the page asked for watch and
find in pairs for ever while the store never changed. The fix is in loop.ts: a handler result that
is an async iterable is handed back untouched, because a stream is not a packet and no codec has a
meaning for a generator. The page also keeps the last id it has and passes it as after, so a
reconnect does not spend a find on a cursor it already read.

Done: loop.ts returns an async iterable untouched, and the deployed page holds one open subscription
whose wake count moves only when a record arrives (wakes 1 to 2 on one record, unchanged over 15s of
a static store).

### F-800 — A port's records never named the port

> _2026-11-21 · core/blong-gogo · resolved · sha256:74e842a50f06_

A port bound its logger with the id as name and the adapter kind as context, and lukaot reads name
only as a fallback for context, so the kind shadowed the id and no record said which adapter or
orchestrator wrote it. The terminal and the LogViewer both print context, so every port of a kind
looked the same, and a capture, which is enabled by the port id, named an instance the records never
mentioned. The binding now carries the id as context and the kind beside it as portType, which is
the pair a reader needs: the id names the instance and the kind tells two ports of one layer apart.
The pair had been shipped since the adapter base was extracted, so the fix is one binding and the
lesson is that a word two implementations spell differently is only a binding when the one that
prints it is read, not the one that looks like an identity.

Done: a port binds its records with context = its id (realm.layer) and the kind beside it as
portType, which is the pair stdout, the viewer, blong-dev log --context and a capture policy all
read. Verified on a real run (realm/blong-access prints access.testDispatch where it used to print
dispatch) and pinned by core/blong-gogo/src/portLogBindings.test.ts.

### F-803 — An async-iterable answer is every HTTP response, not a stream

> _2026-11-21 · core/blong-gogo · resolved · sha256:295b15ddd7b2_

The stream fix in loop.ts returned any async-iterable answer untouched, which is correct for a
sequence and wrong for a transport: got's Response, which the server's http adapter hands back, is a
node Readable and therefore also an async iterable. Every node-side HTTP read skipped the codec that
decodes it, so blong.flow.find answered the raw response object, the gateway serialised undefined,
the MLE envelope carried the literal text undefined, and the browser threw a SyntaxError that a page
showed as an error dialog over an empty Flow table — every blong-gateway Playwright spec failed on
it. Finding it cost most of a session because the failure is visible only as a client-side JSON
parse error with no server-side trace, and the first probe, hooking JSON.parse in the page, could
not see it at all: the parse happens inside the sealed answer's verify, on the server's signed
envelope. The lesson is that a shape test used as a protocol signal must be keyed to the call, not
to the object — the loop now asks $meta.stream — and that isAsyncIterable matches almost every
transport answer, so a bare test of it is never a stream check.

Resolved in loop.ts: the iterable is returned untouched only when the call declared a stream
($meta.stream), so got's Readable goes through its codec again. blong-gogo 1354 (1348 pass, 6 skip)
and the gateway Playwright suite 19/19 twice; the MLE half that hid the failure is T-754.

### F-806 — The stream guard returned the iterable instead of the packet

> _2026-11-21 · core/blong-gogo · resolved · sha256:78b506d0c980_

The `F-799` fix returned the async iterable on its own when the call asked for a stream, and that
skipped the packet as well as the codec. Everything in this loop answers a `[value, $meta]` pair —
`exec` builds it, `decodeReceive` returns it — and the reader in `Remote` unwraps it with
`result.at(0)`. A generator indexed at zero is `undefined`, so `viewer.entry.watch` resolved to
nothing and the page's `subscribe` took the "no frames" branch: the widget reported
`data-stream="closed"` and `data-wakes="0"` while the network panel showed a `200` with
`content-type application/vnd.blong.stream`, the salt header, and one sealed frame. Nothing threw
and nothing logged, because an absent answer is a documented case rather than an error.

The lesson is that a short-circuit around a codec still owes the caller the shape the codec would
have left behind: skipping `decodeReceive` for an iterable is right, and returning the iterable
instead of `frame` is not. The second lesson is about the test: a spec that asserts the rows are
there cannot tell a subscription from a poll, which is why the page publishes the stream state at
all — `data-stream` and `data-wakes` are what turned a silent drop into one failing assertion.
Reaching the answer took three probes read back from a Playwright trace (`adapter`, `mle.receive`,
`Remote`), because a value lost in the middle of the chain leaves no error to find.

Fixed in `core/blong-gogo/src/loop.ts`: the stream branch now returns the frame, so the iterable
reaches the reader's unpack as the packet's first element. Verified by the viewer's three Playwright
specs (the wake test passes), the realm's nine tap tests, and the framework's 1354 (1348 pass, 6
skip, 0 fail).

### F-807 — The stream route took the port's packet for its sequence

> _2026-11-21 · core/blong-gogo · resolved · sha256:cfae33cea7dd_

The stream branch of the gateway route called the port method and took the answer for the sequence.
Every other branch destructures the packet the port answers with —
`const [result, resultMeta] = await runInFlow(...)` — because a port answers `[value, $meta]`. The
stream branch passed the pair straight to `writeEventStream`, which found no `Symbol.asyncIterator`
on an array, threw `gateway.streamNotIterable`, wrote one error frame and closed. A page therefore
saw a subscription that opened and closed in the same millisecond, with `data-stream-end="ended"`.

The two halves of this stream were broken in opposite directions and neither showed up in the same
place. `loop.ts` returned the iterable instead of the packet, so the reading side resolved
`undefined` (F-806); once that was fixed, the route received the packet it never expected. Both are
the same lesson: a port answers a packet, and a caller that wants the value has to unwrap it — the
only place that may skip the codec is a place that still unwraps the packet.

Finding it took a probe in the browser chain (which hop received what) and a probe in the route
(what the producer's type was), read back from the Playwright trace and from a file the server
process wrote. A stream failure that closes normally leaves no error anywhere:
`aborted=false ended=true` was the whole symptom on the server, and `data-wakes` climbing with
`data-stream="closed"` was the whole symptom in the page.

Fixed in core/blong-gogo/src/Gateway.ts: \_streamFrames unwraps the port packet before asking
whether the answer is iterable. Verified by the viewer's tap suite (9) and the framework's 1354
(1348 pass, 6 skip).

### F-808 — A stream inherited the http client's ten-second timeout

> _2026-11-21 · core/blong-gogo · resolved · sha256:9e818e8f7403_

The browser's http adapter passed every request ky's default ten-second timeout, including the one
that asks for a stream. A subscription is not a request: it is meant to outlive any deadline, and
the read that ends it is the reader leaving or the producer finishing. Ten seconds in, the timeout
aborted the body, the reader saw a transport failure and the page reported a subscription that never
opened — and because the browser error surfaced as a JSON-RPC answer with no `result`, the real
cause was reported as `jsonrpcEmpty`, which reads like a protocol problem in a codec.

The lesson is that a transport's defaults are chosen for a request, and the one call whose lifetime
is the session has to opt out of them explicitly: `timeout: false` belongs to
`responseType === 'stream'` and nowhere else. The second lesson repeated the first one — a failure
that is converted into a different failure costs far more to read than the original — so the guard
that lets a stream past the codec now also lets a transport error past it unchanged.

Fixed in core/blong-gogo/src/adapter/browser/http.ts: a streamed request opts out of ky's ten-second
timeout, since a subscription ends only when its producer or its reader does.

### F-812 — One Ctrl+C reached blong twice and read as a forced exit

> _2026-11-22 · core/blong-gogo · resolved · sha256:5e16d347f534_

One Ctrl+C produced "shutting down on SIGINT" followed by "second SIGINT received, forcing exit", so
every interactive stop looked like an interrupted shutdown and skipped the cleanup the handler
exists for. The diagnosis needed two throwaway probe processes to prove that a wrapper forwarding a
group signal delivers it twice, which is the kind of measurement that should not have to be
repeated: the lesson is that a signal handler counting deliveries cannot assume one delivery per
keystroke.

Fixed by the grace window in createShutdownHandler; the reasoning is in D-958.

### F-813 — The loaded platform had no log, because load answers the registry

> _2026-11-22 · core/blong-gogo · resolved · sha256:bb5636c623cb_

The process's log was not reachable from `runServer.ts`: `load()` answers the registry, not the api
it built, so the obvious `platform.log` is undefined and the first version of the warning reporter
silently installed nothing. It took a live run with an instrumented reporter to see the difference
between the two objects; the registry's own accessor had to be declared on `IRegistry` to make it
nameable.

Declared platform.logComponent on IRegistry; the reasoning is in D-959.

### F-814 — The schema generator announced every folder it scanned

> _2026-11-22 · core/blong-gogo · resolved · sha256:08320b83afc2_

The API-schema generator announced "generating dir {dir}" at info level from the folder scan, which
runs for every handler group of every realm and again on each reload. A boot of one package wrote
four of those lines for four folders, two of them for the same folder within fifteen milliseconds,
and the on-disk cache held ninety-six of them for a day of runs; not one was followed by a generated
file. The message was also wrong about what had happened — nothing is generated by the scan, which
only records which files a folder already holds — while the one line that does describe a real
effect, the file write, is a different identifier. What it cost is the habit of reading the log: a
line that appears everywhere and means nothing teaches a reader to skim past the ones that matter.

Fixed in ApiSchema: the scan is silent, the write is the only line, and the folder map is keyed by
folder.

### F-815 — An api() layer produced no schemas and said nothing

> _2026-11-22 · core/blong-gogo · resolved · sha256:fd364b0c1b8f_

Declaring an API with `api(() => ({url}))` produced no schemas at all, and nothing said why. Four
separate gaps stood between a written definition and a generated handler, and every one of them
failed silently.

The definition was unwrapped before the layer proxy saw it: `Watch` called any plain function export
and handed over its result, which is right for a handler and wrong for an `api` definition, whose
kind is what the proxy routes on — so `case 'function:api'` never ran. The `server/api` layer was
not active under the `dev` intent, only under `microservice` and `k8s`, which is the opposite of
where interactive generation matters. A realm child is loaded only when the suite's config has a
block under its name, so a realm that was declared in `children` and nowhere in `config` was skipped
without a word. And a realm folder needs its own `package.json`, because the loader reads one beside
the realm to find what it declares.

The lesson is about silence, not about any one of them: a feature that produces nothing should say
which of its preconditions is missing, and four of these could have said so in one line each.

Fixed: the proxy sees the api kind, server/api is active in dev, and the demo shows every
precondition.

### F-816 — A tool's own --flag reached the suite as configuration

> _2026-11-22 · core/blong-gogo · resolved · sha256:0059a6e70eda_

A script that loads a suite shares `process.argv` with it, and the loader reads the command line as
configuration: `node generate.tool.ts --update` failed the load with
`unknown key 'update' in the config block`. The fix is to take the script's own flags out of
`process.argv` before anything loads, and the lesson is that "my tool's flag" and "the suite's
config" are the same channel unless the script claims its flags first.

### F-817 — A pass rewrote identical stubs and the watcher restarted for ever

> _2026-11-22 · core/blong-gogo · resolved · sha256:daa395f6b305_

The generator wrote every stub it considered, whether or not the file already said exactly that. On
disk a write is never a no-op — it bumps the mtime — so a watching runner saw a change and
restarted, the restarted process generated again, and `blong-watch` in `demo/blong-generate`
restarted for ever. The same write also made an editor ask whether to reload a file nobody had
touched.

The fix is to compare before writing: the stub is built, the file is read, and the write happens
only when the two differ. That is one extra read per candidate — the same read the marker check
already did — and it turns a repeated pass into silence instead of a loop. The lesson is that "write
the file" and "make the file say this" are different operations, and tooling that watches files only
ever sees the former.

A pass now builds the stub, reads the file and writes only when they differ; pinned by a unit test.

### F-820 — pnpm refuses the Copilot SDK's koffi build until the allow-list names it

> _2026-11-23 · core/blong-gogo · resolved · sha256:992a2449edc5_

`rush update` failed on the new dependency with ERR_PNPM_IGNORED_BUILDS: koffi, the FFI binding the
Copilot SDK loads its runtime through, has an install script and pnpm refuses the whole install
rather than skipping it. The fix is a line in `globalAllowBuilds` in
`common/config/rush/pnpm-config.json`, next to sharp, and the lesson is that any package with a
native postinstall needs that entry before the first `rush update`, not after a diagnosis.

globalAllowBuilds in common/config/rush/pnpm-config.json now names koffi; rush update installs
@microsoft/copilot-sdk cleanly and the package loads its exports.

globalAllowBuilds in common/config/rush/pnpm-config.json now names koffi; rush update installs
@microsoft/copilot-sdk cleanly and the package loads its exports.

### F-821 — A scripted native session lost its position across the close three times

> _2026-11-23 · core/blong-gogo · resolved · sha256:56a4827d351a_

The scripted native fixture cost three diagnosis cycles before it behaved like the real harness.
First, `engine.account.check` reported a `workspaceRoot` only in the copilot branch, so a sim
account could not exercise the remote workspace path. Second, `simSession` replayed its whole script
on every call, so a resume re-suspended instead of continuing. Third, `engine.session.close` reset
the sim cursor, which the suspension's finally-block called, so the resume started at the top again.
The lesson: a test double for a resumable engine has to carry position across the close, and a close
that follows a suspension must not forget where the dialogue stopped.

simSession keeps its cursor across a close when the account is native, the check reports
workspaceRoot for every account that names one, so the scripted suspension and its resume now run in
test.agent.native.

simSession keeps its cursor across a close when the account is native, and engine.account.check
reports workspaceRoot for every account that names one, so the scripted suspension and its resume
run in test.agent.native.

### F-823 — The command switch was documented but not enforced until the shell tools were excluded

> _2026-11-23 · core/blong-gogo · resolved · sha256:4cc738b59f8d_

The unit test asserted the permission decision and the README said a deployment disables commands
with agentDispatch.shellEnabled, but on a real runtime the first wire test asked for echo hi with
the switch off and got exit code 0. A coding-agent session runs its tools as the CLI does
with --allow-all, and neither permissions.onRequest nor permissions.mode manual changes that: the
handler is never called for the shell. The switch is now the runtime's shell tools excluded from the
session (bash, powershell, shell), the handler is kept as a second line, and the lesson is that a
security statement needs a run against the real system before it is described as enforced; a stub
client can only prove what the code sends, never what the other side does with it.

COPILOT_SHELL_TOOLS is excluded from a session when allowShell is false, asserted in
agentCopilot.test.ts and proven on a local runtime: the file was written and echo hi could not run
with the switch off, and ran with it on.

### F-824 — A suite that used the runtime passed and then never exited

> _2026-11-23 · core/blong-gogo · resolved · sha256:8484b2b98d27_

With a real account in play the copilot group ran green in two seconds and the process then hung
until timeout killed it, printing no summary at all: the cached CopilotClient still held its TCP
connection to the runtime, and a live socket is a live event loop. The engine adapter now has a stop
hook that closes every client this process started, guarded by a flag set when the kind is
dispatched so a deployment without a copilot account never loads the module to find out. The lesson
is that a client cached for reuse is the process's, not a session's, and its close belongs to the
platform's stop.

copilotStopClients is called from the engine adapter's stop, only when the kind was dispatched; the
copilot-intent run now exits 0 with 27/27 and prints its summary.

### F-825 — A provider 404 named the model when the base URL was the Anthropic wire

> _2026-11-23 · core/blong-gogo · resolved · sha256:5cb915029aaa_

The first wire test borrowed its base URL from the ambient COPILOT_PROVIDER_BASE_URL, which is
https://api.deepseek.com/anthropic, and sent the OpenAI shape to it. DeepSeek answered 404 "Model
deepseek-flash not found on provider at https://api.deepseek.com/anthropic", and that sentence is
where the tracing went wrong: deepseek-flash is the current model id, deepseek-chat is the retired
one, and both answer on the OpenAI route. Measured afterwards: the Anthropic path works when the
account names provider anthropic, and fails exactly as seen when it does not. copilotSessionConfig
now refuses a baseUrl ending in /anthropic unless the account names that wire, and the lesson is to
read a provider error for the route as well as the noun it prints.

copilotSessionConfig throws on an /anthropic baseUrl without provider anthropic (unit test added),
the accounts and samples name deepseek-flash, and a run on the local runtime returns ready on both
wires.

### F-834 — Closing a watching consumer blocks the process for 1.5 s

> _2026-11-24 · core/blong-gogo · resolved · sha256:2b23a3f31f73_

Closing a `node-rdkafka` consumer blocks the calling thread: measured at **1500 ms** for a watch
consumer with one assignment, and it stalls every other client in the process while it runs. The
perf measurement found it by accident — its watcher stopped early, the teardown landed inside the
send window, and one produce in 600 reported a 1.5 s acknowledgement whose position was identical in
every run (late in the last burst). Neither `unassign()` first nor the callback form of
`disconnect()` changed it, so the close is now put on the next tick and the reader is answered
before the process goes busy. The lesson for anyone timing a client library: an operation that
blocks shows up as a spike _somewhere else_, and a spike at a reproducible position is the
measurement, not the system.

Now attributed: the time is the consume-loop join, not the close. In `repro-kafka-exit.mjs`,
`disconnect()` takes about 1500 ms with the background `consume()` loop and 2 ms with
`POLL_ONESHOT=1`, and a C program doing the same assign, close and destroy finishes in about 510 ms
including start-up. `NodeDisconnect` sets the loop's stop flag and joins the thread, which returns
only after the loop's current `consumer->Consume(timeout)` gives up; librdkafka's own close is
milliseconds. Capping that poll timeout inside the loop would bound the join, and is left as a
separate change from the hang fixed in F-874.

Bounded in blong: boundConsumeLoop sets a 100 ms poll timeout and no post-poll sleep for the watch
and the feed, so a close blocks about 100 ms instead of 1500 ms. The remaining upstream cap is
tracked in T-848.

### F-853 — A printf log call reached the sink as a placeholder and one field per character

> _2026-11-25 · core/blong-gogo · resolved · sha256:5e4f22b05f2a_

A deployment in `blong-chat` printed `error unauthorized: %s  0: m 1: i 2: s …` — the message kept
its placeholder and the reason arrived as one field per character. The fault was in
`core/blong-gogo/src/LukaotLog.ts`: pino printf calls pass `(message, value)` to a logger, and
`#call` treated the second argument as a field bag and spread it, so a string reason became the
fields `0..n`, while the placeholder was never interpolated because the console shape was built
straight from the message. Every dependency that logs printf-style (`@fastify/bearer-auth` logs
`('unauthorized: %s', reason)`) was rendered this way, and only a run that hit the branch showed it
— the unit tests all logged with a bag. The fix in `#call` is a printf branch: when the first
argument is a string with a placeholder, or the second is not an object, `node:util`'s `format`
interpolates and the bag is empty; `liftMeta` also refuses a non-object so the spread cannot happen
again. Two tests in `LukaotLog.test.ts` pin both forms. The lesson is that a log call carries two
shapes, and the translating logger must decide which one it received before it maps either.

printf calls are interpolated with node:util format and never spread as fields; two tests pin both
log shapes

### F-858 — An entry-point guard that compared names made the CLI exit 0 in silence

> _2026-11-26 · core/blong-gogo · resolved · sha256:0698084d27e5_

`blong-kustomize --help` printed nothing and `init` wrote nothing, and both exited 0. The guard
every `bin/*.ts` in the repository opens with — `if (isCliEntry(import.meta.url)) await runCli(...)`
— compared `import.meta.url` with `pathToFileURL(process.argv[1])`, and a package manager starts a
bin through a symlink: the pnpm shim execs node with
`node_modules/@feasibleone/blong-kustomize/bin/kustomize.ts` while the module's own URL is the real
file that link points at. The two names differed, the guard answered false, the module imported its
realm, ran no command and exited 0 — silence, with a success code, which is the shape of bug that
reads as "the tool does nothing" and sends a reader to look at the command. The guard now compares
real paths (`sameFile`, with `realpathSync` on both sides), and a test in
`core/blong-gogo/src/cliEntry.test.ts` pins it with a symlink, a same-basename neighbour and a path
that does not exist. The lesson is that an entry-point guard is the one decision a CLI cannot
report: every other failure has a message, and this one has an exit code that says everything
worked.

isCliEntry compares real paths; cliEntry.test.ts holds the symlink case

### F-874 — The watch hang is node-rdkafka destroying a client while queued messages are alive

> _2026-11-28 · core/blong-gogo · resolved · sha256:aff89ffa12ea_

The hang is node-rdkafka's message lifetime, not librdkafka's teardown. A C reproduction with the
same sequence as `repro-kafka-exit.mjs` (manual assign, one record, `assign(NULL)`,
`rd_kafka_consumer_close()`, `rd_kafka_destroy()`) settles it: main-thread polling hung 0 of 20
rounds, background polling 0 of 10, and keeping one consumed `rd_kafka_message_t` alive across the
close hung 10 of 10. A message keeps the response buffer it came from, that buffer keeps the broker,
and `rd_kafka_destroy()` joins the broker threads waiting for a refcount of one — so the destroy
waits for a reference that is released only after it returns.

node-rdkafka does exactly that. `NodeDisconnect` joins the consume loop, then destroys its worker,
whose `m_asyncdata` still holds the `RdKafka::Message*` the loop handed over but that were never
dispatched; then it deletes the client and the destroy blocks. The rate was around one half because
it depends on whether a message happened to be queued at that moment.

The fix frees those messages when the loop is closed: `MessageWorker::DestroyPendingMessages()`
swaps `m_asyncdata` and deletes each message, called from `KafkaConsumerConsumeLoop::Close()` right
after the thread join. With it, 40 of 40 rounds exit cleanly, against 10 of 20 before. The whole
earlier hunt — the broker refcount accounting, the join, six candidate fixes inside librdkafka — was
chasing the symptom: librdkafka alone never hangs, so no change there could work.

The remaining 1.5 s of F-834 is separate and is not a hang. `disconnect()` measures about 1500 ms
with the background consume loop and 2 ms with `POLL_ONESHOT=1`, so it is the loop join waiting for
the current `consumer->Consume(timeout)` to return; librdkafka's own close is milliseconds.

Fixed in node-rdkafka: KafkaConsumerConsumeLoop::Close frees the messages the loop handed over; 40
of 40 rounds clean against 10 of 20 before.

### F-877 — The connect() start guard false-positives on the TCP adapter

> _2026-11-29 · core/blong-gogo · resolved · sha256:20b30babad99_

The start guard added in 41457a0 throws `adapter.notConnected` for any port whose outermost `start`
returns without calling `connect`, but `adapter.tcp` installs its loop per socket, inside the
connection handler, so a TCP listener has nothing to connect at start. `test/blong-sim-tcp` and
`test/framework` both died at start with "Adapter payshield.payshieldSim is not connected", and
every other built-in adapter calls `super.connect()` in `start`, which is why only the TCP ports
surfaced. The lesson: `start` is not the only seam a loop can arrive through, so a guard placed
there needs an explicit exemption for transports that connect on demand.

Resolved in the same change: adapter.tcp declares connectDeferred() and request/publish raise
adapter.notConnected themselves; sim-tcp and test/framework are green again.

### F-911 — An unlisted method answers mleUndecoded where notAllowed is the truth

> _2026-12-03 · core/blong-gogo · resolved · sha256:ad476ed6b50e_

A method nobody holds a capability for answers `gateway.mleUndecoded` to a client that encrypts its
params, and the message reads like a hole: "the gateway decodes MLE only where the route requires
auth, so this body would reach the handler unreadable" says nothing about the caller being refused a
moment later. It cost a wrong todo (`T-896`): the mirror's lookups appeared to be reachable without
a capability, while the truth is the opposite — `ticket.mirror.*` is in no capability list, so its
id is in nobody's actions and the authorization hook refuses it for every caller; the probe answered
401 unauthenticated, and the rule that refuses it is the same one that refuses an unlisted method
everywhere. The MLE check runs first because it is a body-parsing hook and has no idea who is
asking, so a caller is told about the encoding of a request it was never allowed to make. The useful
shape is the reverse: resolve the method's capability before the body, and answer
`gateway.notAllowed` with the method name — an MLE client whose route has no auth is a symptom of a
missing capability, not of a malformed body.

mleUndecoded now says that no route config requires auth for the method, that nothing therefore
authorizes it, and that an encrypted call usually means the method is missing from the authorization
map; core/blong-gogo/src/mle.test.ts matches the new text, 42 of 42 pass. The underlying cause of
the reported call was a method absent from every capability list, so it still answers notAllowed
once the gateway decodes it (T-896).

### F-975 — A framework config key must join FRAMEWORK_CONFIG_KEYS as well as the default block

> _2026-12-16 · core/blong-gogo · resolved · sha256:963a685da54d_

Adding a new framework infrastructure config key to the loader's default block is not enough to make
it accepted everywhere: `configValidation.ts` keeps a separate `FRAMEWORK_CONFIG_KEYS` set, and
minimal suites failed with `unknown key 'metrics'` until it was added there too. A new framework
component key belongs in both the default/schema and the validation allow-list.

Added metrics to FRAMEWORK_CONFIG_KEYS in configValidation.ts; framework config tests green.

### F-1001 — The uid Ajv warning came from the serializer Ajv

> _2026-12-19 · core/blong-gogo · resolved · sha256:221bdbd0b3fe_

Reproduced locally, moved the format to serializerOpts.ajv, and added Gateway.serializerOpts.test.ts

### F-1004 — Removing Watch from the browser platform broke browser tap tests

> _2026-12-20 · core/blong-gogo · resolved · sha256:add105518823_

After removing the watch item from the browser platform, kustomize browser tests crashed in
Registry.test because #watch was undefined and the test groups had no runner. Extracting LayerLoader
fixed loading, but the test transport still needs the watcher, so the browser platform drops it
while the server transport used by the tap runner keeps it; Registry.test also guards the absent
case.

Fixed by keeping the watcher on the server transport used by tap and guarding Registry.test.

### F-1010 — TypeBox 1.4 removal broke typebox-codegen output

> _2026-12-21 · core/blong-gogo · resolved · sha256:cfd050ad28c6_

Upgrading TypeBox from 1.1.8 to 1.4.10 removed `Type.Promise` and `Type.Awaited`, and the entry seam
was not the hand-written code only: `@sinclair/typebox-codegen` still emits `Type.Promise` for async
handlers, so every generated `~.schema.ts` failed type-check after the bump. The fix was to unwrap
the generated wrapper in `Watch.ts` and update the committed generated files, but a future codegen
change should be checked against the loader's post-processing before another TypeBox bump.

Resolved by stripping Type.Promise in Watch.ts generation and updating committed generated schemas;
recorded as D-1450.

### F-1027 — Artifact regeneration scripts must mirror loader schema and model wrapping

> _2026-12-22 · core/blong-gogo · resolved · sha256:0ab02e9b6780_

A one-off regeneration script calling collectModelProcedures failed with 'main table schema not
found' until the schema module's table map was wrapped under its subject ({sport: schema}) and the
model wrapper was called twice (await (await mod.default())()): the loader normally performs both
steps. Future artifact regeneration from a script must mirror those two shapes.

Used the subject-wrapped schema and double-called model wrapper in the regeneration script;
artifacts regenerated and second run was unchanged.

### F-1053 — p-queue 10 EventTarget incompatible with jsdom's EventTarget in tests

> _2026-12-25 · core/blong-gogo · resolved · sha256:5e00c069c444_

After upgrading p-queue to 10, core/blong-browser's browserTestRunSource tests failed with 'The
eventTargets argument must be an instance of EventEmitter or EventTarget'. The package calls
process.getBuiltinModule('node:events').setMaxListeners on itself; in jsdom Node's native
setMaxListeners rejects jsdom's EventTarget. Resolved by masking node:events in src/test/setup.ts so
jsdom takes the browser branch.

Resolved by hiding node:events from process.getBuiltinModule in core/blong-browser/src/test/setup.ts
so p-queue 10 takes its browser branch under jsdom; full browser vitest suite passes 1004 tests.

## Retired

- F-864 — retired 2026-11-28 — id already held by core/blong-browser; re-filed under the next free
  one
- F-871 — renumbered to F-873 (2026-11-28)
