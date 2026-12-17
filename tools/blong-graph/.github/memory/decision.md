# Decisions — tools/blong-graph

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`tools/blong-graph`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-103 — blong-graph adoption of the introspection API is blocked on its dispatch

> _2026-09-12 · tools/blong-graph · active · sha256:bd87545ff63f_

`tools/blong-graph/server.ts` wires `children: ['./adapter', './gateway']` when no `gateway/`
exists, and a `graphDispatch` config with no orchestrator file to consume it, so its handler never
sees a registry. Adopting `Registry.describe()` therefore means building the missing dispatch
orchestrator first — a package-sized job rather than a one-line swap, so it stayed out of the kukum
change set.

## Superseded
