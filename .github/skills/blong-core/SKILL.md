---
name: blong-core
description:
    Covers the three foundational Blong realms — blong-core (generic resource/type/triple graph),
    blong-party (persons, organizations, units, contacts, addresses, identifiers), and blong-access
    (RBAC; users, credentials, roles, capabilities, actions, policies, flows). Explains how and when
    to extend or utilize these realms; adding a resource-based entity, a new party type or
    sub-entity, a new role/capability/action/user, wiring authentication and authorization (JWT +
    permissionMap + gateway authorize), querying the resource graph via core.triple / core.path,
    storing hierarchies and relationships, and seeding reference data. Use this skill whenever the
    user wants to work with parties, RBAC/roles/permissions, users/authentication/authorization, the
    resource graph, org hierarchies, linking/relating entities, or any feature that should be built
    on top of core/party/access — even if they just say "add a role", "store a person", "add users",
    "link these two entities", "set up login", or "add an org unit".
---

# blong-core — Resource graph, Party & Access realms

> **Scaffold, don't transcribe.** The resource-entity recipe below (uuid PK + FK to
> `core.resource.resourceId`, table registration, `resourceType`/`name` seed) is emitted by
> `kukum schema add --subject=<realm> --object=<entity> --kind=table|register` plus
> `kukum seed add --kind=prod` (`[KUKUM_API]` in `_shared/conventions.md`). Keep the conceptual
> sections here; use the API for the file shapes.

## [CRITICAL_GUARDRAILS]

- **Don't invent handlers like `resourceResourceAdd`** — CRUD is auto-provided; define schema +
  seeds only.
- **Use `type.uuid()` for resource PKs** — `increment`/`ulid` PKs don't get auto `core_resource`
  creation.
- **Seed the type alias before instances** (`0-`-prefixed alias file sorts first).
- **Every `resourceType` seed row needs a `name`** — it becomes `resourceName`, and `merge`/`ensure`
  look a resource up by `(typeAlias, resourceName)`. That pair is the _logical_ identity, not a
  database constraint: `resourceName` carries only a non-unique index, so two writers that bypass
  `merge` (a plain `add` mints `${subject}.${object}.${columnName}` when no name is given) can leave
  duplicates in a type. Keep writes on `merge`/`ensure` if you want identity to hold.
- **Resource relationships often live in `core.triple`, not FK columns** — mixing breaks
  materialized-path queries.
- **Refresh `core.path` after RBAC graph edits** (`CALL access_pathRefresh()`) or effective queries
  go stale.
- **Reference entities by name** in seeds/custom merges, never raw DB IDs.
- **This realm is a library realm** — every process that calls it carries its own copy and creates
  the `core_*` schema in its own database, so a `resourceId` is meaningful only there. Another realm
  reaches the two graph operations with `super.<name>` (`core` attached as an early child) and may
  hand over its transaction; never import this package from a realm.
- **Every RBAC-guarded gateway method must be grantable from its realm's seed** — a capability in
  the owning realm's `meta/db` production seed must name the method's required action
  (`authorizeAs ?? method`); `meta/dbTest` covers only test-only routes
  (`dbTest`/`test`/`sim`/`.dev`). Only the library realms `realm/blong-core` and `core/blong-realm`
  (no `adapter/db`) grant through the shared `realm/blong-access/meta/db` seed. Run
  `kukum gateway check --target=.` (the same scanner runs in `core/blong-kukum`'s `ci-test`).
- **The migration user is a fixed resource id** — `MIGRATION_ACTOR_ID` from `@feasibleone/blong`
  names `migration` (`access.user`, `isActive: 1`, no credential, no role); `core.resource.ensure`
  takes a `resourceId` so every database gets the same id (`@@D-1153`).
- **Resource-backed tables reuse `core_resource`'s audit columns** — `core_resource` carries
  `resourceCreatedAt`/`resourceCreatedBy`/`resourceUpdatedAt`/`resourceUpdatedBy`; a table whose PK
  is a foreign key to it declares no audit columns of its own (`@@D-1152`).

Canonical framework rules + archetype: `.github/skills/_shared/conventions.md` →
`[CRITICAL_GUARDRAILS]`, `[ARCHETYPE: SCHEMA_TABLE]`. Siblings: **blong-schema** (tables/seeds),
**blong-model** (browser models).

## Overview

Three realms in the Blong framework work together as the **foundation layer** that most business
features are built on:

| Realm                                            | What it is                                                                             | What it gives you                                                                                                                                                                                                                    |
| ------------------------------------------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`blong-core`** (`@feasibleone/blong-core`)     | The generic **resource graph** — a universal entity registry plus a relationship graph | `core.resource`, `core.type`, `core.property`, `core.triple`, `core.translation`, `core.path` tables. Any entity that needs to be referenced, related, tagged, translated, or reached through a relationship chain lives here.       |
| **`blong-party`** (`@feasibleone/blong-party`)   | **Party management** — people and organizations                                        | `person`, `organization`, `unit` (as resources) + `contact`, `address`, `identifier` (as FK sub-tables). Org hierarchies and memberships are stored in the graph (`belongsTo`, `isPartOf`).                                          |
| **`blong-access`** (`@feasibleone/blong-access`) | **RBAC** — authentication and authorization                                            | `user`, `credential`, `role`, `capability`, `action`, plus `policy`, `flow`, `access`, `session`, `audit`. Roles → capabilities → actions resolved through the graph; authorization enforced at the gateway via JWT `permissionMap`. |

The relationship between them:

```mermaid
graph LR
    subgraph core["blong-core — resource graph"]
        R[core.resource] -->|typeId| T[core.type]
        P[core.property] -->|resourceId| R
        TR[core.triple] -->|subjectId/objectId| R
        L[core.translation] -->|resourceId| R
        PT[core.path] -->|originId/destinationId| R
    end
    subgraph party["blong-party"]
        person/org/unit -->|PK = FK| R
    end
    subgraph access["blong-access"]
        user/role/capability/action -->|PK = FK| R
    end
```

**The core idea:** every _named_ entity in party/access is also a `core.resource` row — its PK is a
FK to `core.resource.resourceId` and its readable name is `resourceName`; relationships are
`core.triple` edges, not join tables. One uniform query surface for RBAC, hierarchies, and
relations.

`blong-core` and `blong-access` are **library realms**: every process that calls them carries its
own copy of the realm, and their tables are created in each database that process writes to — a
solution spanning several databases has several resource graphs, and an id from one is meaningless
in another. `blong-party` is not a library realm: it holds business data that must not be copied per
database. See the library-realms rationale in the docs site.

---

## When to use this skill

Reach for this skill when a task touches any of these:

- **Extending `blong-core`** — adding a new core-level table/entity to the resource graph.
- **Building a new realm on top of core** — any entity that should be a "resource" (referenceable,
  relatable, translatable) should follow the shared-PK pattern.
- **Working with parties** — persons, organizations, org units, their contacts, addresses,
  identifiers; adding a new party type; querying who belongs to what.
- **Working with RBAC / access** — users, credentials, roles, capabilities, actions, policies, login
  flows; assigning a role to a user; adding a new action; protecting an endpoint.
- **Querying the graph** — "who can do X?", "what is Y related to?", "is A part of B?", reachability
  questions that go multiple hops deep.
- **Wiring auth into a suite** — `login.token.create` + `gateway.authorize` + `permissionMap`.

Do **not** use this skill for generic schema/table work that doesn't involve resources, parties, or
RBAC — that's `blong-schema`. Do not use it to build new handler logic in general — that's
`blong-handler` / `blong-orchestrator`. This skill is about the _domain model_ these three realms
provide and the _extension points_ they expose.

---

## The core data model (`blong-core`)

`blong-core` is **almost** just schema — it defines tables and seeds type aliases, and CRUD for them
is auto-provided by the runtime (see next section). What it does ship is the graph's two non-generic
operations, in `adapter/db/`: `core.resource.ensure` (find-or-create a resource by type and name,
healing a resource whose entity row is missing) and `core.triple.merge` (insert edges idempotently,
optionally refreshing the materialized paths). No orchestrators.

| Table                 | Purpose                                                                                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core.resource`       | Universal entity registry. `resourceId` (UUID), `resourceName` (stable logical name, indexed — the lookup key), `typeId` (→ `core.type`).                                                                     |
| `core.type`           | Discriminator catalog. `typeId` (auto-increment), unique `typeAlias` (e.g. `party.person`, `access.role`).                                                                                                    |
| `core.property`       | Generic key/value attributes per resource: `(resourceId, propertyName, propertyValue)`. Arbitrary extension without schema changes.                                                                           |
| `core.triple`         | The relationship graph. `(subjectId, predicateName, objectId)` — both endpoints FK to `core.resource`.                                                                                                        |
| `core.translation`    | i18n display names per resource: `(resourceId, languageCode, translatedName)`.                                                                                                                                |
| `core.path`           | **Materialized reachability**: `(originId, destinationId, pathType, pathDepth)`. Precomputed "can X reach Y through predicate-chain P" — makes deep RBAC lookups fast (no recursive traversal at query time). |
| `core.config`         | Realm-keyed configuration root: one row per realm (`realmName` unique, `configVersion`, `editorId`, `editedAt`), band `361`.                                                                                  |
| `core.configProperty` | One row per leaf configuration property `(configId, propertyPath, propertyValue)` — JSON-encoded leaf addressed by dotted path, band `362`, so a property is read by joining to `core.config`.                |

Type aliases are seeded via `meta/db/coreTypeMerge.yaml`:

```yaml
# realm/blong-core/meta/db/coreTypeMerge.yaml
key: typeAlias
type:
    - typeAlias: core.currency
    - typeAlias: core.language
    - typeAlias: core.country
    - typeAlias: core.city
```

---

### Configuration store and API

The configuration editor calls two public gateway methods: `core.config.get {}` returns the
realm-keyed document and `core.config.edit {<realmName>: {...}}` writes it in one transaction
(bumping each named realm's `configVersion`); a `null` leaf is omitted so clearing a field removes
its stored property. Both are guarded by the `configManage` capability on `Admin`. A realm reads
its own configuration in-process with the private `core.config.read {realmName, path?}` handler.
The browser configuration channel calls the private `core.config.public {realms}` handler, which
returns only the named realm slices (a missing, empty or non-list `realms` answers `{}`, and an
unnamed realm is never returned) — the deployment's `browser.config.publicRealms` is its allowlist.
Neither private handler has validation, so no gateway route is published for them. The store holds
non-secret configuration only.

A realm adds itself to the editor by contributing a config **model** (`subject: <realm>`,
`object: 'config'`, `pages: 'none'`, schema rooted at the realm name with card fields under it) —
`core.config` auto-discovers every loaded one and adds a tab per realm, so no realm names another.
Never add a table or import the realm into `blong-core`.

---

## Core runtime behaviors (critical to understand)

Two framework behaviors in the knex adapter (`blong-gogo`) do most of the heavy lifting. They are
**automatic** — do not write handlers to replicate them.

1. **`add` on a resource-backed table auto-creates the `core_resource` row.** When a PK column uses
   `type.uuid()` _and_ its FK is `core.resource.resourceId`, the runtime generates a UUID, looks up
   the `core.type` row whose alias is `` `${subject}.${object}` ``, inserts the `core_resource` row
   (`resourceName` = `` `${subject}.${object}.${columnName}` ``), then inserts the entity row.

    (You never write this — the runtime looks up the `core.type` alias `${subject}.${object}` and
    inserts the `core_resource` row on your behalf.)

2. **`merge` with a `resourceType` param resolves/creates `core_resource` rows by `name`.** When you
   seed or merge rows and pass `resourceType`, the runtime looks up (or creates) the `core_resource`
   row for each entity's `name` property and uses its `resourceId` as the entity PK.

**Implication:** your realm never calls a `resourceResourceAdd`-style handler — that doesn't exist.
You define the schema correctly (PK = `type.uuid()` + FK to `core.resource.resourceId`), register
the table and the type alias, and the framework keeps `core_resource` in sync for you.

---

## Building a resource-based entity (the shared-PK pattern)

This is the canonical extension path, used identically by party, access, and any future realm.

### 1. Define the entity in `meta/type/schema.ts`

```typescript
// myrealm/meta/type/schema.ts
import {schema} from '@feasibleone/blong';

export default schema(async ({lib: {type}}) => ({
    item: type.Object(
        {
            itemId: type.uuid(), // ← PK, auto-generates a UUID
            itemName: type.stringNotNull(),
            description: type.stringNull(),
        },
        {
            constraints: {
                primaryKey: 'itemId',
                foreign: {
                    itemId: 'core.resource.resourceId', // ← makes it a resource
                },
            },
        },
    ),
}));
```

Use `type.uuid()` for the PK (stable identity across systems) and the FK constraint to
`core.resource.resourceId`. `type.increment()`/`type.ulid()` PKs do **not** get the auto
`core_resource` behavior unless you add it yourself.

### 2. Register the table in `meta/db/db.ts`

```typescript
// myrealm/meta/db/db.ts
import {handler} from '@feasibleone/blong';

export default handler(() => ({
    config: {
        schema: {
            tables: {
                // Local to this realm: 350 no foreign key, 360 one, 370 more.
                // `myrealm.item` has one, to `core.resource` (360, because it points at core.type).
                'myrealm.item': 360,
            },
        },
    },
}));
```

### 3. Seed the type alias (`meta/db/0-myrealmTypeMerge.yaml`)

The `0-` prefix ensures the alias exists before anything references it (files process in
alphabetical order):

```yaml
# myrealm/meta/db/0-myrealmTypeMerge.yaml
key: typeAlias
type:
    - typeAlias: myrealm.item
```

### 4. Seed instances with `resourceType` + `name`

Every seed row needs a `name` — it is the merge key that maps to `core_resource.resourceName` and
makes the merge idempotent:

```yaml
# myrealm/meta/db/myrealmItemMerge.yaml
resourceType: myrealm.item
key: itemId
item:
    - name: Widget
      description: A basic widget
    - name: Gadget
      description: An advanced gadget
```

Test seeds go in `meta/dbTest/` (loaded only in `dev`/`integration` when `schema.dbTest: true`).

**Then** the auto-bound CRUD works: `myrealm.item.add`, `myrealm.item.find`, `myrealm.item.merge`,
etc., with `core_resource` maintained automatically. You typically need **no handler files** for
basic CRUD — only for custom logic (e.g. access's authorization merge).

---

### Generated multi-crud helper procedures (`_core_*`)

`realm/blong-core/meta/db/schema/` ships four private helper procedures wired through core's
`procedurePaths` (`@@D-1348`): `_core_typeEnsure(pTypeAlias, OUT pTypeId)` get-or-creates a
`core_type` row; `_core_resourceEnsure(pResourceId, pTypeAlias, pResourceName)` idempotently ensures
the type and `core_resource` row for a resource-backed model; `_core_resourceRename` updates only
`core_resource.resourceName`; and `_core_tripleSync(pSubjectId, pPredicateName, pObjectIdsJSON)`
reconciles the subject/predicate `core_triple` edges from a JSON array of base64 object ids and
bumps `core_counter['access_pathRefresh.generation']` inside the caller's transaction so the durable
path rebuild covers the change. Generated model procedures call these helpers instead of inlining
core-schema writes: resource-backed main tables ensure before insert and rename on edit,
edge-bearing models call `_core_tripleSync`, and detail tables carry no core bookkeeping. Core
helpers are synced before generated model procedures so a fresh database never calls a missing
helper.

## Party realm (`blong-party`)

### What it provides

| Table                | PK                               | Notes                                                                                             |
| -------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------- |
| `party.person`       | `personId` → core.resource       | firstName / middleName / lastName / birthDate / gender / maritalStatus / nationality / occupation |
| `party.organization` | `organizationId` → core.resource | legalName / tradingName / registrationNumber / taxId / industry / website                         |
| `party.unit`         | `unitId` → core.resource         | unitName / unitType (department, branch, division, team)                                          |
| `party.contact`      | `partyContactId` (increment)     | FK `partyResourceId` → core.resource; contactType + contactValue + isPrimary                      |
| `party.address`      | `partyAddressId` (increment)     | FK `partyResourceId`; addressType / streetAddress / city / stateProvince / postalCode / countryId |
| `party.identifier`   | `partyIdentifierId` (increment)  | FK `partyResourceId`; identifierType / value / issuingAuthority / issue & expiry dates            |

### Hierarchy lives in the graph, not in columns

Party has **no** `organizationId`/`parentUnitId` FK columns and no member join tables. All hierarchy
and membership relationships are `core.triple` edges:

| Predicate    | Meaning                                                                                  |
| ------------ | ---------------------------------------------------------------------------------------- |
| `belongsTo`  | `unit → organization` (unit belongs to an org); `person → unit` (person is a member)     |
| `isPartOf`   | `unit → parent unit` (tree hierarchy — child under parent)                               |
| `hasProfile` | `user → person` — the account's human profile (written at registration)                  |
| `hasScope`   | `<principal> → <scope>` — an explicit organizational grant, read by the record-level ACL |

This is deliberate: because access's RBAC traversal already understands `belongsTo` on
`core_triple`, a person's unit membership feeds straight into role/action resolution
(`user → unit → role → capability → action`).

### Extending party

- **New party type** (e.g. `party.vendor`): follow the shared-PK pattern above — add the entity with
  PK = `type.uuid()` + FK to `core.resource.resourceId`, register the table in the 360 band, seed
  the alias in `meta/db/coreTypeMerge.yaml` (or a realm's own `0-`-prefixed seed), and (optionally)
  seed instances with `resourceType`.
- **New sub-entity** (like contact/address/identifier — details attached to a party): plain table
  with an auto-increment PK and an FK column (`partyResourceId`) to `core.resource.resourceId`.
  These are **not** resources themselves — they hang off a party resource.
- **Browser models**: party ships models (`partyPersonModel`, `partyOrganizationModel`,
  `partyUnitModel` in `meta/model/`) that drive the model system's Browse/New/Open pages. If you add
  a party entity, add a matching `{subject}{Object}Model` for the UI. See the `blong-model` skill.
- **Validation wiring**: models declaring `public: true` get validation schemas by default via
  `subject.validation` — no per-model config needed. A suite can opt out with `validations: false`
  (all) or `{model: false}` (one), e.g. mocks until the DB schema is defined. These register
  validation schemas only; they do **not** generate handler implementations (party uses real DB
  tables, not mocks).

### Using party

- CRUD: `party.person.add/find/get/edit/remove/merge` (same for organization/unit).
- Query membership/hierarchy: query `core.triple` with `predicateName = 'belongsTo' | 'isPartOf'`
  (see Querying the graph below).
- Contact/address/identifier: registered as declared tables (`meta/db/db.ts`), so the generic CRUD
  reaches them, but the realm ships no handler files and no browser models for them. They are
  sub-entities of a party rather than resources of their own, and nothing in the suite drives them
  yet — treat their method surface as not exercised.

---

## Access realm (`blong-access`)

### What access provides

| Table               | PK                             | Notes                                                                                                                                      |
| ------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `access.user`       | `userId` → core.resource       | emailAddress, isActive                                                                                                                     |
| `access.credential` | `credentialId` (increment)     | FK userId; credentialType (`password`/`clientSecret`), secret hash + salt, `credentialParamsJSON` (function + params), isActive, expiresAt |
| `access.role`       | `roleId` → core.resource       | roleBit (0–1023, unique; **allocated** as `MAX + 1`), description                                                                          |
| `access.capability` | `capabilityId` → core.resource | groups actions into a "what"                                                                                                               |
| `access.action`     | `actionId` → core.resource     | description; name (in resourceName) is the semantic triple                                                                                 |
| `access.policy`     | `policyId` → core.resource     | credential complexity/lifecycle rules + `credentialParamsJSON` (dictated credential-function params; `password` policy is seeded)          |
| `access.flow`       | `flowId` → core.resource       | MFA step definitions, e.g. `["password","totp"]` (**schema-only**)                                                                         |
| `access.access`     | `accessId` → core.resource     | time/IP/geo rule config (**schema-only**)                                                                                                  |
| `access.session`    | `sessionId` (uid, standalone)  | active sessions (created on login, refreshed on renewal)                                                                                   |
| `access.audit`      | `auditId` (ulid)               | append-only auth event log (**schema-only**)                                                                                               |

### The RBAC model

Authorization is a chain stored in the graph:

```mermaid
graph LR
    U[user] -->|hasRole| R[role]
    U -->|belongsTo| UN[unit]
    UN -->|hasRole| R
    R -->|hasCapability| C[capability]
    C -->|hasAction| A[action]
```

Two SQL views + one stored procedure materialize reachability into `core.path`:

- `access_effectiveRolePath` — `user → role` (direct) and `user → unit → role` (inherited via
  `belongsTo`).
- `access_effectiveActionPath` — `user → role → capability → action` (depth 3) and
  `user → unit → role → capability → action` (depth 4).
- `access_pathRefresh` — deletes and rebuilds `core_path` for `pathType` in (`access.effectiveRole`,
  `access.effectiveAction`, `access.effectiveScope` — the last one a recursive `isPartOf` ancestor
  walk).

The gateway's `access.authorization.list` hook expands the token's bits by joining `core_triple`
directly, caching the result per role bit; the **materialized** `core_path` (a single indexed lookup
on `originId` + `pathType`) is read at login and by `access.session.verify`.

### Record-level ACL

RBAC decides the verb; the ACL narrows **which records**. A table opts in from its `meta/db/db.ts`:

```ts
'party.person': {
    resource: {nameColumn: 'lastName'},
    acl: {mode: 'scoped', scopes: ['belongsTo'], addScope: {predicate: 'belongsTo'}},
},
```

`access_acl` holds one rule per row — `(principalId, actionId, targetId, targetKind, effect)` —
where the principal is a user, role or unit (a capability matches nobody: the filter resolves the
caller, their effective roles and their units), the target is a record or a scope, and `effect` is
`allow` / `deny` (a deny beats a grant for a record inside a scope; a `record`-targeted deny on a
record in no scope is ignored, because the unscoped term short-circuits). Two halves make the
effective ACL: a `<principal> --hasScope--> <scope>` edge is the _implicit_ organizational grant —
it covers every action the principal holds and the records of descendant scopes too, through the
`access.effectiveScope` path that `access_pathRefresh` rebuilds — and `access_acl` rows are the
_explicit_ rules, which is also how an implicitly enabled record is forbidden. A record that
participates in no scope falls back to RBAC alone. The effective ACL is evaluated in SQL at query
time, so a change takes effect immediately (nothing is materialized).

Enforcement is declarative for the generic CRUD — `get` → 404 `acl.notFound` (existence is not
leaked), `edit`/`remove` → 403 `acl.denied`, `find` filtered before paging, `add` checked against
`addScope` → `acl.scopeDenied`, dropdown lists filtered — and reachable from handlers through the
port (`await this.aclCheck({recordId}, $meta)`) or `access.acl.assert`. Critical writes call
`access.session.verify({action, record}, $meta)`: it re-validates the action against the live
permission paths and refuses a missing record with `acl.notPermitted` (`reason: 'recordRequired'`)
rather than passing silently. Manage the rules in the **ACL Rules** page (`access.acl`) and read the
combined result in the role/user **Access** tab (`access.acl.list`).

A guarded table declares its scope shape: `scopes` lists the predicates that lead **from the
record** to a scope (`belongsTo`), or `selfScope: true` is used when the hierarchy points **at** the
record — `party.organization`, which its units belong to. A self-scoped record is admitted only by a
grant naming it (or a parent organization) and has no RBAC fallback, so an organization no grant
covers is invisible.

A rule whose target is the **wildcard sentinel** (`access.any`, written as `target: '*'` in a
`access.authorization.merge` seed) matches every record — `targetKind: 'all'` — which is how the
admin role is granted every record of a guarded table out of the box.

**Removing a guarded record releases its rules first.** `access_acl` keeps foreign keys to
`core_resource` on `principalId` / `actionId` / `targetId`, so the generic `remove` deletes the rows
that name the record before deleting it. Without that, a delete would fail _after_ the entity row
was gone, leaving a resource-only ghost — and because `core.resource.ensure` matches a record by
name and then skips the entity insert, that entity could never be created again under that name.

### The auth flow (how login + authorization work)

1. `login.token.create` (from `blong-login`) → `access.credential.check`.
2. `accessCredentialCheck` (`adapter/db`) looks up the user by `core_resource.resourceName` +
   `typeAlias = 'access.user'`, checks `isActive`, verifies the secret using the credential's
   **stored parameters** — `credentialParamsJSON` (a `*JSON` column) holds the function and its
   params, e.g.
   `{"function":"hash","algorithm":"pbkdf2","iterations":100000,"keyLength":64,"digest":"sha512"}`
   (falling back to the `config.password` defaults declared in the realm's `server.ts` when not
   stored) — then reads effective role bits + action names from `core_path`.
3. Role bits are packed into a base64 `permissionMap` bitmask (roleBit 0–1023 → bit position). A bit
   is **allocated** when the role is created (`max(high-water mark, MAX(roleBit)) + 1`, the mark in
   `core.counter`) and never changes, and a deletion recycles nothing, however high the freed bit
   was — because the mask in an already-minted token is resolved against the current mapping: a
   re-issued bit would silently re-grant that token's permissions to a different role.
4. `loginTokenCreate` signs a JWT carrying `per: permissionMap` (and `sub` = actorId), creates the
   DB session, and sets the restore cookie.
5. The gateway's `authorize` hook (`access.authorization.list`) decodes `per` from the token, maps
   role bits → capabilities → actions, and returns allowed methodIds (the handler name lowercased
   with dots removed). A `preHandler` hook compares the requested method's methodId against that
   list: missing → **403**, no/invalid token → **401**.

Wire it in your suite's `index.ts`:

```typescript
config: {
    default: {
        srv: {},
        gateway: {authorize: 'access.authorization.list'},  // ← turns RBAC on
    },
    ...
}
```

The login response also returns `permissions` (the resolved action names) for client-side display.

### Key handlers (in `adapter/db`)

| Handler                    | Wire method                  | Purpose                                                                                                                     |
| -------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `accessCredentialCheck`    | `access.credential.check`    | verify credentials, return userId + permissionMap + actions                                                                 |
| `accessAuthorizationList`  | `access.authorization.list`  | permissionMap → allowed action methodIds (TTL-cached) — used by the gateway `authorize` hook                                |
| `accessAuthorizationMerge` | `access.authorization.merge` | idempotent upsert of users/roles/capabilities/actions + `CALL access_pathRefresh()` — also the target of the test seed YAML |

### Extending access

> **Realm-scoped roles.** Beyond the deployment-wide `Admin`/`Manager`/`Customer`/`Guest`, every
> realm that seeds access declares four roles of its own, named after the realm with a space —
> `Sport Admin`, `Sport Manager`, `Sport Customer`, `Sport Guest` — listing only that realm's
> capabilities plus `loginCapability` (the login gate; without it the role cannot open the portal).
> `blong-kopi` scaffolds the lines and kukum's `seed` primitive creates them in an older seed. A new
> realm capability belongs in both the shared role and the realm-scoped role that should hold it.

**Capability/action naming convention**: use NON-dotted **handler names** by default
(`invoiceInvoiceAdd`, `invoiceManage`) in action/capability seeds and in the `permissions` /
`permissionMap` matching (the `accessAuthorizationList` handler returns methodIds with dots
stripped). Dotted forms (`invoice.invoice.add`) are explicit special cases and discouraged. Matching
is dot- and case-insensitive (`invoice.invoice.add` and `invoiceInvoiceAdd` resolve to the same
methodId), so both styles grant the same permission. A dotted name is only required when the action
refers to a **non-handler dotted resource** — e.g. `subject.object.schema` (a schema/type resource)
or third-party dotted names like `vision.compute`. For handler-backed RPC methods always use the
non-dotted handler name.

- **New action**: seed a row with `resourceType: access.action` + `name` (the NON-dotted handler
  name, e.g. `invoiceInvoiceApprove`) in `meta/db/` (prod) or `meta/dbTest/` (test). Add a gateway
  `validation` wrapper if it should be a public RPC method. Protect it by granting a capability via
  `hasAction`. A gateway validation makes the route public API, so the owning realm's production
  `capability:` grant must name its required action — check with
  `kukum gateway check --target=<realm>`.
- **New capability**: seed with `resourceType: access.capability` + `name`; link it to its actions.
- **New role**: seed with `resourceType: access.role` + `name` and **no bit** — `access.role.merge`
  (and every other creation path, via `access.role.ensure`) allocates
  `max(high-water mark, MAX(roleBit)) + 1` from the `core.counter` mark; a bit is the role's
  position in a token's `per` mask, so it is assigned once, never moves, and is never re-issued
  after a deletion — the mark is what makes that true for every bit, the highest in use included. An
  explicitly declared bit is honoured or refused (`role.bitTaken`), and an edit that changes one is
  refused (`role.bitImmutable`). Link capabilities via `hasCapability`. After any graph change, run
  `CALL access_pathRefresh()` (the `accessAuthorizationMerge` handler does this for you).
- **New user**: seed or call `access.authorization.merge` with
  `{user: {name: ..., password: ..., roles: ...}}` — it creates the credential and the `hasRole`
  edges. The credential's hashing params resolve as **policy → `config.password` → built-in
  literals** and are stored on the row as `credentialParamsJSON` so verification always re-uses
  them.
- **Roles/capabilities/actions in bulk**: use `accessAuthorizationMerge` with the YAML seed pattern
  — reference entities by **name**, never by raw ID. Where a block goes decides when it is
  dispatched: the roles (`Admin`, `Manager`, `Customer`, `Guest`) and the capabilities are
  production provisioning, so their grants go to `meta/db/`; the accounts that hold those roles in a
  test run go to `meta/dbTest/`, which only the adapter's `dev`/`ci` activations dispatch:

    ```yaml
    # meta/db/accessAuthorizationMerge.yaml — production grants
    role:
        Admin: testManagement # role → capability
    capability:
        testManagement: accessTestPrivate # capability → action
    ```

    ```yaml
    # meta/dbTest/accessAuthorizationMerge.yaml — test accounts only
    user:
        testUser: {password: testPassword, roles: Admin}
    ```

- **Seed roles for production**: `meta/db/accessRoleMerge.yaml` seeds Admin(bit0)/Manager(bit1)/
  CustomerService(bit2)/Customer(bit3) as `core.resource` + `access_role` rows.
- **Credential-function parameters (hashing etc.)**: use the `adapter/db/password.ts` library
  (`hashPassword`, `verifyPassword`, `resolveCredentialParams`, `credentialPolicyParams`). The
  active policy for a credential type (lookup by `credentialType` + `isActive` on `access.policy`)
  dictates the params via its own `credentialParamsJSON`; the `password` policy is seeded in
  `meta/db/accessAuthorizationMerge.yaml` (`credentialParams:` block). Config defaults live in the
  realm's `server.ts` (`config.default.db.password`), reused in every suite that includes the realm.
- **Google identity exchange (OIDC & OAuth)**: `access.identity.check` (via `login.token.exchange`)
  supports both flows **simultaneously**, selected per call with the `flow` parameter (`oidc`
  default, `oauth`) — `oidc` uses OIDC Discovery to resolve the token/JWKS/userinfo endpoints and
  enriches the profile from UserInfo; `oauth` uses `${baseUrl}/token` + `${baseUrl}/certs` directly.
  See `adapter/db/oidc.ts` and the mock in `sim/google/mockServer.ts`.
- **New policy/flow** (password rules, MFA steps): policies can now dictate credential params;
  flow/access tables exist as schema — wire handlers to consume them.
- **Sessions / refresh / audit**: DB-backed sessions (`access.session.*`), redeemable refresh tokens
  (`login.token.refresh`), the restore cookie (`login.token.restore`) and the access-check audit
  (`access.audit.record`) are all wired — see **Sessions, refresh tokens & audit** below.
- **Test endpoints**: `adapter/dbTest/accessTestPrivate` (protected) and `accessTestPublic`
  (`auth: false`) are reference endpoints proving the 401/403/200 gate — replace with real business
  actions.

## Sessions, refresh tokens & audit

Access tokens are stateless JWTs verified at the gateway **without a DB hit**. Sessions are
DB-backed and add revocation + inactivity + renewal + audit on top of that fast path.

### Session lifecycle

- **Created** on every `login.token.create` (password and client_credentials). The JWT `ses` claim
  carries the real `sessionId`; `tokenHash` = SHA-256 of the **current** refresh token (rotated on
  every renewal); `lastActivityAt` anchors the inactivity timer; `cookieHash` = SHA-256 of the
  restore-cookie handle.
- **Renewal** (`login.token.refresh`): validates the DB session (not revoked / not expired / not
  inactive) and **touches `lastActivityAt`**, re-resolves the CURRENT permission set, mints a fresh
  access token + a **rotated** refresh token, and rotates `tokenHash`. Reuse of an already-rotated
  refresh token revokes the session.
- **Close** (`access.session.close` / logout): `isRevoked=1`, `revokedAt=now`, cookie cleared.
  Already-issued access tokens keep working until they expire — renewal is refused, so the client is
  effectively logged out within one access-token lifetime.
- **Inactivity / deletion**: sessions idle longer than `login.expire.inactivity` (default 30 m) are
  refused renewal; `access.session.cleanup` purges stale/revoked/expired rows after
  `login.expire.deleteAfter` (default 24 h). Cleanup is dialect-neutral knex (no stored procedures).

### Standard method for critical operations

Normal operations rely on the JWT fast path. Operations that must NOT run on a closed/inactive
session (e.g. DB writes) should verify it at the start of the handler — `access.session.verify`
**throws** an `access.session.*` (401) error when the session is not live:

```typescript
const {userId} = await handler.accessSessionVerify({}, $meta); // sessionId = $meta.auth.sessionId; throws on invalid
```

`access.session.verify` checks exists → not revoked → not past `expiresAt` → not inactive, throwing
`access.session.notFound` / `access.session.revoked` / `access.session.expired` /
`access.session.inactive` — the failing reason is on `error.params.reason`. Pass `touch: true` to
reset the inactivity timer.

### Login eligibility (who may hold a session)

A user may establish or renew a session only while they are still **allowed to log in**. Two gates
are enforced at the session-lifecycle operations — `login.token.create` / `login.token.refresh` /
`login.token.restore`:

- **Per-user** — `user.isActive` must be `true`. Deactivating a user refuses new logins (already
  checked at `access.credential.check`) and now also refuses renewal/restore, so the disable takes
  effect within one access-token lifetime.
- **Per-role** — the user's effective permission set must include the well-known `accessLogin`
  action (unconditional), granted the usual way: `role → capability → action`. The shared
  blong-access **production seed** already grants `Admin` the `loginCapability` (→ `accessLogin`)
  capability, so a realm only needs to add it for any **additional** roles that may log in (e.g.
  `capability: loginCapability: accessLogin` in `meta/db/accessAuthorizationMerge.yaml`). Removing
  it from a role disables logins for that role.

Failed gates throw `login.userInactive` / `login.loginNotAllowed` (401) and are audited.
`access.session.verify` (the critical-operation gate) ALSO enforces login eligibility — after the
session-liveness checks it refuses a deactivated user (`access.session.userInactive`) or one whose
roles no longer grant `accessLogin` (`access.session.loginNotAllowed`), so a disabled user is out
immediately, not just at the next renewal.

### blong-login works without blong-access (configurable methods)

`blong-login` does not hard-depend on blong-access: every access method it calls is configurable via
`login.methods.*` (wire name) and defaults to the blong-access handler. A lightweight suite without
blong-access can override a method with its own handler, or set one to `false` to disable that
functionality — e.g. `sessionCreate`/`sessionVerify`/… = `false` for stateless tokens,
`auditRecord = false` to skip auditing, `permissionList = false` to issue tokens without RBAC
permissions. A flow that needs a method which is disabled fails with a clear
`login.configurationError`.

### Audit

With `gateway.audit: {handler: 'access.audit.record', exclude?: string[]}` every access-control
decision (allow/deny) is recorded **at the access check** — the choke point all controlled
operations pass — with actor, session, method, outcome, HTTP status and IP. Access-table DML
(`access.user.add`, …) adds a sanitised detail (entity + id keys only, never credentials/hashes).
Login success/failure is recorded by the login flow. Audit is best-effort (never blocks). Opt out
per route with `audit: false`, or by methodId pattern in `exclude` (e.g. integration-test probes).

### Restore cookie (skip login on reload)

Login sets an opaque restore cookie: `HttpOnly` + `Secure` + `SameSite=Lax`, **Path-scoped to
`/rpc/login/token/restore` only**, value = random handle (only its SHA-256 digest is stored),
rotated on use, TTL `login.expire.cookie`. On reload the UI calls `login.token.restore` to exchange
it for fresh tokens and skip the login screen. Logout clears the cookie + revokes the session.
Rationale and trade-offs: `docs/blong/docs/concepts/sessions.md`.

---

## Querying the graph

These patterns work for any resource-based entity (core, party, access):

- **Direct edges**: query `core.triple` by `subjectId` / `predicateName` / `objectId`.
- **Effective/reachability**: query `core.path` by `(originId, pathType)` — fast, precomputed. Used
  by access for effective roles/actions.
- **Type discrimination**: join `core_resource → core_type` on `typeAlias` to filter by entity kind
  (e.g. `access.user`).
- **Display names**: `core_resource.resourceName`, or `core.translation` for localized labels.
- **Arbitrary attributes**: `core.property` key/value rows per resource.

---

## Checklist — common tasks

| Task                                  | What to do                                                                                                                                                  |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New resource-based entity             | schema (`type.uuid()` + FK to `core.resource.resourceId`) → `db.ts` table in the 360 band (one FK) → `0-*TypeMerge.yaml` alias → instance seeds with `name` |
| New party type                        | same pattern; 360 band (one FK); add a browser model                                                                                                        |
| New party sub-entity                  | plain table, increment PK, FK `partyResourceId` → `core.resource.resourceId`                                                                                |
| Add a realm to the configuration page | a config model (`subject: <realm>`, `object: 'config'`, `pages: 'none'`) auto-discovered by `core.config`; no new table                                     |
| New action / capability / role / user | seed via `resourceType` YAML or `accessAuthorizationMerge`; refresh paths                                                                                   |
| Protect an endpoint                   | gateway `validation` wrapper + grant the action via a capability → role → user                                                                              |
| Turn on RBAC in a suite               | `gateway: {authorize: 'access.authorization.list'}` + include core/access realms as children                                                                |
| Store a hierarchy                     | `core.triple` edges with `belongsTo` / `isPartOf` (never FK columns)                                                                                        |
| Check "who can do X"                  | `core.path` on `access.effectiveAction`                                                                                                                     |

---

## Pitfalls

- **`remove` doesn't delete the `core_resource` row** (orphaned resource — known gap). Handle
  cleanup explicitly if it matters.
- **Take the band your foreign keys name.** `350`–`359` for no foreign key, `360`–`369` for one,
  `370`–`379` for more; a number repeats between tables that do not relate, and a table must be
  numbered above every target it points at. The number is local to your realm — the suite's
  `children` decide the order between realms, so list your realm after the realms its foreign keys
  name. A realm listed too early is logged as a warning.

---

## Where to look next

- `blong-schema` — full schema/seed/procedure reference (constraints, orders, YAML merge patterns).
- `blong-model` — browser CRUD pages from model specs (party models).
- `blong-handler` / `blong-orchestrator` / `blong-error` — writing the handlers that consume or
  extend these realms.
- `blong-rest` / `blong-validation` — exposing access-protected endpoints as RPC/REST.
- Reference implementations: `realm/blong-access` (RBAC + path materialization), `realm/blong-party`
  (resource-based entities + models), `demo/blong-marine` (model system usage).
