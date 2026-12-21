# Decisions — test/framework

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`test/framework`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-1473 — Reuse existing integration hosts before adding a package

> _2026-12-21 · test/framework · active · sha256:719d29649672_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

Each host already boots the runtime with the right intent and owns the coverage data. A new package
is justified only for the server-only runtime/engine/workspace/scheduler tests that have no natural
host and must not require external backends.

## Superseded
