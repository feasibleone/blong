# Rationale — core/blong-lib

The problem a plan starts from and the design intent behind it, kept after the plan is released.
Entries here concern `core/blong-lib`; anything cross-cutting belongs in the repository-root memory.

## Planned

### R-005 — Primitive conformance — folder placement, definition shape and a discovery summary

> _2026-12-11 · core/blong-lib · planned · sha256:5cd1fe17086d_

**The problem.** Three separate gaps, one habit each:

**What we are building.** A table in `core/blong-lib` that says where each primitive may live and
what shape it must return, read by both the loader (`core/blong-gogo`) and kukum
(`core/blong-kukum`); a loader ledger of every realm, folder and port with the reason it was loaded
or skipped; one `discovery.summary` log record per process; one warning record per problem, so a
single run shows all of them before the process fails once; `Registry.describe()` and a debug
endpoint carrying the same report; and `kukum audit check` as the command a developer, a plan or CI
runs to fail on a violation. An inactive layer folder is skipped before it is imported (`T-366`),
not imported and then ignored. No per-layer log lines are added — the summary and one warning per
problem are the only new records.

Planned in [#485](https://github.com/feasibleone/blong/issues/485).

## Implemented
