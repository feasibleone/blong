# Blong Shared Conventions

Single canonical home for cross-cutting framework rules. This file is **not a skill** (no
`SKILL.md`, no frontmatter → never registered/loaded). Skills LINK here instead of duplicating
content.

---

## [CRITICAL_GUARDRAILS]

Framework-level hard rules. Every skill assumes these. Apply first; never contradict.

- **Never import handlers directly.** Cross-handler deps go through the `handler()` proxy
  (`runtime.handler`). Direct imports break IoC + hot reload + mocking.
- **Semantic triple naming** `subjectObjectPredicate`. File = exported fn = wire-format method.
  Singular subject/object, present-tense predicate.
- **Standard predicates prioritized.** `get`/`find`/`add`/`edit`/`remove`/`merge` (single entity);
  `insert`/`update`/`delete` (bulk). Never invent predicates.
- **Always forward `$meta`** as the 2nd argument through every handler call
  (auth/tracing/transport).
- **One handler per file.** File name = exported fn name = triple.
- **Hierarchy never skipped.** suite → realm → layer → handler group → handler.
- **Two-word properties.** `userName` not `name`; `customerId` not `id`; `emailAddress` not `email`.
- **Adapters never call adapters directly.** Coordinate via orchestrators.
- **[REUSE_SERVER]** Realms reuse blong-server's subject orchestrator + db adapter. Do NOT create a
  realm-local `adapter/db.ts` or a dispatch orchestrator; contribute `orchestrator/subject/init.ts`
  (namespace) + `adapter/db/*.ts` handlers + `meta/`.
- **[DB_ACCESS]** DB persistence handlers live in `adapter/db/` and reach the shared knex pool via
  `this.config?.context?.queryBuilder` — not in `orchestrator/`.
- **Do not reach past the adapter.** A handler must not drive a client of its own — `fetch`, a
  socket, an SDK — to reach what a port is attached to: the endpoint, credentials, transport,
  timeouts and error mapping a deployment configured are the port's. The port's `exec` is its own
  call, not a bypass (and `super.exec` is how a handler reuses the default behaviour); where a
  group's methods share a shape, a `send` / `receive` conversion states it once. See
  `[ARCHETYPE: CONVERSION]` and **blong-handler** → _Conversions_.
- **[LIBRARY_REALM]** `blong-core` and `blong-access` are library realms: every process that calls
  them carries its own copy, and their schema exists in each database a process writes to, so a
  resource id is meaningful only inside the database that minted it. A call into them is therefore
  local — reach their helpers with `super.<name>` (prototype-chain delegation to a group attached
  earlier), not by importing the package and not through a `library()` binding (the `lib` object is
  assembled per handler group and cannot cross realms), and hand over the caller's transaction when
  the write has to be atomic. The providing realm must be attached first: list it as an **early
  child** (`srv`, `login`, `core`, `access`, …). Two callers cannot delegate and keep the handler
  proxy: a handler calling a member of its **own group** (siblings are not on the chain the literal
  inherits) and a handler in **another port** — the test layer, whose handlers sit on their own
  `testDispatch` port rather than the shared `srv.db` one.
- **Never enable `systemDebug` in production.**
- **Never commit to `dev/`** (gitignored).
- **Audit columns are declared once by `type.audit('<object>')` and written only by the write path**
  (`@@D-1147` `@@D-1148`). A table repeats neither the four columns nor their stamping; a
  resource-backed table reuses `core_resource` (`@@D-1152`).

---

## [ANCHOR_TOKENS]

Voluntary code-search markers. Add at model discretion where they aid locating implementations
(canonical examples, stubs). **Never enforced.**

```typescript
// @framework-archetype: HANDLER
// @framework-skills: blong-handler, blong-validation
```

---

## [ARCHETYPE: HANDLER]

```typescript
import {handler} from '@feasibleone/blong';

export default handler(
    ({lib, errors, config, handler}) =>
        async function subjectObjectPredicate(
            params: Parameters<Handler>[0],
            $meta: IMeta,
        ): ReturnType<Handler> {
            // business logic — forward $meta on every downstream call
        },
);
```

Rule: destructure `lib` / `errors` / `config` / `handler` from the runtime arg; never import other
handlers. Optional `Handler` type (`~.schema.ts`) enables automatic validation + OpenAPI docs.

---

## [ARCHETYPE: ADAPTER_HTTP]

```typescript
import {adapter} from '@feasibleone/blong';

export default adapter.http({
    activation: {url, namespace, imports},
    // co-located config, validated via TypeBox
});
```

Rule: adapters translate semantic-triple internal API ↔ external system API; self-contained
(`activation` config co-located in the layer file). The translation itself belongs in the port's
conversions — see `[ARCHETYPE: CONVERSION]`.

---

## [ARCHETYPE: CONVERSION]

```typescript
// adapter/<group>/<method>RequestSend.ts — one method's request (URL port; base `exec` makes it)
export default handler(
    () =>
        function subjectObjectPredicateRequestSend(params) {
            return {method: 'GET', path: `/things/${params.thingId}`, responseType: 'json'};
        },
);

// adapter/<group>/responseReceive.ts — one answer path for the whole group
export default handler(
    ({errors}) =>
        function responseReceive(response) {
            if (response.statusCode < 200 || response.statusCode >= 300) {
                throw errors.serviceRefused({statusCode: response.statusCode});
            }
            return response.body;
        },
);
```

The shape is the transport's: a URL port returns that descriptor, a stream port transforms the
payload in `send` and frames it with `encode` / `decode`, and a port over a driver (knex, mongodb,
s3) leaves the call to `exec` with the connection it was given.

Rule: the port loop probes `send` / `receive` **by method, then mtid, then generically** — which is
what makes the granularity a choice: one conversion for a whole group, one per method, or none where
a codec builds the request. File name = export = conversion name (`blongFlowFindRequestSend` is
`blong.flow.find.request.send`), and one `responseReceive` can serve every method of a group. A
group that is nothing but a protocol has **no method handlers**: what `send` returns is handed to
the base adapter's `exec`, and the methods are declared by the gateway layer. Details and worked
examples: **blong-handler** → _Conversions_.

---

## [ARCHETYPE: ORCHESTRATOR_DISPATCH]

```typescript
import {orchestrator} from '@feasibleone/blong';

export default orchestrator.dispatch({
    activation: {namespace, imports},
});
```

Rule: orchestrators coordinate business logic across adapters; namespace becomes a Kubernetes
service in microservice mode. **Realms normally REUSE blong-server's `subject` orchestrator** (which
forwards to the `db` destination) — they only add `orchestrator/subject/init.ts` with a `namespace`.
A realm-local dispatch orchestrator is only needed where that one cannot express what the realm
needs: a lifecycle of its own (`start`/`stop`/`ready`, as `blong-agent`'s `agentDispatch` has), a
method the orchestrator layer has to answer rather than forward to `db` (`blong-ticket`'s
`ticketDispatch`), or a genuinely different routing. Its `imports` name the groups it serves
(`['realm.entity']`); a pattern is the form for a port that gathers groups from several realms, and
on a single-realm port it also claims any folder with the same tail (`@@F-796`). Full reasoning:
**blong-layer** → _Handler Groups Are Two Folders Deep_ and **blong-orchestrator** → _Configuration
Properties_.

---

## [ARCHETYPE: SCHEMA_TABLE]

```typescript
// meta/type/schema.ts
const product = type.Object({
    productId: type.increment(),
    productName: type.stringNotNull({maxLength: 200}),
    sku: type.stringNotNull({maxLength: 50}),
    unitPrice: type.numberNull(),
    // constraints: {primaryKey, foreignKey, unique} declared in options
});
// meta/db/db.ts tables: {order, name}
// seeds: meta/db/*.yaml — ALWAYS YAML, never TypeScript
```

Rule: use convenience types (`type.increment()`, `type.stringNotNull()`, …), never raw TypeBox;
seeds are YAML only.

---

## [ARCHETYPE: MODELSPEC]

```typescript
import type {IModelSpec} from '@feasibleone/blong-browser';

const spec: IModelSpec = {
    browse: {...}, new: {...}, open: {...}, report: {...},
    // dropdowns: {field: {values: [{value, label}]}}
};
```

Rule: browse/new/open/report pages auto-generate from one `IModelSpec`; see blong-model.

---

## [PITFALLS]

- **`createAction` / `saveAction` duplicate-record.** Never configure `subjectObjectNew` with a
  single `saveAction` that both creates and the browse page treats as editable — causes duplicate
  rows on second save. Use distinct create vs edit actions.
- **Inline title object infinite loop.** Don't pass an inline object as `title` in a spec/card — the
  editor re-renders on every keystroke and loops. Reference a stable value instead.
- **`Cannot destructure property 'x' of (intermediate value) as it is undefined`** — a dependent
  step destructures the previous step's RETURN value; chain steps must return the expected shape.

---

## [REMOTE_BOUNDARY]

What may cross between two components, and what the call looks like on the way. It matters because
the same code runs in one process (dev, monolith) and in several (microservice): a call that works
locally for the wrong reason breaks only in the deployed shape.

- **A component boundary is a packet boundary.** `Remote.dispatch` answers in-process only when
  `canSkipSocket` is on _and_ `_findMethod` resolves the exact name it was given. Otherwise the call
  goes to `#brokerRequest`, and `busGateway` answers `[result, {mtid: 'response'}]` — a packet, so
  only data survives it. A stream, generator, function, class instance or symbol does not: the reply
  arrives as `null`, which a caller reads as "nothing" rather than as a fault (T-225, T-227).
- **Names decide locality, not the process layout.** The local registry is keyed by the _wire name_
  — `handler['clusterCustomWatch']`, camelCase and one word per part. The dotted form
  (`cluster.custom.watch`) is the RPC spelling and always goes over the bus. Two spellings, two
  reply shapes; this is how a call inside one process is still serialised.
- **A tuple reply is the tell.** `[value, {mtid: 'response'}]` means the call left the component; a
  bare value means it was answered locally, so reading element 0 of a local reply is the same bug as
  reading element 1 of a remote one.
- **A caller that must hold a stream lives with the resource.** A watch, cursor or subscription
  belongs in a handler of the component that owns the client, where the call is a plain function
  call (`kustomize.watch.run` in `realm/blong-kustomize` is the worked example). Across components,
  expose data instead: a bounded batch, or a claim check naming where the stream can be opened.

---

## [LAYER_DEFAULTS_TABLE]

Well-known folders auto-activate at their default intent — no `layer.*.ts` needed. This table
mirrors `WELL_KNOWN_LAYERS` in `core/blong-lib/layers.ts` (the source of truth). `default` = always
active; `microservice` = active when a process _runs_ the realm (a development server or a
standalone service); `k8s` = active when a run _plans_ it, because a tree is written by reading the
same ports and groups; `integration` = active when it _tests_ it; `upgrade` = active when a run
brings a database up to date, which needs the layers that own the records — `error`, `adapter` and
`orchestrator` — and no listener, so a migration neither serves nor answers. The realms such a run
covers are the suite's `upgrade` config block, named there the way its `k8s` block names the realms
a planning run sees. `release` and `cli` name nothing: a deployed process takes its layers from the
`--<realm>.<layer>` flags its plan wrote, and a CLI names the layers it uses, because it may need
one adapter rather than a realm's whole runtime set.

| Folder                 | Server intent                    | Browser intent           |
| ---------------------- | -------------------------------- | ------------------------ |
| `api`                  | `default`                        | `default`                |
| `init`                 | `default`                        | `default`                |
| `meta`                 | `default`                        | `default`                |
| `server/init`          | `default`                        | —                        |
| `browser/init`         | —                                | `default`                |
| `browser/api`          | —                                | `default`                |
| `browser/orchestrator` | —                                | `default`                |
| `backend`              | —                                | `default`                |
| `component`            | —                                | `default`                |
| `action` / `actions`   | —                                | `default`                |
| `error`                | `microservice`, `k8s`, `upgrade` | —                        |
| `lukaot`               | `microservice`, `k8s`, `upgrade` | —                        |
| `adapter`              | `microservice`, `k8s`, `upgrade` | —                        |
| `orchestrator`         | `microservice`, `k8s`, `upgrade` | —                        |
| `gateway`              | `microservice`, `k8s`            | —                        |
| `server/api`           | `microservice`, `k8s`            | —                        |
| `sim`                  | `integration`                    | —                        |
| `server/test`          | `integration`                    | —                        |
| `test`                 | —                                | `integration`, `test-ui` |
| `browser/test`         | —                                | `integration`, `test-ui` |

> Server tap tests live in `server/test/`; browser tap tests in `browser/test/`; the top-level
> `test/` folder is a browser layer holding Playwright `*.play.ts`.

Custom folder names require a `layer.server.ts` / `layer.browser.ts`.

> Intents that change **process lifetime** rather than layer activation: `upgrade` and `cli` exit
> once their work is done, `playwright` declares that the runner owns the lifetime, and
> `integration` exits when `CI` is set. `cli` additionally switches the listeners off (gateway, RPC
> server, API gateway, rest-fs, system debug, MCP) and resolves every dispatch in-process — it is
> what a command-line tool built on a realm uses. See the **blong-intent** skill.

---

## [CONFIG_EXAMPLE]

```typescript
// layer file — self-contained
export default layer({
    default: true, // active in all intents
    microservice: true, // additionally active under microservice intent
});
```

Rule: adapter/orchestrator `activation` config lives in the layer file, NOT the realm `server.ts`.
Realm `server.ts` only for config shared across layers.

---

## [K8S_CONTRIB]

A realm or adapter contributes Kubernetes resources by co-locating a `k8s` block in its component
`activation` — the framework already merges activation config for the active intent, so there is no
separate descriptor file to keep in step. `blong-kustomize` reads these keys from every application
adapter/orchestrator and merges them into the deployment plan.

```typescript
// adapter/webhook.ts — a receiver that must be reachable from outside
export default adapter(blong => ({
    extends: 'adapter.webhook',
    activation: {
        default: {namespace: 'webhook'},
        k8s: {
            k8sReplicas: 2,
            k8sResources: {requests: {cpu: '100m', memory: '128Mi'}},
            k8sPorts: {metrics: {port: 9090}},
            k8sIngresses: {shopWebhook: {path: '/webhook/shop', host: 'shop.example.com'}},
            k8sEnv: [{name: 'SHOP_MODE', value: 'live'}],
            k8sManifests: [{apiVersion: 'v1', kind: 'ConfigMap', metadata: {name: 'shop-extra'}}],
        },
    },
}));
```

Keys: `k8sReplicas`, `k8sResources` (requests/limits), `k8sPorts`, `k8sIngresses`, `k8sSecrets`,
`k8sAssets`, `k8sVolumes`, `k8sEnv`, `k8sManifests`. A collection a name identifies is a **map keyed
by that name**, and the realms sharing a deployment merge it by that key: a realm adds a Secret
beside the suite's, or overrides one field of it, without knowing the other exists. `k8sEnv` and
`k8sManifests` stay lists — the first keeps the configuration's order, the second is identified by
the `kind` and `metadata.name` inside it. An ingress with no `serviceName` binds to the Service of
the deployment that owns the contributing realm.

---

## [KUKUM_API]

`blong-kukum` (realm `core/blong-kukum/`) is the **built-in primitive API**. It scaffolds,
introspects and edits the primitives the skills describe, so a skill should tell the agent _which
primitive and kind_ it needs — not paste a file path and a skeleton.

**Prefer the API over hand-writing boilerplate.** The API emits the same idiom the archetypes in
this file prescribe, stamps the `import unchanged` marker, embeds any instructions you pass, and
returns tsc/cspell/eslint diagnostics for what it wrote.

### How to call it

| Surface  | How                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------ |
| JSON-RPC | `POST /rpc/kukum/{primitive}/{predicate}` against a running suite                                |
| MCP      | tools like `kukum_handler_add` when `mcp.enabled` is set (kukum's own suite enables it in `dev`) |
| CLI      | `kukum {primitive} {predicate} …` from `core/blong-kukum/bin/kukum.ts`                           |

The CLI is the most convenient for an agent: it needs no running server, prints JSON when stdout is
not a TTY, and exits non-zero when diagnostics contain errors.

### Primitives and kinds

| primitive      | kinds                                                                      |
| -------------- | -------------------------------------------------------------------------- |
| `handler`      | `api`, `library`, `db`, `super`, `libBindings`                             |
| `library`      | `function`, `bindings`                                                     |
| `layer`        | `server`, `browser`, `custom`                                              |
| `orchestrator` | `dispatch`, `init`, `schedule`                                             |
| `adapter`      | `http`, `tcp`, `knex`, `webhook`, `mongodb`, `k8s`, `s3`, `mock`, `base`   |
| `error`        | `layer`, `inline`, `librarySet`                                            |
| `lukaot`       | the declared vocabulary — `error.ts` and `signal.ts` (see `blong-handler`) |
| `schema`       | `table`, `register`, `procedure`                                           |
| `seed`         | `prod`, `test`                                                             |
| `model`        | `model`, `fixture` (a plain `handler()`)                                   |
| `test`         | `server`, `browser`, `playwright`                                          |
| `suite`        | `default`                                                                  |
| `realm`        | `default` (scaffolds the full canonical tree from the template)            |
| `gateway`      | `validation`, `openapi`                                                    |
| `component`    | `component`, `actions`, `portal`                                           |
| `storybook`    | `main`, `preview`, `story` (model pages), `portal` (shell)                 |

### Predicates

| predicate | meaning                                                                                                     |
| --------- | ----------------------------------------------------------------------------------------------------------- |
| `find`    | list existing instances in the target                                                                       |
| `get`     | show the descriptor and the files/kinds that would be produced                                              |
| `add`     | scaffold; composes with files it already generated (`--dry-run` to plan, `--replace` to regenerate instead) |
| `edit`    | modify an artifact (`--path`, `--content`, `--instructions`)                                                |
| `check`   | run the primitive's guardrails (+ lint existing instances)                                                  |

Meta endpoints: `kukum.primitive.find` (catalogue), `kukum.activation.find` (layer → intent table),
`kukum.method.find` / `kukum.tree.find` (what is actually loaded), `kukum.source.get`,
`kukum.source.check`, `kukum.instruction.find`.

### Common parameters

`--target=DIR` (realm/suite root), `--subject=NAME` (realm), `--object=NAME` (entity),
`--kind=KIND`, `--layer`, `--group`, `--predicate`, `--dry-run`, `--replace`, `--force`,
`--output=json|text`. The equivalent JSON-RPC parameter is `mode: 'auto' | 'replace'` (`auto` is the
default).

```bash
kukum handler add --subject=shop --object=order --predicate=add --kind=api --dry-run
kukum library add --name=orderFormat --kind=function --layer=orchestrator --group=order
kukum library add --name=orderLib --kind=bindings --members=orderSplit,orderJoin
kukum library check --target=../blong-access     # plain modules in group folders
kukum schema add --subject=shop --object=order --kind=table
kukum test add --subject=shop --object=order --kind=playwright
kukum handler edit --path=orchestrator/shop/shopOrderAdd.ts --content="$(cat new.ts)"
kukum source check --files=orchestrator/shop/shopOrderAdd.ts
```

### Instructions (coding agents)

Every `add`/`edit` accepts `--instructions` (repeatable). They are written into the generated files
as `// @kukum-instructions: …` comments and are read back by `kukum.source.get` /
`kukum.instruction.find`, so an agent can leave notes for itself or a future in-process agent. Any
prompt that says "enhance this later" should record the intent this way rather than only in chat.

### Hard rules

- **Do not invent a predicate** — `add`/`edit`/`find`/`get`/`check` are the vocabulary.
- **A file in a handler-group folder is a handler or a `library()`** — nothing else. A plain module
  there makes the loader log an error on every run; `kukum library check --target=DIR` finds them.
  Several helpers that share a concern belong in **one** `bindings` bundle, never one file each.
- **Type a group's `lib` once, not per handler** — a group folder may hold `handlerGroup.ts`
  (`export const handler = handlerGroup<TheGroupLib>()`), a name the loader skips so it is never
  loaded as a handler, and every handler in the folder then destructures `lib` with those types.
  TypeScript has no folder-scoped ambient declarations; a module augmentation applies to the whole
  program.
- **A realm name must be a single lowercase word** (`shop`, not `my-shop` or `myShop`): the template
  substitutes `$subject` into identifiers and derives seed method names from
  `<subject><Object>Merge`. A suite name is lowerCamelCase (`blongMarine`) — the check that enforces
  the single-word rule is `realm`'s, not `suite`'s.
- `add` **composes** by default — adding an entity never drops the ones already there. A file the
  generator wrote (carrying the `import unchanged` marker) is merged into: a second table becomes a
  sibling `meta/type/<object>.ts` (`meta/type/*.ts` files all merge into `schema[<realm>]`), a
  `schema`/`register` add splices into the existing `tables` map, a `test` add appends its group to
  the owning platform's `integration.watch.test`, and a `playwright` add appends a `test.describe`
  block. Hand-written files are never touched: the add reports them in `warnings` and you must pass
  `--force` to overwrite. `--replace` is for a deliberate reset only — it regenerates from scratch
  and _does_ drop the other entities that share the file.
- **A generated test group is registered with its platform automatically.** If the bootstrap
  (`index.ts` / `browser-test.ts`) is missing or hand-written the result carries a `messages` entry
  saying so: a group that is not listed in `integration.watch.test` silently never executes.
- When the target has no `node_modules`, diagnostics are reported as `skipped` rather than as a wall
  of unresolved-import errors.

### From an API definition to the stubs

An API definition that already exists is the other way into the same tree, and the naming rule is
the same one: the namespace is the subject — the realm — and the operation's object and predicate
decide the file, taken from `x-blong-method` when the publisher's own `operationId` does not carry
them. So `x-blong-method: OrderAdd` in namespace `orders` is the handler `ordersOrderAdd`, in
`orders/orchestrator/order/`.

The published document is not edited to achieve that. A `<name>.operations.yaml` beside it is merged
over it and supplies `x-blong.namespace` (which realm it serves — the file name is the publisher's),
`x-blong-method` per operation, reworded descriptions, and anything the binding needs that the
document left out, such as a `required` list. One realm serves several documents this way; a second
_namespace_ is a second realm.

Two tools read that rule, and the difference is who is driving:

| Driver                        | Tool                                        | When                                          |
| ----------------------------- | ------------------------------------------- | --------------------------------------------- |
| a person editing a definition | `apiSchema.generate` under the `dev` intent | interactive, the definition is a file         |
| an agent that wrote it first  | `kukum handler add --kind=api` per method   | no watcher, the definition came from a prompt |

The dev-time path needs three things a realm does not otherwise have: a folder of documents
(`apis/<name>.api.yaml` plus its `<name>.operations.yaml` wiring file, merged in name order), a
`server/api/api.ts` (below), and an **existing** group folder — the generator fills folders, it does
not create them.

```ts
// server/api/api.ts — the folder beside the named file is what gets read
import {api} from '@feasibleone/blong';
export default api(() => ({url: new URL('../../apis/<name>.api.yaml', import.meta.url).href}));
```

The generated stub carries the parameter and reply types from the definition and a body that throws,
so it type-checks and says what it is. The `import unchanged` marker decides, in both directions: a
file that still has it is rewritten from the definition on the next run, and a file without it is
the developer's and is left alone. The marker is an unused import, so an editor that removes dead
imports on save drops it on the first edit — the hand-off needs no ritual. A realm that keeps stubs
in the repository wants the comparison a throwaway copy allows (`npm run generate:check` /
`generate:update`, as `demo/blong-generate/generate.tool.ts` does) wired into its tests, which is
what notices a document edited without a dev run. `demo/blong-generate` is the worked example, and
the mechanics are in `docs/blong/docs/patterns/api-generation.md`.

An agent that generated the definition should use `kukum handler add --kind=api` (one call per
method, `--dry-run` first) and then fill the bodies — the same result without a running watcher.

---

## [FRONTMATTER_TEMPLATE]

```yaml
---
name: <skill-name>
description:
    <one-line trigger — task + when to use>. Use this skill whenever <task> — even if the user just
    says "<short phrase>". Cross-reference sibling skills when routing (e.g. "for X use <sibling>").
---
```

- One serialization style: single-line `description: …`.
- One trigger phrasing: `Use this skill whenever …`.
- `name` must equal the skill folder name.

## Memory entries and rationale

Memory files are written only through `blong-dev memory`; the standing rules for todos, frictions,
decisions, FAQs and `rationale` (`R-`) entries live in
[`.github/copilot-instructions.md`](../../copilot-instructions.md) → `[CRITICAL_OBSERVABILITY]`, and
the planning flow from memory groups is the [plan-from-memory skill](../plan-from-memory/SKILL.md).
