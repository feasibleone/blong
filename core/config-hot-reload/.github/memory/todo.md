# Todo — core/config-hot-reload

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`core/config-hot-reload`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-1565 — Extend the config hot-reload integration suite

> _2026-12-21 · core/config-hot-reload · open · sha256:d27d19cad47a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

Make `core/config-hot-reload` a merged contributor and extend its suite for a successful reload, a
failing port not blocking the rest, config change events, watch startup and stop, and reload across
a restart. Target `ConfigRuntime.ts`, the reload path in `load.ts`, `Watch.ts` and
`ResolutionDiscovery.ts`.

- verify: `cd core/config-hot-reload && blong-dev test`; confirm the package appears in the merged
  coverage report.
