---
name: blong-realm
description:
    Create business domain boundaries in Blong framework. Realms separate business logic into
    independent, modular units that can be deployed as monolith or microservices. Use this skill
    whenever creating a new business domain or service in Blong — even if the user says 'add a new
    module', 'create a new service', or 'set up a new package'.
---

# Implementing a Realm

## Start with blong-kopi (scaffold, then adjust)

Create a realm by **scaffolding** — do NOT hand-build the folder structure. The scaffolded realm is
complete and runnable, and it **reuses the shared `@feasibleone/blong-server`** subject
orchestrator + db adapter (the canonical pattern used by `blong-access`, `blong-party`,
`blong-gateway`).

### Create it

**From an agent or tool, prefer the API** ([KUKUM_API] in `_shared/conventions.md`) — it emits the
same tree, embeds any instructions you pass, and reports diagnostics:

```bash
kukum realm add --subject=shop --target=./realm/shop --object=order
kukum realm get --subject=shop            # list the files it would produce
```

The realm name must be a **single lowercase word** (`shop`): the template substitutes `$subject`
into identifiers and derives seed method names from `<subject><Object>Merge`. `kukum realm add`
validates the name it is given.

### Then adjust (what to change per context)

1. **Rename the entity** — the default is `entry` (plus a `line` detail table). Rename `entry` →
   your entity (e.g. `invoice`) and `line` → your detail entity across file names, table names and
   field prefixes. Use two-word property names everywhere (`invoiceNumber`, not `number`).
2. **Register the package** — the scaffold already names it `@feasibleone/blong-<realm>` at version
   `0.1.0`; add that package to `rush.json` and run `rush update`.
3. **Add tables** — edit `meta/type/schema.ts` + `meta/db/db.ts` (see **blong-schema**).
4. **Add models** — edit/extend `meta/model/*Model.ts` (see **blong-model**).
5. **Add custom DB handlers** — `adapter/db/<subject><Object><Predicate>.ts` using `queryBuilder`
   (see **blong-handler**); add gateway override files for non-standard operations (see
   **blong-model**).
6. **Add seeds** — `meta/db/*.yaml` (prod) + `meta/dbTest/*.yaml` (test), including the RBAC merge
   seed (see **blong-core**).
7. **Wire tests** — `server/test/` tap flow + `browser/test/` tap flow + `test/*.play.ts` Playwright
   (see **blong-test-api**, **blong-playwright**).
8. **Adjust ports** in `playwright.config.ts` if they clash with a locally-running realm.

## [CRITICAL_GUARDRAILS]

- **[REUSE_SERVER]** A realm REUSES blong-server's subject orchestrator + db adapter. Do NOT create
  a realm-local `adapter/db.ts` or a dispatch orchestrator. The realm contributes
  `orchestrator/subject/init.ts` (namespace) + `adapter/db/*.ts` handlers + `meta/`.
- **[DB_ACCESS]** DB persistence handlers live in `adapter/db/` and reach the shared knex pool via
  `this.config?.context?.queryBuilder` — do NOT put them in `orchestrator/`.
- **`subject` stays literal** in `orchestrator/subject/init.ts` and
  `browser/orchestrator/subject/init.ts` — only the `namespace` value is the realm name. Replacing
  the folder name breaks method binding.
- **Server test layer is `server/test/`** (tap), browser test layer is `browser/test/` (tap), and
  the top-level `test/` folder holds Playwright `*.play.ts` (a browser layer). Do not put server tap
  tests in top-level `test/`.
- **Well-known layer folders auto-discover** (`error`, `adapter`, `orchestrator`, `gateway`, `meta`,
  `sim`, `server/test`) — no `layer.*.ts` needed. Custom names need one.
- **Layer config is co-located** in the layer file — `server.ts` only for realm-level
  validation/config shared across layers.
- **`adapter/dbTest/` handlers are `dev`-only** — never ship in production; `adapter/db/` loads in
  all intents.
- **Browser namespace file REQUIRED** for portal pages: `browser/orchestrator/subject/init.ts`
  exporting `namespace: '<realmname>'` — without it browse fails "Method binding failed".
- **Name consistency:** realm folder = package name = namespace prefix.
- **[LIBRARY_REALM]** Two realms are _libraries_ rather than domains of their own — `blong-core`
  (resource graph) and `blong-access` (RBAC): every process that calls them carries a copy and their
  schema is created in each database. List them as **early children** (`srv`, `login`, `core`,
  `access`, …) so a realm loaded later can reach their helpers with `super.<name>` (prototype-chain
  delegation) and hand over its transaction; never import their package, and never expect a `lib`
  binding to reach them. `blong-party` is deliberately _not_ a library realm — it holds business
  data that must not be copied per database.

Canonical framework rules + layer table: `.github/skills/_shared/conventions.md` →
`[CRITICAL_GUARDRAILS]`, `[LAYER_DEFAULTS_TABLE]`, `[CONFIG_EXAMPLE]`. Siblings: **blong-layer**,
**blong-suite**.

## Generated model procedure opt-in

The `blong-kopi` realm scaffold leaves `storedProcedure` unset (off) on its
`meta/model/$subject$ObjectModel.ts` template so a new realm starts on the inline generic CRUD path.
The kukum `model` primitive template enables `storedProcedure: true` and explains it, so a model
scaffolded through kukum gets the generated MySQL procedure artifact
(`meta/model/_<subject>_<object>MultiCrud.sql`) and procedure-backed `get`/`add`/`edit`; its schema
must declare the table and single-FK detail definitions, or migration reports a clear error. See
`blong-schema` for the generated procedure protocol and `blong-adapter` for the knex chain helper.

## File Structure (canonical — what blong-kopi scaffolds)

Do not reproduce this tree by hand, and do not treat it as a checklist to type out: it is exactly
what `kukum realm add` writes. Ask the API for the current truth instead — `kukum realm get` lists
every file it would produce, and `kukum tree find --target=<realm>` lists what actually exists.

The shape, for orientation only:

- **Entry points** — `server.ts`, `browser.ts` (minimal `realm(() => ({url: import.meta.url}))`),
  plus the standalone bootstrap set `index.ts`, `index.browser.ts`, `index.html.ts`,
  `index.test.ts`, `browser-test.ts`, `vite.config.ts`, `playwright.config.ts`, `package.json`.
- **Namespace** — `orchestrator/subject/init.ts` and `browser/orchestrator/subject/init.ts`
  (namespace only; REUSE blong-server, folder name `subject` stays literal).
- **Persistence** — `adapter/db/` for custom handlers; `meta/` for `type/schema.ts`, `db/db.ts`,
  `db/*.yaml` (prod seeds), `dbTest/*.yaml` (test seeds), `model/*Model.ts`, `fixture/*Fixture.ts`
  (sample rows for Storybook; `browser.ts` globs it).
- **API surface** — `gateway/<subject>/` for explicit validations of non-standard operations.
- **Storybook** — `.storybook/main.ts`, `.storybook/preview.tsx` and
  `src/stories/<Object>.stories.tsx` (model page stories), built on the shared
  `@feasibleone/blong-browser` factories. See **storybook-v10-setup** and **blong-model**.
- **Errors and tests** — `error/error.ts`; `server/test/test/` (tap), `browser/test/test/` (tap),
  `test/` (Playwright `*.play.ts`, a browser layer).
- **Test runs console** — `src/pages/<subject>TestRunCatalog.ts`,
  `src/pages/<subject>TestRunPage.tsx` and `browser/orchestrator/component/<subject>TestRun.ts`,
  linked only by the `test-ui` menu. The catalog and `testRealm.testRun.serverGroups` both name
  `test.<object>`; add a new entity's group to both. See the docs
  [pattern](../../../docs/blong/docs/patterns/test-run.md).

Reference realms: `realm/blong-access`, `realm/blong-party`, `realm/blong-gateway` (canonical
blong-server reuse); `suite/blong-suite` shows wiring multiple realms into one suite.

## Contributing Kubernetes resources

An adapter or orchestrator that must shape its own deployment declares a `k8s` activation block
co-located in its layer file — `k8sReplicas`, `k8sResources`, `k8sPorts`, `k8sIngresses`,
`k8sSecrets`, `k8sAssets`, `k8sVolumes`, `k8sEnv`, `k8sManifests`. `blong-kustomize` merges them
into the deployment plan — the collections a name identifies are maps keyed by that name, so one
realm adds to another's rather than colliding — and an ingress with no `serviceName` binds to the
owning deployment's Service. See `[K8S_CONTRIB]` in `_shared/conventions.md`.

## Recommended skill set for creating a realm

Load at least: **blong-realm**, **blong-schema**, **blong-handler**, **blong-error**,
**blong-model**, **blong-test-api**, and — when UI tests are in scope — **blong-playwright**. This
set produces architecturally correct realms; skipping skills causes re-discovery and iteration
loops.

## layer.server.ts / layer.browser.ts

Only needed for non-well-known folder names. Declares activation per environment.

```typescript
// myCustomLayer/layer.server.ts
import {layer} from '@feasibleone/blong';

export default layer({
    default: true, // active in all environments (regardless of intents)
    microservice: true, // additionally active when the microservice intent is present
});
```

```typescript
// myBrowserLayer/layer.browser.ts
import {layer} from '@feasibleone/blong';

export default layer({
    integration: true, // active only when the integration intent is present
});
```

### Well-known Folder Defaults

Canonical table: `.github/skills/_shared/conventions.md` → `[LAYER_DEFAULTS_TABLE]`. Override any
default by adding a `layer.server.ts` / `layer.browser.ts`. See **blong-intent** for custom intents.

### Test-Only Handler Groups (`dbTest`)

Adapter handler groups follow the shared `db` adapter's `imports` patterns
(`blong-server/adapter/db.ts`): it imports handler groups matching `/\.db$/` in **all** intents, and
only adds `/\.dbTest$/`, `/\.model$/`, `/\.fixture$/` under the **`dev`** intent. Consequence:

- Handlers in `adapter/db/` are loaded **always** (including production).
- Handlers in `adapter/dbTest/` are loaded **only in the `dev` intent** — never in production.

Put test-only/demo handlers (reference endpoints, demo metered APIs, fixtures) in `adapter/dbTest/`
so they never ship to production:

```text
realmname/
└── adapter/
    ├── db/          # Production handlers (loaded in all intents)
    └── dbTest/      # Test-only handlers (loaded only in the dev intent)
```

## Minimal server.ts

The canonical realm `server.ts` is minimal — layers are auto-discovered and blong-server is wired by
the standalone `index.ts` (or a suite):

```typescript
// realmname/server.ts
import {realm} from '@feasibleone/blong';

export default realm(() => ({url: import.meta.url}));
```

Add realm-level validation/config only when genuinely shared across layers:

```typescript
// realmname/server.ts — only when realm-level config is needed
import {realm} from '@feasibleone/blong';

export default realm(blong => ({
    url: import.meta.url,
    validation: blong.type.Object({
        myService: blong.type.Object({url: blong.type.String()}),
    }),
    config: {
        default: {
            myService: {url: 'http://localhost:8080'},
        },
    },
}));
```

### Layer Files Define Their Own Config

Each adapter/orchestrator defines its own configuration in the layer file. A realm that needs an
ADDITIONAL adapter (on top of the shared `srv.db`) declares it co-located:

```typescript
// adapter/meter.ts — a realm-local adapter, co-located config
import {adapter} from '@feasibleone/blong';

export default adapter(blong => ({
    extends: 'adapter.redis',
    activation: {
        default: {namespace: 'meter', imports: []},
        dev: {redis: {host: '127.0.0.1', port: 6379}},
    },
}));
```

(Example: `realm/blong-gateway/adapter/meter.ts`.)

## Configuration Concepts

### Environment Activations

Intent keys merged into active config — `default` (always), `dev`, `prod`, `test`, `db`,
`microservice`, `integration`, plus the realm-creation intents `realm` / `create` (CLI-only). See
**blong-intent** for the full reference.

### Config Priority (highest to lowest)

1. CLI parameters (`--config.db.host=localhost`)
2. Environment variables (`BLONG_DB_HOST`)
3. Environment-specific layer config (layer's `config.dev`)
4. Layer's default config (layer's `config.default`)
5. Framework defaults

## Loading Children

Children can be loaded as:

### Local Paths (with auto-discovery)

```typescript
children: [
    './adapter', // Scans adapter/ folder for self-contained layer files
    './orchestrator', // No server.ts needed in these folders
];
```

The framework auto-discovers `.ts` files in each child folder. If a `server.ts` exists in the child
folder, it is used as the realm entry point instead (for nested realms like sub-domains).

### Async Imports (for external packages)

When including external realm packages, use async imports in the APPLICATION-level `server.ts` /
`browser.ts`:

```typescript
children: [
    async () => import('@feasibleone/blong-login/server.ts'),
    async () => import('@feasibleone/blong-openapi/server.ts'),
];
```

> **Function/async children require a config entry.** A child declared as a function/async import
> (e.g. `async function core() { return import('@feasibleone/blong-core/server.ts'); }`) is silently
> SKIPPED by the loader unless the realm config carries a matching block for the child's name
> (`mergedConfig[itemName]`). Without it the child never loads — its `objectSchema` keys are missing
> and its tables never sync. Add `core: {}` (or per-intent blocks) to the realm's `config`.

## Best Practices

- **Scaffold from blong-kopi**, then adjust — do not hand-build the structure.
- **Reuse blong-server** (subject orchestrator + db adapter); only add realm-local adapters when a
  new external system is involved.
- **Zero-config well-known folders**; `layer.*.ts` only for custom names.
- **Co-locate config** in the layer file; **consistent names** (folder = package = namespace).

## Examples from Codebase

- `realm/blong-party/` — the simplest canonical realm: pure auto-CRUD over `meta/` tables + models,
  no `adapter/db/*` handlers, standalone `index.ts` / `index.browser.ts` / Playwright
  `test/*.play.ts`.
- `realm/blong-access/` — canonical realm with custom `adapter/db/*` handlers (queryBuilder), RBAC
  merge seeds, server + browser tap tests.
- `realm/blong-gateway/` — canonical realm plus a realm-local Redis adapter (`adapter/meter.ts`).
- `realm/blong-feedback/` — the smallest realm that serves a UI feature: three tables, seven
  `adapter/db/*` handlers, grants seeded from `meta/db/accessAuthorizationMerge.yaml`, and a browser
  half that is one page handler plus one portal-config provider (`browser/orchestrator/component/`
  and `browser/orchestrator/portal/`). The page chrome lives in `blong-browser` and names these
  methods through config — see the
  [feedback pattern](../../../docs/blong/docs/patterns/feedback.md).

## Standalone Realm Entry Points

A realm developed and tested standalone needs entry point files that wire its infrastructure
dependencies. `blong-kopi` scaffolds all of these.

### index.ts — server bootstrap for testing

`index.ts` exports a `server()` definition that wraps the realm with its dependencies
(`blong-server` as `srv`, `blong-login`, `blong-core`, `blong-access`, and the realm). The framework
auto-detects the `server()` kind and runs it via `runPlatform()`:

```typescript
// realmname/index.ts
import {server} from '@feasibleone/blong';

export default server(() => ({
    url: import.meta.url,
    children: [
        async function srv() {
            return import('@feasibleone/blong-server/server.ts');
        },
        async function login() {
            return import('@feasibleone/blong-login/server.ts');
        },
        async function core() {
            return import('@feasibleone/blong-core/server.ts');
        },
        async function access() {
            return import('@feasibleone/blong-access/server.ts');
        },
        async function realm() {
            return import('./server.ts');
        },
    ],
    config: {
        default: {
            gateway: {authorize: 'access.authorization.list'},
        },
        dev: {srv: {}, core: {}, access: {}, realm: {}, login: {}},
        integration: {
            watch: {test: ['test.<object>']},
        },
    },
}));
```

This is a dev-dependency pattern — `index.ts` wires the realm's runtime infrastructure for local
development and integration tests. It is not imported by a parent suite; the parent suite imports
`./server.ts` instead.

### index.html.ts — browser entry point (Vite)

`index.html.ts` loads the browser platform using `blong-gogo`:

```typescript
// realmname/index.html.ts
import load from '@feasibleone/blong-gogo';
import browser from './index.browser.ts';
import pkg from './package.json' with {type: 'json'};

load(browser, pkg.name, {apiSchema: false}, ['microservice', 'integration', 'dev'])
    .then(platform => platform.start({}))
    .catch(console.error);
```

### index.browser.ts — browser suite definition

`index.browser.ts` exports a `browser()` definition wiring the realm's browser infrastructure
(blong-browser + the realm):

```typescript
// realmname/index.browser.ts
import {browser} from '@feasibleone/blong';
import pkg from './package.json' with {type: 'json'};

export default browser(blong => ({
    url: import.meta.url,
    pkg: {name: pkg.name, version: pkg.version},
    validation: blong.type.Object({realm: blong.type.Object({})}),
    children: [
        async function ui() {
            return import('@feasibleone/blong-browser/browser.ts');
        },
        async function realm() {
            return import('./browser.ts');
        },
    ],
    config: {
        default: {
            ui: {portal: {portal: {title: 'My Realm'}}},
            realm: {},
        },
    },
}));
```

### Browser namespace file — REQUIRED for portal pages

A realm that contributes portal/browse pages MUST export the subject namespace in
`browser/orchestrator/subject/init.ts` (and the server-side `orchestrator/subject/init.ts`). Both
are scaffolded by blong-kopi:

```typescript
// realmname/browser/orchestrator/subject/init.ts
import {handler} from '@feasibleone/blong';

export default handler(() => ({
    namespace: 'realmname', // <-- the realm's subject
}));
```

Without it the browser cannot bind `realmname.*` calls and browse fails with "Method binding
failed". The folder name `subject` stays literal.

## Verify

Run `kukum audit check --target=<package>` over the realm: it checks folder placement and definition
shapes for handlers, models, schemas and errors. The loader emits one `conformance.problem` warning
per problem and fails once after its `discovery.summary` record.
