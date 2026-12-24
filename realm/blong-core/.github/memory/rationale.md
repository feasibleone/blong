# Rationale — realm/blong-core

The problem a plan starts from and the design intent behind it, kept after the plan is released.
Entries here concern `realm/blong-core`; anything cross-cutting belongs in the repository-root
memory.

## Planned

### R-033 — Memory counters — shared identifier allocation through the core realm

> _2026-12-13 · realm/blong-core · planned · sha256:85a1503acd2d_

**The problem.** `nextId` is `highestId(root, kind) + 1`
(`tools/blong-dev/src/memory/memoryEdit.ts`), and `highestId` scans every memory file of that kind
in one checkout, retired ledger lines included. The result is unique per kind per checkout, not per
repository: two workspaces allocate the same number from their own trees, and the collision appears
at a rebase as `memory check`'s "id is held by 2 files" (`F-945`). `memory renumber` is the repair,
but its target is also a local number that nothing else reserves, and its validation looks at
entries (`findEntry`) but not at retired ledger lines in other files; `memory check` only compares
an entry with the ledger of the same file (`T-845`). `D-539` recorded the per-file limit as
deliberate; the parallel-workspace case has now made it the problem.

**What we are building.** One public core route, `core.counter.next`, that atomically reserves a
range of values for a named counter and returns `{first, last}`. It is served by the core realm's
`gateway/core` validation and `adapter/db` handler, backed by the existing `core.counter` table; the
memory tool names its counters `core.memory.<kind>`. The allocator is an injected core library
function, separate from `nextCounter` (a table-column allocator with a retry contract of its own).
`tools/blong-dev` gains a counter client modelled on `plan/planTicket.ts`: it resolves
`core.counter.next` from `.blong_callrc`, calls `executeCall`, and has an injectable seam for tests.
`memory add`, `plan tasks --apply`, `plan init`, `memory import --apply`, `memory migrate --apply`
and `memory renumber` all allocate through that client; the caller's local high-water mark is passed
as an `atLeast` floor so a tree ahead of the shared mark cannot re-mint its own ids. A workspace
that cannot resolve the route refuses to write. The `Agent CLI` and `Admin` roles hold the
capability.

Planned in [#510](https://github.com/feasibleone/blong/issues/510).

## Implemented
