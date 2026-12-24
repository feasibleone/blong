# Rationale — core/blong-fn

The problem a plan starts from and the design intent behind it, kept after the plan is released.
Entries here concern `core/blong-fn`; anything cross-cutting belongs in the repository-root memory.

## Planned

### R-014 — Real types in gateway validations and generated handler schemas

> _2026-12-21 · core/blong-fn · planned · sha256:bcdf02ae9b0a_

**The problem.** The schema pipeline has three large sources of `Unknown`:

**What we are building.** Table schemas become the single source for the generated CRUD validation:
shared helpers in `@feasibleone/blong-fn/model` build row, list, key, request and envelope schemas
from `IObjectSchema`, and both `core/blong-fn/model/validation.ts` and manual gateway files use
them. Real types replace `type.Unknown()` in the realm gateway validations (including new
TypeBox/interface-derived shapes and shared CRUD params), while genuinely opaque payloads keep an
explicit open schema with a recorded reason. In `core/blong-gogo`, `Watch._generate()` resolves the
type declarations referenced by a handler `type Handler`, emits clean ambient declarations, and is
covered by tests; handler `Handler` types, kukum scaffolds and the EIP demo stop using `unknown` as
a placeholder. A repository guard prevents new untyped validation from landing silently.

Planned in [#587](https://github.com/feasibleone/blong/issues/587).

## Implemented
