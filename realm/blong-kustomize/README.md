# @feasibleone/blong-kustomize

Deployment for Blong suites: it turns a loaded suite into a kustomize tree, a versioned suite volume
and a `BlongDeployment` the operator can reconcile — the declaration as an example beside the base,
because which suite a namespace runs is the tenant's act rather than the suite's.

The realm is a **bare-cluster installer**. It loads no business realm, needs no database and depends
on no third-party service: everything it knows comes from the loaded registry and everything it
writes goes to `system/kustomize/`.

## The `k8s` intent

```bash
blong ./suite/blong-suite/index.ts k8s
```

`k8s` is a short-lived intent (like `cli` and `db`): the process serves nothing, introspects the
registry, writes the tree and exits. A throw during generation exits non-zero, so a broken tree
fails the build rather than being committed. The tree it writes is the design half
(`system/kustomize/base/`) unless the caller names a layout, because that half is what a repository
keeps: `--kustomize.deploy.layout=flat` asks for one directory of composed objects, `local` for the
deploy's half beside a base that is already there, and `split` for both (@@D-490).

There is no flag for "am I generating": the realm writes only when the `k8s` activation block set
`generateManifests`, so a process that loads the realm for its read API never generates while one
that does not can still deploy it.

Where the realm loads is deliberate, and the framework's own realm list is where it says so: under
the `k8s` intent (the short-lived generator), and in any process that names the realm itself — its
own entry, its CLI, and the operator, whose entry loads it through its own `children`. A suite that
declares the package for its `k8s` run does _not_ thereby put the realm in the processes it deploys;
a process that wants the read API asks with `framework.realms: {kustomize: true}` .

## What it generates

The tree is written in two halves. `base/` is committed and holds nothing a deploy owns, so it
changes only when the _design_ does; `local/` sits beside it, is ignored, and carries what one
deploy and one cluster say — the artifact's identity, the namespaces, and one fill Job per node.
`kubectl apply -k` is pointed at `local/`, which composes the two (@@D-475).

The split is decided by one question, asked of each object's **name**: does it name the artifact —
one fill Job per node, one attempt per artifact, one claim per artifact? Then the base carries a
_template_ (a folder under `base/templates/`, not listed by the base's kustomization) and the
overlay one small kustomization per instance, which includes the template, appends the identity and
patches back the values the template replaced with `PLACEHOLDER`. No patch can rename an object,
which is why those cannot live in the base as objects. Everything else is in the base: as it is, or
with a patch when the object carries a value the deploy owns — a Deployment's volume.

```text
system/kustomize/
├── base/                     # committed: the same files for every deploy, and no namespace
│   ├── kustomization.yaml    # the labels, and the files below — never the templates
│   ├── deployments/          # one Deployment per process, and one for the browser bundle,
│   │                         #   each with a placeholder volume
│   ├── services/             # one per orchestrator namespace, one per portal, and the
│   │                         #   bundle server's
│   ├── configmaps/           # the fill script, the bundle policy and the API docs inventory
│   ├── ingresses/            # one per host: the portals and the contributed webhooks
│   ├── storage/              # opt-in: the remote manifest for an RWX provider
│   └── templates/            # one folder per kind the deploy owns by name: the fill Job (script and
│                             #   all, since it reads its settings from the environment), an attempt,
│                             #   a claim — the shape, with PLACEHOLDER where the deploy's values go
├── services/<name>/          # one folder per service a deployment opts in, beside the base: its
│                             #   workload, Service, claim and init config — the namespace, the
│                             #   alias and the credentials are the overlay's or the deployment's
├── example/                  # the declaration as a sample to copy; no kustomization lists it —
│                             #   apply it after the tree to have the operator follow this revision
└── local/                    # ignored: what this deploy and this cluster own
    ├── kustomization.yaml    # lists `suite`, `backing` and the namespaces — and names none
    ├── suite/                # `namespace: <the CR's>`: the base, the aliases, the generated
    │                         #   credentials copy, and the patches and instances below
    ├── backing/              # `namespace: <servicesNamespace>`: one folder per service opted in
    └── namespaces/           # the Namespace objects, each named after what it holds
```

No object a split writes carries a namespace of its own, because it belongs to the deployment rather
than to the design: the suite's namespace is the one the CR was declared in, a service's is the one
that CR names for it, and the halves are shared by every deployment of the suite (@@D-506). The two
come from the overlay's children — `local/suite/` and `local/backing/`, each with a `namespace:`
field — because kustomize's field is a rewrite rather than a default: it moves every namespaceable
object and renames every `Namespace`, so a field on the overlay's root would pull the services'
workloads into the tenant's namespace and collide the two `Namespace` objects (@@F-440). The
operator, which has no kustomize binary, stamps the same two from those children in
`materializeGeneratedTree`, and the `Namespace` objects are the overlay's because each is named
after what it holds — a name being the one thing a patch cannot retarget. The single exception is a
folder whose objects a generator _builds_ (`secrets/`, `assets/`): a generated object has no
namespace of its own, and a flat tree has no parent to give it one (@@F-440).

The operator itself is _not_ in this tree. It is one process for the whole cluster — its Deployment,
its cluster-scoped rights and the CRD in `system/operator/` beside this realm, generated from
`operator-entry.ts` and applied once, before any suite. Neither are the rights it runs under in this
suite's namespaces: a pass refuses to write the objects that grant it (`isSelfGrant` in `apply.ts`),
so keeping them beside the ones it must write meant a skip per namespace per pass. They are the
tenant's, in `system/provision/grants/` — written by `init`, applied by `provision`, and the one
part of a tenant's folder that the operator's own pass refuses to write (@@D-1027). What a suite's
tree carries of the declaration is an `example/` beside the base — a sample a tenant copies and
edits, which no kustomization applies, because the suite that a namespace runs is that tenant's act
(@@D-507).

The output is deterministic — deep-sorted keys, no line folding, the tree is replaced rather than
merged — so a regenerated `base/` is byte-identical across runs, which is what makes it reviewable
in git. The operator does not hand a tree to kustomize: it reads one back and compares its objects
with the cluster, so it asks for the composed form (`kustomize.deploy.layout=flat`) rather than a
base whose values stand in for a deploy's.

## How the plan is derived

`plan.ts` is pure and framework-free. It reads `registry.describe()` (realms, ports, groups,
folders) and each component's merged config, and returns an `IDeploymentPlan`:

- **Deployments** come from the profile: `namespace` (one per orchestrator namespace), `realm` (one
  per realm, the default), `group` (the explicit `groups` map) or `monolith` (one). A profile the
  planner does not know is refused rather than deployed as `monolith`.
- **Services** come from _dispatch_ orchestrators only. An adapter's namespace (`cluster`, `db`) is
  a local handler group, not something another process dials.
- **Contributions** come from each component's `activation.k8s` block (`k8sReplicas`,
  `k8sResources`, `k8sPorts`, `k8sIngresses`, `k8sSecrets`, `k8sAssets`, `k8sVolumes`, `k8sEnv`,
  `k8sManifests`). A collection a name identifies is a map keyed by that name, and the realms that
  share a deployment merge it by that key; `k8sEnv` and `k8sManifests` stay lists, for the order and
  the identity inside the object.

## Portals

A portal is a published entry point: an address, and the paths that address answers on. A suite may
publish more than one, because a portal is an address rather than a property of the suite — two
hostnames that answer different things are two entries. They are written as a **map keyed by
alias**, so a suite config, a CR and an overlay can each add one without knowing the others'
position in a list.

- The **alias** — the key — is the portal's name, and it is what the Service beside it is called
  (`<alias>-http`) when a realm answers there. It is a name a person chose, so it survives a profile
  change, which a deployment name does not.
- `host` is the DNS name; `path` is the prefix it answers on (default `/`), and `auth` is how the
  ingress controller protects it.
- `realm` names the process that answers **beside** the page — `/documentation`, which is the one
  public page a gateway serves. It no longer decides who serves the browser bundle: that is the
  asset server's work, and it is deployed whether or not a realm is named. Omitted is ordinary now:
  a suite whose host serves only the bundle and `/rpc/*` names no realm at all, and a suite of
  several processes that omits one gets the bundle paths only (the tree refuses to guess which
  process should catch the rest).
- `/s/`, `/s` and the root prefix are the **asset server's**: `/s/` is the prefix the build uses and
  `/` redirects there. The root is a prefix rather than an exact path because a controller cannot
  tell an `Exact /` from a `Prefix /` — Traefik treats them as one path and picks one — so the
  realm's own surfaces are named explicitly instead: `/documentation` goes to the portal's process.
  The host's other paths are the per-namespace `/rpc/<name>` routes, each beside a
  `/documentation/<name>` prefix pointing at the same namespace Service — that Service carries the
  namespace's Swagger UI alias, so every namespace's API docs are reachable through the portal's
  host.
- One Service per portal **when a realm answers there**, named after the alias, and one Ingress per
  _host_ carrying every path that host serves — the bundle's paths, the portal's fallback, and
  whatever a realm contributed. Two entries claiming one path _and type_ on one host are refused,
  because the controller would pick whichever it read first; an `Exact /` and a `Prefix /` are two
  different rules and are allowed together.

The annotations are the controller's, so they belong to the host: two portals on one host share
them, and a realm's webhook may not share a portal's host — it would inherit that authentication, so
the tree refuses it and names both paths. A contributed path that already claims a
`/documentation/<name>` path is refused the same way rather than shadowed by the generated alias.

The same tree carries the API docs inventory as the `blong-api-docs` ConfigMap: one row per
namespace across the whole deployment, with its serving realm, Deployment, that realm's package
version and `/documentation/<namespace>` URL, sorted by Deployment then namespace. Every suite
Deployment mounts it read-only at `/etc/blong/api-docs` as a directory (not a `subPath` file, so a
ConfigMap update reaches a running pod), and `core/blong-realm` answers `blong.doc.find` from it. An
operator install tree is not a suite and carries no inventory.

A portal usually belongs to the **tenant** rather than to the suite: the host is a DNS record and a
TLS certificate, and the auth is enforced by the ingress controller the cluster runs. A suite
declares that it has a portal and the tenant names the host in the CR.

```ts
// in a suite's config: the suite declares the portal, the process that answers beside it, and the
// policy its bundle may load
portal: {web: {realm: 'core'}},
assetServer: {csp: {scriptHashes: ["'sha256-…'"]}},
// in the CR the tenant applies: the same alias, now with the address it answers on
portal: {web: {realm: 'core', host: 'shop.example.test', auth: {type: 'basic'}}},
```

## The browser bundle

A suite that publishes a portal publishes a bundle, so the process that serves it follows from the
portal rather than from a second setting: the asset server is enabled whenever a portal exists, and
`enabled: false` is the escape hatch that leaves the framework's built-in serve (a development
arrangement) as the only one.

It is a Deployment, a Service and a ConfigMap of its own — `assets`, `assets-http`, `assets-config`
— running `core/blong-asset` from the framework image with the artifact volume mounted read-only.
The process loads no realm, holds no API token, drops every capability and cannot write its own
root; what it serves is `/s/` (a precompressed sibling preferred), the redirect from `/`, and the
shell for a client-side route.

`assetServer` is the suite's and the tenant's statement about what the build may load:

- `root` — the build output, default `dist/` beside the artifact's entry.
- `base` — the prefix, default `/s/`.
- `csp` — `scriptHashes`/`styleHashes` to whitelist in addition to the shell's own inline blocks
  (the server hashes those itself), `directives` to add, override or remove, `reportUri`, and
  `disabled` for a bundle no policy can describe. `script-src` keeps `'unsafe-eval'` because
  `core/blong-template` compiles templates with `new Function`, and `style-src` keeps
  `'unsafe-inline'` because a component library writes style attributes; a bundle that needs neither
  removes them through `directives`.
- `headers`, `corsOrigins`, `hsts`, `referrerPolicy`, `frameOptions` — the rest of the set, where
  the defaults are not what a suite needs.
- `cache` — the `html`, `immutable` and `asset` lifetimes, and the pattern that decides which file
  gets which.
- `image`, `replicas`, `resources` — the deployment shape.

The policy travels as a `ConfigMap`, and the declaration travels in the CR, because the operator
regenerates the tree from it: a directive the CR could not carry would revert on the next pass. The
pod template carries the config's fingerprint as an annotation, so a changed policy is a changed
Deployment and the process is rolled — a `ConfigMap` on its own does not restart anything, and the
old policy would keep answering from a pod that already read it.

A portal whose `path` is not `/` keeps the realm's serve: the tree writes the bundle's paths only
for a portal at the root, because the build's `base` and the server's `base` are one value and
moving it is a change to both.

## The artifact boundary

A suite artifact carries the suite's realms, the portal bundle and the generated deployment tree,
without the development output, browser-only dependencies or platform projects the build needs as an
input. The Rush deploy scenarios are generated from the artifact policy in `tools/blong-dev`
(`src/artifact/artifactPolicy.ts`): every scenario excludes development paths (`.tap`, `.ci-report`,
`.playwright`, `.github`, `.rush`, tests, stories), and every scenario except `deploy.json` (the
framework image) excludes browser-only dependencies on the projects that pull them, excludes the
platform closure from its deployed project set and dependency walks, and keeps `dist/**` only on the
main portal. A project's `dependenciesToExclude` lists only packages its own manifest declares,
because Rush filters declared direct dependencies only. Do not edit the generated `projectSettings`
by hand:

```bash
blong-dev artifact sync             # regenerate common/config/rush/deploy*.json
blong-dev artifact sync --check     # fail when a scenario drifts from the policy
blong-dev artifact normalize --tree /tmp/deploy-sport
blong-dev artifact check --tree /tmp/deploy-sport
```

`blong-dev artifact sync --check` runs in the pre-commit hook, in the `blong-dev` test suite and as
an explicit step in the deploy and kustomize workflows before either builds an artifact.

`normalize` strips `devDependencies` from deployed manifests, and `check` audits an assembled tree
before it is zipped. `check --tree` needs the framework root (`BLONG_FRAMEWORK_ROOT`, default
`/opt/blong/common/deploy`) so it can name the image's platform projects; a platform project or
missing framework metadata is a finding. The deploy and kustomize workflows create a temporary
framework root, normalize and check both artifacts, so a planted `.tap` folder, a browser-only
package or a platform project fails CI before publication. A new suite scenario is added to the
policy and generated, not copied from an existing scenario.

`realm/blong-kustomize/fill.ts` is bundled into the committed `fill.min.mts`; after editing it, run
`npm run sync-fill-module`. When a filtered artifact is filled, `fill.ts` links `@feasibleone/blong`
and `@feasibleone/blong-fn` from the framework root into the artifact's `node_modules` after
relativizing the artifact's own links; the framework links stay absolute into the image. A filtered
artifact whose framework metadata is missing fails the fill. Those two are the framework packages
realm and suite source (and the carried `core/blong-browser`, `core/blong-server`,
`core/blong-realm` and `tools/blong-log` packages) may import, plus their published subpaths: the
runtime injects the remaining helpers through `lib`, and
`tools/blong-dev/src/repo/runtimeImportGuard.test.ts` fails a deployed source import of any other
`@feasibleone/*` package. `tools/blong-log` keeps its own copy of the batch wire format because a
suite artifact excludes lukaot; lukaot stays a devDependency there and `pipeline.test.ts` proves the
two copies agree.

## The suite volume

Each deployed _artifact_ gets its own named volume, and old ones are kept for a rollback — which is
the artifact rather than the version, because a rebuilt artifact can ship different files under an
unchanged version. The name is the version plus eight characters taken from the artifact: its
`digest` when the publisher computed one, a `deployedAt` stamp otherwise, and the version alone when
an artifact names neither (@@D-469).

- `nodeLocal` (the default) — one **fill Job per node** unpacks the artifact into
  `/var/lib/blong/suites/<suite>/<identity>`, and a deployment mounts it read-only at
  `/opt/deploy/suite`. No storage class needed. The Job stages the artifact beside the directory it
  will occupy, unpacks it, links it and **makes those links relative** there, then moves it into
  place in one rename: the artifact ends up readable from wherever it is mounted, and a reader sees
  either nothing or a whole tree. That is why nothing has to watch for an artifact being rewritten,
  and why a `path` artifact is stamped rather than hashed.
- `shared` — one `ReadWriteMany` PVC per identity; the seed Job mounts it read-write, deployments
  mount it read-only. Needs an RWX storage class, which `rwxProvider: openebs` can install
  (`rwxManifest` points at the operator).

Either way the artifact is fetched by the deployer, never by the application. Two retentions are
carried as labels, and they are two numbers because they are two quantities: the **volume**
retention (`blong.feasible.one/retention`, default 3) is how many directories stay on each node —
the fill Job reads it and keeps the newest, by modification time — and the **attempt** retention
(`blong.feasible.one/attempt-retention`, default 5) is how many seed and migration Jobs stay, which
the operator's pass reads off the objects it is deciding about (@@D-471).

## Resolving names in the cluster

Set `resolution.impl: kubernetes` in the suite. `ResolutionK8s` then resolves `rpc-<namespace>` to
`<namespace>.<namespace>.svc.cluster.local`, which is why the generated Service is named after the
namespace. Third-party services stay abstract: the suite names `db`, the cluster decides what `db`
is.

## Configuration

The realm's settings live under two levels: the realm (`kustomize`, which is what the framework
looks up to load the realm at all) and the orchestrator that owns the plan, `deploy`. Each component
is handed only its own slice of the runtime config, so every key below is addressed in two levels —
`kustomize.deploy.<key>`, as `--kustomize.deploy.profile=realm` on the command line or a config
block that nests the same two levels. A key one level too shallow (`--kustomize.profile`) is dropped
without a warning (@@F-370).

They belong in the suite's `default` block rather than under `k8s`: the generator and the operator
process both read them, and a setting that appears only under `k8s` makes an operator pass report
objects it does not manage as drift (@@D-379).

```ts
// the suite's config block
kustomize: {
    deploy: {
        suite: {name: 'shop', version: '1.2.0', minFrameworkVersion: '1.38.1'},
        profile: 'realm',
        externalServices: {db: {externalName: 'mysql.backends.svc.cluster.local'}},
        services: {mysql: {storage: {size: '2Gi'}}},
        servicesNamespace: 'blong-services',
        suiteVolume: {backend: 'auto', retention: 3, attemptRetention: 5},
        portal: {web: {host: 'ui.example.test', realm: 'core', auth: {type: 'basic'}}},
        assetServer: {
            csp: {scriptHashes: ["'sha256-…'"], directives: {'connect-src': ["'self'"]}},
            cache: {immutable: 'public, max-age=31536000, immutable'},
        },
        crd: true,
        outputDir: 'system/kustomize',
    },
}
```

### Third-party services

A deployment brings the services its adapters need: a `knex` port brings a MySQL, an `s3` port a
MinIO, and so on. The catalogue under `services/` pairs each descriptor with the adapter kinds that
imply it — an adapter makes a service _available_, and the deployment says which of them it brings —
and what it opts in becomes a folder beside the base (`services/<name>/`) holding the workload, its
Service, its claim and its init config. The namespace, the `ExternalName` alias a realm's config
dials and the credentials are the deployment's rather than the design's, so the overlay writes them
(@@D-504 @@D-506).

The credentials are the deployment's to declare, in `services.<name>.credentials` (@@D-509):
`values` are written into a Secret the tree generates, `secret` names one the deployment owns
elsewhere and mounts as it stands, and `generate` asks for the descriptor's own derivation — derived
from suite, service and version, so the same plan writes the same Secret on every pass. Naming a
Secret and supplying values at once is refused, because they are two answers to one question, and
declaring nothing writes no Secret at all: a workload whose base reads one then has that reference
taken out, rather than left waiting for a Secret nobody writes. A generated Secret is written twice
— beside the workload, where the service reads it, and in the suite's namespace, where the suite's
own processes read it as environment — because a pod sees only its own namespace. Both copies carry
`blong.feasible.one/generated-credentials`, which is what lets a pass take them back when the
declaration stops asking: a credential this realm derived is the one object it deletes outside the
tenant's namespace (@@D-461 @@D-462).

`services` is the switchboard, keyed by service name:

- `false` — leave that service to an installation of the deployment's own. Nothing of it is
  generated, so a name a realm's config still dials has to be declared under `externalServices`.
- `true` — generated even though no adapter implied it, which is refused when no activated kind
  does: a workload nothing dials and an alias no configuration resolves.
- an object — generated, with `image`, `storage.size`, `credentials.secret`, `databases`,
  `placement` or `init.script` overridden. `databases` is what the service has to create, and it is
  worth naming whenever the connection that dials it lives in an intent block a planning run does
  not merge — a suite names its database in `release`, a `k8s` run reads it nowhere, and the
  generated service would then create none. `init.script` is the text of the step a service needs
  before it can be dialled, written verbatim: a service whose descriptor carries `initJob: true`
  (Keycloak) gets a Job beside its Deployment that mounts the script and runs it, named for a digest
  of that script because a Job's spec cannot be changed — while a service without one mounts its
  init ConfigMap itself, the way MySQL reads its database list. `placement` is where the workload
  may run — `nodeSelector`, `tolerations` and `affinity`, in Kubernetes' own shapes, passed through
  rather than interpreted — and it is the only way to say so, because a rendered base cannot carry a
  value the plan decides. The storage class comes from `storageClassName`, and `servicesNamespace`
  (default `blong-services`) is where the generated workloads run.

The switches travel in the `BlongDeployment` — the tenant's declaration, which the tree ships as
`example/` and the operator regenerates from — because a switch the declaration could not carry
would write the service back on its next pass. What a pass removes is what its declaration stopped
naming _inside the suite's namespace_ (@@D-461), which is why the `ExternalName` alias — the name a
realm's config dials — and the credentials copy written for it are deleted when a service is
switched off, while a workload the service was given a namespace of its own keeps running and is
reported as `obsolete` in the CR's status, its generated credentials aside. Deleting that one is its
owner's call, which is the point of the namespace it was given. A generated workload chooses no node
of its own: its base carries no `nodeSelector`, affinity or topology spread, so it is scheduled
wherever the cluster likes, which is the right default where a storage class is portable between
nodes and the wrong one where it is not — a claim binds on one node, and a pod that lands on another
finds no volume. A cluster whose storage is node-local therefore names its nodes under `placement`,
per service. The switches are also on the command line, per service:

```bash
--kustomize.deploy.services.mysql=false
--kustomize.deploy.servicesNamespace=shop-services
```

## Provisioning a tenant

The tree above is generated, and a tenant does not run the generator: it runs the realm's CLI, from
a folder that has no checkout because the CLI came from `npx`. Three commands, and the first two are
editing a file:

```bash
npx @feasibleone/blong-kustomize init      # write system/provision/ for this folder
$EDITOR system/provision/rc/blong_releaserc  # answer what the deployment needs
npx @feasibleone/blong-kustomize provision  # seal, apply the folder, apply the declaration
```

The rc file is a live file, not a setup artefact: a deployment gains config entries — the ticket
realm's token and webhook secret, a rotated password — and adding one does not need a release and
must not disturb the declaration:

```bash
$EDITOR system/provision/rc/blong_releaserc   # add the entries; a value that is a secret gets
                                              #   `# seal` unless its name already says so
npx @feasibleone/blong-kustomize provision rc # seal, then apply the rc Secret alone
kubectl -n <namespace> delete pod \
  -l app.kubernetes.io/name=<suite>,app.kubernetes.io/instance=<suite>   # the rc is read at load
```

`provision rc` is the verb for that: it runs the seal step (`ticket.github.auth` is not a name this
tool knows, so it is the marker that seals it) and applies the folder's own `secretGenerator` output
for the rc Secret, leaving the declaration, the grants and everything a pass owns untouched. Calling
`provision` instead re-applies the declaration too, which returns a released deployment to a draft
awaiting an artifact — the thing to avoid unless the namespace, the grants or the declaration itself
changed.

`init` writes one folder, ignored whole, holding the namespace, `grants/`, the rc file, the master
key, the declaration as a draft, and a `kustomization.yaml` that lists them — so `provision` is one
`kubectl kustomize | kubectl apply` of a folder a reader can inspect, and a case where it fails is a
file to fix rather than a command to re-run blind (@@D-1025 @@D-1027). It detects the suite or realm
it stands in, and answers a generic folder without one. `--set <path>=<value>` supplies an answer up
front (the CI runbook does this for the test database's credentials), and `--without-declaration`
leaves the declaration to whoever makes it. Re-running it is safe by construction: `--force`
rewrites the derived manifests and keeps the rc file, the declaration and the key; `--force-rc`
replaces the tenant's answers and `--force-declaration` its hosts and the release it names — the
declaration is kept because rewriting it with a fresh draft is what once replaced a live
deployment's hosts with `PLACEHOLDER` (`@@D-1095`); and `--new-key` mints another key, which makes
every value sealed with the old one unreadable, so it is the one flag to reach for deliberately
(@@D-1030). The key it writes is a random one, never a copy of an exported `BLONG_MASTER_KEY`: the
file is what `provision` seals with and the Secret is applied from it, so the environment cannot
disagree with it.

The grant is not one pair, because a pass does not read one namespace: it finds what the suite owns
by label, so it reads the namespace its services run in whether or not they still do. `init` reads
that from the declaration it just wrote (`servicesNamespace`, else `blong-services` when any service
is named), and a caller who brings its own declaration names it with `--services-namespace`.

```text
system/provision/
├── namespace.yaml            # the tenant's own
├── namespaces/<ns>/          # one folder per namespace a pass reads, outside the kustomization
│   ├── namespace.yaml        #   because its root `namespace:` field renames what it composes
│   ├── blong-operator-role.yaml
│   └── blong-operator-rolebinding.yaml
├── grants/                   # the tenant's own pair, and the UI's cluster-scoped auth-review
├── blongdeployment.yaml      # the declaration, a draft until a release names an artifact
└── kustomization.yaml        # the tenant's half: namespace, grants, rc Secret, declaration
```

`provision` re-derives those grants from the declaration before it applies, and applies each
`namespaces/<ns>/` folder ahead of the kustomization — the namespace first and on its own, because
an object cannot be created in a namespace that is not there, and because a pass never creates one
(`INSTALL_OWNED_KINDS`). So a tenant that adds a service to its declaration re-runs `provision` and
has the grant, and a namespace granted once is remembered by its folder rather than by the flag that
named it (@@T-837).

The rc file answers what the _tenant_ owns — the credentials it dials with — and every line of it is
a comment until somebody writes one: the file merges over what the suite declared, so a value here
replaces the suite's answer. `database:` is the case that taught this: a folder that named
`blong-suite` because the suite is called that dialled a database its user may not reach, and five
pods sat in `CrashLoopBackOff` around a migration that could not connect. A suite already names its
database; the tenant supplies the user and the password (`--set srv.db.knex.connection.user=…`).

`provision` seals what is marked. A value followed by `# seal`, or under a name like a password or a
token, is encrypted with the master key before the folder is applied, and the key itself reaches the
cluster as a `secretGenerator` — every workload reads it as a required variable, so a tenant that
skips this step has pods refused for a missing Secret rather than anything it was trying to deploy.

```bash
npx @feasibleone/blong-kustomize --help    # the commands
npx @feasibleone/blong-kustomize secret --help   # one command's verbs: key, value, seal, open, list
```

Two verbs are worth knowing before the first pass. `verify` reads back what a pass will see — the
operator's own identity asking for the verb its code uses on the suite's workloads, in every
namespace it was granted, and the suite's `ServiceAccount` in each of them — so a `no` there is the
first pass failing with `Kubernetes Access Forbidden` on every kind, or with
`serviceaccount "blong" not found` on every pod. `restore` loads a `.sql` dump into the tenant's
database (`--dump`, `--database`, `--mysql-namespace`), and it refuses a database that already holds
tables unless `--force`: it is for a cut-over, where the migration adds a schema beside the data
rather than filling it, and it is the one step nobody gets to do twice.

## Serving more than one suite

One operator can reconcile several `BlongDeployment`s, and each one needs its tenant's permission
first: `init` writes the operator's `Role` and `RoleBinding` for the tenant's namespace, a pair per
namespace its services run in, the cluster-scoped `auth-review` pair its UI asks reviews through,
and **the suite's own identity** — the `ServiceAccount` its pods run as, the least-privilege `Role`
they run under and the binding between them (`@@D-1045`). A second tenant runs `init` in its own
folder and gets the same files for its own namespaces, naming the **installer's** ServiceAccount as
the subject (`blong-operator` in `blong-system`, never a second copy of it); the `auth-review`
`ClusterRole` is one object for the whole cluster, so a second tenant keeps it and writes a binding
whose name carries its own namespace. The `ClusterRole` the install carries already lists
`blongdeployments` and `blongdeployments/status`, so a tenant adds no cluster-scoped object of its
own. The rules are one decision with the kinds the realm applies (`OPERATOR_NAMESPACED_RULES` in
`operator.ts`), and a kind added to one without the other fails at apply time with a 403 rather than
at review.

Identity is the draft's and workloads are the pass's, which is why the operator holds no verb for a
`ServiceAccount`, a `Role` or a `RoleBinding`: a pass that may write a role is a pass that can widen
its own rights, and the API server's `escalate` and `bind` questions only arise for a writer that
holds those verbs. The order that follows is the one a release has to keep: apply the install tree
(new operator image) **first**, then run `provision` — a namespace whose grant is narrowed while an
operator image from before the split is still running is a namespace whose pass fails `role.apply`.

### A declaration that exists before its artifact

A release patches a `BlongDeployment` that is already there — it adds `/spec/version` and the
artifact inside `/spec/suiteVolume` — so the CR has to be applied before the release that first
names its artifact. A CR applied that early is one the operator would otherwise converge against an
artifact that does not exist yet: the first attempt at moving a deployment fetched a release nobody
had published, answered `404` on every pass, and left a CR in no phase with its log filling with the
same line.

`spec.draft: true` is the declaration saying so. A pass over a draft plans nothing — no tree, no
Ingress, no fill Job — and reports `phase: Draft` with the reason, so `kubectl get bdep` answers
"waiting for the first release" rather than looking like a rollout that stalled:

```yaml
spec:
    draft: true
    entry: /opt/deploy/suite/realm/blong-agent/index.ts
    # … the hosts, the volume, the services, and the artifact the release will overwrite
```

The release is what promotes it: the same patch that names the artifact writes `/spec/draft: false`,
because a CR that carries an artifact and still refuses to converge is a state somebody would have
to resolve by hand. Every release writes that member, so a CR that never said `draft` records
`false` rather than leaving the field absent for a later pass to guess about.

It is not a pause. `draft` is about a declaration that has no artifact yet, and a tenant who wants
to freeze a running deployment is asking for a different field with different semantics — which is
why a release clears this one rather than respecting it. The CRD ships beside the operator's own
install tree, so the field is usable from the operator release that carries it: an older CRD refuses
a CR that sets it as an unknown field.

## Deploying the operator

The operator is one process per cluster, installed once before any suite. Its install tree is
generated from `operator-entry.ts` and lives in `system/operator/`:

```bash
cd realm/blong-kustomize
npm run sync-install-tree
kubectl apply -k system/operator/local
```

`system/operator/base/` is the committed design; `local/` is what this cluster and this install own.
The tree carries the namespace, the CRD, the operator Deployment, its ServiceAccount and the
cluster-scoped rights, and the Service its API is reached through.

### Updating it

From this folder, one command:

```bash
npm run deploy                  # publish this working copy's artifact, apply, wait for the rollout
BUILD_IMAGE=1 npm run deploy    # also rebuild and import the framework image
RELEASE=1 FRAMEWORK_VERSION=v1.43.1 npm run deploy
```

Two things the operator runs, and they change for different reasons. Its **image** is the framework
(`core/blong-gogo`), so a framework change needs `BUILD_IMAGE=1`; the operator's **artifact** is
this realm, which it fetches and runs the way every process runs a suite — so a change to
`generator.ts`, `materialize.ts` or the reconcile path reaches a cluster only when that artifact is
republished _and_ the pod is restarted. `npm run deploy` does both, and only for the operator: no
suite tree, no tenant declaration, no pods that did not change.

What a release does **not** update is the rights the operator runs under in a tenant's namespaces.
Those are the tenant's, in `system/provision/grants/` — `isSelfGrant` refuses a pass that would
write an object named after the operator, so nothing an operator release does can refresh them. A
release that changes `OPERATOR_NAMESPACED_RULES` therefore needs one `blong-kustomize provision` per
tenant (or `provision apply` where the folder is already right), and a namespace that was
provisioned earlier keeps the older Role until it is run: its every pass then fails, and what a pass
reports is the first step it could not apply. `blong-kustomize provision verify` is the check — it
asks the cluster about every verb in those rules, for every namespace the declaration names, so a
namespace carrying yesterday's grant answers `no` before a release relies on it.

The release form names a published version and builds nothing, which is what a pipeline would run.
The realm is a release of its own (`blong-kustomize-v<version>`), and that release carries three
assets: `blong-kustomize-<version>.zip`, its `.sha256`, and `blong-kustomize.zip` as a stable alias
for `releases/latest/download/`, which is the name `operator-entry.ts` already falls back to. The
script reads the release prefix and the artifact name from `.github/deployments.json`, so a released
install names only the version — and the digest travels as an asset rather than as a sentence in the
release notes, because it is a script that reads it and what it names is the directory the artifact
lands in.

#### The release updates the running operator

A `blong-kustomize-v<version>` release is also deployed by CI, and it is the operator that deploys
it: `.github/workflows/deploy.yaml` attaches the assets and then posts `kustomize.release.approve`
with `suite: blong-operator`, which the operator answers with a _registry_ pass — the plan it holds
itself, with the release's version and artifact laid over it (@@D-750). The pass creates the fill
Jobs for the new artifact identity and waits for them before it touches the Deployment, so a release
whose artifact cannot be fetched leaves the running operator where it was. The trade is that the
route leads back into the process that answers it: the new Deployment replaces the pod mid-pass, and
the release call returns once the API server has accepted it rather than when the new pod is
serving.

The answer is a report, and the answer renders it once: `kustomize.release.notify` returns the facts
(`report`) and the same facts as one markdown document (`markdown`), which the workflow appends to
the job summary (@@D-751). Every deploy — a tenant's and the operator's — says the version it moved
to (and from, when the previous value could be read), the artifact and its digest, the framework it
moved, and, for the operator, what its pass did. A chat notification reads the same document, so a
channel and a job page cannot describe one release differently.

What a release can never do is change the objects that grant the operator its rights, or the
identity a suite's pods run under. In a tenant that is the Role and RoleBinding named after the
operator, the three identity files and the cluster-scoped pair no pass may write: `apply.ts` skips
them all by kind (`INSTALL_OWNED_KINDS`, `@@D-1045`), and the sweep that removes what a declaration
stopped naming does not even list them, so a release can grant a suite its own workloads and can
neither widen the grant it runs under nor delete the identity its pods need. A tag that changes one
of those needs the tree applied by hand: `npm run deploy` (or
`kubectl apply -k system/operator/local`) from a checkout of the tag.

The steps themselves live in the end-to-end runbook (`test/blong-int-kustomize`, the same code CI
runs): `deploy.sh` only chooses between them. `machine prepare` with `OPERATOR_ONLY=1` publishes
`kustomize.zip` to the in-cluster file server, and `operator deploy` regenerates the tree with the
image and artifact of this run and applies its overlay. Both are there to be called directly when a
step needs watching — `npm run deploy` is the loop, not a closed door.

Before the first apply:

- **The address, in `.blong_k8src`.** No host is in the source: `operator-entry.ts` declares no
  Ingress, and the `k8s` run reads the address from the rc file of its intent — `.blong_k8src`,
  which `rc` finds from the working directory upwards and `.gitignore` keeps out of the repository.
  The operator's own block is `kustomize.deploy.operator.ingress`:

    ```yaml
    kustomize:
        deploy:
            operator:
                ingress:
                    host: <the operator's host>
                    tls: {secretName: blong-operator-tls}
                    annotations:
                        cert-manager.io/cluster-issuer: letsencrypt-prod
    ```

    A realm that names no host installs the Service and no Ingress, which is the right tree for a
    cluster that reaches the API in-cluster. Point the host's DNS at the ingress controller and let
    cert-manager sign it — the `ClusterIssuer` annotation is the switch between
    `letsencrypt-staging` (fast, untrusted, `curl -k`) and `letsencrypt-prod` (publicly trusted,
    rate-limited) — while the controller itself is the cluster's.

- **The release token.** A release call is authenticated by a shared token. Create the Secret the
  operator Deployment reads, then restart it:

    ```bash
    kubectl -n blong-system create secret generic blong-operator-release \
        --from-literal=token="$(openssl rand -hex 32)"
    kubectl -n blong-system rollout restart deploy/blong-operator
    ```

    The same value is the `DEPLOY_TOKEN` a pipeline sends to `POST /rpc/kustomize/release/approve`;
    the route is plain JSON-RPC and the token is in the body. The operator refuses the call with 401
    when the Secret is missing or the value does not match. The Secret must exist before the patched
    install tree is applied, or the operator pod waits on it.

- **The operator's own artifact.** The operator runs this realm from an artifact, not from the
  working copy. `OPERATOR_ARTIFACT_URL` names the zip the fill Job fetches; the local runbook
  publishes one, and a released install names the published `kustomize.zip`.

Verify:

```bash
kubectl -n blong-system get deploy blong-operator
kubectl get crd blongdeployments.blong.feasible.one
kubectl -n blong-system get ingress,svc
```

A `BlongDeployment` applied in a tenant namespace is what the operator reconciles; the operator's
own install is not a suite's tree.

## Try it: the end-to-end cycle

`test/blong-int-kustomize` installs the operator, applies a suite into a tenant namespace and
asserts what the cluster ended up with. It runs the whole cycle — generate, apply, wait, check — so
a change to the realm is verified by the same thing a release does, not by a local file. The runbook
is a _blong CLI_ there (`bin/blongIntKustomize.ts`, on the `cli` intent), so its steps are handlers
a release job can call through the framework as well as commands a person types, and the machinery
they share is in that package's `lib/`, in the handler shape.

What it needs, before the first run:

- **A cluster with one agent node.** Domains and cache pods are per node, so a single-node cluster
  hides half of the scheduling story: `k3d cluster create dev-cluster --agents 1` matches `CLUSTER`.
- **The framework image on every node.** A k3d node cannot pull from the host, so the image has to
  be built
  (`podman build -f core/blong-gogo/docker/blong-gogo.Dockerfile -t localhost/blong-gogo:1 .`),
  tagged with the reference the tree names
  (`podman tag localhost/blong-gogo:1 docker.io/library/blong-gogo:1`), saved and imported per node
  with `ctr -n k8s.io images import`. `FRAMEWORK_IMAGE` and `FRAMEWORK_VERSION` name the same pair
  when the tree is generated.
- **A file server inside the cluster.** The fill Job `curl`s the artifact from a pod, so an artifact
  has to be reachable by Service name: an nginx Deployment in `default` exposed as `blong-artifact`,
  with the suite's zip and the operator's zip copied into its web root.
- **A database, for anything that logs in.** The suite's `externalServices.db` is an ExternalName
  Service, so a MySQL reachable as `mysql.blong-integration.svc.cluster.local` is what makes the
  portal's login work rather than answer with a connection error.

Then one command:

```bash
node --conditions=development test/blong-int-kustomize/bin/blongIntKustomize.ts cycle run --cluster=dev-cluster
```

It creates the cluster if it is missing, builds the suite's browser bundle, builds and imports the
framework image into every node, deploys and zips both artifacts into the file server, and runs the
cycle below with `REFRESH=1` so the cluster runs what was just published rather than what it fetched
earlier. It asks before each step that changes the machine, and each one can be skipped
(`BUILD_SUITE=0`, `BUILD_IMAGE=0`, `PUBLISH_ARTIFACTS=0`, `ASSUME_YES=1`). The steps it performs are
the ones a developer would otherwise run by hand, and it performs them in the order that matters:
the bundle before the deploy, the image before the pods restart, the artifacts before the refresh.

The CI-facing command is `test/blong-int-kustomize/bin/blongIntKustomize.ts suite deploy`, and it
takes the same cycle with its inputs from the caller: `ARTIFACT_URL`/`OPERATOR_ARTIFACT_URL` (or
`ARTIFACT_PATH` for an unpacked tree), `FRAMEWORK_IMAGE`/`FRAMEWORK_VERSION`, `CLUSTER`,
`NAMESPACE`, `SUITE_ENTRY`, `TREE`. It never creates a cluster it did not find — a run that was
pointed at one that is not there stops and says so, which is what keeps a forgotten `CLUSTER` from
becoming a second cluster beside the running one (@@F-446); the job that does want one says
`CREATE_CLUSTER=1`. It regenerates both trees from the repository, applies them — which is what
makes it work on an empty cluster and on one that is already running a revision — and then, unless
`REFRESH=0`, restarts the operator and the tenant processes so the new code is the code that runs.
Two artifacts and the image are published separately, and all three have to be what the repository
says they are — the image carries the framework (`core/blong-gogo`), the artifacts carry the realm
and the suite, and a pod runs the realm through the artifact it fetched, not through the working
copy. Before zipping, the local runbook runs `blong-dev artifact normalize` and
`blong-dev artifact check --tree` on the deploy folder, so a local cycle publishes the same
filtered, checked artifact the workflows do. Republishing is the case the _digest_ exists for: the
run hashes each zip it publishes and passes it as the artifact's identity, so a rebuilt artifact
under an unchanged version is a new directory and a new fill Job — the tree's apply is what fetches
it — while a run that published nothing falls back to the version and reuses what the cluster has.
The operator's cache is keyed by the same identity, so a republished artifact is fetched there as
well rather than planned from the one it saw before (@@F-452):

```bash
kubectl -n blong-system rollout restart deployment/blong-operator
kubectl -n <suite namespace> rollout restart deployment
```

What the script asserts: the operator's install tree is regenerated from the repository and applied,
the suite tree is applied, every Deployment reaches Available, the migration Job — the `upgrade`
step a release runs — is `Complete`, every Ingress is read back from the cluster together with the
backend it points at, and no released container printed a `semlog://` reference. A cluster without
an ingress controller is supported on purpose: the Ingress object is asserted through the API and
the page through the Service, which is one port-forward and one request. The login round trip is
opt-in (`BLONG_TEST_USER`/`BLONG_TEST_PASSWORD`), because a deployment seeds no credential a test
may know.

Tear down with `k3d cluster delete dev-cluster`; the script never deletes anything itself.

## What it deliberately is not

No user table, no login realm, no database. A portal's auth is the cluster's — ingress-controller
annotations for basic auth or an oauth2 proxy — and the operator's RBAC is read-mostly. A realm that
needed a database to deploy a database-less framework would be the wrong shape.
