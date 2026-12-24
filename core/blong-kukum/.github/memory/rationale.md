# Rationale — core/blong-kukum

The problem a plan starts from and the design intent behind it, kept after the plan is released.
Entries here concern `core/blong-kukum`; anything cross-cutting belongs in the repository-root
memory.

## Planned

### R-004 — Capability coverage — every public gateway method is grantable from its realm's seeds

> _2026-12-14 · core/blong-kukum · planned · sha256:e64b65f2598a_

**The problem.** In the gateway, `gateway.authorize` compares the called methodId against the
actions expanded from role → capability → action. A method that no capability names is refused for
every authenticated caller (`gateway.notAllowed`), and a browser page whose permission key is not
granted disappears from the menu (the class `@@F-844` recorded). Nothing enforces the link between
the public surface and the seeds: hand-written gateway validations, newly generated model operations
and library-realm grants are maintained by hand. In the current tree four `blong-agent` gateway
methods are in no capability, no public model's `report` action is granted anywhere,
`party`/`chat`/`ticket` omit `dropdown.list`, and five browse-only access models publish 18 write
methods that must not be granted.

**What we are building.** A pure capability-coverage scanner in `core/blong-kukum`
(`capabilityCoverage.ts`) that reads a realm root or a repository root through `PrimitiveHost` and
returns findings for every RBAC-guarded public method not named by a capability in the owning
realm's seeds or the shared RBAC seed. The existing `gateway` primitive's `audit` hook exposes it
through `kukum gateway check` (and through the planned `kukum audit check`, `T-1003`), and a
repository-wide tap test in `core/blong-kukum` makes it the CI gate. It generalizes the narrow
chat-local `realm/blong-chat/orchestrator/authorizationSeed.test.ts` added for
`chat.account.identity` (`@@D-1252`). The plan then grants the missing actions, converts the
browse-only access models to explicit read validations, and teaches `kukum seed add` to include
`report` and `dropdown.list` so new scaffolds stay compliant.

Planned in [#515](https://github.com/feasibleone/blong/issues/515).

## Implemented
