# Decisions — realm/blong-kustomize

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`realm/blong-kustomize`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-363 — blong-kustomize runs with no database and no framework business realms

> _2026-10-05 · realm/blong-kustomize · active · sha256:c128f0292ffc_

The kustomize realm must run on a bare cluster, so it does not reuse blong-server and does not load
the blong-login, blong-core or blong-access framework realms, all of which are DB-backed. The
framework auto-loads those realms only when the package manifest declares them, so the constraint is
enforced by not listing them in package.json and by removing them from index.ts and browser-test.ts.
Its own orchestrator will implement the model methods against the k8s adapter instead of the db
destination.

### D-364 — blong-kustomize gates its orchestrator layer to the k8s intent

> _2026-10-05 · realm/blong-kustomize · active · sha256:5d013cc49f63_

The generator port lives at orchestrator/kustomize.ts and orchestrator/layer.server.ts declares
layer({k8s: true}), so the layer loads only under the k8s intent and the kustomize namespace is
never registered inside a serving suite. A custom top-level k8s/ layer folder was abandoned because
the framework never loads one (F-361). The plan and handler group sit in orchestrator/generate/, and
the pure planner is the realm-root plan.ts, which is outside every layer folder so it is not scanned
as a handler group.

### D-365 — a component contributes Kubernetes resources through its activation k8s block

> _2026-10-05 · realm/blong-kustomize · active · sha256:9d9d7d53cd69_

blong-kustomize collects per-component Kubernetes contributions from the activation.k8s keys the
framework already merges per active intent: k8sReplicas, k8sResources, k8sPorts, k8sIngresses,
k8sEnv, k8sManifests. This replaced the descriptor file the plan first proposed, because co-locating
the contribution in the layer file leaves one place to edit. Objects deep-merge across the realms
sharing a deployment and arrays concatenate; an ingress with no serviceName binds to the Service of
the deployment that owns the contributing realm.

### D-367 — SuiteVolume auto-selects its backend and OpenEBS is opt-in

> _2026-10-05 · realm/blong-kustomize · active · sha256:dd2a2c7eb72f_

resolveSuiteVolume keeps the default backend at nodeLocal because a bare cluster has no
ReadWriteMany StorageClass; a suite that names a storage class or an RWX provider resolves to
shared. rwxProvider openebs defaults the class to openebs-rwx, and rwxManifest emits
storage/kustomization.yaml referencing the operator manifest as a kustomize remote resource so a
single apply installs it; without a manifest the installer stays dependency-free. The artifact
source is url for the cluster and path for local dev, and retention is carried as blong.io/retention
and blong.io/suite-version labels, with pruning left to the operator because only it has cluster
access.

### D-368 — the kustomize dispatch port serves both the k8s generator and the read API

> _2026-10-05 · realm/blong-kustomize · active · sha256:452c75ad4b2e_

orchestrator/kustomize.ts loads in every intent and attaches the generate and deployment handler
groups; the k8s activation block sets generateManifests: true and start() writes the tree only when
that flag is set, so a serving process never generates. The server-side orchestrator/subject/init.ts
was removed because it declared the kustomize namespace for the blong-server subject orchestrator,
which this realm deliberately does not load; the realm port owns that namespace now. The
browser-side subject namespace file stays because the portal needs it.

### D-369 — images reach the k3d cluster through podman and ctr, not k3d image import

> _2026-10-05 · realm/blong-kustomize · active · sha256:258cbfdb147b_

The dev cluster runs on podman, so its nodes are podman containers and docker is absent. k3d image
import needs the docker API, so the working path is podman build, re-tag to
`docker.io/library/<name>:<tag>` so the kubelet reference matches, podman save to a tar, podman cp
the tar into each node, and ctr -n k8s.io images import inside the node. Importing into every node
matters because a DaemonSet schedules one pod per node and the kubelet pulls locally unless a
registry is configured.

### D-370 — the deployment UI is exposed with cluster-level auth, not a login realm

> _2026-10-05 · realm/blong-kustomize · active · sha256:edfaec68e9b6_

The realm generates a gateway Service and a UI Ingress whose auth is the ingress controller
annotations: basic auth from a Secret, or an oauth2 proxy auth-url. A UI exposed with no auth block
is a deliberate and visible choice in the suite config. This keeps the realm free of a user table
and of blong-login and blong-access, which need a database, and leaves authentication to
infrastructure the operator already owns. The RBAC Role was widened to read the kinds the UI lists,
namely pods, services, endpoints, deployments, daemonsets, replicasets and ingresses, and nothing
more.

### D-371 — the CRD ships with the suite tree, and a dry run cannot prove the CR

> _2026-10-05 · realm/blong-kustomize · active · sha256:4421f005a1ad_

The BlongDeployment CRD is emitted with the suite tree rather than installed once per cluster, so a
suite can be handed to an operator by the same kubectl apply -k that deploys it. A real kubectl
apply orders CustomResourceDefinition before custom resources, so the CR follows the CRD it depends
on; a server dry run installs nothing, so the CR reports no matches for kind BlongDeployment while
the CRD itself validates. That error in a dry run is expected and is not a manifest problem.

### D-372 — Reconcile applies only the kinds the adapter names, fingerprint-gated

> _2026-10-05 · realm/blong-kustomize · active · sha256:d0d581298248_

The operator applies a resource only when RESOURCE_TYPE_BY_KIND names a resource type for its kind;
the namespace, the CRD, the ServiceAccount and the custom resource itself are reported as skipped
with a reason. Deletion needs a second word on top of apply: apply converges, prune removes. Whether
an object differs is decided by a blong.io/spec-hash label the generator stamps on each manifest,
not by comparing specs: the API server adds defaults to almost every stored object, so a spec
comparison would report a difference forever and re-apply in a loop.

### D-373 — Two cluster identities: read-only UI role, writing operator role

> _2026-10-05 · realm/blong-kustomize · active · sha256:d1665d871006_

The RBAC generated in Phase 8b is read-only and belongs to the UI. The apply half needs write verbs,
so it will get its own ServiceAccount, Role and ClusterRole rather than widening the UI role: the
read path and the converge path are different trust levels, and a UI that can only look cannot
damage a cluster if it is exposed through an Ingress. Not yet implemented.

### D-375 — The kustomize UI authenticates against the cluster, not a Blong login realm

> _2026-10-05 · realm/blong-kustomize · active · sha256:4e7162b27b32_

Chosen with the user on 2026-10-05 over loading blong-login plus blong-access-mock: the cluster
already holds the identities, and a second user store would be a second source of truth. The portal
login form takes a service-account token in the password field; the realm validates it with a
Kubernetes TokenReview and then asks a SubjectAccessReview whether that identity may reconcile. The
service-account name is pre-filled or not asked for, because the token is the credential. The form
gains a help affordance revealing kubectl create token and the token field of a
service-account-token Secret. The k8s adapter cannot reach authentication.k8s.io or
authorization.k8s.io yet, so that gap has to close first.

### D-376 — The kustomize UI logs in with a service-account token the cluster verifies

> _2026-10-05 · realm/blong-kustomize · active · sha256:8049e7d49c19_

The portal refuses to render a page without a token, so the realm answers login.token.create itself
instead of loading blong-login, which brings a user store this realm has no database for. The
password field carries a Kubernetes service-account token; a TokenReview says whose it is and a
SubjectAccessReview says whether that identity may create the suite's custom resource, and the
form's username is ignored because the review is what names the caller. The token that comes back is
the one presented: minting a second credential would add a second expiry for no gain. Recorded
openly is what this does not do: the gateway's methods run as the process's own service account, so
reads are protected by the Ingress and the process RBAC rather than by the caller's token. The tree
therefore owes the UI service account permission to create the two reviews, which is what
system:auth-delegator grants.

### D-377 — Port config path is realm.port.property: rename the kustomize port to deploy

> _2026-10-05 · realm/blong-kustomize · active · sha256:10f5d88b612a_

A port is handed only `mergedConfig[realm][port]`, so its config path is `<realm>.<port>.<property>`
and an override addressed one level too shallow is dropped in silence. With the port named after its
realm, that path read `kustomize.kustomize.outputDir`, which looks like a mistake, so
`orchestrator/kustomize.ts` was renamed to `orchestrator/deploy.ts`. The port id is now
`kustomize.deploy`; the handler namespace stays `kustomize` because the activation sets it, so no
handler wire name changed. Renaming again — for example to `plan`, `tree` or `suite` — touches only
the file name, the config path and the docs.

### D-379 — A CR names what a tenant may change, the config keeps the rest

> _2026-10-05 · realm/blong-kustomize · active · sha256:ebc671bb40b1_

A reconcile pass derives its plan from the CR, and a CR can only carry what a tenant is allowed to
decide: the suite, the version, the framework image, the profile, the volume, the external services,
the UI, the entry and the intents. Everything else — whether the tree ships the CRD, whether it
ships an operator — is the installers decision and stays with the config the process loaded. The
consequence is a rule about where a suite writes those settings: they belong in the default block,
not under the k8s block that generates the tree, because the operator is a serving process that runs
the microservice intent and re-derives the same plan. A setting that lives only under k8s is
invisible to the operator, and the pass then reports objects it does not manage as obsolete.

### D-380 — The operator is granted rights per tenant, in writing

> _2026-10-05 · realm/blong-kustomize · active · sha256:8b3b950b0d99_

One operator serves every suite the cluster declares, so it reads BlongDeployments cluster-wide, but
it must not write cluster-wide: a tenant that wants a suite grants the operators ServiceAccount a
Role and RoleBinding in its own namespace, and the documentation owes a pair of objects to copy and
paste rather than a paragraph. The generated Role stays what it is, scoped to the namespace the
operator is installed in, so installing an operator never widens privileges by itself. Chosen over a
ClusterRole with namespaced write verbs, which would have been the smallest change to run and the
widest blast radius, and over one operator per namespace, which would not have needed the question
at all.

### D-381 — The watch runs in a handler, so the port only starts it

> _2026-10-05 · realm/blong-kustomize · active · sha256:bd0baa80d6ba_

A stream cannot be handed back over the deploy port's request path, where the reply is replaced by
null (T-225, T-227), so the watch lives in kustomize.watch.run and the controller calls it through
the handler proxy, which is a local call. The port keeps its resync interval as the fallback trigger
and starts the handler when controller.watch is on, which is the default whenever the plan comes
from a CR: waiting out an interval for a change someone just applied is the wrong default. The
handler reconciles with the settings the controller was started with, so watch changes when a pass
happens, never what a pass may do, and one watch serves every namespace because a BlongDeployment is
reconciled where it was declared.

### D-382 — The operator reports its phase and its last pass in the CR status

> _2026-10-05 · realm/blong-kustomize · active · sha256:87e2856f21f7_

kustomize.status.edit writes status through the status subresource with one JSON patch operation,
add on /status, which replaces the member whether or not it exists; the CRD declares every field the
status holds, so naming them all costs nothing. The phase is Failed when a step failed, Ready when
every Deployment the plan wants reports an available replica, and Progressing otherwise, and it is
written only by a pass that could have changed the cluster, because a read-only pass claims nothing.
The counts travel as lastResult so a reader can tell a stale status from a fresh one, and the write
is answered rather than thrown: the work it describes is already done, and a pass should not fail
because it could not describe itself.

### D-383 — The rights objects are install-owned, not reconciled

> _2026-10-05 · realm/blong-kustomize · active · sha256:9f68ad2af248_

The first pass from the pod died on clusterroles.rbac.authorization.k8s.io is forbidden for the
ServiceAccount it runs as: the plan carries the Role, RoleBinding, ClusterRole and
ClusterRoleBinding the operator runs with, and the reconcile tried to apply them. They joined
INSTALL_OWNED_KINDS beside the CRD and the ServiceAccount, because reconciling the objects that
grant the operator its rights would let it widen them, and the cluster refuses it anyway. The
managed set drops to the workloads it owns — ten objects — and a change to those rights now needs
the install, which is also exactly what a second tenant copies.

### D-384 — The watch ignores the status churn it causes itself

> _2026-10-05 · realm/blong-kustomize · active · sha256:dd84acb7caee_

Writing the status modifies the CR the watch follows, so watching every change made the loop wake on
its own report: the first in-cluster run reconciled five times in a second. The watch now tracks
each CR metadata.generation and triggers only when it moves, which is the standard spec-change
signal and the only change a pass exists to answer; a CR the list did not carry is new and is
triggered without a comparison. Measured after the fix: two passes in seventy-five seconds, one per
renewal, which is the resync.

### D-386 — A retry is a new Job, not the removal of the failed one

> _2026-10-06 · realm/blong-kustomize · active · sha256:5fdf6b0acfae_

Schema and seed Jobs are named per suite version, and a retry gets a new name rather than deleting
the failed Job. A Job spec is immutable, so D-378 solved the refused re-apply by removing the failed
one, which also erased the logs of the failure that caused the retry; naming solves the same problem
and keeps the evidence. The pass looks for the current attempt, the failed one stays for inspection,
and retention keeps three attempts per version, failures included, labelled after the volumes and
pruned by the operator.

### D-387 — One Ingress per host, named after the host

> _2026-10-06 · realm/blong-kustomize · active · sha256:67b8c99d9bf8_

An Ingress is grouped by host rather than by deployment: named after the host as a DNS label
(ui-example-test for ui.example.test), carrying every path that host serves, the UI at its
configured path and a webhook at its prefix. A host is what a certificate and a DNS record belong
to, so it is the unit to group by, and a suffix like -ui names the one thing the object is not,
since it can front a webhook or an API just as well.

### D-388 — One statically named operator per cluster

> _2026-10-06 · realm/blong-kustomize · active · sha256:94bf719f8464_

The operator is one blong-operator Deployment in a fixed namespace for the whole cluster, not one
per suite as the tree emits today: a cluster-scoped ClusterRole and ClusterRoleBinding for the CR
and its status, and a Role with its RoleBinding per tenant, which is the pair the RBAC section
already documents for a second tenant. The code was already written this way, the watch being
cluster-wide, so only the manifests move. Static names are the point: a suite name in an object name
is what forces discovery before automation.

### D-389 — A group profile is a map of selectors, not a naming convention

> _2026-10-06 · realm/blong-kustomize · active · sha256:82878f81bef4_

The group deployment profile takes a groups map in the suite deploy config, each entry a
comma-separated list of realm.layer selectors, so a group is written in the vocabulary the planner
already speaks and a realm named by no group keeps its own deployment. That is what separates group
from custom: there the unlisted selectors still get grouped, here everything has to be listed. A
profile name the planner does not know must fail loudly rather than fall through to monolith, which
is what happens today.

### D-393 — The explicit profile map is group, and custom goes with it

> _2026-10-06 · realm/blong-kustomize · active · sha256:67ba19b26a5b_

The deployment profiles end up as four names: namespace, realm as the default, group and monolith.
custom is not a fifth, because the map it takes is the map group takes, so the case in the planner
is renamed and its services key becomes groups in the suite config, in the CRD schema and in the
prose. Keeping both would mean two spellings of one idea and a reader wondering which one the map
belongs to; the map decides the grouping on its own, with no implicit per-realm fallback, which is
what makes the single name honest.

### D-394 — Selectors moved from name to instance, labels to the standard meanings

> _2026-10-06 · realm/blong-kustomize · active · sha256:cd6ead24634b_

The tree's labels now carry the standard meanings: name is the application, which here is the suite,
version is the suite version, instance is one deployment, part-of is the suite and managed-by is
blong-kustomize. That forced every selector off name, which was the deployment, the namespace
Service, the http Service, the operator, the seed and migration Jobs and the cache DaemonSet, and
onto instance plus part-of, because a label that names the application cannot also pick out one of
its processes the moment a second deployment exists. Two costs came with it: changing a selector
replaces each pod once, so it had to land before the release pipeline is trusted, and every object's
blong.io/spec-hash changes, so the next apply patches the objects it owns instead of leaving them
alone.

### D-395 — The operator loads the target suite, it does not hold it

> _2026-10-06 · realm/blong-kustomize · active · sha256:951719729647_

The kustomize realm is a generator that loads a suite and does not start it: point Blong at any
suite's entry point and it derives that suite's kustomization tree, writes it and exits, which is
what the k8s intent already does. The controller half does not follow that model yet:
kustomizeReconcileRun.ts:235 computes its plan with planFromRegistry(registryView(self.registry),
options), so the pass assumes the operator's own loaded registry is the suite being deployed, and
the CR contributes only options. That assumption is true only when the operator runs from the
deployed suite's own artifact, which is why the tree emits one operator per suite today, and it is
also visible in the manifest, whose Deployment mounts that same suite volume read-only. One operator
per cluster becomes correct once the pass takes its plan from a load of the target suite's artifact
instead: a short-lived child process per CR, one running the k8s intent on that suite's entry, with
the artifact named by the CR's spec.suiteVolume.artifact, fetched by URL or read from a mounted
path. A second in-process load is the wrong route, because one process would then hold two
registries, one log, one cluster service and one exit policy. The consequence for the tree is that
it stops emitting the operator altogether: the operator is installed once per cluster, so the tree
carries the CRD and the CR and nothing of the operator.

### D-396 — The operator applies the tree, the child only generates

> _2026-10-06 · realm/blong-kustomize · active · sha256:f12ab0f6f4b9_

The per-CR child process loads the target suite and writes its kustomization tree, and the operator
applies it, so the child never talks to the cluster and needs no ServiceAccount of its own. The RBAC
consequence is the one Q1 described: a Role and RoleBinding per tenant namespace bound to the single
operator ServiceAccount, granting exactly the kinds the tree carries, plus one cluster-scoped
ClusterRole and ClusterRoleBinding for the CR and its status. One detail follows from the tree
itself: it contains the namespace object, so the ClusterRole also has to allow creating that
namespace, or the apply skips it and onboarding creates it instead.

### D-397 — The operator install tree is generated by the realm itself

> _2026-10-06 · realm/blong-kustomize · active · sha256:58fb069a781e_

The operator Deployment, its ServiceAccount and RBAC and the CRD are generated by the kustomize
realm from a kustomize-only entry beside it, so no new package is needed and the realm dogfoods its
own generator. The install tree is committed beside the realm and applied once per cluster, while a
suite tree stops carrying any of it and keeps only the CR. A separate suite package would have added
a pipeline for a manifest set the realm can already emit.

### D-398 — The operator fetches tenant artifacts by URL and caches them

> _2026-10-06 · realm/blong-kustomize · active · sha256:7af5596dd482_

A CR names its artifact in spec.suiteVolume.artifact, and the operator fetches a url into a cache
directory on a PVC keyed by suite and version, falling back to a path when the artifact is local to
a node. The cache is what makes the same pass work on a watch event and on the interval, and the
fallback keeps the local path form working for a runbook that unpacks the artifact by hand.

### D-399 — Profiles: realm is the default and namespace is the finest split

> _2026-10-06 · realm/blong-kustomize · active · sha256:7425df5a83cf_

After the rework the default profile is realm, one deployment per realm, and the names are
namespace, realm, group and monolith: namespace splits one deployment per orchestrator namespace,
group takes the explicit map of deployment name to realm.layer selectors, monolith puts everything
in one process, and layer and custom are gone. The default moving from monolith to realm is
deliberate, and the snapshots carry the old shape, so they move in the same change as the code.

### D-400 — The operator keeps three Job attempts per suite version

> _2026-10-06 · realm/blong-kustomize · active · sha256:2df7d6e2b083_

Schema and seed Jobs are pruned by the operator, which keeps three attempts per suite version,
failures included, on the same value the volumes use (suiteVolume.retention). A failed attempt stays
for inspection instead of being removed, which is what lets a retry be a new Job under a new name,
and the retained attempts become the history a failed deploy is read from.

### D-401 — The deployment UI bundle ships inside the artifact

> _2026-10-06 · realm/blong-kustomize · active · sha256:caee1f183441_

The built UI bundle is part of the published artifact and is served by the suite own gateway under
the static prefix, so one artifact carries both the processes and the UI they expose and there is
nothing else to publish. Building it stays in CI, and authentication stays where it is today, at the
Ingress in front.

### D-402 — A realm role decides what it is in a deployment

> _2026-10-06 · realm/blong-kustomize · active · sha256:c7ad85050d10_

Every deployment question now starts from a realm role: service becomes a process of its own and
owns the namespaces its orchestrators answer for, companion is carried by every process and owns
none, both is carried everywhere and also owns a process, and none is not deployed at all. A realm
declares its role in its own activation k8s block, which is the self-contained-components rule the
rest of the realm follows, and the suite deploy config can override it for realms that do not
declare one yet. An unknown realm is a service, so a new realm is deployed without anyone
remembering to say so. The suite config names srv as a companion because the DB adapter and subject
orchestrator pair repeats in every microservice, core and access as both because a library realm
must be in-process everywhere and still own the namespace the admin API is reached through, and
codec, blong and kustomize as none.

### D-403 — A namespace Service is only published for a deployable realm

> _2026-10-06 · realm/blong-kustomize · active · sha256:64fbf72b6c77_

A Service is published for the namespaces of a realm whose role is service or both, never for a
companion, because a companion is in every process and a Service naming an owner chosen from several
deployments that can all answer the call would be arbitrary. That is what makes IService.deployment
a real owner, and it is the other half of why core and access are both rather than companion: they
have to own the namespace the front end reaches, while every other process carries a copy so calls
into them resolve in-process. One shared namespace is deliberate: the subject namespace is
contributed by srv and reached in-process everywhere, so its Service exists for a caller that lacks
the handlers and is otherwise unused.

### D-404 — A namespace is attributed to a realm by name

> _2026-10-06 · realm/blong-kustomize · active · sha256:482c7f6f7c77_

A Service is published for a namespace only when a deployable realm owns it, and the owner is
decided from the namespace name rather than from the port that declares it: a shared orchestrator
declares the namespaces of every realm it carries, so srv.subject answers for subject, access and
marine at once, and reading the owner off that port pointed the access Service at whichever realm
loaded the port. The owner is then the realm own process, taken from the profile split and not from
the first deployment that includes the realm, because a companion and a both realm are carried by
every process: asking that question resolved access to the core deployment. A namespace that only
companions declare publishes nothing, and one a profile deliberately left out, as a group map does,
is skipped instead of redirected to an arbitrary deployment.

### D-405 — A port id names a realm by its child, a group by its realm

> _2026-10-06 · realm/blong-kustomize · active · sha256:c7921c072949_

The same realm is spelled two ways in one registry: a port id uses the name of the child that loaded
it (srv.subject, where the suite child is called srv) while a handler group uses the realm own name
(server.orchestrator, where the framework realm is registered as server). Anything keyed by realm
has to pick one spelling and say which: the role map and the plan selectors use the realm spelling,
which is why the suite config declares server as the companion and not srv, and why a role declared
on a port has to be looked up under the port spelling. This mismatch is what made the first owner
rule look reasonable while being wrong.

### D-406 — The k8s intent reads the deployment realm set, and layers travel as args

> _2026-10-06 · realm/blong-kustomize · active · sha256:586c8fe97c72_

The k8s intent plans a deployment, so it now merges the microservice config blocks of the suite and
the realms (activeConfigs in core/blong-gogo/src/load.ts): without it a suite that declares a realm
under microservice only, as every suite here does, planned a tree missing that realm entirely, and
the realm profile tree held access and core while marine and login were absent. Nothing is served
either way, the k8s block still turns the gateway and the RPC server off and re-asserts that after
the merge, but it did expose that a library can require a gateway to exist: blong-login token
library called gateway.config() and died with a TypeError there, so it now treats a missing gateway
as absent public keys. The layer set of a process travels in its container args as one flag per
selector, --realm.layer, rather than in a BLONG_LAYERS environment variable: that is the vocabulary
layer activation already speaks, it is per container rather than per deployment shared, and nothing
in the framework read the variable anyway.

### D-408 — The tree for a CR is written by a child that loads that suite

> _2026-10-06 · realm/blong-kustomize · active · sha256:39516b2d5a3d_

A reconcile pass has two origins and they differ in where the tree comes from. From the registry it
plans in-process, because that process is the suite. From a CR it does not: the operator is
installed once and reconciles suites it does not hold, so kustomize.suite.generate fetches the
artifact the CR names (cached per suite and version, D-398), writes the CR spec beside the output
directory, and runs the CLI this process was launched with — the framework binary named by the
process arguments, so the version matches — over the artifact own entry with the k8s intent, passing
the spec file, the output directory and the tenant namespace, which a CR carries in metadata rather
than in spec. The child only writes; the operator reads the tree back and applies it, so the child
never needs cluster access. Two things this cost: the k8s port generates on startup and so had to
read the spec as well, which the first end-to-end run showed by planning a tree with no trace of the
CR in it, and reading a tree back has to parse every file, because a kustomization is an object in
the tree and classifying it by name turned it into text.

### D-409 — One install tree for the operator, bindings in every suite tree

> _2026-10-06 · realm/blong-kustomize · active · sha256:69d8964af3bc_

The operator is one process per cluster, so its own tree is generated from operator-entry.ts with
install true and carries what a cluster is given once: the blong-system namespace, the claim its
artifact cache sits on, the realm own artifact volume with its prefetch or seed step, the
blong-operator Deployment mounting both, its ServiceAccount with a namespaced Role and RoleBinding,
the cluster-scoped pair for the CR and its status, and the CRD, which is cluster-scoped and so
cannot be shipped by every suite without two suites racing to define it. A suite tree therefore
carries no operator and no CRD at all: what it carries is the bindings the operator is granted in
that suite namespace, bound to the operator ServiceAccount, and its own CR at the root of the tree.
The config switch that used to enable a per-suite operator is gone, because a suite running its own
operator is no longer a shape this realm has. Two naming rules fell out of the same idea: the UI
auth-review role is one object for the cluster while its binding stays per suite, since the rules
are shared and the subject is not, and a document at the root of the tree is not a folder, which the
writer learned when it tried to create a directory where the CR file goes.

### D-410 — Constant names inside a suite namespace, suite names outside it

> _2026-10-06 · realm/blong-kustomize · active · sha256:336c627178d9_

A suite tree now repeats constants for everything it puts in its own namespace: the ServiceAccount
blong, the Role and RoleBinding jobs, the cache DaemonSet cache, the Service http and the Secret
ui-auth that the UI's basic authentication points at. Anything cluster-scoped keeps the suite name,
because two suites share a cluster and that is where two instances really do coexist: the CR, the
ClusterRoleBinding for the auth reviews and the namespaces a suite declares. A constant is what
makes an upgrade a patch rather than an add-then-delete, and the price is that every reference to
the name has to move in the same commit. Both trees declare the identity their own pods run as
through treeServiceAccount, because the operator's install tree has no suite identity and a suite
tree has none of the operator's. The cache DaemonSet was deliberately left without the version in
its name: unlike a Job it updates in place, and the version label is what replaces its pods.

### D-411 — release replaces prod, and it is the only block that silences refs

> _2026-10-06 · realm/blong-kustomize · active · sha256:e57bcad77d44_

The framework had a prod block, copied by every deployment that wanted one. It is now release: the
single block uat, staging and production share, so the configuration tested is the configuration
shipped. No alias is kept, and nothing needed one, because no realm or suite declared a prod block
of its own; the four places that named the intent were the framework config, the CLI help, the
concepts and rationale intent documents, and this repository's router instructions. The block also
carries the two switches that make a released stdout quiet: log.cluster.enabled false, which was
already there, and log.refs false, which is new. log.impl is deliberately left unset under release,
so the semantic package is never imported at all: the references it would render are the ones being
suppressed. The refs switch suppresses printing only: JSON mode and the retained store still carry
the references, so a process that prints plainly can still be resolved against by one that does not.

### D-412 — The rc Secrets are named after the file and keyed by its basename

> _2026-10-06 · realm/blong-kustomize · active · sha256:e61d30750263_

The two configuration files a cluster can supply are mounted from optional Secrets whose names are
constants, blong-releaserc for the realm-managed one at the developer's own home path and
blong-releaserc-etc for the user-managed one at the system path. Constants work because each file
has one home per namespace and the namespace already separates one suite from another. The mounts
use subPath, so the Secret's key is the file's basename, which is the convention whoever creates the
Secret has to follow; mounting the volume at the file's directory instead would hide everything else
in that directory, and mounting the volume at the file's path would produce a directory in the
file's place. A subPath mount is not updated in place, which is exactly what a file read once at
startup wants; the operator reads the same two files because it runs the realm.

### D-413 — The release rc pair is the existing intent-suffix source

> _2026-10-06 · realm/blong-kustomize · active · sha256:5716f38a99c2_

A released process reads /etc/blong_releaserc and HOME/.blong_releaserc with no release-specific
code at all, because rc appends rc to the name it is given and the framework already calls rc with
blong plus an underscore plus the trailing intent as the suffix. The pair is therefore the same
mechanism as the developer's .blong_devrc, which is what makes the two mounted Secrets a release
override rather than a third place settings can hide. Two wrong readings came before this one and
both are worth remembering: a grep for blongrc and releaserc concluded that nothing in the framework
read an rc file, when the names are composed at the call site and never appear as literals; and the
fix was first written as a third rc call named blong_releaser, which resolves to blong_releaserrc
and is therefore dead code that looks correct. What did need changing is that the intents reach
blong-config through env, so that a released process has release as its trailing intent instead of
the default dev. Two consequences for the release pipeline: release must be passed last for the pair
to be read, and the spec of an intent-suffix source is the framework's existing one, so nobody
should add a source for a name a suffix already produces. rc also captures HOME at module scope, so
a test that points it at a temporary home has to set HOME before the first import that reaches rc;
releaseRc.test.ts is that file and says so.

### D-414 — CRD defaults come from the planner's own constants

> _2026-10-06 · realm/blong-kustomize · active · sha256:5d19e29fdb3d_

The BlongDeployment CRD now declares real defaults for the five fields a CR may omit: profile realm,
intents the suite defaults, the ui path a slash, the volume backend auto and retention three. Each
is the planner's constant, exported for the CRD to use instead of being written a second time,
because the two mechanisms that read a CR are different and both must agree: the API server fills
the CRD defaults in when a CR is applied to a cluster, and a CR read as a file, which is what the
operator does, has no defaults applied at all and falls back on the planner. A test makes both
shapes of the same declaration and asserts the generated trees are byte-identical, which is stronger
than asserting the values, because it fails the moment one side gains a field the other does not
have. The volume backend also gained the auto value it had always resolved: an omitted backend and
auto mean the same thing, shared when a storage class or a provider is named and nodeLocal
otherwise, and the enum now says so.

### D-415 — The suite version is found, and it is not the framework version

> _2026-10-06 · realm/blong-kustomize · active · sha256:399ca119165f_

The standard app.kubernetes.io/version label used to be fed by the same field as the image tag, so
every generated object reported the blong-gogo it was built against as if it were the application,
and changing the framework version silently restated the suite version. The two are now separate:
minFrameworkVersion is the image tag and nothing else, and the label comes from suiteVersion, which
reads suite.version first, then the manifest of the package the generator is running from, then the
manifest beside the plan entry, then the string latest. The first source is the ordinary one, and a
suite gets it from its own package.json: blong-suite's config spelled version 1 while its package
said 1.13.0, which is exactly the repetition this removes. The fallback is what the operator's own
install tree uses, because that tree has no suite config at all and its app is this realm; the
discovery is by package rather than by argument, since argv one is the bin the loader was started
with and not the entry, which cost one detour. Two consequences worth knowing: the artifact path and
the claim name follow the same version, so a suite that starts reporting its package version deploys
into a new version directory rather than reusing the old one, and the snapshot's tree pins a version
in its spec so that bumping this realm's package does not move the snapshot.

### D-416 — F's remaining half is an interface change, deferred to the user

> _2026-10-06 · realm/blong-kustomize · active · sha256:e8efb57dd458_

Two implementation choices inside F item 2 were taken as far as they can go without touching a
published interface: the CRD defaults and the version split are landed and verified, and the
remaining two, dropping spec.suite in favour of metadata.name and moving entry, intents and the
image out of the CR, are recorded as todos with their recommendations rather than applied. The
reason is that both change what a CRD already in a cluster accepts, and the user, who reviews the
interface, was away when they were reached: my instructions say to stop and state the decision when
it is critical and the user cannot answer. The plan's direction is not in question, only its shape,
so whoever picks the work up has the arguments in the todo and can apply them without re-deriving
them.

### D-417 — A deploy Job is named after what it runs, not after the suite

> _2026-10-06 · realm/blong-kustomize · active · sha256:bf484d19382a_

The seed and migrate Jobs are named suite-step-version-hash now, where the hash covers what the Job
runs: the step, the suite, the version, the image, the framework version, the entry, the intents and
whether the suite has a database. The reason is that a Job spec is immutable, so a changed attempt
cannot be applied over an old one and a different name is how the change arrives. That replaces the
old answer, which was to delete a failed Job so the next one could be created, and which deleted the
evidence with it: a failed attempt now stays for its logs and the retry is simply another object.
The hash is taken over the inputs rather than over the object the Job becomes, because the name is
the hash output and cannot also be an input, and it is deterministic, so regenerating the same plan
produces the same name and an ordinary re-apply is not mistaken for a new attempt. Both Jobs also
carry the same two labels the volumes do, the suite version and the retention count, so one prune
can work from either. The tree's deployer file is named after the Job, so a reader looking for the
object finds it by the name the cluster shows.

### D-418 — A failed Job stays, and older attempts retire by retention

> _2026-10-06 · realm/blong-kustomize · active · sha256:1d04094ea589_

The pass no longer removes a Job that failed. It used to, because a Job spec is immutable and the
fixed name meant the next attempt could not be created until the old object was gone, which also
deleted the events and logs of the failure it had just reported. The name now carries the attempt,
so a retry is a different object and nothing has to be cleared; what a failed deploy leaves behind
is the evidence it is read from, and flaky behaviour is not erased by the pass that noticed it. The
other half is retirement: an older attempt is obsolete the moment a new one is generated, so Jobs
are not pruned by obsolescence the way other kinds are, and the policy that decides which of them
may go is a pure function beside the pass rather than a handler. It keeps retention minus one of
them, because the current attempt is in the tree and counts, and it reads the retention off the
objects themselves, because a CR-driven pass never sees the plan its tree came from while every
generated object carries the label.

### D-419 — A released suite serves its own UI from its artifact

> _2026-10-06 · realm/blong-kustomize · active · sha256:a22c862dae27_

The deployment UI needs no second Deployment and no Ingress of its own: the suite's gateway already
serves the API the Ingress points at, and the browser build inside the artifact can be served from
the same process at the prefix the build uses, which is /s in both the vite base and the static
plugin. Two changes made that declarable. The suite names the bundle root in its release block, next
to the entry path that already names where the artifact is mounted, and the static plugin now warns
and mounts nothing when the directory is not there instead of failing to become ready: a realm-only
suite has no browser build, and an API that refuses to start over a page nobody asked for is a worse
failure than a 404, so naming the path is safe before the pipeline that fills it exists. What is
genuinely missing is the build, which belongs to the release pipeline, and the k3d run is where a
real start can be watched for the plugin's warning. Worth knowing about the path: the version in the
plan's versioned form is the host-side view, since inside the process the artifact is already
mounted at its version.

### D-420 — A release announces itself through one seam or the other

> _2026-10-06 · realm/blong-kustomize · active · sha256:20f217923a6e_

kustomize.release.notify is the handler a release calls after it publishes an image and an artifact.
It writes a JSON patch to the CR at spec.version and, when the release moved them, at
spec.frameworkImage and spec.suiteVolume.artifact, and to nothing else: the entry, the intents and
the volume belong to the suite and to the tenant, so a release that rewrote them would be editing a
deployment it was not asked to edit. The order of the two seams is the part worth remembering. The
handler asks the GitOps seam first and returns when it pushes, because a cluster whose operator
watches a repository and a cluster whose operator watches a CR must not both be told, or two
operators converge on one suite. gitops.target is therefore the switch, and the answer names which
seam ran rather than only that something succeeded. The handler is unit tested where a cluster is
not needed, which means the assertions are about the shape of the answer and the order of the seams;
the patch itself is exercised where a cluster exists.

### D-421 — One operator replica is the contract, and no lease

> _2026-10-06 · realm/blong-kustomize · active · sha256:bc2a9d2d1d38_

A cluster runs one operator replica and the realm relies on that rather than on leader election. The
pass is idempotent, because it diffs the tree it built against the cluster and applies the
difference, so two passes leave the same cluster; the status write is a merge patch of the whole
status object, so the last of two identical writers leaves the same bytes; and the operator
converges on CR changes rather than on a clock, so a gap while a pod reschedules is tolerated. The
remaining overlap is a rolling update, which briefly runs two pods, and the idempotence is what
answers it. The knob is operator.replicas and resolveSuiteOperator defaults it to one, so a cluster
that raises it is choosing the overlap knowingly. A lease was considered and is recorded rather than
discarded: it would be a coordination.k8s.io Lease in the operator namespace that each replica tries
to hold and renew, with only the holder reconciling, as client-go's leader election does for every
controller. It needs get, create and update on leases, which the operator's ServiceAccount may not
have today, plus a renewal loop whose failure mode stops every replica at once, and a gate around
the pass. That is a real cost to answer a question this pass does not have.

### D-422 — More than one UI, each on its own host and behind its own deployment

> _2026-10-06 · realm/blong-kustomize · active · sha256:6acbd26631a1_

The user accepted option A for the UI host (the suite declares that it has a UI, the tenant names
the host in the CR) with one requirement added: the model must carry more than one hostname, because
a suite may publish more than one portal and each portal is backed by a different deployment. So the
single ISuiteUi holding one host, and the one hardwired gateway Service named http that every UI
path points at, become a list: each entry names its host, its path, its auth and the deployment it
fronts, and the generator emits one Service per portal beside the one Ingress per host it already
emits. This is breaking for the CRD, so it lands together with the profiles rework rather than on
its own, since one migration of the custom resource is cheaper than two. Left open deliberately:
whether two portals differ in content (each its own browser bundle) or only in address, because the
serving side is a gateway config of the whole suite today, so which process serves which bundle is a
separate decision rather than something the generator can settle.

### D-424 — A planning run detaches the database by configuration

> _2026-10-06 · realm/blong-kustomize · active · sha256:9132ac8c79e7_

The user's correction of my first fix for the database hang, and it was right on both counts. I had
put the rule in the framework adapter: the knex adapter skipped its startup work when the active
intents said the run only plans. The objection is that a framework adapter should not know what k8s
means, and the answer is a config key the owning realm sets: the knex adapter now honours connect:
false, and blong-server declares k8s: {connect: false} for the shared srv.db beside its dev, ci,
upgrade and microservice blocks. That keeps the policy where the knowledge is, lets a realm whose
generator really reads the database override it for the intent instead of working around it, and
leaves the framework with a key rather than an intent name. The refinement the naive version of the
suggestion would have missed: the adapter has to keep loading. plan.ts derives suite.database from
the registry (view.ports.some(port => port.id.endsWith('.db'))), and the tree owes such a suite a
migration Job, so an adapter unloaded for the intent would remove that step in silence. connect:
false registers the port and skips every query, which is why the detached run's tree is
byte-identical to one generated with the db port disabled outright: the plan is unchanged and only
the connection is gone.

### D-427 — The attempt name hashes resolved inputs, not optional CR fields

> _2026-10-07 · realm/blong-kustomize · active · sha256:2f2c5346ec51_

The second was chosen: migrationArgs already spells the intents out with the defaults applied, so
the argv alone identifies the attempt and the separate intents field was dropped from the hash.
Reconsider only if a CR field that reaches jobName stops being derivable from the argv.

### D-430 — Namespace Services are added beside the realm Services

> _2026-10-07 · realm/blong-kustomize · active · sha256:7a719764dab4_

Before that lands, the resolver itself needs checking: the failing lookup named rpc-subject, which
ResolutionK8s never builds (it strips the prefix and answers name.namespace.domain), so the
component was not on the kubernetes implementation at all when the Job ran. A Service for the
namespace fixes the second half only if the first half is real.

### D-436 — A CLI declares the layer folders its cli run needs

> _2026-10-07 · realm/blong-kustomize · active · sha256:b37b5c9b2a9f_

The cli intent is named by no entry of WELL_KNOWN_LAYERS, so a package that ships a command declares
which layer folders that command runs with, in the cli block of the realm whose handlers it
dispatches: blong-kustomize names error, adapter and orchestrator, kukum names error and
orchestrator, and the demo text realm names orchestrator alone. Declaring it on the realm rather
than in the CLI options follows D-433 - the realm says what it is - and keeps CliOptions.intents at
its `['cli']` default, which every realm CLI shares. A folder a command has no use for is left out
rather than switched off, and a command that delegates its work to a child process re-running the
framework with the k8s intent names only what its own process loads.

### D-437 — The registry holds the per-realm config map by reference

> _2026-10-07 · realm/blong-kustomize · active · sha256:51f28df756b7_

D-433 recorded what each realm declares about itself in a map and merged a copy of it into the
registry config, which cannot work: a realm loads after the config of the realm whose child it is
has merged, so the copy held the root and nothing else, every realm read as absent, and the planner
quietly placed every realm as a service of its own, including the ones that had declared companion
or none. The map is now handed to the registry by reference through setRealmConfig and read by
describe realmConfig, so a realm that loads later is visible. Found only in a cluster: the realm
tests had no other realm loaded, so a vacuous assertion hid it, and the generated suite tree is what
showed eight deployments instead of four.

### D-441 — The gateway pair travels as an rc document, mounted under the pod home

> _2026-10-07 · realm/blong-kustomize · active · sha256:3a31c22280c4_

The pair now travels as configuration rather than as two variables of the framework own choosing:
the Secret gateway-keys holds one key, config, whose value is an rc document naming gateway.sign,
gateway.encrypt and the same pair under remote.client, and every serving container mounts it as a
directory at /home/node/.config/blong_release/, where rc reads HOME/.config/blong_release/config.
The realm names the Secret and the deployment creates it, kustomize.gatewayKeysEnsure writes the
document, and the generator mounts a directory rather than a subPath file so that a missing Secret
leaves an empty directory instead of a directory sitting where a file is expected. The framework
keeps its fallback: with nothing configured the gateway generates a pair for itself, writes it back
to config and warns.

### D-445 — The build cache is kept one generation deep, pruned by age

> _2026-10-07 · realm/blong-kustomize · active · sha256:b0ed16b053ec_

Buildah makes the stage images of a multi-stage build dangling, and that same set is the layer cache
for the next build, so bounding the disk and keeping the build fast pull in opposite directions. The
choice is to keep one generation. The epoch is taken before `podman build`, and the prune afterwards
drops dangling images older than that run: the chain just built stands, the superseded generations
the next build cannot reuse go. Measured on this host, a cold build takes 138 seconds and reports
four cache hits, while the same build run after the retention takes 9 seconds and reports
seventy-two, with `rush install` and `rush deploy` both `Using cache`. The price is one generation
of about 6 GB, in place of the unbounded growth the cache-prune item recorded (F-425). Prune is also
left to protect the layers the live chain still references, so an older intermediate that a cached
step points at remains in the store — that is the retention working, not a leak.

### D-446 — Third-party service artifacts come from a YAML catalog in the realm

> _2026-10-08 · realm/blong-kustomize · active · sha256:8cc45daed9b6_

The third-party service artifacts are generated by blong-kustomize from a catalog rather than
shipped as a parallel set of manifests. A YAML descriptor per service under
`realm/blong-kustomize/services/` names the adapter it serves, the image and version, the storage,
the credentials and the ExternalName, and the descriptors are schema-validated at load. The set
follows the adapters a deployment activates, and the suite config may switch one off but cannot
switch on a service nothing uses. The adapted resources are a kustomize base per service with
overlays for the dev cluster and for a release deployment, published through the plan/spec/generator
path so plans, diffs and prunes carry them. Storage is a PVC whose class comes from config and
credentials are generated into a Secret unless config supplies its own, both overridable. The
hand-written manifests in `test/integration` stay where they are, for the adapter matrix; only the
kustomize-e2e job installs the generated set, which is what proves the generator end to end.
Keycloak's deployment and its plain init Job are owned now, while suite-specific realms, roles and
clients wait for D-433.

### D-447 — The reconcile timer stays a safety net, and the mle block stays as it is

> _2026-10-08 · realm/blong-kustomize · active · sha256:94f6e82a8301_

The operator's reconcile loop keeps both triggers in every mode: the watch handler remains the event
path, and the interval timer stays as a safety net even while a watch runs, rather than being
skipped in CR mode as it is today. The alternative — making each watch renewal reconcile the CRs it
listed, which would have removed the timer from CR mode and closed the blind spot in the same stroke
— was considered and rejected: a silent failure of the watch should still leave a pass happening,
and the timer is the cheaper guarantee. Two consequences belong to the work rather than to the
decision: the `if (watching) return;` guard in `startController` has to go, and the thing the safety
net actually does is weaker than it sounds, because a nameless pass reconciles only the first CR in
the configured namespace — so the timer should either walk every CR the CRD declares or the comment
should say it is a partial resync. The second item in that review — the repeated key assignment
block in `mle.ts` — is explained rather than changed, because the block is the publisher and not
duplication: `config.sign`/`config.encrypt` take the resolved material so a reader of that path gets
a key rather than a descriptor (D-441), and `config.public` keeps the public half under the name MLE
clients fetch it by, written from `mle.keys`, which is public-only material. That is why the route
and the login realm, which read the same value through `gateway.config()`, publish nothing private.
A change that derived `public` from the config's own pair instead was tried, verified on the
cluster, and then reverted: an MLE-proxied login against the unchanged framework answers 200 with a
token and no private member, while the change made that answer carry `d` for both halves. The real
gap was a guard, and `core/blong-gogo/src/mle.test.ts` now is it. F-427 records the misreading that
led there.

### D-450 — The operator loop sits beside the watch and its timer is documented

> _2026-10-08 · realm/blong-kustomize · active · sha256:88b2a76f270e_

`startController` moved from `orchestrator/deploy.ts` to `orchestrator/controller/operatorLoop.ts`,
which puts the file in a handler-group folder. A module there with no default export is reported by
`Watch.ts` as stray source, and one whose default is a bare function is classified as neither
handler nor library and ignored, so the loop carries a default export of itself with a comment
saying why. The interval timer now runs in both modes: the `if (watching) return;` guard is gone
because the interval is the safety net for a change the watch could not see. A nameless pass is a
partial resync, since the reconcile reads the first CR in the tenant namespace — written down rather
than closed, because closing it needs a list the loop cannot take: it has `request` and no adapter.

### D-451 — A deploy-time attempt is named after its container, whole

> _2026-10-08 · realm/blong-kustomize · active · sha256:d711efab9983_

The attempt name hashes the container the Job runs — image, entry, command line, mounts, resources —
rather than a hand-written list of the plan fields that feed it. The list was missing the resources,
so the first tree that added them could not be applied over the attempt already in the cluster: a
Job template is immutable, and the name is the only way a change reaches a cluster. Hashing the
container makes the two impossible to disagree, because the Job is built from the same value. The
cost is that every existing attempt name changes once, so a cluster runs the migration a second time
under the new name and keeps the old Job as evidence — the shape F-410 already described, and the
reason the doc says what the hash is for.

### D-453 — A watch-executed group pins through one helper with a fallback

> _2026-10-08 · realm/blong-kustomize · active · sha256:28203e18edd9_

The tree spec now takes its plans from `_fixtures.ts` and pins the configuration each generated
process is given with `assert.snapshot`, and because the dev server watch runner executes this group
without a snapshot context the pin goes through one `pin(assert, name, value)` helper that falls
back to asserting the structure was produced. The alternative considered was to implement the
context the runner lacks, and it was refused on a property of the store rather than on effort: TAP
keys a snapshot by the subtest titles the tap run produces, the dev server cannot reproduce those
titles, so a second store would be a second source of truth for the same pins and regenerating one
would not update the other. What that leaves is a step that pins nothing in the watch run, which the
helper says out loud instead of a `typeof` guard repeated at every call, and that stays open as its
own item. The cost was measured before deciding: restoring the staged store made both pins fail with
Snapshot entry not found, so the pins are load-bearing in the tap run.

### D-454 — Structure is pinned per step, not once at the end of the chain

> _2026-10-08 · realm/blong-kustomize · active · sha256:36ae23258727_

The tree spec pins each structure where the step built it, rather than with one `snapshot("*")`
marker at the end of the chain or `group(name, {autoSnapshot: true})`. Three reasons decided it.
Failure attribution: a marker snapshots the accumulated context, so a changed port and a changed Job
name arrive as one diff under one name, while a per-step pin says which structure moved. The
fallback: a marker is a no-op in the runner that has no snapshot context, where `pin` still asserts
the structure was produced, and `autoSnapshot` would pin the temporary directory every step returns.
And the shape of these steps: `autoSnapshot` is for a group whose steps already return their values,
which these do not — they return a directory handle and assert on their way. The cost is one name
per structure, which is what the assert messages used to carry. Two smaller notes from the same
work: a fixture read out of `lib` is typed `unknown`, so a step that keeps a plan in a variable says
`as IDeploymentPlan` where it is built, the price of injecting values instead of importing them; and
a snapshot publishes what a regex on serialized text hid, since the store now holds the mount paths
and the environment a pod is given.

### D-455 — A registry pass is refused when the process declares no suite entry

> _2026-10-08 · realm/blong-kustomize · active · sha256:4496f6add453_

The guard reads `options.entry`, which `planOptionsOf` takes from `config.suite.entry`, because a
registry pass is the statement "reconcile the suite this process is" and a process that declares no
entry has no suite to be: the failing run was this realm own CLI, whose config names no suite at
all, planning its own ports (`blong`, `codec`, `kustomize`) and deploying them into the namespace it
was handed (F-406). The alternatives in the entry were refused for cost rather than for taste:
requiring `--from` explicitly would break the ordinary in-process pass a deployed suite makes, and
narrowing by namespace would not help, because a namespace says where a pass may write and not
whether it has a suite to write. The risk accepted is a suite process whose config omits
`suite.entry` and that reconciles itself from its own registry: it is refused now, and the reason
names the flag to pass. The operator is unaffected, because its passes are CR-origin by
configuration.

### D-456 — The monolith setting rides the profile, on both command lines

> _2026-10-08 · realm/blong-kustomize · active · sha256:4c28565ddab3_

The generator emits `--remote.canSkipSocket=true` for a monolith profile and nothing otherwise, on
the deployment command line and on the migration step, because the setting is a statement about the
deployment shape and the tree is what knows the shape. Emitting it as a flag rather than as a
variable reuses the config path the loader already merges, and it keeps the two command lines equal
in kind: the intents are positional and every flag follows them, so the trailing positional that
names the rc file is still `release`, and the migration attempt name changes with the flag, which is
what makes a corrected command line a new attempt rather than an immutable Job that has to be
deleted (D-386). The cost is visible in the pinned args: the flag sits between the intents and the
layer selectors.

### D-457 — A service is implied by the adapter kinds a plan activates

> _2026-10-08 · realm/blong-kustomize · active · sha256:bf7943e13615_

The catalog decides three things, and each was a choice between two defensible shapes. A descriptor
is data under `services/`, validated at load with a closed schema, because a service is added by
adding a file and a misspelled field (`kind` for `kinds`) would otherwise generate nothing and say
nothing. Which services a deployment needs is read from the adapter kinds its ports carry — the
framework own vocabulary (`core/blong-gogo/src/adapter/server.ts`: knex, mongodb, redis, kafka,
vault, s3, keycloak, k8s) — rather than declared again in the suite config, because the two would
disagree the first time a realm activated an adapter; the suite may switch one off (it runs its own
installation) and may not switch one on for an adapter nothing activates, which is refused because
the workload would be one nothing dials. And the alias a realm config keeps naming is named after
the service (`mysql`), not after a host, so the workload can move namespace without a configuration
change; that alias is derived, not typed. The database list is read from the connections the plan
ports name, which is the same list the integration matrix init script spells out by hand — one place
that knows a schema name.

### D-458 — The stale subject Service was deleted by hand and the stuck rollouts reverted

> _2026-10-08 · realm/blong-kustomize · active · sha256:1cfcfaccc6f0_

The operator reported the subject Service obsolete (its spec-hash label is an older tree than the
live one) and deleted nothing, because a CR carries no prune and the pass deletes only when asked.
Deleting it by hand is what a prune pass would have done, and it is not what caused the crash loop.
The four deployments were then restarted to test whether the Service was the cause; all four lost
the same way, and rollout undo put the serving revisions back so the dev cluster stays usable. A
mass restart of a suite on a cold cluster is not a safe way to pick up a new artifact, since the
loading order it exposes is the one that fails.

### D-460 — A service base is a template the plan renders, not a kustomize overlay

> _2026-10-08 · realm/blong-kustomize · active · sha256:022afc42b87f_

The plan proposed `services/<name>/{base,overlays/{dev,release}}` with kustomize overlays varying
per intent, and the implementation does something narrower: a base is a Kubernetes document with
`${placeholder}` values (namespace, image, claimName, initConfigName, credentialsSecret), and the
generator substitutes what the plan holds for that service before it enters the tree. Overlays were
avoided because the tree is generated per pass and applied with a single `kubectl apply -k`, so
there is no second kustomize layer to read an overlay: the plan is already the per-tenant,
per-intent variation (its storage class, its databases, its namespace, its overrides), and a
placeholder the generator does not know is an error rather than a literal `${image}` reaching a
cluster. The consequence is that a base may not depend on kustomize features at all (no name
prefixes, patches or configMapGenerator references), which is why the generated Service and
ConfigMap are written by the generator beside the base rather than produced by it.

### D-461 — A pass deletes obsolete objects only in the suite's namespace

> _2026-10-09 · realm/blong-kustomize · active · sha256:f03817218642_

The operator reconciles a declaration, and a declaration that stops naming an object has to be able
to remove it — otherwise switching a service off is a promise rather than a fact. The scope is the
suite's namespace and nothing wider: the generated third-party services live in a namespace of their
own precisely so that a config edit cannot take a shared database with it, so the ExternalName
alias, which sits in the suite's namespace because that is where a realm's config dials it, is
deleted when its service is switched off, while the workload, claim and Service beside it are
reported as obsolete and left running for whoever owns that namespace to retire. The consequence of
that boundary is accepted in both directions: an external service a deployment chooses to place in
the suite's own namespace is deleted with everything else there, and prune is a setting of the pass
— on in the operator's Deployment, and available to any caller that asks for it.

### D-462 — A generated service's credentials are written beside the suite as well

> _2026-10-09 · realm/blong-kustomize · active · sha256:33073aa93df4_

A pod reads only the Secrets of its own namespace, and the alias a generated service publishes is
dialled from the suite's namespace — so a deployment that points at its generated database would
find the name answering and the password unreadable. The tree therefore writes the credentials
Secret twice: once in the service's namespace, where the workload reads it, and once in the suite's
namespace, where the deployment that dials the alias reads the same values. The values are derived
rather than random (suite, namespace, service and key), so the copy is the same on every pass and
needs no syncing: a rotation is a change to the derivation, which both copies follow when the tree
is applied. Only a Secret this realm generates is copied — one a deployment owns is theirs to place,
and this realm has no values to copy. D-461's boundary applies to the copy as well: it lives in the
suite's namespace, so switching the service off deletes it with the alias.

### D-463 — Placement is a typed override, passed through rather than interpreted

> _2026-10-09 · realm/blong-kustomize · active · sha256:5506b7f45eb0_

A deployment whose storage binds to one node has to name where a generated workload may run, and the
only place a node selector, a toleration or an affinity can live is the pod spec of the rendered
workload. The realm takes them as a typed placement object on the service override, in Kubernetes'
own shapes, and merges them into the pod spec shallowly — what the deployment names is the last
word, exactly as the labels beside it are stamped. The realm never reads their meaning: a toleration
belongs to the cluster's scheduler, and a realm that validated one would be a second, weaker copy of
the API. The config schema needs no entry, because the port declares additionalProperties and the
value of a service key is unconstrained, so nothing is dropped on the way in. Depth is deliberate: a
nested merge would let a base's affinity and a deployment's silently combine, and no base ships one.

### D-464 — The prune sweeps the kinds a suite can own, whether or not the tree names one

> _2026-10-09 · realm/blong-kustomize · active · sha256:2db64e5a126d_

The pass looked up only the resource types its tree named, which cannot see the object whose kind
left the tree: the credentials copy a switched-off service wrote into the suite's namespace is a
Secret, a tree with no Secret left builds no secret group, and the copy was orphaned by the pass
meant to remove it. So the sweep is the adapter's vocabulary minus the install-owned kinds. The
install-owned ones stay out for the reason they are skipped at apply time: an operator that swept
the Role it runs under could delete its own rights. Version-named objects, those carrying
blong.feasible.one/retention, are kept out of obsolescence pruning too, because their retirement is
a number another step reads.

### D-465 — The runbook is a library of handler-shaped steps driven by two thin CLIs

> _2026-10-09 · realm/blong-kustomize · active · sha256:dd332767952f_

The k3d scripts are TypeScript now, and the split is what makes them reusable rather than merely
shorter: scripts/lib holds one function per question with the machine passed in as {run, capture,
log}, which is the shape a realm handler takes, and the two entry points hold nothing but the
sequence, the flags and what the run prints. rules.ts is the decisions the shell wrote as grep and
`[[ ]]`, which is the only part a test can hold without a cluster, and it is covered by the
test.script.rules group. The developer cycle calls the runbook in-process instead of starting a
shell that starts the framework twice, and the compile step is node's own type stripping, so there
is no build to keep in step.

### D-466 — An init that has to call a server is a Job the deployment writes

> _2026-10-09 · realm/blong-kustomize · active · sha256:c27a992dcfbd_

A service that cannot be initialised by a file its workload mounts — Keycloak, whose realms, clients
and users are created by calling a running server — needs a step of its own. Which of the two shapes
a service is stays the descriptor answer (initJob in its values), because that is a fact about the
image rather than a preference; what the step does is the deployment own, supplied verbatim as
init.script in the service config, since this realm has no opinion about what a realm of Keycloak
contains. A deployment script is written as it arrives — no placeholder expansion, because it is not
a template, which is why it is carried apart from the descriptor initScript — and it is mounted and
run as a file rather than quoted into a command line, so what ran can be read back from the cluster.
The Job name carries a digest of the script because a Job spec cannot be changed, and a failed
attempt is left where it is, which is how a failed init is read.

### D-467 — Pods wait for the artifact marker, and the runbook re-fetches before it applies

> _2026-10-09 · realm/blong-kustomize · active · sha256:4d4d3c815d0d_

Two changes, one contract. Every pod that runs code from the suite volume — the suite Deployments,
the migration Job and the operator Deployment — now carries an init container that waits for
`.blong-artifact-ready`, and the path-source branch of `fetchCommand` writes that marker too,
because a copied tree is as whole as an unpacked one and a reader would otherwise wait forever. The
developer runbook then re-fetches _before_ it applies the tree and restarts only the processes after
it, because the fetch replaces the directory in place and a one-attempt step that started first
loses that race. Rejected: letting the migration Job retry, which hides a race instead of ordering
it; and skipping the re-fetch when the marker is present, which would break the local cycle, where a
rebuilt artifact keeps both its version and its URL.

### D-468 — A new identity means a new directory, so a volume is never rewritten in place

> _2026-10-09 · realm/blong-kustomize · active · sha256:c4d7ae81a571_

This is what the marker gate and the atomic swap were for. A new directory per identity means no
reader can be reading a tree that is being wiped, the notification the prefetch used to give is
gone, and the marker documents a whole directory for the pruner rather than holding a lock. The
`Directory` type on the consumers already keeps their pods Pending until the directory exists, which
is the only ordering the first fill needs.

### D-469 — A volume is identified by the artifact, filled per node

> _2026-10-09 · realm/blong-kustomize · active · sha256:a6e88afb0001_

The identity joins the version to an eight-character stamp taken from the artifact: a `digest` when
the publisher computes one (the runbook hashes the zip it wrote, and a release publishes the same
field) and a `deployedAt` when the caller stamps it, which is what a `path` artifact does instead of
costing a directory walk. It is always an input rather than the clock at generation, because the
operator regenerates the tree on every reconcile pass and a value read then would mint a new volume
and a new migration attempt every thirty seconds.

### D-470 — One Job per node fills the volume and prunes the retired ones

> _2026-10-09 · realm/blong-kustomize · active · sha256:1e894a454789_

The cache DaemonSet and its placeholder container are gone: the operator generates one Job per node,
pinned to that node and mounting its hostPath, which fetches into a staging directory, renames it
into place so no reader ever sees a partial tree, and then keeps the newest X directories under the
suite and deletes the rest. The order is the directory listing, because a digest has no recency, and
the retention is read at the fill rather than in the name: lowering it mints nothing and takes
effect the next time a node fills. Pruning at the fill rather than on every pass is the trade: a
pass that fills nothing has nothing new to retire.

### D-471 — Retention is two fields, and an attempt is named after the deploy

> _2026-10-09 · realm/blong-kustomize · active · sha256:d8200b37c13e_

The volume keeps three identities and the migration step keeps five attempts, each with its own
field and label, because the two are unrelated quantities: one is disk on every node and the other
is one Job. The migration attempt is named after the plan deploy stamp rather than after the shape
of its container, so a re-apply of the same artifact is idempotent, a changed artifact mints exactly
one attempt, and lowering the retention never mints one. The plan also carries the node list,
because the fill Jobs are per node: generation stays a pure function of the plan, at the cost of the
committed trees showing the node set their fixture names.

### D-475 — The tree is a committed base and a gitignored local overlay

> _2026-10-09 · realm/blong-kustomize · active · sha256:b12165b5a41c_

The owner chose a full split: system/kustomize/base/ is committed, holds nothing node- or
artifact-specific, and therefore changes only when the design does; system/kustomize/local/ sits
beside it, is gitignored, composes the base and carries what a deploy actually needs. The split is
decided by each object's name: one that names the artifact is instantiated from a base template
(D-477), one that carries a value the deploy owns stays in the base with a patch, and the fill
script travels inside the fill Job's template because it reads its settings from the environment, so
it is the same text for every node and needs neither a ConfigMap nor a mount. The result is a base
of 25 files a reviewer can read and an overlay of nine small ones, and the composed tree is
byte-identical to the flat one. It supersedes D-473's question about node names: they no longer
appear in the committed trees, and the same split removes the per-deploy churn of the identity
rewriting twenty files.

### D-476 — The fill makes the artifact's links relative

> _2026-10-09 · realm/blong-kustomize · active · sha256:1445691293e5_

Rush's create-links.js writes absolute links computed from the directory it runs in, which tied the
artifact to one place: a reader had to mount it at the path its links named, which is why the tree
borrowed a second mount of the node root (D-472) and why mounting the artifact at its own identity
path was next on the table (D-474). The owner chose the third way, and the fill now rewrites every
link as a relative one before it publishes the tree — one Node pass over the artifact, in both
commands, before the move in the staged fill. The artifact becomes a self-contained tree that reads
from wherever it is mounted: one mount at /opt/deploy/suite for every backend and identity, no
second mount, no per-deploy mount path, and every suite config that names a path inside the artifact
keeps working unchanged. Two checks made this safe: realpath and node are both in the framework
image, and a scan of a live artifact found no link whose target lies outside it.

### D-477 — The base carries templates the overlay instantiates

> _2026-10-09 · realm/blong-kustomize · active · sha256:2574e3f3e534_

The first split left the whole fill Job, the attempt Jobs and the declaration in the ignored
overlay, which answered the boundary question and not the review one: everything interesting about
those objects was invisible in the repository. They are now split by what a deploy owns. An object
whose _name_ names the artifact — a fill Job per node, an attempt per artifact, a claim per artifact
— cannot be patched into place, because no patch renames an object, so the base carries a template
per kind under base/templates/ with PLACEHOLDER where the deploy's values go, and the overlay one
small kustomization per instance that includes the template, appends the identity through nameSuffix
and patches the values back. An object that carries a _value_ rather than a name stays in the base
as an object: the Deployments and the declaration, each with a patch. The placement is decided by
the name rather than the path, which is the rule itself and also covers a claim that names nothing
(the operator's own artifact cache). The fill script was a ConfigMap for one turn, on the theory
that a shared script needs a shared file; the template is that file, so the script moved into it and
the Job lost a ConfigMap, a volume and a mount — the emitter writes a multi-line string as a block
scalar, so it reads as well in a Job as it did in a ConfigMap.

### D-486 — The flat tree writer stays; a test holds the split to it

> _2026-10-10 · realm/blong-kustomize · active · sha256:681cc01cb1e7_

The flat layout was to be dropped in favour of composing the split with kubectl kustomize, so no
code would maintain it. On reading it, the flat half is four lines over the same
serializeKustomizeTree the split writer already calls (writeKustomizeTree's flat branch and
writeSplitTree both serialize through it), so there is almost no duplicated code to remove, while
the reader is the operator: readKustomizeTree is its half of a generation that happened in another
process and compares the tree's object set with the cluster, which a base with patches cannot
answer. Composing there means the operator runs kubectl, and the framework image ships none, so the
binary would ride along in every realm process. I kept the writer and would pin the invariant
generator.ts states (the two are held together by kubectl kustomize) with a test that renders the
split's local overlay and compares the object set with the flat files. Choosing otherwise is a real
decision: it puts kubectl in the framework image.

### D-488 — Materialize the base in JS rather than running kustomize

> _2026-10-10 · realm/blong-kustomize · active · sha256:12b1cff48800_

Agreed. If the base is generated in dev or CI and only its overlay in the cluster, the operator
still has to apply and compare objects, and D-395 says it compares them with the cluster — which a
base with patches cannot answer without a composer. The chosen route is to materialize in JS: the
transforms that built the placeholders and the instances (withSuiteVolume, instantiate,
splitWorkload, splitDeclaration) run the other way, with the plan's values, over the objects the
base holds, so nothing new enters the image and what is committed is what runs. Reading the base
rather than rebuilding it from the plan is the point: it is what makes the deployed design the
committed one. Two checks keep the materializer honest: a round trip against the flat tree, object
for object, and the kustomize compose, which pins the overlay's own semantics. The alternative,
running kustomize, would put kubectl in the framework image every realm process shares.

### D-490 — The layout default lives in the realm's k8s activation

> _2026-10-10 · realm/blong-kustomize · active · sha256:87d49d0216c3_

Not where I expected: the framework's own intent blocks in core/blong-gogo/src/load.ts are typed to
the framework's components, so a realm key there is a TS2353, and the framework's k8s block says
nothing about a realm's config. The default belongs in the realm itself — k8s: {generateManifests:
true, layout: 'base'} in realm/blong-kustomize/orchestrator/deploy.ts, which is the self-contained
place a component's per-intent config goes, and which reaches every repository that runs a
generation rather than one suite's config. layout is also declared in that port's validation, so a
command line may set it and an undeclared value is no longer dropped in silence. The suite names
nothing now. The generator's own fallback stays flat, for an in-process caller that never activates
the k8s intent: that is the shape the realm's specs read back, and making the fallback base failed
five of them. The operator's child names its layout on both paths for the same reason the fallback
exists: with a shipped base it writes the overlay (local), without one the tree whole (flat) — a
pass applies what the child wrote, so it cannot take a default meant for repositories.

### D-491 — The install tree is swept by the operator's own CR pass

> _2026-10-10 · realm/blong-kustomize · active · sha256:9779c5593e1a_

The tenant's namespace is not the only one that piles up: an operator image is an identity, so every
rollout of the operator writes another fill Job per node into the namespace it is installed in, and
nothing reached them. Chosen instead of a CI or release step: the pass the operator runs anyway,
guarded by prune and by the CR origin, because the namespace is the operator's own and the operator
is the only process that sees it continuously. It never selects by name or by kind — only Jobs that
carry a retention label are candidates — so the install-owned RBAC, Deployment and Service beside
them stay out of reach, which is what keeps D-461's safety argument intact.

### D-492 — A pass's deletes cascade rather than orphan

> _2026-10-10 · realm/blong-kustomize · active · sha256:f4b744b8ba94_

A delete that says nothing about propagation leaves the choice to the API server, and for a Job that
meant the pods were orphaned rather than removed: a suite's namespace held 37 pods with no owner
reference against 7 Jobs, so nothing would ever collect them. Every delete the adapter issues now
names Background, which is what kubectl does — the owner goes, the collector takes the dependents,
and the call returns without waiting for them, which matters because these deletes happen inside a
reconcile pass. Foreground was rejected for that last reason and Orphan for the reason above. A
caller that needs another policy can name it in the params; nothing in the suite does.

### D-499 — A pass reads every object where it says it lives

> _2026-10-10 · realm/blong-kustomize · active · sha256:b18fdc848f79_

A pass reads every object where the object says it lives, not where the suite's workloads live. The
live listing is taken once per resource type _and_ namespace, and the replica count behind the phase
is read in the namespace each Deployment names — both derived from the objects the tree wants rather
than from a single 'the suite's namespace' constant. The reason is the shape of a suite: the
ExternalName alias sits in the tenant's namespace, but the service it points at — its workload,
claim, Service, init ConfigMap and credentials Secret — is provisioned in the services namespace,
which every suite on the cluster shares. Reading them in the tenant's namespace made them invisible,
so every pass reported them as `to create` and applied them again, and the claim among them came
back 422 (`spec is immutable after creation`) because a bound claim refuses a PUT — a CR that sat
`Failed` while the suite beside it was healthy, and a phase that could never be `Ready` even without
that, since the service's Deployment was counted as zero replicas for ever. What this does not
change: pruning still reaches only the tenant's namespace (D-461), so switching a service off
reports its workload obsolete and leaves it. A listing that fails — a namespace whose RBAC went with
it (F-461) — is reported as a step and the pass carries on, because what it cannot see should be
named rather than end the pass before it writes a status.

### D-502 — The sweep names what it listed, not only what it decided

> _2026-10-10 · realm/blong-kustomize · active · sha256:ee0c06961168_

One info line per pass now names what the sweep listed for every kind the tree no longer names, as
namespace/kind=count, and names any scope whose listing failed. The alternative - report only the
survivors the diff found - cannot tell an object the listing never returned from one that was never
listed, and that is exactly the question the surviving credentials Secret asks (T-317). The price is
one line per pass, accepted because the operator's log is what a reader has next to the artifact,
and because the counts in the CR cannot distinguish the two causes. It also turned out to be the
line that showed how few kinds a pass sweeps at all: only the four nothing in the tree names, since
a kind the tree names in any namespace is scoped by the objects that name it.

### D-504 — A service is a folder beside the base, opted in by the overlay

> _2026-10-11 · realm/blong-kustomize · active · sha256:4d3c73936e12_

A deployment opts a backing service in, and the service is a folder that sits _beside_ the base
rather than inside it (the user's (C), in place of the two options D-503 weighed). The base is
generated as if no service were opted in: it holds no service object, references no service folder,
and names neither the namespace a service runs in nor the operator's rights there - so the base is
applicable on its own and is the same file for every deployment of the suite. Each service is a
folder of its own under `services/` at the tree root, with a kustomization that the overlay includes
when this deployment brings it, and everything that exists only because of the service travels with
it: the workload and its claim, the credentials the two namespaces share, and the alias that reaches
it from the suite's own namespace. The namespace a service runs in and the rights the operator holds
there are shared between services (two may run in one namespace), so they are the overlay's, written
once for a deployment that brings one. The deployment generates a service's resources only when the
service is opted in and the zip carries no kustomization for it, and uses what the zip ships
otherwise: the folder is the suite's to keep and to review, and the generation is for the services
it does not. What makes this reachable is that the overlay is where the opt-in is written down - a
base object is applied by every deployment, which is what made the switch unenforceable and left the
credentials copy behind (T-317).

### D-505 — A service folder holds the suite's values, not a deployment's

> _2026-10-11 · realm/blong-kustomize · active · sha256:da122e98c5bd_

A service folder carries the _suite's_ own values — the suite's name and namespace, the namespace
its services run in, the credentials derived from them — and not a deployment's, because a folder
every deployment of one suite uses can only hold facts that are that suite's. The artifact's base
already says the same thing (a committed namespace file, Deployments with a namespace of their own),
so a second tenant was never able to share an artifact anyway; what a deployment owns is its nodes
and the artifact its volumes hold, and those are what the base's placeholders and patches carry. The
todo assumed the folder held deploy-owned values, was implemented, and was reverted the same day
because the composition refused it in two ways: a strategic merge patch is matched by the id its own
metadata declares, so a patch cannot retarget a namespace
(`PersistentVolumeClaim.v1/mysql-data.shop-services` targets an object the folder holds as
`mysql-data.PLACEHOLDER-services`), and the credentials are written twice under one name in two
namespaces, so one placeholder collapsed them into one id
(`may not add resource with an already registered id`). Both errors came from the composition test
that this work added, which is kept: it composes base, folder and overlay with kustomize and
compares the object count with the tree.

### D-506 — The base and the service folders carry no namespace

> _2026-10-11 · realm/blong-kustomize · active · sha256:afcbb17e1ebf_

The base and the service folders carry no namespace, because it belongs to the deployment rather
than to the design: a split's halves are shared by every tenant of a suite, and a base that named
one would deploy them all into the same namespace, which is what R1 asks to avoid. What makes that
work is kustomize's own mechanism and the discovery behind the layout: a parent kustomization's
`namespace:` field is a rewrite that runs over everything a child brought, so an overlay that
declared the suite's namespace would pull a service folder's workload into it and collide the two
Namespace objects. The overlay is therefore a root that names no namespace with two children that
each do, `local/suite/` for the CR's namespace and `local/backing/` for the services namespace, and
the operator — which has no kustomize binary — stamps the same two in `materializeGeneratedTree`,
reading them off those two kustomizations rather than taking a plan argument, because kustomize's
field is what a human's `apply -k` sees. The Namespace objects themselves are the overlay's too:
each is _named_ after what it holds, and a name is the one thing a patch cannot retarget. A stripped
object keeps its fingerprint rather than being re-stamped: the hash covers the object the halves
compose to, the plan the base was generated from carries the namespace the CR names, and a fresh
stamp would leave every stripped object fingerprinting something nobody applies, which kustomize
cannot repair because it adds a namespace without touching a label.

### D-507 — The base ships no BlongDeployment; an example sits beside it

> _2026-10-11 · realm/blong-kustomize · active · sha256:2b47335999aa_

A `BlongDeployment` is the tenant's act — its `metadata.namespace` is where the suite is deployed,
its `spec.services` is what that tenant brings, its digest is what it fetched — so a base every
deployment of the suite shares can carry none of it. A split writes the declaration to
`example/blongdeployment.yaml` beside the base and no kustomization references it: it is a sample a
tenant copies and edits. The flat layout keeps it at the tree's root, where it is the one-off
`kubectl apply -f` convenience it always was, and both round-trip tests therefore exclude it from
the comparison — flat minus the declaration equals the composed overlay plus the example. The
operator never applied it anyway (`BlongDeployment` is install-owned in `apply.ts`), so nothing that
runs the tree loses an object; what changes is that a repository no longer declares a deployment
nobody asked for.

### D-508 — The aliases are the deployment's, and the copy is the suite's

> _2026-10-11 · realm/blong-kustomize · active · sha256:faa520fc1b16_

The external-services alias now belongs to the deployment, which is what makes R2 true for an
artifact that ships a base: the overlay's suite child writes `external-services/<name>.yaml` from
the plan, and the plan already merged the CR's `externalServices` over the suite's own config, so a
CR that points an alias somewhere else is the copy that is applied. Both aliases travel that way —
the one a realm's config names and the one a generated service publishes — because they are one
thing to whoever resolves the name. Two other objects left the service folder for the same reason
the namespace did: with the namespace stripped, two objects of one kind and name in one
kustomization are one resource id, which kustomize refuses. The alias collided with the workload's
own Service (both named after the service, differing only by namespace) and the credentials copy
collided with the workload's Secret, so the alias moved to the suite child and the copy to
`local/suite/credentials/<name>-credentials.yaml`. The credentials copy is also in the _suite's_
namespace while the folder is stamped with the services one, so the folder could not hold it
correctly even if kustomize allowed it.

### D-509 — Credentials are the CR's, and a generated Secret is this pass's

> _2026-10-11 · realm/blong-kustomize · active · sha256:24e13700696c_

The credential semantics the CR declares are decided and not yet implemented. A service takes its
credentials from whichever of three things the deployment says: values in the CR, which are
generated into a Secret beside the workload; the _name_ of a Secret the deployment manages
elsewhere, which is mounted as it stands; or nothing at all, in which case no Secret is written and
the credentials come from one of the mounted configs (`releaserc-home`, `releaserc-site`). Deriving
a Secret from the descriptor is kept only behind an explicit opt-in, because the current default
generates one for every service that has a credentials descriptor (D-462) and the requirement is the
opposite. A generated Secret is dropped when the CR stops specifying the credentials, and only one
_this pass_ generated is removed: it is labelled as generated and the sweep deletes an obsolete
object only when it carries that label, so a Secret in a shared namespace that this deployment did
not write is reported rather than deleted (D-461 stays true for them). The copy in the suite's
namespace is mounted as env vars on the suite's pods, which is the half that makes the credentials
reach the processes that dial the alias.

### D-510 — The two-child overlay's composition is guarded by kubectl

> _2026-10-11 · realm/blong-kustomize · active · sha256:9bcfc8aba54e_

The layout the namespace change forced — a namespace-free overlay root with two namespace-declaring
children — is guarded by composing it with `kubectl` in the realm's own test group, not only by the
JS materializer the operator runs. `aServiceFolderComposesIntoTheObjectsItStandsFor` writes a base
and an overlay for a plan that brings a service, then compares the kustomize render with the tree as
a _set of identities_, where the identity carries the namespace. That is the assertion that fails
when the overlay's root names a namespace, because kustomize applies that field over everything a
child brought: reintroducing the field deliberately failed this step and the static one beside it
(`aTreeThatCarriesTwoNamespacesNamesEachItsOwn`). The binary is a requirement rather than an option,
so a run without it fails instead of passing quietly (D-511). Deliberately not added: a negative
control that pins kustomize's own parent-wins behaviour, because that is a dependency's semantics
rather than an invariant of ours — the layout stays correct if it ever changes — so the pair of a
static shape check and this composition is what the design rests on.

### D-511 — kubectl is a requirement of the composition steps, not a skip

> _2026-10-11 · realm/blong-kustomize · active · sha256:95b2053414ab_

The two composition steps no longer skip when `kubectl` is missing: they fail, naming the binary as
a requirement. A skip looked harmless and was not — `kubectl kustomize` is the composer a human's
`kubectl apply -k` runs, so a run without the binary reported a green group while half of the
split's contract went unchecked, which is the failure mode the steps exist to catch and the one
nobody reads a report closely enough to notice. The binary is a requirement of a developer's machine
and of CI rather than an optional extra, so `requireKubectl` asserts it and the message says what to
install. The `BLONG_TEST_APPLY=1` gate on the cluster steps is a different thing and stays: those
write to a live cluster, which is a choice rather than a dependency.

### D-512 — A service base stays static; a shared reference is optional

> _2026-10-11 · realm/blong-kustomize · active · sha256:39c5504bfb21_

A service's base stays static even though whether its credentials exist is a plan fact, and the two
cases are handled in opposite directions for opposite reasons. A base a _deployment's_ answer
depends on — whether the Secret exists at all — is rendered and then has the entries that name it
removed (`credentialsFree`), because every placeholder in a base has to fill and an empty one is a
failure by design: the alternative was making the reference `optional` and filling a name that
resolves to nothing, which would have left a database running with no user and nothing saying so. A
reference the _base_ carries for every deployment — the suite's own `envFrom` onto the credentials
copy — is `optional: true` instead, because the base is shared and a deployment that switches the
service off must still be able to start its pods (R5). The label that makes a generated Secret
removable is on both copies, and the prune reads it: a generated credential in the shared namespace
is the one object a pass may delete outside the tenant's, because it is the only one that would
otherwise be orphaned by a declaration somebody removed (D-461, D-509).

### D-514 — Where the switch should filter the artifact's contents

> _2026-10-11 · realm/blong-kustomize · active · sha256:d841160ea826_

A `SERVICE_OFF` run generates its own tree without the switched-off service, and the operator
composes the tree it applies from the published artifact instead: its base, the service folders
shipped beside it, and an overlay written from the declaration. The switch reaches the first and not
the second, so the pass still plans the switched-off service's five objects as creates and fails in
a namespace the declaration no longer names (F-480). Three shapes are possible and the choice is the
user's, because each contradicts something already decided: filtering at materialize time keeps the
artifact a plain revision and leaves the deployment's decision in the operator, where the rest of
the switch already lives; requiring the artifact to be built with the same switch makes the artifact
per deployment, which its identity and its cache are built against (D-468, D-469); regenerating a
switched-off service's folders in the operator rather than copying the artifact's keeps one source
of truth for the service but abandons the rule that a repository's folder is what a reviewer reads.
Blocked behind it, in the switch-off todo: the operator's RBAC in the services namespace does not
survive the switch either.

Resolved: the operator drops a switched-off service's folder when it composes, and the pass lists
the services namespace for generated credentials so the label's exception can take one back.
Implemented in kustomizeSuiteGenerate, materialize and the reconcile scopes; verified by the realm
suite (97/97) and the SERVICE_OFF run.

### D-515 — A services namespace that is gone fails every pass

> _2026-10-11 · realm/blong-kustomize · active · sha256:ebe7e2054387_

The pass lists the namespace a declaration names so it can take back a credential it generated
there, and a namespace that no longer exists answers `forbidden` rather than `not found` — the API
server cannot tell a missing namespace from an unauthorized one. So a deployment that switched every
service off and then lost that namespace reports `unreadable: blong-services/secret` and ends every
pass `1 failed`: the CR reads `Failed` with everything applied, and nothing changes until a service
is switched on again, since the switched-on tree is what writes the Namespace and the operator's
rights in it. Three answers are possible. Reporting it without failing says the deployment is
applied and no object of this suite can be in a namespace that does not exist, so the condition
belongs beside the pass's other observations rather than in its verdict. Keeping it a failure says a
declaration naming a namespace that is not there is a misconfiguration worth showing, at the cost of
a permanent Failed phase on a deployment that is otherwise exactly as declared. Writing the
Namespace unconditionally removes the case entirely — the namespace is the deployment's to own — but
creates an empty one for every suite that brings nothing. The switch-off flow's check depends on the
answer: it asserts the generated credential is taken back, which is only possible while the
namespace exists.

Answered and implemented: the allowance belongs to the cleanup scope only. A scope the pass adds to
find what a declaration stopped generating holds nothing this deployment is declared in, so an
unreadable one is reported with the other listings and does not fail the pass; every other
unreadable scope still fails it, because an object may be in it unseen. Verified live: with the
services namespace deleted under a switched-off declaration the pass logs 'unreadable:
blong-services/secret (Kubernetes Access Forbidden; cleanup only)' and the CR stays Ready with
failures 0, and the rule is pinned in testReconcileScope (unreadableFailures).

### D-516 — The workload's own credentials Secret: dropped or kept?

> _2026-10-11 · realm/blong-kustomize · active · sha256:832cb2413b56_

The CI job's last step fails on an expectation the pass no longer meets:
`.github/workflows/kustomize.yaml` asserts that after a service is switched off the workload's own
credentials Secret in the services namespace is still there —
`The workload's own copy is the contrast — it stays where it is` — while the pass takes it back,
which is what R3, D-509 and D-512 say should happen and what the live cluster does: the Secret goes,
the workload, its claim and its Service stay, and they are reported obsolete. The step is the older
duplicate of a contract the older todo asked to move into the runbook, written for the D-461 rule
that nothing outside the tenant's namespace is removed, which the credentials decision deliberately
superseded. Two answers are possible. Updating the workflow keeps the decision and removes the
drift, at the cost of one more edit in CI. Keeping the workflow means the realm changes instead — a
generated Secret would have to survive in a shared namespace whenever the workload reading it stays
— and D-509, D-512, the runbook's assertion and the switch-off check would be rewritten to match.
Either way the duplication is worth removing: a contract asserted in two places has now drifted
once, and the workflow's step re-asserts what its own `SERVICE_OFF` run already checks inside the
runbook.

### D-517 — The mirror's merge keys are a narrowed table, and an unlisted list is refused

> _2026-10-11 · realm/blong-kustomize · active · sha256:9ad8fe6c8ff6_

The JS materializer mirrors kustomize's strategic merge with a table keyed by the tail of a list's
path (LIST_MERGE_RULES): containers, initContainers, volumes and imagePullSecrets merge on name, a
container's env on name, its volumeMounts on mountPath and its ports on containerPort, and a
Service's ports on port. A list of scalars needs no rule because a strategic merge replaces it, and
a list of maps that no rule names is refused with the path in the message rather than approximated
by the old by-name-else-replace rule, which is what let the two composers differ in silence (F-480,
D-488). The table is narrowed on purpose to the lists a generated object carries, which is why
volumeDevices and the Ingress rules are absent, and the step aListMergesByTheKeyKustomizeGivesIt
holds every entry to kubectl kustomize shape by shape and pins both refusals with the binary's own
answer: the one it merges by devicePath, and the two an Ingress has replaced rather than merged. Two
finds came out of that step and are now part of the rule. A patched list entry moves to the front
rather than keeping the base's position, which the mirror had to copy rather than improve on,
because the composer the operator runs and the composer a human's apply -k runs have to produce the
same object. And a realm that wants an Ingress patch has to add the rule for it, because the binary
answers a patch carrying one by replacing the list.

### D-518 — The artifact fetch is a realm module the container runs, not shell in the image

> _2026-10-11 · realm/blong-kustomize · active · sha256:8279b3bda594_

The framework image installs curl and unzip for exactly one reason: the fill Job and the operator's
tree fetch both run shell that downloads a zip and unpacks it, so the deploy path depends on two
binaries the runtime does not otherwise need. The realm now owns the whole step in TypeScript
instead. realm/blong-kustomize/fill.ts exports the fill (fetch by url or copy by path, unpack the
zip, run the link script, rewrite absolute links as relative, write the ready marker, stage beside
the target and rename into place, prune the old identities) and, run as a program, does the same
work inside the container, so the operator in-process and the Job in a pod share one implementation
rather than two that drift. The tree carries that module as a ConfigMap the Job mounts and runs with
node, which is the shape the script had for one turn before it was folded into the template (D-477)
and is accepted now because the step is a real program rather than three lines of shell. The zip is
read by the module itself over node:zlib, so nothing new enters the framework image and the
Dockerfile only loses curl, unzip and the comment that excused them. Two shapes were rejected. A
generic fetch command inside blong-gogo would hand the framework a deployer job and put a realm's
semantics in the runtime that realm code is kept out of, and a zip dependency added to the image is
one a mounted module cannot resolve anyway, because its directory has no node_modules above it.

### D-523 — The install owns the page's host, and one process serves the page with its API

> _2026-10-11 · realm/blong-kustomize · active · sha256:73506270270b_

Confirmed by the user among the three routes D-434 offered. The install tree names the host
blong-operator.test and points it at the operator's gateway, so the tenant-facing address belongs to
the installation rather than to any suite; the operator serves the page and the deployment read API
from one origin, which is what keeps a single Ingress pointed at a single Service. It also settles
where authentication happens: the page logs in with a Kubernetes service-account token that the
cluster verifies with a TokenReview, so the identity is the cluster's rather than a suite's minted
pair (D-376). The alternative the entry weighed and this declines is keeping the operator out of the
request path by having the suite's gateway hold the read handlers — that would put the ClusterRole
somewhere it does not belong, since the operator is what already reads the cluster. Two things this
decision does not claim: the dev cluster has no ingress controller, so the host itself is asserted
in the tree rather than exercised live, and the page still cannot render its content because the
operator does not serve the framework calls the portal makes (F-489, T-324).

### D-525 — The page fails on routing, not on a database hop

> _2026-10-11 · realm/blong-kustomize · active · sha256:fcbedf1a98ed_

The page still does not render, and what stops it is a routing failure rather than a database hop.
One failing call traced at 17:22:48 with the pod log read immediately after shows the process
logging nothing at all while the browser receives a 500 with an empty body, so no handler of any
component ran. The `getaddrinfo ENOTFOUND db` that first looked like a dispatch to a `db`
destination is the realm db adapter dialling the suite database host name `db` while the deny was
spelled so that it missed the realm; with the deny effective that line is gone and the schema call
behaves exactly as before, so it was never evidence about this call. Local-first is the documented
rule — `AdapterBase.handle` looks `findHandler($meta.method)` up before falling back to the imported
`exec` — and `subjectObjectSchema.ts` is present in the deployed tree, so what is left to explain is
how this process resolves the namespace `subject`: the realm port is `srv.subject` while the route
namespace is `subject`, the asymmetry T-238 records. The next step is a `--debug` run reading
`/api/sys/ports` to see which namespaces are routable at all.

### D-527 — The operator authenticates the cluster issuer only

> _2026-10-11 · realm/blong-kustomize · active · sha256:5f2dfa28f3b3_

This deployment replaces blong-login, so it must say what it does instead of identity. Two settings
do that: `blongLogin: false` stops the gateway from discovering a `blong-login` issuer over HTTP
from a `login` Service, which was the call that dialled `login.<namespace>.svc.cluster.local` and
made every authenticated request die as a bare `fetch failed`, and `openId` names the issuer the
token actually has, `https://kubernetes.default.svc.cluster.local`, so the framework verifies the
caller against the API server key set rather than against a service this cluster does not run. Both
live in the `remote` slice, because that is the codec own configuration — the first attempt put
`openId` under `gateway` and nothing read it. What is deliberately absent is identity: no token
exchange, no session service. Authentication is what the portal needs, and the cluster is the
authority the login already consults through a `TokenReview`.

### D-529 — The session answers itself here, and a suite's tree carries the identity Service

> _2026-10-11 · realm/blong-kustomize · active · sha256:0d57741c5339_

A cluster token can carry no enc/sig claim, so the keys a caller's calls are signed with reach the
gateway only if the realm supplies them. The realm does: login.token.create records the handshake
the login call carried in its JWE header, identity.checkInternal hands the pair back as the session
GatewayCodec.session reads, and the identity port answers in the same process that verifies the
token. This needs no login realm, no user store and no cluster round trip, and it leaves the cluster
token as the credential. The cost is that identity.checkInternal is the framework's own hook name
and nothing in the framework declares its contract, so the reply shape is pinned by test.session
rather than by a type.

The operator's own install tree carries no `services/identity.yaml`, and that is the finished state
rather than a gap: the entry names the method in `remote.skipGateway`, so the call never reaches a
gateway and the name has nothing to resolve to, while a Service beside it would select a pod label
for an address no caller asks for (`@@F-494`). A _suite_ tree still writes one Service per namespace
its own containers answer, `identity` among them when a realm there calls it, because that is the
generic path — the operator serves every tenant from its own namespace, so the address belongs to
the cluster and not to a tenant. The committed trees were regenerated and produce no byte of diff,
so nothing here is waiting on a person (`T-811` closed on that check).

### D-531 — canSkipSocket stays boolean in the operator entry

> _2026-10-12 · realm/blong-kustomize · active · sha256:1c19fe7b1a28_

The framework now accepts a regular expression source as well as a boolean, and the operator is the
process that would use it: it serves its own realm, the framework realm subject orchestrator and the
namespaces it answers logins and sessions in, and it has no business resolving anything else
in-process. Written as a pattern that named those namespaces, the same entry run with the k8s intent
to write the install tree failed on EAI_AGAIN rpc-cluster, because the cluster adapter was not in
the list, and the realm CLI failed on Unknown database for the same reason on its own db adapter.
Adding cluster fixed the generator and the CLI then failed differently, which is the signal that the
legs do not resolve the same namespaces and a narrow pattern needs them pinned first. Left true,
with the reason in the comment beside it, and the capability is covered by its own unit test in
core/blong-gogo instead.

### D-532 — The operator own node source is the kubernetes.io/hostname selector

> _2026-10-12 · realm/blong-kustomize · active · sha256:791a5b3cd039_

A serving operator cannot ask the cluster the way a `k8s` run does, because the run that generated
the tree is not the run that reconciles it, so the nodes had to become configuration. The entry
names `{selector: kubernetes.io/hostname}` rather than a list of node names: the label exists on
every node a k3s or k3d cluster has, it survives a cluster being rebuilt, and it needs no edit when
a node is added, where a committed list would be wrong in CI the moment the CI cluster renames a
node. A tenant that needs fewer nodes narrows the selector, or names them outright, in its CR.

### D-533 — The session token is signed in-realm with node:crypto, not with jose

> _2026-10-12 · realm/blong-kustomize · active · sha256:8ec614c19533_

A JWT is a protocol and the repository prefers a library for one, but this realm has no dependency
of its own by design (`kustomizeGatewayKeysEnsure` says why: a key generator is not a protocol
implementation) and the token is one algorithm on one key the realm already generates — P-384 ECDSA,
ES384, over the pair in its own gateway Secret. `crypto.createSign(sha384)` with
`dsaEncoding: ieee-p1363` is the one detail that matters, because JWS carries the raw R||S and node
default is the DER shape no verifier accepts. The unit test verifies the signature with the
published public half, which is what the framework will do with it, so the encoding is pinned by a
test rather than by a comment. Adding `jose` to this package remains the alternative if a second
algorithm or a foreign token ever has to be handled.

### D-534 — The cluster page screenshot budget is noise, not a share of the image

> _2026-10-12 · realm/blong-kustomize · active · sha256:4218a30ada4b_

The framework default is `toHaveScreenshot: {maxDiffPixelRatio: 0.01}` in `core/blong-browser`,
chosen for pages whose content legitimately moves. On a 1600x900 viewport that is about fourteen
thousand pixels, and the measured difference between a deployment page showing an error dialog over
an empty table and the same page listing a ready Deployment is 12316 pixels — 0.86 percent — so a
baseline that was plainly wrong kept the suite green for a day (F-507). This realm config now
overrides it with `maxDiffPixels: 50`: a page one browser renders on one OS is a deterministic
image, so the only thing left to tolerate is anti-aliasing, and a difference on the page is what the
screenshot exists to show. The volatile cell is handled where it belongs instead of by widening the
budget: the browse spec redacts the `Created` timestamp, which is the helper own mechanism and the
framework replacement convention.

### D-536 — The operator's install tree carries no identity Service

> _2026-10-12 · realm/blong-kustomize · active · sha256:a39b4a6c7fde_

The identity Service existed because F-494 answered a verified caller's session by publishing the
name back to the operator: a released process resolves a namespace to a Kubernetes Service of that
name, and the framework's session step asked the identity namespace for the handshake the caller's
later calls are decrypted with. It is gone because that step is now answered in the process that
verified the token. The method is kept out of any gateway — the entry names the namespace in
remote.skipGateway, which is the codec's own setting, checked where the routing decision is made —
and the codec's call goes through the resolver, so remote.canSkipSocket decides and this deployment
answers its own handshake. Neither the Service nor the pod label it selected on is written by the
install tree, and the committed base tree and its kustomization lost them too. What proves it is the
cluster rather than the unit suite: with no identity Service anywhere in blong-system the operator
rolls out, the portal logs in, the deployment page lists the suites, the Reconcile action answers
200, and the three-test Playwright cluster spec passes. A suite's tree still generates the namespace
Services its own containers answer for; that is the generic unservedNamespaces path and was not
touched.

### D-542 — The fill module is minified into a committed derived file

> _2026-10-13 · realm/blong-kustomize · active · sha256:148307fef704_

CI failed on the prose sweep: `fill.ts` is embedded byte-for-byte in the `fill-script` ConfigMap, so
editing a comment in it changed the ConfigMap, the generated tree and the tap snapshot that pins the
tree, and the suite failed on a spec-hash mismatch rather than on anything behavioural. The first
fix was a hand-rolled comment stripper; the user rejected it in favour of an established tool, and
the repository already depends on `@swc/core`, so `scripts/minifyFill.ts` minifies `fill.ts` into
`fill.min.mts`, a committed derived file of 6354 bytes in one line, and the ConfigMap carries those
bytes.

The module a container runs has to be the module the operator imports: one file satisfies both, and
minifying the embedded copy is what keeps the comment churn out of it without inventing a second
source of truth. The decision this replaces stripped comments and kept the layout, which is the same
idea done by hand with worse tools.

Minifying at deploy time was rejected: the framework image and the operator's artifact carry no
minifier, and installing one to strip comments would put a build tool into a runtime container.

`npm run sync-fill-module` writes the derived file, `sync-derived` chains it ahead of the install
tree and the snapshots, and the fill test re-runs the minifier over `fill.ts` and fails when the
committed copy is stale, so a forgotten regeneration is caught in the suite rather than in a
cluster. The price is one committed artefact that a reviewer sees in the diff, which is also what
makes the freshness check possible.

Verified in the k3d dev cluster rather than only locally: the `fill-script` ConfigMap holding the
minified bytes mounts a 6354-byte `/script/fill.mts` that opens with minified code, and a probe pod
that ran it unpacked the artifact and wrote the readiness marker.

### D-543 — The fill module stays a committed file, not a runtime derivation

> _2026-10-13 · realm/blong-kustomize · active · sha256:9dc55706b267_

The question was whether `fill.min.mts` can be dropped and derived wherever it is read. It cannot be
derived at the reader: the reader is the running operator, `generator.ts` renders the ConfigMap
while `orchestrator/controller/kustomizeReconcileRun.ts` reconciles a deployment, so deriving there
would put swc into the framework image, which @@D-542 already refuses.

The module also cannot come from the suite volume, because the volume is what the fill Job creates:
the module has to live somewhere that exists before the Job runs, which is why it travels as a
ConfigMap, and a ConfigMap's bytes have to be precomputed.

Deriving it earlier, in whatever builds the suite artifact, does not simplify either: that build
lives outside this repository, so the minifier would have to be added there, and forgetting it would
surface as a missing module in a cluster instead of as a failing suite.

What the committed copy costs is one ignored file. TypeScript does not compile it, because the
package's include is `**/*.ts` and `**/*.tsx` and neither matches `.mts` (the file list confirms
it), and prettier and eslint are told to skip it because it is minified output. The test that
re-runs the minifier over `fill.ts` is what keeps it honest.

The dev cluster shows the shipping: the operator pod runs with this realm unpacked under
`/opt/deploy/suite/realm/blong-kustomize/`, holding `fill.ts`, the fill template and the generated
`fill-script.yaml`, so a committed file beside `artifact.ts` travels with the code that reads it.

### D-640 — release-notify carries the artifact digest and the image tag

> _2026-10-27 · realm/blong-kustomize · active · sha256:830ffe0557d1_

A release that republishes an artifact under an unchanged suite version must still name a new
volume: the tree names the directory by version plus eight characters of the artifact digest, so
releasePatch has to patch /spec/suiteVolume/artifact with url and digest together, never the url
alone. The framework image is referenced as frameworkImage plus a colon and minFrameworkVersion, so
a per-build image tag has to patch /spec/minFrameworkVersion as well as /spec/frameworkImage;
patching only the repository would deploy whichever tag the CR already named. Both fields are
additions to the existing release-notify contract, not a second command.

### D-645 — An address belongs to the deployment, never to the source tree

> _2026-10-27 · realm/blong-kustomize · active · sha256:ee5a6177648e_

A host is a DNS record and a certificate somebody owns, so no realm, workflow or committed manifest
names one: `operator-entry.ts` declares no ingress, the sport entry declares a portal without a
host, and `.blong_k8src` — the rc file of the `k8s` intent — supplies
`kustomize.deploy.operator.ingress` and `kustomize.deploy.portal.<alias>`, the cert-manager issuer
annotation included, which makes the staging-to-prod switch one line. A split tree keeps every
Ingress in the overlay, for the same reason it keeps the artifact digest and the node names there,
and the declaration a run applies is written to `local/declaration/blongdeployment.yaml` while
`example/blongdeployment.yaml` stays the committed sample with the host as `PLACEHOLDER`. An install
plan drops portals, because one file names both the operator's address and its suites' and the
operator's tree publishes only its own.

### D-651 — The services sweep follows what the deployment uses, not the default

> _2026-10-27 · realm/blong-kustomize · active · sha256:4b3c2da92edd_

The cleanup-only sweep of the services namespace is added from what the deployment uses, not from
the namespace's default. A brought service names objects in that namespace in the tree, and a
switched-off one is still declared in spec.services, so either answers yes; a deployment that
mentions neither is granted no RBAC there and, when the namespace does not exist for it, is still
answered forbidden — which is what made every reconcile log two errors with a stack for a suite that
brings no backing service. The alternative, granting the operator a standing Role in a namespace it
does not use, was rejected: it widens a shared namespace's attack surface to buy a listing that can
only ever come back empty. Keeping the cleanup-only scope for a declared service is deliberate,
because retiring the credentials a switched-off service generated is the whole reason the scope
exists and the rights from the earlier apply stay behind to make it readable.

### D-652 — The suite version leaves the base, restored by a per-object patch

> _2026-10-27 · realm/blong-kustomize · active · sha256:79f6eeed309e_

The suite version leaves the base like the image does: every base object carries
app.kubernetes.io/version: PLACEHOLDER (and blong.feasible.one/suite-version where it appears), and
a patch in the overlay puts the declaration's value back for that object. spec.version is a CR
field, so a base that named it would label a deployment with whichever release happened to generate
the tree — the same failure the image had, one level down, and invisible because nothing reads the
label back. Three things make it work rather than half-work: the replacement is label-scoped (a
substring pass over the object would rewrite a ConfigMap's own text or an environment value that
carried the version, and no patch would put that back); the objects the overlay applies as they
stand need a patch of their own, named after the base path because two objects can share a basename;
and the base's label transformer must drop the version too, because a transformer runs after the
patches and would overwrite every one of them. The flat layout keeps its version, since it has no
patches to overwrite. A service folder travels whole in the artifact and is not patched, so a
backing service's Deployment still carries the version its artifact was built with — harmless,
because nothing reads it, and the place a patch would have to come from is the backing child.

### D-653 — The operator update loop is one command, source or release

> _2026-10-27 · realm/blong-kustomize · active · sha256:b8f4907d73ed_

The operator update loop is one command per folder: npm run deploy in realm/blong-kustomize
republishes the realm's artifact to the in-cluster file server, regenerates the install tree with
the run's image and artifact, applies the overlay and waits for the rollout; BUILD_IMAGE=1 adds the
framework image, and the release form (RELEASE=1 plus OPERATOR_ARTIFACT_URL) builds nothing and
applies what a release published. It is two halves because the operator runs two different things:
its image is the framework, and its artifact is this realm, which it fetches and runs like any suite
process — so a change to the generator or the reconcile path is live only after the artifact is
republished and the pod is restarted, while a framework change also needs the image imported into
every node. The runbook package keeps the steps (machine prepare with OPERATOR_ONLY=1, then operator
deploy, both exported from code that already existed); the realm's deploy.sh only chooses between
them, which keeps the machinery in one place instead of a fourth copy. Lesson from the first time
this mattered: three turns of generator fixes were verified in a working copy while the cluster kept
running the artifact published hours earlier, and the only symptom was the log. A realm that is
deployed as an artifact needs its update loop to be a command, not a paragraph.

### D-654 — The operator release publishes a versioned zip, an alias and its digest

> _2026-10-27 · realm/blong-kustomize · active · sha256:fa89fc34bb18_

The operator's release publishes three assets rather than one, and each answers a different
question. `blong-kustomize-<version>.zip` is the exact identity: what a version installs, and what
the next release cannot overwrite, which is why the version is in the name at all.
blong-kustomize.zip is a stable alias for releases/latest/download/, kept because the install tree
already falls back to that name and an installer that names no URL should not break. The .sha256 is
an asset rather than a line in the release notes because a script reads it:
realm/blong-kustomize/deploy.sh fetches it so the operator's cache directory and attempt name follow
the artifact rather than its version, and nothing has to download and hash the zip to learn what it
is — a digest in prose is a digest nobody parses. The release prefix and the artifact's name live in
.github/deployments.json under an entry marked installer, which is where the workflow job and the
script both read them from, so the two cannot drift; the flag is also what keeps the resolver from
treating a blong-kustomize tag as a tenant's deployment. What this does not solve is the
same-version rebuild: a released artifact is immutable by construction, so a rebuild is a new
version, and that is the promise rather than a limitation.

### D-655 — The tree tests pin the fixtures' suite version, not the realm's

> _2026-10-28 · realm/blong-kustomize · active · sha256:b929f4280af5_

The tree group's pinned plans take their suite version from the fixtures rather than from the
package the generator happens to run from, because that package now releases and its version is
therefore not a constant. Concretely, `_fixtures.ts` gives `suitePlan` a default `version` taken
from `pinnedSuite` (`9.9.9`), which covers every step that builds a plan literally, and
`theVersionLabelIsTheSuitesOwn` pins only the version a suite _declares_ while asserting the
fallback as a relation — equal to this realm's `package.json`, never equal to the framework version,
which is the fact the step exists for. Plans the registry answers are left alone: the realm's
`integration` config already pins that version (`kustomize.deploy.suite.version` in `index.ts`, "pin
the version so that snapshots match"), and overwriting it in a step would be a second, contradictory
pin. `planIsDeterministic` changed for the same reason as the fixtures: its plan snapshot carried
`suite/blong-suite`'s own version, so it would have moved on that package's next release, and the
shape is now pinned with that field held to a token and the field asserted beside it. The
alternatives were rejected — re-recording snapshots on each release turns a release pull request
into a review of noise and leaves the failure one bump away, and loosening the assertions to
`typeof === 'string'` would stop the group from noticing that labels and volume paths come from the
suite's version at all.

### D-664 — The rights in a services namespace are the overlay's, switch or no switch

> _2026-10-28 · realm/blong-kustomize · active · sha256:50fba63032ff_

A declaration that switches a service off removes it from the plan's backingServices, and the split
read that list to decide whether an rbac pair named after a namespace is service plumbing. With the
switch off nothing matched, so the pair `rbac/blong-operator-role-<namespace>.yaml` and its
rolebinding fell into the base half: the half an artifact ships and a release writes once. The
operator composes from that shipped base with layout local, and that run refuses a patched object
the base does not hold, so the pass threw before it wrote the CR status and the switch-off runbook
timed out with the declaration looking unheard. The namespace the pair belongs to is the one the
declaration names rather than the one a brought service resolved, which is exactly what
tenantNamespaces already answers, so the predicate reads that. The backing kustomization takes its
namespace from the declaration for the same reason: with the service switched off no workload is
left to name it, and an object with no namespace anywhere would be applied into the client's own.
Verified by the realm's testTreeGenerate case that generates a base with the service brought and the
overlay from the switched-off declaration, and by the Kustomize E2E runbook step that waits for the
switch to be observed.

### D-680 — A webhook listener is reachable: adapter ingresses and Service ports

> _2026-10-29 · realm/blong-kustomize · active · sha256:16c519522886_

The plan read k8sIngresses only from ports whose type is dispatch, and the same filter sat in the
function that gathers a realm's contributions, so an adapter's ingress and its k8sPorts were both
dropped in silence; the Deployment therefore opened no port and the Ingress had no endpoint behind
it either way. All three halves are changed together: an ingress is resolved from any port that
declares one, the contributions of every port of the realm reach its deployment, and a deployment
that declares ports gets a Service named after itself when no namespace Service already carries that
name, which is what an Ingress backend must be in a monolith. The realm's webhook may not share a
portal host, which is already refused, so a chat deployment names a host of its own.

### D-684 — A k8s contribution belongs in default, or the operator prunes it

> _2026-10-29 · realm/blong-kustomize · active · sha256:e22f73d83f03_

An activation.k8s block merges only while the k8s intent is active, and the operator regenerates the
tree from its release run — so a port or ingress declared there is invisible to that pass and is
reported as drift, then pruned. The keys are data rather than behaviour (nothing reads them at run
time except the planner), so the chat adapters declare theirs in activation.default and a deployment
sees them in every intent. The docs example that shows them under k8s is right only for a realm
whose tree is written once and never reconciled by the operator.

### D-749 — The operator's memory limit covers a generation child

> _2026-11-03 · realm/blong-kustomize · active · sha256:31fd9ecb81f2_

A reconcile pass generates a suite's tree by running a child process out of that suite's own
artifact, and the child is a complete framework run: measured in the dev cluster it is about 160MB
RSS on top of the operator's 250MB baseline, and up to three children ran at once because the watch
renewal and the interval both trigger passes. The 512Mi limit therefore had to fail on the first
pass: the container was OOMKilled with exit 137 roughly sixty seconds after start, which left the
operator's Service with no endpoints, which made Traefik skip the ingress and answer a plain 404 to
the release route, which is what failed blong-sport-v0.5.0's deploy job. The limit becomes 1Gi with
a 256Mi request, because a serialised peak measures about 420MB and the headroom covers one overlap.
Passes are serialised in the reconcile handler as well, since two passes over one suite also raced
on the shared output directory.

### D-750 — A release updates the operator through a registry pass

> _2026-11-03 · realm/blong-kustomize · active · sha256:df51978e368e_

The operator's install tree is the plan the operator itself holds: its config declares install true,
so a registry pass in that process plans exactly the objects the install tree carries. A
blong-kustomize release therefore updates the operator by asking for that pass with the release's
facts laid over the plan, instead of a CR patch: the operator has no BlongDeployment of its own, and
the runner that publishes the release has no cluster access, so the operator is the only thing that
can write the Deployment it runs under. The pass applies the fill Jobs for the new artifact identity
first and waits for them, then the Deployment, which rolls the operator onto the artifact it just
fetched; the kinds in INSTALL_OWNED_KINDS are skipped, so a release can never widen the RBAC the
operator runs under and a change to those objects still needs the install tree applied by hand. The
release names its own suite, blong-operator, which is how release.notify tells an operator release
from a tenant's. Chosen over a dedicated route with its own copy of the apply logic, and over giving
the operator a BlongDeployment, because both add a second reconciler or a second declaration for one
process.

What such a pass deletes is scoped too: only its own step attempts. An install tree is not a
complete statement of what the installer created — the Ingress's host lives in the installer's rc
file, which the deployed process does not carry — so pruning on "the tree does not mention it"
removed the address the release route is reached on (F-685).

### D-751 — A release answers with one markdown report for every reader

> _2026-11-03 · realm/blong-kustomize · active · sha256:e3e1a2f49313_

release.notify answers with a report as well as a verdict: the suite, the version it moved to (and
from, when the seam could read the previous value), the fields the patch or the pass applied, the
pass counts when the operator updated itself, and the reason a seam did nothing. The same facts are
rendered once as a markdown document, which the deploy workflow appends to the job summary and a
chat channel can post unchanged, so the two readers cannot drift into two accounts of one release.
The document is a bullet list rather than a table because both surfaces render bullets and only one
renders tables, and every value is backticked so a version cannot be read as prose. The report is
built by an exported pure function from the same inputs the handler used, which is what lets a test
hold the wording down without a cluster.

### D-753 — portal / is Exact for the bundle and Prefix for the realm

> _2026-11-04 · realm/blong-kustomize · active · sha256:f474299d616a_

An Ingress cannot give one path two backends, so the bundle's server and the realm's fallback
coexist as an Exact / (the redirect) and a Prefix / (everything else). The collision check therefore
compares path and pathType rather than path alone: refusing the pair would keep the realm as the
bundle's server, which is what this change removes. The trade is one Ingress rule more per host, and
a reader has to know that Exact beats Prefix in every controller.

### D-754 — the asset server is on by default when a portal exists

> _2026-11-04 · realm/blong-kustomize · active · sha256:2b45640ea102_

The asset server is enabled whenever a portal exists rather than by an explicit flag, because a
suite that publishes a page publishes the build behind it and a second setting would be a setting a
suite forgets. enabled: false is the escape hatch that keeps the framework's built-in serve, and an
operator install never gets one because it publishes no tenant bundle.

### D-755 — the root is one Prefix rule and the API surface has a catch-all

> _2026-11-04 · realm/blong-kustomize · active · sha256:c71f14789ec3_

The live cluster answered / from the realm although the asset server owned it: Traefik treats an
Exact / and a Prefix / as one path and keeps one of them, so the redirect was never served. The tree
now gives the root to the asset server as a Prefix and names the realm's public surfaces explicitly
(/documentation), and the RPC surface gets /rpc/ as a catch-all behind the per-namespace rules. The
catch-all is what restores subject.object.schema — a companion namespace every process carries and
no deployment is named after — which the old root fallback used to answer. One catch-all per host,
because two portals on one host share it and every process carries the companions.

### D-798 — A contributed port name is translated to a DNS label in the plan

> _2026-11-10 · realm/blong-kustomize · active · sha256:90cc98759361_

A component writes k8sPorts as a map keyed by camelCase, by the repository's naming convention, but
a container port and a Service port are an IANA service name: lower case, at most fifteen
characters. The chat realm's chatSlack key was emitted verbatim and the cluster refused every
Service and the Deployment with an RFC 1123 error, so a suite that had deployed nothing yet could
not be applied at all. planFromRegistry now translates each contributed name with k8sPortName, once,
before the container and the Service read it; ingress entries bind by number and are untouched. The
alternative, renaming one realm's keys, leaves the next realm to discover the same rule, and the map
key stays camelCase because that is what the rest of the configuration looks like.

### D-799 — A contributed ingress carries its host's annotations

> _2026-11-10 · realm/blong-kustomize · active · sha256:763b67d775e8_

A contributed ingress may carry the host's ingress-controller annotations, and the generator merges
them per host exactly as it merges a portal's. The case that forced it is a realm whose webhook
answers on a host of its own: the contribution named a TLS secret, nothing asked cert-manager for
the certificate, and the host answered no handshake at all, so the platform could not open the
request URL the port had just written into the app. Annotations belong to the Ingress rather than to
a path, which is why one entry naming the issuer is enough for every path beside it, and why the key
is a host-shaped record rather than a per-entry scalar. The webhook host is the suite's to name, so
its annotations are the suite's; a portal's stay in the CR because a tenant names the host. Letting
a CR name a contributed webhook host, and with it the issuer, is still open (T-624).

### D-800 — A contributed ingress is addressed by the deployment, not the tree

> _2026-11-10 · realm/blong-kustomize · active · sha256:6176cb2671fb_

A realm contributes the path and the port of its webhook; the host, the certificate and the issuer
that signs it belong to whoever runs the deployment, so a tenant names them and no source tree does.
The declaration is one field read from two places: the k8s intent's rc file for a local run, and the
BlongDeployment for a release, which is why the CRD now carries spec.ingresses as a map keyed by the
name the contribution uses and why the CR the tree writes carries the addresses it planned with. The
merge keeps what the contribution said about the host it shares, so an override naming only the
issuer does not erase a policy beside it, and a field the override omits keeps the contribution's
answer. The address stays out of the artifact entirely: the example CR beside the base writes
PLACEHOLDER where the host goes, which is how a tenant learns the field exists without the
repository naming a domain. It also settles the reconcile: the operator regenerates the tree from
the CR, so a host the CR could not state was a webhook that came back with no host on the next pass,
and a suite had to commit one to keep it.

### D-833 — An attached realm rides another realm's process

> _2026-11-13 · realm/blong-kustomize · active · sha256:f59355f87807_

A realm can now be carried by another realm's process instead of owning one:
`k8sRealmRole: 'attached'` with `k8sRealmAttachedTo` naming the host, which defaults to `core`. The
host is found by the selectors a deployment was built from, not by the deployment's name, so the
monolith needs no case of its own — its one process carries `core` — and a `namespace` or `group`
profile works the same way. A host the profile gives no process (a `group` map that names no `core`)
makes the attached realm ride every process rather than vanish, because a namespace the browser
draws pages for and nothing answers is the silent failure the todo was filed about.

`core/blong-realm` declares it for `blong`, which is the case T-600 was about: the Observe pages
call `blong.*`, six reads of the semantic log, and a fifth pod for them is a process to pay for and
a Service to keep in step. The plan now puts the realm's layers on the `core` deployment, that pod
labels itself `blong.feasible.one/namespace-blong`, `unservedNamespaces` publishes
`services/blong.yaml` selecting it, and the Ingress routes `/rpc/blong` there. Two things had to
change beside the role: `blong` left `INTERNAL_REALMS`, which had kept its layers out of every
process, and the namespace left the `internalNS` filter, which had kept `blong` out of a
deployment's namespace list.

The Ingress rule moved with it. It used to write `/rpc/<namespace>` only for a deployment _named_
after a namespace it answers, which no attached realm is; it now writes one for every namespace
whose Service exists, so `/rpc/subject` appears as well and the catch-all covers only what has no
Service. The server-side loading was already answering `blong.*` from every pod — a framework
realm's config block is created whether or not the plan names it — so what was missing was the
Service and the path, not the handler.

What configuration still decides: the realm's own role block (`service` gives it a pod, `none` drops
it, `companion` puts it everywhere) and `framework.realms.blong: false`, which stops the realm
loading so the plan has nothing to place. Enabling it is therefore implicit for a suite that loads
the realm, and stated only where a suite disagrees.

Not fixed here: a deployment still has no semantic-log service to point `blong.semlog.url` at, so
the pages will answer 500 from the adapter's `127.0.0.1:9455` default until one is deployed. That is
a separate question — which process assembles the records, and how every pod is told its address.

### D-834 — The fill module travels in the overlay, not the base

> _2026-11-13 · realm/blong-kustomize · active · sha256:fa894a20bd7a_

A committed base holds what every deployment of a suite shares, and the fill module is not one of
them: `fill.ts` runs inside every fill Job, so its bytes are a fact about the realm that deploys
rather than about the suite. The split now writes the `fill-script` ConfigMap into the overlay's
suite child, and the base keeps only the templates that mount it.

What the old placement cost was a stale pin rather than disk space. A deploy regenerates `local/`
beside the base it found (`layout=local`, @@D-475) and nothing rewrites the base's objects, so a
release that changed `fill.ts` left every tenant's fill Job running the module the base was
generated with while the artifact, the image and the volume moved on — the one direction of drift a
fill Job cannot survive, because the module is what unpacks the artifact.

The placeholder alternative was refused. The base could have carried `binaryData` with `PLACEHOLDER`
for the module and a patch putting the bytes back, which is how the image and the version leave the
base (@@T-449 @@D-652), but the value here is six kilobytes of base64: a patch that size is a file
no reviewer reads, and a base object whose whole content is the token says less than an absent one.
Moving the object instead follows the split's existing answer for what the overlay owns outright —
the Ingresses and the aliases a CR may point elsewhere (@@D-506) — and the composed tree carries
exactly one ConfigMap, which both composers prove in the tree tests.

Nothing changes for a flat tree or for the operator: the operator writes the ConfigMap from its own
artifact on every reconcile, and a flat tree carries it as before. What changes is a
`kubectl apply -k` of a regenerated tree, which now fills with the module the realm generating it
imports.

### D-855 — One secret for the suite, named blong-secrets

> _2026-11-14 · realm/blong-kustomize · active · sha256:06f4a1defc29_

The Secret the operator fills was called `gateway-keys`, which named one consumer of a channel that
is generic by construction: it holds a single `config` key whose value is an rc document, and every
pod mounts it at `/home/node/.config/blong_release/` so `rc` reads it as the deployment's own
configuration. Anything a process needs and a tree must not carry belongs there. It is now
`blong-secrets` (`SUITE_SECRETS_SECRET`), labelled `blong.feasible.one/suite-secrets`, with the
volume called `secrets`. The old name is still _read_ — the ensure matches a Secret called
`gateway-keys` and the prune rule treats its label as this one — so the first pass after the change
fills the object that already exists instead of writing a second one and leaving the pods' mount
pointing at the old one.

It is the **operator's object**, and it holds only what the operator generates: the gateway pair,
`remote.client.*`, `kustomize.login.session.key`, the blob key and the cookie secret. Nothing a
person typed goes in it — a hand-set value belongs in the tenant's own file instead, which is
`blong-releaserc` (`/home/node/.blong_releaserc`) or `blong-releaserc-etc` (`/etc/blong_releaserc`),
and which `rc` merges over everything else. The split is what makes the object safe for a pass to
own and to prune: everything in it can be regenerated for a fresh deployment, and nothing in it is
the only copy of something somebody knows. A credential the suite dials with — the database user and
password — is exactly that kind of value, so it lives in the site rc file and not here (`@@D-857`).

### D-856 — The operator generates the values the app owns, and only merges

> _2026-11-14 · realm/blong-kustomize · active · sha256:44eca60a5700_

The operator generated the gateway pair and nothing else, so a released blob realm had no key at
all: `blobSettings` fell back to `BLOB_CBC_KEY` and `BLOB_COOKIE_SECRET`, which a deployment had to
supply into a Secret nobody wrote. The ensure now fills the same document with
`blob.blobDispatch.crypto.key` (32 bytes, hex) and `blob.blobDispatch.cookie.secret` (32 bytes,
base64url) beside `gateway.sign`/`gateway.encrypt`, `remote.client.*` and
`kustomize.login.session.key`, and the blob port no longer declares an env pair — one channel, one
mount, and a value a realm adds later needs no second Secret. The write is a merge, not a
replacement: a value already in the document wins, so a pass adds only what an older one could not
have known and never rotates a key that browsers' sessions or stored blobs are holding. A document
the realm cannot parse is reported rather than overwritten, because it may be the deployment's own.

### D-857 — Credentials the operator does not own are supplied, not generated

> _2026-11-14 · realm/blong-kustomize · active · sha256:30cff4ab27a1_

"Generated when missing" cannot apply to a database the operator does not run: a password it invents
is one the server was never told, so the first connection fails. So the rule is by ownership. For a
service the tree brings along, the existing `<service>-credentials` path generates the values, keeps
them stable across passes and hands them to every suite process as environment (`@@D-509`). For a
service the deployment only dials, the credential is _supplied_ — and it is the _pair_ that goes
there, user and password, not the password alone: a tree that names the user still carries half a
credential, and the adapter's default (`blong-admin`) is exactly the wrong one to fall back to. So
`realm/blong-sport/index.ts`, `realm/blong-chat/index.ts` and `suite/blong-suite/server.ts` name
`host`, `port` and `database` and nothing else.

Where it is supplied is the tenant's file, not the operator's Secret (`@@D-855`):
`blong-releaserc-etc`, mounted at `/etc/blong_releaserc` (and `blong-releaserc` at
`/home/node/.blong_releaserc`), which `rc` merges over everything else. That file holds the whole
`connection` object rather than the credential inside it, because whatever `connection` block merges
last _is_ the connection — a document carrying only `user` and `password` would leave the process
dialling `127.0.0.1` (F-414). The three namespaces in the dev cluster were given theirs by hand this
way: `blong-releaserc-etc` in `blong-sport`, `blong-chat` and `blong-suite` carries
`srv.db.knex.connection` with `host: db`, the port, the suite's own user and its database. What the
operator owns — the gateway pair, the blob key, the cookie secret, any HMAC key — it generates; what
it does not own, it reads from the tenant's file.

### D-868 — A claim name is refused where the plan is built, not where the cluster applies it

> _2026-11-15 · realm/blong-kustomize · active · sha256:87fd80bb0dbe_

The k8s e2e job failed at kubectl apply with PersistentVolumeClaim "blobStorage" is invalid:
metadata.name: Invalid value: a lowercase RFC 1123 subdomain must consist of lower case alphanumeric
characters, '-' or '.'. The name came from the map key of k8sVolumes in
realm/blong-blob/adapter/store.ts, which core/blong/types.ts documents as the name the claim takes:
the repository writes configuration keys in camelCase, k8sPorts is translated for that reason by
k8sPortName, and nothing translated or checked a volume key, so a suite could be built, packaged and
published before one rejected name stopped the install. Two things changed. The blob declaration now
writes blob-storage, and its ingress key became blobStore at the time, because a key that reads like
a claim name while its entry names itself in name is the confusion that produced the defect — that
ingress has since moved off the store altogether, to the dispatch port that serves the path
(@@D-870). The plan refuses any k8sVolumes name that is not an RFC 1123 subdomain, in
k8sVolumeNameCheck called from planFromRegistry, naming the entry and the rule: the tree is composed
after the plan, so this fails at blong k8s instead of in a Job in CI. Translation was rejected
rather than forgotten: a claim name is an identity a mount matches by, so silently renaming an
author's key would make the tree disagree with what the realm declared, whereas ports carry no
stored identity and had to be translated. The behaviour change is only for keys no working
deployment could have had — a name the API server refuses never installed — and the plan test that
asserted shopWorkspace survives as a plan fixture now asserts the refusal instead.

### D-870 — A path the page fetches is served on the page's own host, and the plan resolves which

> _2026-11-16 · realm/blong-kustomize · active · sha256:9570ed5d3bf6_

A blob was read through an Ingress named default with no host: the store adapter declared path /a
with no host, so it fell into the hostless Ingress beside the portal's own, and its backend was
blong-sport — a Deployment, not a Service. Three things were wrong and each had a cause. The address
was declared by the adapter that owns the claim, so the port answering the namespace was unknown to
it: the claim and the address are now separate, the volume staying with the store and k8sIngresses
moving to blobDispatch, which is the port whose blobRead declares basePath /a. The address cannot
name a host, because blobScopeIssue sets the scope cookie for the portal's host and a browser sends
that cookie only to the origin that issued it, so the served path has to be a path of that host — a
new sameOrigin flag says exactly that, and the plan resolves the host from the portal whose
deployment answers the port's namespace. It is deliberately not the default: a webhook must stay off
the portal's host, where the host's annotations would put it behind the portal's authentication, so
a contribution that does not say sameOrigin keeps waiting for the tenant's host as before. The
backend was resolved from a deployment name, a defect the chat webhooks share only because a Service
happens to be named after that deployment there; it is now the Service named after the namespace the
port answers, which covers a companion's namespace too — plan.services lists only the namespaces a
realm owns, and blob is a companion whose Service the tree publishes generically. An install tree
has no portals at all, so a sameOrigin path is written by the operator's pass from the CR rather
than by the installer, and a sameOrigin path with no portal fronting it is refused where the plan is
built: written without a host it would answer at every host and carry no cookie, which is the defect
it exists to prevent.

### D-871 — A realm says what it needs, and a companion another realm names rides only its callers

> _2026-11-16 · realm/blong-kustomize · active · sha256:c7e06ff42040_

Fixing the blob ingress made the cost of `companion` visible: a realm whose role is `companion` rode
every process of a suite, so `blob` — a store one `party` field writes — put its handler group, its
adapters, its `blob-storage` claim and its Ingress path into every pod, including the pods of realms
that never touch a file. The role is the right one (a realm with no process of its own, answered
in-process by whoever calls it) and the reach was the mistake: "carried by every process" is only
correct when every process might call it, which is true of `core` in practice and false of a store.

So a realm now says what it needs: `k8sNeeds: ['blob']` in its own `server.ts` beside its role,
which `party` and `sport` both declare, and the realm they name is carried by the processes that
carry their callers and by no other. The declaration is the caller's rather than the store's because
the caller is the one that knows what it calls — a store cannot see who will use it, and a
provider-side audience list would be a shared realm edited every time a new realm starts storing a
file. A companion that nobody names keeps the answer it always had, every process, which is what a
library realm every caller reaches in-process wants: `core`, `srv` and `blong` stay untouched by
this. Scoping is a statement about memory and latency rather than about reach: every namespace a
process answers already gets a Service, so a caller in a process that does not carry the realm dials
one that does and pays a hop instead of loading a copy.

A need is checked where the plan is built, because it is a statement about a suite the realm does
not see. A name the suite does not load is refused — the shape the blob store had shipped in, as a
child of a suite that loads no `party`, so a store with a claim and an Ingress path and no caller.
And a need naming a realm with a process of its own is refused too, `service` or `both`: such a
realm is reached by its Service, so the key would be a setting nothing reads. That second refusal is
also why the reach of a `both` realm is not this mechanism's business — `core` and `access` are
carried everywhere by their role, and narrowing them is a separate question with its own
measurements (`@@T-692`).

### D-872 — A committed tree names what a deploy puts there, so a release changes nothing a repository commits

> _2026-11-16 · realm/blong-kustomize · active · sha256:04f8547544a0_

The split was meant to put every value a deploy owns into the overlay, and a drift check made the
gap expensive: what stayed behind in the committed half was _not_ a value but the trace of one, so a
release rewrote committed files that describe nothing about the release. Three traces, found one
after another.

The first is the fingerprint. A base object carries `blong.feasible.one/spec-hash`, which is what a
reconcile compares to decide an object is unchanged, and it was stamped while the tree was built —
over the object as the _plan_ had it, version in the labels and all. A split then takes the version
out, but it kept the hash that mentioned it, so a release that changed only the version rewrote
sixteen committed files with one new hash each. It is now stamped over what the file actually holds,
so the committed base is a function of the base's own content.

The second is the pod's `app.kubernetes.io/instance`. The placeholder pass turns a template's
instance into `<template>-PLACEHOLDER-<stamp>`, and the stamp is a hash of what the Job runs —
`volumeIdentity` included, so it moves with the release — which put a release-derived 8-hex fragment
into a name the base also carries. The pod's labels are now named after the template itself and the
patch puts the real labels back, so what stays in the base is a name.

The third is what the fill container is told to fetch. Its `BLONG_ARTIFACT_URL` and
`BLONG_ARTIFACT_PATH` held the release's address, and a plan with no artifact held an empty string —
which no substitution can find, so the template could not be pointed at the deploy either way. Both
are now `PLACEHOLDER` unconditionally and the patch restores the environment.

The sample declaration was the same mistake in a different place. `example/blongdeployment.yaml` is
committed with its `version` and the artifact's digest, so a sample written at `1.20.1` is stale the
moment `1.20.2` ships, and every tenant who copies it deploys the older artifact. The host was
already a placeholder because the tenant names it; the version and digest join it, and the file is
stamped after the substitution so its fingerprint is its own too.

The reason this matters beyond tidiness is that a repository that commits a version-dependent tree
cannot be released: a release bumps the package whose files changed, the bump changes the tree, the
tree is regenerated and committed, and that commit is the next release's reason. `stampSpecHash`
over pre-placeholder values was that loop, one file per label at a time, and no reviewer would have
called it a change. The rule that comes out of it: the committed half names what a deploy puts
there, never what the releasing build was, and a generation is deterministic over the plan alone —
which is what lets the drift check be a plain `git diff` rather than a heuristic (`@@D-489`). The
test `aCommittedTreeIsIndependentOfTheRelease` pins it by generating one plan twice, the second time
with a different version and digest, and comparing the committed bytes.

### D-873 — A backing service's environment is the deploy's, so the base carries none of it

> _2026-11-16 · realm/blong-kustomize · active · sha256:a4b5b7db7116_

The split's rule is that the base holds the design and the overlay holds what a deploy decides, and
one field broke it quietly: the `envFrom` a Deployment carries, which names the Secret of every
backing service the deployment brings. It is built from `plan.backingServices`, so the base was a
function of whoever generated it — the suite's committed tree carried the credentials of a MySQL its
declaration had switched on, and after the switch was corrected in an rc, the base CI regenerates
carried none.

Both directions are wrong in their own way. A base that has the environment and a deploy that
switches the service off is survivable, because the reference is `optional: true` — that flag exists
for exactly this and its comment says so. A base that lacks it and a deploy that switches the
service _on_ is not: the overlay patches the image, the volume source and the labels, and cannot add
an environment the declaration of the artifact did not name, so the tenant gets a database with a
generated Secret that no process ever reads. The second direction is the one that cannot be repaired
at apply time, which is what makes this a defect rather than an inconvenience (`@@T-693`).

So the environment is dropped from the base rather than placeholdered, and the overlay's patch
carries it beside the image and the volume — one strategic-merge entry per container, keyed by name,
because that is what a patch on `containers` merges on. A placeholder is not available here:
`secretRef.name` naming `PLACEHOLDER` is a reference to a Secret nobody creates, and `optional`
would hide it, so a tree that looked correct would run a suite with no database credentials at all.

What the base keeps is the environment the suite declares for itself (`deployment.env`), which is
not a deploy's to change. The division is the same one `credentialsEnvFrom` already documented: the
tree writes the Secret, and this decides who reads it.

### D-943 — Namespace-wide records are one destination every process reads, for now

> _2026-11-20 · realm/blong-kustomize · active · sha256:598b1776b601_

A viewer deployed beside a suite should show the whole namespace, and the writer is per process, so
"everything in the namespace" is one decision reaching every pod. Of the three shapes - a
configuration key every process reads, a privileged DaemonSet with hostNetwork that collects from
the node, and a mutating webhook injecting an agent into every pod - the first is chosen for now,
because it is the one the deployment can do on its own: the tree already starts every process it
writes (realm Deployments, the migrate and seed Jobs), and T-738 makes it append
log.destination.host and log.destination.port to each of them, so the records arrive with no second
component and no privilege.

What that answers, and what it does not. Everything the operator deploys is covered, including the
Jobs, because they are started from the same arguments. A pod started outside the operator - a
kubectl run, a debug container, a realm somebody installed by hand - sends nothing unless whoever
started it passes the same two settings, and nothing can tell the reader it is missing: the viewer
shows a gap nobody can see. That is the case a DaemonSet would catch, and it is the reason this is a
decision rather than a conclusion: the day a deployment needs records from workloads it does not
manage, the answer is a hostNetwork collector on the node forwarding to the viewer's Service, at the
cost of a privileged workload, a port the node owns and one more thing to deploy. A webhook is the
complete answer and the most work, and nothing today justifies it.

The verification the decision still needs is the one the todo named: deploy a suite with a viewer,
start a second workload in the namespace that the operator did not deploy, and read the viewer. With
the configuration shape that workload is expected to be invisible, and seeing the gap is what would
justify the collector.

### D-944 — A viewer is part of the deployment, not a second workload

> _2026-11-20 · realm/blong-kustomize · active · sha256:7fbd899fed66_

A log viewer for a deployment is three things that are worthless apart: the process, the address it
answers on, and the destination every other process is started with. The tree writes all three from
one field, spec.logViewer, so asking for a viewer is one line in the CR rather than a fourth
workload an operator has to write, wire and remember.

The destination travels as command-line arguments to the suite entry, not as a file in the tree,
because that is the one channel every process the tree starts already reads: the realm Deployments,
the migrate and seed Jobs, and a kubectl run of the same image all take it the same way. A process
that has it sends its records beside whatever it prints, so a deployment that loses the viewer still
has its terminal (D-930). The host defaults to the Service's own name, because inside one namespace
that name survives the pod it pointed at, and a suite that sends records somewhere else names a
host.

The image: the viewer is a program rather than a suite entry, so no suite's deploy closure carries
it. The framework Dockerfile gained a viewer target — a second rush deploy of the package into the
same tree plus the client build, then a stage whose entry point is the viewer — rather than a second
Dockerfile, which would have had to repeat the generated manifest block and would have gone stale
the first time a package was added.

The CR carries the request and not the resolution, for the reason every other field does: the
operator regenerates the tree from the CR, and a Service name or a host frozen at planning time is a
tenancy's answer kept after the tenancy moved.

Untested against a cluster. The tree, the objects and the arguments are asserted by a unit test;
that a deployed suite's records actually arrive is the experiment T-738 named, and it has not been
run.

### D-951 — The deployment engine knows no realm by name, only a realm switch

> _2026-11-21 · realm/blong-kustomize · active · sha256:3221ea15848b_

The deployment engine has no case for any particular realm, and the log viewer is what forced the
question: it began as a second Deployment and Service the tree wrote from its own image, and once
the viewer became a realm the special case was the wrong half to keep. Two generic answers replaced
it, and both are about what a realm _is_ rather than about what it is called.

A deployment decides which realms it runs. A realm declares what it can be (`k8sRealmRole`: a
process of its own, carried by others, or both), which is a property of the code;
`kustomize.deploy.realms` is the deployment's own answer, `{enabled: false}` a realm it leaves out
and `true` one it wants even though the realm declares `none`. The switch is folded into the role
lookup in `planFromRegistry`, so one answer reaches everything that follows from a realm being there
— the split, the layer flags each Deployment is started with, the Services, the ingress paths and
the portals — and a name the suite does not load is refused, because a switch that switches nothing
is a deployment that believes it left a realm out. It travels in the CR for the reason every other
declaration does: the operator regenerates the tree from the CR, and a realm a tenant left out would
otherwise come back on its next pass.

A port a realm contributes has an address in every profile. A namespace publishes a Service only
when a _dispatch_ port owns it, and a monolith names its one Deployment after the suite, so a realm
that opens a port for others to dial — the viewer's UDP receiver is the first — had no name to be
reached at except one the suite's own configuration could not know. The planner now adds a Service
named after any deployable realm whose contribution carries ports, beside the ones the namespaces
and the deployments already publish, and `serviceResource` renders it with `rpc`, `http` and those
ports. That is what makes `log.destination: {host: viewer, port: 9999}` a configuration a suite can
write down without knowing how it will be split: in the `realm` and `namespace` profiles the name
was already there, and in a monolith it is the only name that stays put.

The consequences are worth naming because they were the alternative: nothing in `generator.ts`
writes a viewer Deployment or Service, `plan.ts` has no viewer type, no constant and no argument
builder, the CRD has no `logViewer` field, and `core/blong-gogo/docker/blong-gogo.Dockerfile` lost
the `viewer` stage and the `@feasibleone/blong-log` deploy closure it existed for. The image is the
framework's again — one entry point, one dependency tree — and the viewer travels in the suite
artifact like every other realm, with `realm/blong-viewer`'s own `k8sPorts` as the only statement
about its address.

### D-1019 — A declaration can be a draft, and its first release is what promotes it

> _2026-11-25 · realm/blong-kustomize · active · sha256:d27c81c81fd8_

A `BlongDeployment` has to exist before the release that names its artifact can patch it — the
release call is a JSON patch on `/spec/version` and `/spec/suiteVolume/artifact`, so a CR created
afterwards is one nobody patches. But a CR created first is a CR the operator converges, and its
artifact does not exist yet: the first attempt at the agent cut-over fetched a release that had not
been published and answered `404 Not Found` on every pass, which is a CR in no phase, a log filling
with the same line, and a tree that would have been written had the fetch been the only problem.

So a declaration can say it is not ready: `spec.draft: true` means "converge nothing until the first
release names an artifact". A pass over a draft plans nothing — no tree, no Ingress, no fill Job —
and reports `phase: Draft` with the reason, so `kubectl get bdep` answers "waiting" rather than
looking like a rollout that stalled. The release is what promotes it: the same patch that names the
artifact also writes `/spec/draft: false`, because the two facts belong to one moment and a CR that
carries an artifact while still refusing to converge is a state a reader would have to resolve by
hand.

The flag is unconditional in that patch — a CR that never said `draft` already means `false`, and a
member that is absent is one every later pass has to guess about. It is deliberately not a pause:
`draft` is about a declaration that has no artifact yet, and a tenant who wants to freeze a running
deployment is asking for a different field with different semantics, which is why `draft` is cleared
by a release rather than respected by it.

The CRD ships beside the operator's install tree, so the field becomes usable when the operator's
own release lands, not before: a CR that carries it against an older CRD is refused by the API
server as an unknown field. That order is exactly what the cut-over the field exists for needs — and
it is why the live `blong-agent` CR was created without it and left to converge on its release.

### D-1022 — A realm CLI answers what a folder can answer, without loading the realm

> _2026-11-26 · realm/blong-kustomize · active · sha256:f52da661d3c2_

A tenant that installs the deployment tooling with `npx` has no checkout, so a CLI that provisions
has to answer from an empty folder — and the framework's CLI plumbing could not: `runCli` always
loaded the suite and resolved a handler method, which is a realm registry a filesystem command never
reads and a cluster adapter a machine may not have. `CliOptions` therefore gained two things.
`command()` may return a **local** command, which runs in-process and is answered before any load;
`init`, `provision` and `secret` are those, and they write files and shell out to `kubectl` alone.
And `CliOptions.help` resolves `--help` from the positionals, so `blong-kustomize`, `… provision`
and `… provision restore` each answer with their own level — the three-level shape `blong-dev`
prints, which is what lets a coding agent explore what it needs instead of reading one wall of text.
`realm/blong-kustomize/bin/help.ts` holds the registry and `bin/provision.ts` the verbs; the
provisioning that used to be `realm/blong-agent/scripts/provision.sh` is now
`blong-kustomize provision`, generic over suites, with `init` writing the two files a tenant edits
and a generic configuration when the folder is nobody's package.

### D-1024 — init writes the tenant's rc file, not a sample of it

> _2026-11-26 · realm/blong-kustomize · active · sha256:451e973db411_

`init` wrote a `blong_releaserc.example` and told the reader to copy it, which is one command
between the tool saying what a tenant needs and the tenant having it — and the copy is where a value
gets forgotten, because the file the deployment mounts is the one nobody wrote. `init` now writes
`rc/blong_releaserc` itself: what the command can know is filled in (the host, the port, the
database named after the namespace), what it cannot is empty with the sentence that says what goes
there, and `--set path=value` fills the rest from whatever the caller already knows, since a guess
is a value somebody later trusts. `provision tenant` refuses to run without the file and names the
command that writes it. The folder itself is ignored whole (`@@D-1025`), so there is one name for
the content and no second copy of it in a repository.

### D-1025 — The provision folder is the tenant's, so it is generated and ignored

> _2026-11-26 · realm/blong-kustomize · active · sha256:79b0365065eb_

`system/provision/` holds nothing the repository should keep. Its namespace is derived from a
deployment, its kustomization is a template `init` writes, and its rc file is what that deployment
dials — answers that belong to a tenant and not to a suite, and a clone would carry a stale copy of
answers it does not hold. `init` therefore writes one `.gitignore` at the folder's root containing
`*`, and never a `.gitignore` per file: the folder exists on the machine that provisions, disappears
from a checkout, and is regenerated by the command that made it. What this removes is the second
half of a bad choice — a committed folder whose rc file had to be excluded on its own, and a
committed copy of it beside a suite whose CI run then tested the file rather than the command. A
pipeline is a tenant too, so the CI step now runs `init` with `--set` for the credentials
`test/integration/` creates: `--set` repeats, writes a dotted path into the rc the command just
wrote, and exists so that a pipeline needs no heredoc to supply what it already knows.

### D-1026 — A tenant line it cannot fill is a comment, not an empty value

> _2026-11-26 · realm/blong-kustomize · active · sha256:b98aa9455531_

A tenant's rc file merges _over_ the suite's configuration, so a line it holds wins — and an empty
line is a line. `init` wrote `user: ""` and `password: ""` where it could not know the values, which
silently replaced whatever default the suite declared with nothing, and the failure looked like a
wrong credential rather than a wrong file. It writes those lines as comments instead: a tenant that
needs a value uncomments or `--set`s it, and a tenant that does not leaves the suite's default in
place. The rule generalises to every value a provisioning command cannot know — a comment is an
absence, `""` is an answer — and it is the reason `--set` exists rather than a placeholder: what the
caller knows is written as a value, and everything else stays out of the merge.

### D-1027 — A tenant's half is one folder and three steps

> _2026-11-26 · realm/blong-kustomize · active · sha256:680c1b5ab2f6_

The tenant's half of a deployment was four steps and two folders: `init` wrote a namespace and an rc
file, the operator's grants sat in the _generated_ tree in `system/kustomize/base/grants/` where
every pass skipped them with a message — the one object a pass may not write, kept beside the ones
it must — and the declaration was applied separately, after a release, by a verb of its own. It is
three steps and one folder now. `init` writes `system/provision/` whole: the namespace, the
declaration as a draft, the RBAC the operator runs under here plus the cluster-scoped pair the UI
needs, the kustomization that applies them in order, the rc file the tenant edits, and a master key
— random, 0600, ignored with the folder, and never printed. The tenant edits the rc, marking what is
a secret with `# seal` (the conventional names are sealed without the marker), and
`blong-kustomize provision` seals it, creates the `blong-master-key` Secret from the tenant's key,
and applies the folder. `--force` rewrites files and keeps the key: rotating it makes every sealed
value unreadable and has a flag of its own. The tree keeps only what a pass may write, which is why
the grants left it and why the split layout no longer has a plumbing rule to route them.

### D-1028 — A draft declaration is refused where the CRD cannot declare it

> _2026-11-26 · realm/blong-kustomize · active · sha256:989765b09d3d_

`spec.draft` is only half a feature when it lives in code alone. The CRD is install-owned — a
release skips it, deliberately, because a tag that could rewrite the schema is a tag that can change
what the cluster accepts — so a cluster whose operator predates the field keeps a schema without it,
and a structural schema _prunes_ what it does not declare without an error. A draft declaration
would then apply, lose `draft`, and converge a suite that names no artifact: the failure the flag
exists to prevent, arriving silently. Two guards close it. `provision` asks the cluster whether its
CRD declares `draft` before it applies a declaration, and refuses with the two commands that fix it;
and the check reads the kustomization rather than the folder, so a tenant whose cluster cannot
honour `draft` comments the declaration out and keeps the file for later. On the release side,
`releasePatch` no longer assumes `spec.suiteVolume` exists: it reads the declaration once — the
version for the report and the volume for the patch — and writes the whole member when it does not,
because a JSON-patch `add` needs its parent and a skeleton declaration has none (`@@T-834`).

### D-1029 — The master key is applied by the folder like every other secret

> _2026-11-26 · realm/blong-kustomize · active · sha256:c999801fc8ef_

The master key was the one thing a tenant's folder did not apply. `init` wrote `.master_key` and
`provision` created `blong-master-key` with a YAML body piped through `kubectl apply -f -`, out of
band and after the folder: one command claimed to apply a tenant and half of it happened somewhere a
reader could not see, which is exactly the shape a folder is supposed to remove. The key is a
`secretGenerator` entry now, beside the rc file's, so the folder is the whole of what a tenant
provisions and one apply is the answer. Two details make it work: the generator copies the file's
bytes verbatim, so `init` writes the key with no trailing newline — a newline would be part of the
key — and the name has to be fixed with `disableNameSuffixHash`, because the workloads read
`blong-master-key` through a `secretKeyRef` and a hash suffix would rename it under them. What keeps
it safe is a check that replaces the old "create if absent": before applying, `provision` reads the
cluster's key and refuses when it differs from the folder's, naming the three ways out, because
applying would otherwise replace a key every sealed value was written with. `--force` says out loud
that it is replacing one, rather than reporting a match.

### D-1030 — A tenant folder can be made without a declaration

> _2026-11-26 · realm/blong-kustomize · active · sha256:af8fbae29f5b_

init --without-declaration writes every part of the provisioning folder except blongdeployment.yaml,
and leaves the resource out of the kustomization that lists it, for a caller whose declaration is
made somewhere else: the CI runbook generates one from its plan and applies it, so a skeleton
applied by the same run would be a second declaration in the namespace, and the one that converged
first would name an artifact nobody published. The flag is spelled --without- and not --no- because
minimist reads a --no-x argument as the negation of x (declaration: false), a different flag from
the one a caller thinks they wrote; that mistake made the first version of the flag silently do
nothing, leaving a failing grep as its only symptom. The declaration gate in provision consults the
kustomization listing rather than the file, so a folder made this way deploys without a warning
about a member it never had.

### D-1031 — A per-namespace grant sits outside the tenant's kustomization

> _2026-11-26 · realm/blong-kustomize · active · sha256:877486ea2e74_

The grants a pass needs in the namespaces its services run in cannot live in the tenant's
kustomization. Its root `namespace:` field is a rewrite: kustomize renames every namespaced object
it composes into the tenant namespace, so a second Role named blong-operator in blong-services
collides with the tenant's own and the composer refuses the folder outright ("namespace
transformation produces ID conflict"). The same field renames every Namespace object, so the
namespace itself cannot travel inside either. So an extra namespace's objects - the Namespace, the
Role and the RoleBinding - sit in one folder per namespace under `namespaces/<ns>/`, outside the
kustomization, and `provision` applies each folder ahead of the tenant's half with the namespace
first and on its own, because an object cannot be created in a namespace that is not there and a
pass never creates one (INSTALL_OWNED_KINDS). That folder is also the record of what the tenant
granted: `init` derives the list from the declaration it wrote (spec.servicesNamespace, else
blong-services when any service is named), a caller who brings its own declaration
says --services-namespace, and a folder already present counts as named, so a grant made once is not
lost when the flag is not repeated. Removing one is deleting its folder, which is an act rather than
an omission, and provision re-derives the rest on every run so a service added to the declaration
later gets its grant without re-creating anything.

### D-1032 — The exit code reads the seam, not a field that looks like a verdict

> _2026-11-26 · realm/blong-kustomize · active · sha256:0a61cafa6e1f_

`exitCodeFor` in bin/exitCode.ts reads each command's own answer, because these commands report a
failure as a result rather than throwing: the handler catches the cluster's error and describes it,
which is right over the API and wrong for a shell, where a release that patched nothing and one that
landed are the same green line. The rules read the seam rather than a field that merely looks like a
verdict. `updated: false` through the gitops seam is the seam succeeding — the repository owns the
tree, and nothing was meant to be written here — while the same value from the seam that writes is a
failure; a pass that applied some objects and failed others is a failure too, because a half-applied
release announced as applied is the account a reader would trust. `reconcile` exits non-zero when it
applied nothing or failed an object, and `volume-prune` when it answered with a reason instead of a
count — a namespace with nothing to retire is a success, an adapter that was not loaded is not. A
command with no verdict of its own returns undefined so runCli's default stands, which keeps the
rule per command rather than a guess over every result.

### D-1045 — The draft writes the suite identity, the pass writes workloads

> _2026-11-28 · realm/blong-kustomize · active · sha256:fb7cd7d97b1b_

The suite's identity — the `blong` ServiceAccount, the `jobs` Role its pods run under and the
binding between them — is written by the draft now (`bin/provision.ts`, beside the operator's own
grants), and a pass writes workloads only. That is what removes the last RBAC verb from the
operator's grant: `serviceaccounts`, `roles` and `rolebindings` are gone from
`OPERATOR_NAMESPACED_RULES`, so the API server never asks the escalation question and `escalate` and
`bind` had to go with them. The verb that made the old arrangement expensive was the escalation
check itself: the operator applied a Role, the Role's rule was the cross product of three API
groups, and the pairs it implied (`networking.k8s.io/deployments`) could not be held by any writer,
so the only way to apply it was to be allowed to grant what one does not hold. The arrangement no
longer exists rather than being worked around. The cost is one ordering rule, and it is the order
the draft already had: a pass cannot create a `Namespace`, so every namespace needs a `provision`
run before it, and the identity travels in that same run; a namespace whose draft predates this
change has no ServiceAccount and its workload Jobs fail before they start, which `provision verify`
now catches by asking for `serviceaccount blong` in every namespace it grants. The identity kinds
also joined `INSTALL_OWNED_KINDS`, which is what keeps the sweep from listing them at all — a
listing would have found the `ServiceAccount` and the `Role` obsolete, since no tree names them, and
deleted the identity the pods run under.

### D-1095 — Rc rendering needs the key everywhere, and rc changes go through provision rc

> _2026-12-04 · realm/blong-kustomize · active · sha256:777a40644c29_

Every workload that renders a tenant's rc carries the master key, and a process that has none says
so. The deployment container was the only one given `BLONG_MASTER_KEY`; the migration Job mounts the
same rc and runs the same entry, so the first sealed value a tenant added made it die with
`ReferenceError: decrypt is not defined`. Both now take the key from `masterKeyEnv()`, and the
render contexts (`blong-config`, the server loader) always spread `encrypt`, `decrypt` and `open` —
with no key they throw a sentence naming `BLONG_MASTER_KEY`, the tenant's
`system/provision/.master_key` for a local run and the `blong-master-key` Secret for a cluster,
because a missing function name says nothing about the key nobody exported.

A tenant's rc is a live file, and the way to change it is the way that does not touch the cluster's
state: `provision rc` seals the new values and applies the folder's own `secretGenerator` output for
the rc Secret alone, then prints the pod deletion that makes the process re-read it. The other files
the folder holds are either derived (`namespace.yaml`, `grants/`, `kustomization.yaml`) or the
cluster's (`blongdeployment.yaml`, which carries the hosts and whatever a release named). `init`
therefore keeps an existing declaration unless `--force-declaration` asks for a fresh draft, and
`--force` is about the derived manifests only — regenerating and re-applying the folder is what
replaced a live deployment's hosts with `PLACEHOLDER` and sent every pass into a generation error
that read as a converge timeout.

The incident behind these rules is `@@F-918`; the probe that checked them before a release is there
too.

### D-1246 — The spec field is `spec.node.watch`, not a bare `watch`

> _2026-12-13 · realm/blong-kustomize · active · sha256:c950bb9680db_

Planned in [the plan](https://github.com/feasibleone/blong/issues/511).

The owner chose the nested name so later node flags — `--watch-path`, a heap ceiling, an inspector —
land under one object instead of accumulating top-level spec fields. It also separates the two
`watch` words in the codebase: `controller.watch` is the operator's CR-follow loop
(`IControllerConfig`), and `node.watch` is node's supervisor for the process itself. The config
mirrors the spec as `kustomize.deploy.node`, so `--kustomize.deploy.node.watch=true` is the flag
form.

### D-1247 — Watch arrives as the container command, not as a node option

> _2026-12-13 · realm/blong-kustomize · active · sha256:7c5db333cfb3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/511).

`NODE_OPTIONS=--watch` was probed on Node 24.22 (the image's version): the option is accepted and
the script never executes, which is a silent no-op rather than a failure. The command form keeps the
image's entrypoint path explicit and is the same shape the asset container already uses
(`ASSET_BIN`, `command: ['node', ASSET_BIN]`).

### D-1248 — `undefined` is omitted while `false` is written

> _2026-12-13 · realm/blong-kustomize · active · sha256:eecad58971d7_

Planned in [the plan](https://github.com/feasibleone/blong/issues/511).

The behaviour is identical (both run unwatched), but the declaration stays honest: a suite that
never mentioned watch does not grow the field in its committed example, and a suite that turned it
off says so. `planOptionsFromSpec` already follows this rule for every optional field.

### D-1249 — The framework entry path becomes a shared constant

> _2026-12-13 · realm/blong-kustomize · active · sha256:35a917ab5ffa_

Planned in [the plan](https://github.com/feasibleone/blong/issues/511).

`FRAMEWORK_BIN` sits beside `ASSET_BIN` in `plan.ts`, and a test reads
`core/blong-gogo/docker/blong-gogo.Dockerfile` and asserts the constant is the ENTRYPOINT's script.
The image and the tree then cannot drift apart without a red test.

### D-1250 — Only long-running Deployments watch; Jobs do not

> _2026-12-13 · realm/blong-kustomize · active · sha256:485a91a60b7f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/511).

The seed and migration containers are short-lived steps, and a `--watch` supervisor would make a
finished step never finish. `deploymentResource` and the operator Deployment in
`installKustomizeTree` are the only two containers that change.

### D-1251 — The operator's setting lives in `operator-entry.ts`

> _2026-12-13 · realm/blong-kustomize · active · sha256:590826d0bee6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/511).

`.github/deployments.json` names `realm/blong-kustomize` for the operator, but the install tree is
generated from `operator-entry.ts`, whose config block is what `k8s` reads. `index.ts` and
`server.ts` configure the realm's own run and would not reach that tree.

### D-1310 — Watch-mode editing reuses `node.watch` and exposes both suite and blong-gogo roots

> _2026-12-17 · realm/blong-kustomize · active · sha256:aa2b17ff4956_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

No new watch mechanism is introduced: a dev deployment sets `node.watch: true` and enables the fs
realm. Editing under `suite` (`/opt/deploy/suite`) through a pod on a node changes that node's
volume, and editing under `gogo` (`/opt/blong/common/deploy/core/blong-gogo`) changes the framework
package in that pod's writable image layer; `node --watch` restarts the processes that import either
file. A `nodeLocal` volume is per node, so the target list's node label matters; a `shared` volume
is the same on every node. The `gogo` edit is pod-lifetime: a replacement pod reverts to the image
copy until the framework is mounted from a writable volume or rebuilt into an image.

### D-1311 — Ingress-side per-pod routing waits for a pod controller; blong-asset is not a proxy

> _2026-12-17 · realm/blong-kustomize · active · sha256:95c028c2afa9_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

An Ingress maps path to Service, never path to pod, and a Service load-balances its selected pods.
Routing a pod path straight from ingress would need a controller reconciling a selectorless Service,
EndpointSlice and ingress route per fs pod as Deployment pod names and IPs change (or moving fs
processes to StatefulSets for stable ordinals); that is deferred as a transport swap behind the same
`/rpc/fs/<pod>` path. `core/blong-asset` is a static, read-only bundle server with no realm, no API
token and no write path, so proxying through it would reverse its security model and is rejected;
the Kubernetes API server pod proxy already provides deterministic name resolution.

### D-1313 — The deployment inventory is a kustomize-generated ConfigMap

> _2026-12-17 · realm/blong-kustomize · active · sha256:8d406b1b791f_

The plan already knows every Deployment and its namespaces. Writing one ConfigMap from that plan
gives the portal an exact list in monolith and split profiles, survives reconcile, and needs no
cluster permissions or query code at runtime. The inventory is flattened to **one row per namespace
across the whole deployment**: each row names the realm the namespace is served from (`docRealm`),
the Deployment that serves it (`docDeployment`), **that realm's package version** (`docVersion`,
read from the registry's per-realm package metadata, not the suite version) and its
`/documentation/<namespace>` URL. A Deployment that serves several namespaces therefore contributes
several cards, each showing its own serving realm's version. A missing inventory file means local
development, not an error, so the realm falls back to `/documentation`.

### D-1358 — Login reports the deployment browse permission

> _2026-12-19 · realm/blong-kustomize · active · sha256:462d84f38859_

The portal filters its menu by each page's permission, and the deployment browse page asks for
`kustomize.deployment.find`. The login handler returned only `kustomize.reconcile` when the cluster
SubjectAccessReview allowed reconcile, so every identity saw an empty menu. The answer now always
includes `kustomize.deployment.find` and adds `kustomize.reconcile` only when the review allows it;
the Reconcile action also names that permission in the model so it is gated by the menu rules rather
than shown blindly.

### D-1359 — The deployment list spans managed namespaces

> _2026-12-19 · realm/blong-kustomize · active · sha256:eda869a0f4f9_

Reading only the configured suite namespace listed the operator alone, while managed suite processes
live in their own namespaces. `kustomize.deployment.find` now discovers BlongDeployment CRs
cluster-wide, takes each CR's namespace and `spec.servicesNamespace`, adds the configured namespace,
lists Deployments there, and skips namespaces the operator cannot read unless the caller named one
explicitly. The browse model adds a Namespace column so equal Deployment names in different
namespaces are distinct, and the selected row carries both name and namespace to the metrics page.

### D-1360 — Deployment metrics come from the service rpc port

> _2026-12-19 · realm/blong-kustomize · active · sha256:3d1b11b1bb65_

The operator process reaches a deployment's metrics through the Service that fronts its pods, never
through a browser-to-pod connection. `kustomize.metrics.find` reads the Deployment and the Services
in the row's namespace through the cluster adapter, keeps Services whose selector is a subset of the
pod template labels and whose port is named `rpc` or is 8091, prefers the Service named after the
Deployment, and fetches that Service's cluster DNS address on 8091 at `/metrics/history`. A missing
Service, unreadable namespace or failed fetch is returned as an error beside the deployment so one
source cannot hide another. The page is the `kustomize.metrics` component opened by the Deployments
toolbar button, which charts ring and metric selections per source; a deployment whose process has
no ring buffers yet says so instead of drawing an empty chart.

### D-1362 — Opening a deployment shows its read-only details by UID

> _2026-12-19 · realm/blong-kustomize · active · sha256:7f1175ccb2ad_

The Deployments name column opens the model's Open page, whose loadAction is
`kustomize.deployment.get` with the row's `deploymentId`. The handler scans the configured namespace
and the namespaces of the BlongDeployment CRs for that object UID and returns `{deployment: row}` in
the same shape as `kustomize.deployment.find`; an explicit namespace and name narrow the read. The
model marks all detail fields read-only and sets its edit page permission to
`kustomize.deployment.find`, so the page loads without write access and Save stays disabled. The
gateway validation for `kustomize.deployment.get` must accompany the handler: a method the gateway
does not name has no route requiring authentication and its encrypted params are refused.

### D-1364 — BlongDeployment declarations are the Instances page

> _2026-12-19 · realm/blong-kustomize · active · sha256:7f6ffa9dc1cd_

The Deployments page is the Kubernetes Deployment view; the declarations a reconcile pass converges
are BlongDeployment CRs and are now a separate page called Instances so the two are not confused.
Instances reads `kustomize.instance.find` and `kustomize.instance.get` from `clusterCustomFind`,
shows name, namespace, phase, version and profile, and carries the Reconcile button that used to sit
on Deployments. The Instances detail fields are read-only and its Open page uses the read
permission. The Kubernetes Deployments page kept Metrics and gained a namespace navigator:
`kustomize.namespace.find` lists only managed namespaces that hold a Deployment, the navigator
selection sends `namespace` to `kustomize.deployment.find` through the table widget's `master` map,
and the page shows the selected namespace's Deployments. The login answer reports both
`kustomize.deployment.find` and `kustomize.instance.find` so both menu entries are visible.

### D-1445 — fill links the framework only for an artifact whose metadata omits blong

> _2026-12-20 · realm/blong-kustomize · active · sha256:33de8e9daa91_

Filtered-artifact detection in `realm/blong-kustomize/fill.ts` is derived from the artifact's own
`extractor-metadata.json`: an artifact whose project list names no `@feasibleone/blong` is filtered
and gets the absolute framework-root link after `relativizeLinks`; an unfiltered or image artifact
is left untouched. Rejected: an environment flag or linking unconditionally, because the image
scenario already carries the package and a path artifact run locally should fill identically to a
Job.

### D-1460 — The scrape annotation is a pod-template annotation written by `deploymentResource`

> _2026-12-21 · realm/blong-kustomize · active · sha256:44f43e7e75d8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/585).

`deploymentResource` is the single renderer for process Deployments, so one helper adds
`prometheus.io/scrape: "true"`, `prometheus.io/port: "8091"` and `prometheus.io/path: "/metrics"`
there. Port 8091 is the RPC port `RpcServer` binds and `/metrics` is its default route prefix
(`@@D-1205`), which the concept page already documents. The asset-server Deployment serves static
files and no metrics route, so it stays unannotated.

### D-1461 — The opt-out is `spec.prometheus.scrape`, defaulting to true

> _2026-12-21 · realm/blong-kustomize · active · sha256:778c46b56e29_

Planned in [the plan](https://github.com/feasibleone/blong/issues/585).

A tenant declares `prometheus: {scrape: false}` on the `BlongDeployment` to omit the annotations
from every process Deployment the declaration generates; leaving the field out keeps the default.
The field carries from the spec through `planOptionsFromSpec` into `IPlanOptions` and is resolved on
the plan, and the generated CR writes the request back so a reconcile pass does not restore
annotations a tenant turned off. The suite config may name the same value as its default, following
the rule that a CR field overrides the realm's own configuration.

### D-1478 — Watch-mode suite mounts are writable and handed to the node user

> _2026-12-21 · realm/blong-kustomize · active · sha256:4bf55f759617_

When `node.watch` is true, `realm/blong-kustomize` mounts the suite artifact volume writable and the
hostPath fill Job recursively changes ownership of the filled tree to uid/gid 1000 (`node`) when
running as root. Without watch the mount stays read-only; without the chown the hostPath tree is
root-owned and `/rpc/fs/<pod>/write/suite/...` fails with EACCES. This is the precondition that
makes a suite edit reach `node --watch`.

### D-1486 — Prometheus deploys independently in test/integration or as the opt-in services.prometheus service

> _2026-12-21 · realm/blong-kustomize · active · sha256:7c8a306a4431_

The dev-cluster Prometheus is one of the integration backends in
test/integration/prometheus-deployment.yaml with the rest of the matrix, applied by its
kustomization in blong-integration and published through the existing 9090:30035 host mapping. A
BlongDeployment can instead bring its own instance through the services key
(`spec.services.prometheus: true`): realm/blong-kustomize/services/prometheus.yaml declares it with
no adapter kinds so it is opt-in only, services/prometheus/base/deployment.yaml carries the
workload, and the generator adds its Service, 1Gi claim and prometheus.yml ConfigMap. Provision
writes the cluster-scoped pod-read grant for the suite ServiceAccount only when the declaration opts
it in, because a reconcile pass may not write cluster-scoped identity.

### D-1487 — The operator artifact carries the framework packages it imports

> _2026-12-22 · realm/blong-kustomize · active · sha256:81635734ebb7_

The operator fills the artifact it is about to run with the fill-script ConfigMap written by the
running operator, so an older fill script cannot link framework packages that the new operator
artifact imports. Sending the fill script in the release request does not cross that boundary
because the older operator does not know the parameter. The operator scenario therefore keeps
`@feasibleone/blong` and `@feasibleone/blong-fn` in the artifact, and keeps the built `dist` of
`@feasibleone/blong` because its package exports resolve the default condition to `dist/types.js`
while the framework image runs with the TS source path; the artifact policy and the `extra-dist`
validation allow that only for the operator's framework packages. Suite scenarios still exclude the
whole platform closure and receive its links from their own fill script.

A step wait is measured from the Job's start time rather than from each pass, because a Job that has
been running for hours was buying another full 300s on every reconcile and saturating the serialised
pass queue. The interval timer is also skipped while a pass is still running for the same reason.

The release token env var is BLONG_OPERATOR_TOKEN. BLONG_RELEASE_TOKEN collides with the shared rc
env prefix blong_release_ and rc turns it into an unknown root key TOKEN, which the stricter config
validation refuses. The approve and status handlers still read the legacy name as a fallback, and
operator-entry declares legacy TOKEN and blob keys so a pod from an older Deployment can start and
roll itself forward.

### D-1490 — The operator release pass does not wait for its fill Jobs

> _2026-12-22 · realm/blong-kustomize · active · sha256:757574d03783_

The operator's own release pass applies its fill Jobs and Deployment but does not wait for the fill
Jobs. The rollout is asynchronous and the Deploy workflow polls `kustomize.release.status` for the
new process, while a fill Job on a cold node can spend ten minutes pulling the new framework image
and a blocking release request was cut off at the ingress (300s step deadline, ten-minute ingress
window). The Deployment pod waits on the volume the fill creates; a failed fill leaves the release
status without the new version rather than reporting a false success.

The install sweep also sorts Jobs by their creation timestamp. The generated Kubernetes client
returns `creationTimestamp` as a `Date`, whose `String` starts with the weekday, so an older
Wednesday sorted above a newer Tuesday and the sweep deleted the in-flight fill Jobs instead of the
old ones. The timestamp helper now normalizes a Date to its ISO string and `stepDeadline` accepts
either a string or a Date.

### D-1502 — The watch triggers on a generation change, not on presence in the listing

> _2026-12-23 · realm/blong-kustomize · active · sha256:76f7617d3879_

`kustomize.watch.run` re-lists the declarations on every thirty-second renewal, and the listing loop
used to start a reconcile pass for every item it saw, so a cluster nobody touched got a full pass
per suite per renewal, seven a minute, each rewriting the CR status: the storm behind `@@F-1048` and
`@@T-1587`. The loop now compares each item's `metadata.generation` against the generation it last
triggered on (`listedNeedsPass`) and triggers only when that differs, on a first sighting, or when
the previous pass for that CR failed; the failure set is cleared on success and filled on rejection,
so a failed pass is retried without a spec change. A CR whose spec did not change while its cluster
drifted is left to the sixty-second interval timer that `operatorLoop` keeps as the safety net,
because a listing carries no evidence of drift and the generation is the only thing the watch can
decide without reading the cluster. The rule is exported pure, for the reason the reconcile scope
decision is, so `test.watch.trigger` asserts it without a cluster.

### D-1509 — A waiting status names each Deployment's replicas and its pod's reason

> _2026-12-24 · realm/blong-kustomize · active · sha256:6a7a31083802_

The wait step and the CR status both read a phase and a message, so a stalled rollout has to say
enough in them to be acted on. Applied and waiting is not: a rollout still starting and one whose
pods cannot be placed or keep exiting read the same (`@@F-1051`). The operator now lists the pods of
the Deployments that are not ready (`clusterPodFind`, matched by the instance label) and puts the
first not-ready container's waiting or terminated reason, or the pod condition message of a pod
never scheduled, in `status.message` beside available and desired, and in the status `deployments`
entries as `reason`. The message is capped so it stays readable in a `kubectl get` table, the
per-Deployment detail is what an API reader gets, and a pod listing that fails leaves the reason out
rather than failing the pass, because the count is still the evidence.

### D-1514 — A pass that leaves a rollout unfinished is looked at again

> _2026-12-25 · realm/blong-kustomize · active · sha256:3e99fbc797b6_

The status route reads the CR status and nothing else, so a CR left mid-rollout by its last pass
stays `Progressing` unless another pass runs for it. Neither existing trigger does: the watch fires
on a change to the spec, and the timer's pass reconciles the first CR in scope (`@@F-1055`). The
pass now returns the Deployments it left waiting, and the loop arms a follow-up look at that CR —
ten seconds, doubling to the interval, one pending look per CR, dropped as soon as a pass finds
nothing waiting. Ten seconds because the release is waiting on the answer; the interval as the
ceiling because a suite that cannot converge should cost no more than the timer already does. The
alternative — the timer reconciling every CR — was refused for now: it would put the timer back at
one pass per CR per minute for suites nobody changed, which is the storm the watch was fixed to
stop, and the loop has no way to name the CRs without an adapter call the pass already makes.

### D-1541 — Generated Deployments probe `/healthz` and `/readyz` over HTTP on the `rpc` port

> _2026-12-26 · realm/blong-kustomize · active · sha256:a116e1779d71_

Planned in [the plan](https://github.com/feasibleone/blong/issues/627).

A `tcpSocket` probe passes as soon as the port listens; the HTTP probes assert the process answers
and has passed its readiness checks. Suite process Deployments and the operator take `httpGet`
probes with the asset server's timings (liveness `initialDelaySeconds: 3`, `periodSeconds: 10`;
readiness `initialDelaySeconds: 2`, `periodSeconds: 5`, `failureThreshold: 3`).

## Superseded

### D-374 — Whether the kustomize stacks gain blong-login and blong-access-mock

> _2026-10-05 · realm/blong-kustomize · superseded · sha256:e3ef2ca37f44_

Open, and the user has to decide, because it reverses D-363. The realm's own UI is exposed behind an
Ingress (Phase 8b), and a browser opening that address lands on the portal login form: without a
login realm the Deployments page cannot be used in the cluster at all, not merely in tests. The two
candidates are to load blong-login plus blong-access-mock (both DB-free, and the substitution
pattern demo/handler-test-poc uses) in the server stack, or to keep the portal login-less and accept
that the UI is only reachable in Storybook. A third option would be a portal-level anonymous mode,
which blong-browser does not have.

Superseded: the answer is not to load blong-login and blong-access-mock but to authenticate against
the cluster's own service accounts (D-375).

Superseded by `D-375`.

### D-378 — A failed step is removed, and an unchanged step is still awaited

> _2026-10-05 · realm/blong-kustomize · superseded · sha256:e761d27b5ebf_

The reconcile waits on every Job entry it sees, including the ones the diff calls unchanged, because
a Job that failed in an earlier pass is still a step not taken and the process containers after it
read what it should have written. On failure the Job is removed rather than re-applied: a Job spec
is immutable, so an apply of a failed one is rejected for as long as it exists and the reconcile
would fail on the same step forever. Removing it lets the next pass create it clean, and the failure
is still reported in this pass so an operator sees why.

superseded: a failed step is no longer removed, a retry is a new Job under a new name

Superseded by `D-386`.

### D-392 — The layer profile is removed, not renamed

> _2026-10-06 · realm/blong-kustomize · superseded · sha256:9e2a27a7c4fa_

The deployment profiles become namespace, realm as the default, group, monolith and custom, and
layer is removed from the code and not only from the enum: the type, the case in the planner, the
CRD enum and the test that planned one all go. Nothing is lost by it, because a group or custom
entry lists realm.layer selectors, so layer granularity is still expressible by whoever wants it,
and a profile list offering a fifth spelling of one idea is a list nobody keeps consistent.

superseded: the list settled as four names, with custom being the group profile

Superseded by `D-399`.

### D-425 — How a deployed process stops carrying the deployment realm

> _2026-10-06 · realm/blong-kustomize · superseded · sha256:1c341d0e174a_

Confirmed in the cluster and NOT decided: a core pod's log carries the kustomize realm's layer
folders and its ports, because blong-suite declares the realm (the k8s run needs it) and the
framework's manifest gate loads a declared realm in every intent, while the realm's layer says
default: true on purpose for the read API the deployment UI was to use. Three ways out, and they are
not equivalent, which is why this is recorded rather than chosen: gate the realm to the k8s and
operator intents in the framework entry (removes the accidental load everywhere, a framework
change), declare the realm none in the suite's realmRoles (a one-line suite change, but the
accidental-load shape stays for the next suite), or decide the UI's backend first and give the
deployment realm a process of its own. The last one is the design question the gate exposes: nothing
else serves that UI today, since the tree publishes no Service for it, so whichever gate lands, the
portal work is incomplete until the backend has an address. Asked of the user, who was away; the
answer is needed before the change, because the first two options differ in what the next suite
inherits and the third changes what a deployment looks like.

Superseded by `T-254`.

Decided by the user: gate it in the framework. The realm list in core/blong-gogo/src/load.ts now
lets a realm name the intents it is meaningful under, and the deployment realm names k8s; a suite
that wants it in a serving process asks with framework.realms: {kustomize: true}. Verified: a
business load (microservice release) mentions the realm zero times while a k8s run loads it and
writes the tree, the realm suite is 47/47 and the framework's 601, and the gate has its own three
assertions in frameworkRealms.test.ts.

### D-433 — A realm-level declaration surface is needed for roles and cli intents

> _2026-10-07 · realm/blong-kustomize · superseded · sha256:b02f3c66a2e3_

Two review items are one question, and it is the user to answer because it decides where a realm
says what it is. realmRoles should come from the realms rather than from the suite, and the cli
intent should be declared per package: both need a realm-level place to say k8s facts, and neither
has one today. The plan already prefers the realms: roles come from port.k8s.k8sRealmRole, with the
suite config only as a fallback, and the suite declares six roles that no realm repeats, so removing
the fallback without the declarations would turn companions into services and change every
deployment. The obstacle is that the value is read off a port, and some realms own no port of their
own: blong-core and blong-access contribute handlers to the shared srv.db adapter, so their realm
name never appears as a port id, and their only files that could carry an activation are the subject
handlers, which have none. Adding an activation block to a port that has none is not a safe way to
carry a k8s fact either, because an activation block is also what decides whether the port loads at
all. The candidates are a per-realm k8s config on the registry view, a realm-level k8s layer file,
or extending the layer.server.ts contract to publish realm facts rather than only layer activation;
the first is the smallest and needs the registry view to expose per-realm config beside groups and
ports. Until it is chosen, the plan keeps the suite fallback and the deployment split stays as it
is.

Implemented: the loader records each realm's own active config under its name, Registry.describe()
publishes it as realmConfig, and registryView reads k8sRealmRole from there with a port declaration
as fallback. Declarations live in each realm's own server.ts - server companion, core and access
both, blong and kustomize and the codec realm none - and the suite's realmRoles list,
IPlanOptions.realmRoles, IPlanConfig.realmRoles and the plan's fallback are gone. F-418 records the
trap the first version fell into.

Superseded by `D-437`.

### D-434 — The deployment page needs a route from the portal to the operator API

> _2026-10-07 · realm/blong-kustomize · superseded · sha256:fec0b5e4f4a9_

The operator now serves its read API on the gateway port (8080), which a browser can reach in the
cluster but not across namespaces without a route: the portal lives in the suite namespace, the
operator in blong-system, and T-258 recorded that an Ingress backend has to be a Service in its own
namespace, which is why no suite portal can front the operator directly. The page therefore needs a
decision from the user: a suite-side proxy route that forwards to the operator, an Ingress in
blong-system with its own host, or the UI reading the CRs through the suite gateway with the
operator kept out of the request path. The last is the cheapest and needs the suite to hold the read
handlers, the first keeps the operator the only reader of the cluster, and the middle exposes the
operator on a second host. Which one it is decides where authentication happens as well: the
operator verifies the same gateway keys the suite mints with, so a token from the suite login is
accepted by both.

Superseded by `D-523`.

Superseded by the confirmation the entry asked for: the install-level host, with the operator
serving the page and its read API from one origin and the cluster's service-account token as the
page's login.

### D-435 — A realm CLI declares its intents, and CliOptions.intents is required

> _2026-10-07 · realm/blong-kustomize · superseded · sha256:50bc250fba85_

The second half of the D-433 review item was the cli intent per package. runCli defaulted to
`['cli']`, which is the framework guessing what a command needs rather than the package that owns
the command saying it, so intents is now a required CliOptions field and every CLI states it: kukum,
blong-kustomize and the demo blong-cli each pass `['cli']`, and blong-kustomize keeps that value
even though one of its commands writes a tree, because the tree is generated by a child process
re-running the framework with the k8s intent. The alternative was leaving the default and declaring
it anyway, which would document the decision without enforcing it. Each CLI was smoke-tested
with --help through the loader.

Superseded by D-436. This entry recorded the wrong reading of the review item: it made
CliOptions.intents required so each package declared the intent, where the item meant that each
package declares the layer folders its cli run needs in the cli block of the realm that owns the
command. CliOptions.intents is back to optional with its `['cli']` default.

### D-472 — A nodeLocal reader mounts the artifact root a second time

> _2026-10-09 · realm/blong-kustomize · superseded · sha256:f22c226c485f_

The fill leaves absolute links naming the host path it ran in (F-449), so a nodeLocal reader was
given a second read-only mount of the suite root beside the mount of its own identity. That is the
smallest change that makes the links resolve, and it was chosen while the owner was away because it
reverts in one line and leaves no path in the tree dependent on a per-plan mount path. Two
alternatives were weighed. Filling the artifact _at_ the path its readers mount, in place, was
rejected because it reopens the window the staged-rename design closed: a reader would import a
half-written tree, which is exactly F-448. Making /opt/deploy/suite a per-plan path equal to the
identity and giving up the second mount is the cleaner long-term shape — one mount, links that
resolve by construction — but it moves SUITE_MOUNT, every entry path, the operator entry, the
fixtures, the docs and both committed trees, so it is the owner's call rather than an autonomous
one. A reader can now reach a sibling identity of the suite through the second mount, read-only;
nothing writes through it.

Superseded: with relative links the second mount is unnecessary, and one mount path serves every
backend.

Superseded by `D-476`.

### D-473 — The committed tree carries the dev cluster's node names

> _2026-10-09 · realm/blong-kustomize · superseded · sha256:316084dcf9a0_

A nodeLocal fill is one Job per node and each Job pins `nodeName` to the node whose hostPath it
fills, so the tree that gets committed names the nodes it was generated on: both trees now hold four
Jobs called `<suite>-fill-<identity>-k3d-dev-cluster-agent-0` and the same for `server-0`. That is a
change in kind rather than degree — the tree used to carry a cache DaemonSet, which named nothing —
and it is left in place for now because the tree is generated output: the runbook regenerates both
trees at the start of every run before it applies them, and a reader of the repository sees the
shape the design produces. The owner should decide whether a _distributable_ tree may name nodes at
all. The alternatives are a `nodeSelector` on `kubernetes.io/hostname` rather than `nodeName`, which
keeps the pin but not the name; generating the fill Jobs only on the cluster-driven path and leaving
the committed tree node-free, which splits the tree in two; or ignoring the fill Job files in the
repository, which hides the very part of the design that reads best in a diff.

Answered by the split: the committed base holds no node name, and the ignored overlay holds the
per-node fill Jobs.

Superseded by `D-475`.

### D-474 — A nodeLocal reader mounts the artifact where the links point

> _2026-10-09 · realm/blong-kustomize · superseded · sha256:82466836d873_

D-472 added a second read-only mount of the suite root, and the owner chose to replace it: the
artifact is mounted at its own identity path, so the pod's namespace contains the very path the
fill's absolute links carry and no second mount is needed. The base tree therefore holds a
placeholder path for that volume, and the gitignored overlay patches every workload with the real
one — which is affordable because the identity moves into that overlay anyway (D-475). The shared
backend was never affected: its seed Job mounts the claim at the same path the deployments do, so
the links it writes already name a path a reader has.

Superseded: the artifact's links are rewritten as relative, so a reader no longer has to mount it
where they point.

Superseded by `D-476`.

### D-489 — Only the suite defaults to the base layout

> _2026-10-10 · realm/blong-kustomize · superseded · sha256:ba3532a4f04e_

A bare `k8s` run in `suite/blong-suite` now writes the design half, because that is the half a
repository keeps and the flat form replaces the whole output directory — which is how a bare run
deleted the committed base and left a tree naming the dev cluster's nodes. The default lives in the
suite's `kustomize.deploy` block and not in the realm: several realm specs generate through the
handler and read the flat shape back (a root kustomization, the CR at the tree's root), and the tree
being replaced rather than merged is a documented promise, so the realm keeps `flat` and the suite
names what it wants. An explicit `--kustomize.deploy.layout` still wins, which is why the runbook,
the CI job and the operator are unaffected.

the default moved out of the suite's config into the realm's own k8s activation

Superseded by `D-490`.

### D-503 — A switchable service's objects sit in the shared base

> _2026-10-11 · realm/blong-kustomize · superseded · sha256:7bb583dc3797_

A `services` switch is a deploy-level fact that removes objects, but the split places those objects
in the artifact's committed base, where no deploy can remove them: `placementOf` returns `base` for
everything that is not instantiated by name or patched through the CR, so a switchable backing
service's Deployment, claim and credentials copy are applied by every deploy, switched off or not,
and the pass cannot prune what the tree still names (T-317, run 38089069133). Two fixes, and the
choice is not mine to make. Placing a switchable service's objects in the overlay, or having the
overlay instantiate them, is the principled one: anything a deployment may switch off is not
deploy-independent, so it does not belong in a shared base, and the cost is that every deploy writes
those manifests itself and the committed bases change shape. Regenerating the tree when the
declaration carries a switch - using the shipped base only when `spec.services` names nothing
switched off - is the small one: it keeps the committed bases as they are and gives up the overlay
path for switched deploys only, but it leaves a base that is semantically mixed, since it still
carries objects some deploys do not want.

Superseded by `D-504`.

### D-524 — The operator command line names both spellings of the realm

> _2026-10-11 · realm/blong-kustomize · superseded · sha256:7ece94875e2e_

operatorArgs passes `--srv.orchestrator`, `--server.orchestrator`, `--srv.adapter=false` and
`--server.adapter=false` together. Naming one spelling would be tidier, but which one is effective
differs by process (the realm CLI answers to `server`, the deployed operator pod answers to `srv`),
and a wrong guess is silent: the realm simply does not activate, or its adapter dials a database
that does not exist. The cost of the redundancy is a longer command line; the cost of the guess is a
500 the page reports as an empty table.

wrong observation

### D-528 — Sessions need keys a realm without identity must supply

> _2026-10-11 · realm/blong-kustomize · superseded · sha256:e5ce753bda7f_

Authentication against the cluster now works end to end: the issuer is named, the discovery and key
set are read with the process own service-account token, the audience is the cluster one, and the
identity dial is gone. What stops the page now is the session. The framework session step
(`identity.checkInternal`, reached from `oidc` after a token verifies) is what hands a caller its
MLE keys (`mle: {mlek, mlsk}`), and those are the keys an authenticated call is decrypted with. A
realm that answers its own login has no such session, so the client encrypts with what it was given
while the server decrypts with something else and the call fails as `Error: Decryption failed` at
`mle.ts:90` — while `login.token.create`, whose keys travel in the JWE header, keeps working, which
is the difference a reader can see. The choice is where those keys come from: the realm answering
the session check locally with this process gateway keys, the client using the bundle public keys
for authenticated calls too, or the session being established some other way. That is a decision
about a session boundary rather than a defect to patch, so it is recorded rather than chosen.

resolved by the realm's own session answer, see D-529

### D-541 — The embedded fill module carries no comments

> _2026-10-13 · realm/blong-kustomize · superseded · sha256:c6c6d39c7054_

The copy of fill.ts that a fill Job runs is the module with its comments removed: stripComments in
artifact.ts scans the source and keeps every newline, and the ConfigMap carries the base64 of that
text. Two things follow. The prose that explains the code stays where it is read, in the source, and
no comment travels to a cluster. And a re-worded comment no longer rewrites the generated tree or
its snapshot, so trimming the prose of a file cannot fail a test in another package. Newlines are
kept so a stack trace from the mounted copy still names the line the source has, and the
mounted-copy case in testFill mounts the shipped bytes rather than the file. When the code itself
changes, npm run sync-derived regenerates both the install tree and the snapshots; a comment-only
change needs neither.

Superseded by `D-542`.

Replaced by a real minifier: swc writes fill.min.mts, which the ConfigMap carries and a test keeps
fresh.

### D-1020 — A pass applies the suite's identity and never its own grant

> _2026-11-26 · realm/blong-kustomize · superseded · sha256:291c170161be_

A deployment lost the chicken-and-egg this removes: the operator created a suite's fill and
migration Jobs and their pods were refused with `serviceaccount "blong" not found`, because the
ServiceAccount the tree names was a kind the install was meant to apply and nobody had. A pass now
writes the suite's identity — its ServiceAccount and the Role and RoleBinding its pods run under —
ordered first in `APPLY_ORDER`, under new verbs in `OPERATOR_NAMESPACED_RULES` for `serviceaccounts`
and for namespaced `roles` and `rolebindings`. What makes that safe is `isSelfGrant` in `apply.ts`:
an identity object named after the operator, or one in the operator's own namespace, is skipped by
name and is never swept for obsolescence, because Kubernetes cannot express "every namespace but
mine" and a pass that rewrote the pair carrying its rights could widen them. Cluster-scoped RBAC
stays install-owned — the API refuses it for the operator's ServiceAccount, and it would reach every
namespace at once. The objects that grant the operator its rights in a tenant left `rbac/` for
`grants/`, which a tenant applies for itself; `realm/blong-agent/scripts/provision.sh tenant` is
where, and the README says why only that step is the tenant's.

Superseded by `D-1045`.

superseded: the draft writes the suite identity now, so a pass holds no identity verb

### D-1044 — escalate goes once the operator that splits its rules is all

> _2026-11-28 · realm/blong-kustomize · superseded · sha256:f90685e18e8e_

The operator needed `escalate` and `bind` on `roles` because the `Role` it writes for a suite
grouped three API groups in one rule, and an RBAC rule is the cross product of its groups and its
resources: that rule also claims `networking.k8s.io/deployments`, a name no API serves, so no grant
the operator could hold ever covers it. `kubectl auth can-i` answers `yes` for the real pairs alone,
which is what made the two verbs look unnecessary. The tree's `Role` is now written one rule per API
group and the operator holds the read-only kinds that Role grants (`pods`, `endpoints`,
`replicasets`), so the grant of an operator built from this code equals what it applies. The two
verbs stay in the shipped rule set only because the tree is generated by the operator itself
(`buildKustomizeTree`, reached from `kustomizeSuiteGenerate` and from the reconcile), so an operator
image from before the split still generates the grouped rule and its `role.apply` is refused until
that image is replaced — the grants a namespace carries are written by `provision`, never by a pass,
so the narrowing and the image have to travel together. Drop them in the release that is the only
one left running.

Superseded by `D-1045`.

superseded: the operator writes no Role, so escalation is never asked

### D-1407 — Platform packages resolve from the image, never from the artifact

> _2026-12-20 · realm/blong-kustomize · superseded · sha256:ecf8ed857657_

Planned in [the plan](https://github.com/feasibleone/blong/issues/567).

The platform set is the image's own deploy closure, read from
`/opt/blong/common/deploy/extractor-metadata.json` at fill time; no hand-maintained package list is
introduced. A scenario excludes those project names from every local project, and `fill.ts` creates
`<artifact>/node_modules/@feasibleone/<name>` symlinks to the image's project folders after
`relativizeLinks`, so Node climbs from any realm folder to the artifact root and resolves the image
copy. The absolute target is an image path, valid in every pod and in the operator's cache.
Rejected: copying the packages into the artifact (duplicates size and version), and a Node resolve
hook in the loader (misses plain `node` runs and changes loader behaviour).

The platform closure linking was removed from #567; only @feasibleone/blong will be linked after the
blong-boundary rework.

Superseded by `D-1437`.
