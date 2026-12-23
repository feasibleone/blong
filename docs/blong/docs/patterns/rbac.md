# RBAC

Seeding, granting and verifying role-based access control. The `blong-access` README documents the
tables, the handlers and the configuration defaults; this page shows how to use them. The
[RBAC concept](../concepts/rbac.md) describes the model.

## 1. Turn the gate on

```ts
config: {
    default: {
        gateway: {authorize: 'access.authorization.list'}, // ← turns RBAC on
    },
},
```

Without that hook the routes are served with no RBAC check. The README's usage block shows the full
suite wiring (server, login, core and access realms as children).

## 2. Model the authority data

| Concept    | Resource type       | Links to     | Meaning                                         |
| ---------- | ------------------- | ------------ | ----------------------------------------------- |
| action     | `access.action`     | —            | one guarded method (a semantic triple)          |
| capability | `access.capability` | actions      | a group of actions — "what someone does"        |
| role       | `access.role`       | capabilities | a job; carries the unique `roleBit`             |
| user       | `access.user`       | roles, units | the caller                                      |
| unit       | `party.unit`        | roles        | an org unit that can hold roles for its members |

The edges are `hasAction`, `hasCapability`, `hasRole`, `belongsTo` (and `hasScope` for the implicit
ACL grant). After changing them the materialized paths must be refreshed:
`access.authorization.merge` does it for you, hand-written SQL calls `CALL access_pathRefresh()`.

Granting is an occasional out-of-band write, while deciding happens on every request — which is why
the two halves are shaped so differently:

```mermaid
flowchart LR
    subgraph Write["granting — done once, out of band"]
        W1["seed YAML in the owning realm"]
        W2["access.authorization.merge,<br/>or the model's own add and edit pages"]
        W3["graph edges — hasRole, hasCapability,<br/>hasAction, belongsTo, hasScope"]
        W4["access_pathRefresh()<br/>rebuilds core.path"]
    end
    W1 --> W2 --> W3 --> W4
    W4 --> P1["access.effectiveRole"]
    W4 --> P2["access.effectiveAction"]
    W4 --> P3["access.effectiveScope"]
    P1 --> T["the login puts the role bits in the token"]
    T --> L["access.authorization.list —<br/>bits to allowed methodIds, TTL cached"]
    P2 --> L
    L --> G{"in the gateway authorize hook,<br/>is the requested method in the list?"}
    G -- "no" --> NO["refused before the handler runs"]
    G -- "yes" --> YES["the handler runs, and may still ask<br/>access.session.verify or access.acl.assert"]
    P3 --> YES
```

## 3. Seed roles, capabilities and users

Roles are declared by **name only** — the bit is allocated (see below):

```yaml
# meta/db/1-accessRoleMerge.yaml
resourceType: access.role
role:
    - description: Admin role with full access
      name: Admin
```

Capabilities, actions and the users that hold them go in one authorization merge:

```yaml
# meta/db/accessAuthorizationMerge.yaml
capability:
    loginCapability: accessLogin
    userManagement: accessUserFind,accessUserAdd,accessUserEdit
role:
    Admin: loginCapability,userManagement
user:
    testAdmin: {password: testPassword, roles: Admin}
```

Realm-specific grants belong in the owning realm's own merge file (same handler, same format); both
files are additive and idempotent.

### Realm-scoped roles

A deployment loads several realms, so the shared `Admin` role is the wrong grant for "may use the
sport pages": it carries every other realm's capabilities as well. Each realm therefore also
declares four roles of its own, named after the realm with a space:

```yaml
# realm/blong-sport/meta/db/accessAuthorizationMerge.yaml
role:
    Admin: sportManage # the deployment-wide role this realm still merges into
    Sport Admin: sportManage,loginCapability
    Sport Manager: sportMaintain,loginCapability
    Sport Customer: sportView,loginCapability
    Sport Guest: sportView,loginCapability
```

The capability names are the realm's own; `loginCapability` is not a realm grant but the login gate,
and a role without it exists and can do nothing. `blong-kopi` scaffolds the four lines, and kukum's
`seed` primitive creates them in a seed that predates them, so a realm gains the roles when it
scaffolds its next entity.

## 4. Role bits

| Situation                                | Behaviour                                                                       | Error               |
| ---------------------------------------- | ------------------------------------------------------------------------------- | ------------------- |
| No bit given                             | allocated as `max(high-water mark, MAX(roleBit)) + 1`; a bit is never re-issued | —                   |
| Bit given and free                       | used                                                                            | —                   |
| Bit given and owned by another role      | refused                                                                         | `role.bitTaken`     |
| Bit that is not a number in 0–1023       | refused                                                                         | `role.bitInvalid`   |
| Edit that changes an existing role's bit | refused; the column is never written                                            | `role.bitImmutable` |

All five rows are one decision, taken in one place:

```mermaid
flowchart TD
    A["a role is created or edited"] --> B{"was a bit submitted?"}
    B -- "no" --> C["allocate max(mark, MAX(roleBit)) + 1 —<br/>never re-issued after a delete"]
    B -- "yes" --> D{"is it a number in 0-1023?"}
    D -- "no" --> E["role.bitInvalid"]
    D -- "yes" --> F{"does another role own it?"}
    F -- "yes" --> G["role.bitTaken"]
    F -- "no" --> H{"would an edit change<br/>the bit the role already has?"}
    H -- "yes" --> I["role.bitImmutable —<br/>the column is never written"]
    H -- "no" --> J["use it"]
    C --> K["access.role.ensure wrote the row, so the role<br/>either has a real bit or the call failed"]
    J --> K
```

Every creation path — the model's add, registration, the authorization merge, the seed merge and the
gateway's bundles — goes through `access.role.ensure`, so a role either exists with a real bit or
the call fails with one of the errors above. The UI leaves the bit blank; the save response carries
the allocated value.

## 5. Login eligibility

A user may establish (and renew) a session only while the `accessLogin` action is in their effective
actions:

```yaml
capability:
    loginCapability: accessLogin
role:
    Admin: loginCapability
```

Removing that capability from a role refuses its logins at the session gate with
`login.loginNotAllowed` (401); a deactivated user gets `login.userInactive`. See the
[sessions concept](../concepts/sessions.md).

## 6. Capability coverage

Every RBAC-guarded gateway route must be grantable from the realm that owns it. The public surface
is derived from validations, not from the handler list: explicit `gateway/**/*.ts` validations, the
operations generated for a `public: true` model (`find`, `get`, `report`, `edit`, `add`, `remove`,
`scan` and `${subject}.dropdown.list`), and the validations generated from a `type Handler`
declaration. Each method resolves to one required action — `authorizeAs ?? method` — and a
capability in the owning realm's production seed (`meta/db`) must name it. Matching uses the same
`methodId` as the authorize hook, so dots and case are ignored (`sport.athlete.find` and
`sportAthleteFind` are the same action).

Two details keep the rule honest:

- **Test-only routes** — a method whose implementation sits under `dbTest`, `test`, `sim` or a
  `.dev` folder may also be covered by the owning realm's `meta/dbTest` seed. A production method
  granted only in `meta/dbTest` is a finding.
- **Library realms** — `realm/blong-core` and `core/blong-realm` ship no `adapter/db` and cannot
  process a seed of their own, so their grants live in the shared
  `realm/blong-access/meta/db/accessAuthorizationMerge.yaml`. No other realm may use that seed.

Routes with `auth: false`, `auth: 'login'` or `skipAuthorize: true` are not RBAC-guarded; neither
are the authorize hook `access.authorization.list`, the framework-owned `subject.object.schema`,
OpenAPI `api()` routes or `.dev` gateway groups. A realm with no database, access dependency or seed
(`blong-kustomize`) is listed once as an exemption; gaining `meta/db` or an access dependency makes
that exemption stale and is itself a finding.

A browse-only access model sets `public: false` and publishes explicit read validations for the
routes its pages call, instead of publishing generated CRUD writes that no capability should grant.
The rule is checked statically by kukum:

```bash
kukum gateway check --target=.                 # repository root or one realm
kukum gateway check --target=realm/blong-agent
kukum gateway check --target=. --output=json   # structured findings
```

The command prints one line per finding (realm, method, defining file and definition kind) plus a
summary count, and exits `1` when any finding exists. The same scanner runs in `core/blong-kukum`'s
`ci-test` through `capabilityCoverage.repo.test.ts`.

## 7. Verify inside a handler

```ts
export default handler(({handler: {accessSessionVerify}}) => ({
    async invoiceInvoiceApprove(params: {invoiceId: string}, $meta: IMeta) {
        // Re-checks the live graph, not just the token, and requires the record
        // when the entity is guarded by the record-level ACL.
        const {userId} = await accessSessionVerify(
            {
                action: 'invoice.invoice.approve',
                record: {entity: 'invoice.invoice', recordId: params.invoiceId},
            },
            $meta,
        );
        // … proceed
    },
}));
```

`access.session.verify` throws the `access.session.*` (401) family and `acl.notPermitted` (403, with
a `reason`), so a caller can branch without parsing messages.

## 8. Test it

- **Permission map** — after login, assert the expected action is present:
  `result.permissions.includes('accessTestPrivate')`.
- **Refusals** — call with `$meta.expect: ['<error>']` and assert the thrown error's `type`, so the
  test documents the expected failure instead of crashing.
- **Group wiring** — a test group runs only when the platform that owns it lists it in
  `integration.watch.test`.

## 9. Troubleshooting

| Symptom                                   | Likely cause                                                                         |
| ----------------------------------------- | ------------------------------------------------------------------------------------ |
| 403 with a valid token, empty action list | the materialized paths are stale — run `CALL access_pathRefresh()`                   |
| A role exists but has no row              | not possible any more: a taken bit is refused; older databases may hold such a ghost |
| A token still authorizes old permissions  | the authorization cache TTL; the token's bits resolve against the current mapping    |
| A capability has no effect                | its action resource name differs — matching ignores dots, nothing else               |
