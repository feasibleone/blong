# Todo — core/config-hot-reload

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`core/config-hot-reload`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-1593 — Add configReloadMarkerGet reading the handler config reload marker

> _2026-12-26 · core/config-hot-reload · open · sha256:81bfb90075bf_

Planned in [the plan](https://github.com/feasibleone/blong/issues/623).

In `core/config-hot-reload/configReload/orchestrator/config/configGet.ts` add
`configReloadMarkerGet` beside `configGet` and `configThemeGet`; it returns
`{marker: config.reload?.marker}` (or the marker value) read from the handler's own `config` slice,
which is the folder default merged with `configReload.namespace.config`. Name it as F-1032 does so a
search from the friction finds the handler. Add a `testConfigGet` case asserting the handler is
callable and reads the configured value.

- verify: `cd core/config-hot-reload && blong-dev test` (existing tests still pass; the new case
  asserts the default before the watched-rc test)

### T-1594 — Test a watched rc edit reaches a child realm handler config

> _2026-12-26 · core/config-hot-reload · open · sha256:1e3ce085eba5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/623).

In `core/config-hot-reload/testRc.ts` add a suite-rc helper writing `blong_config_hot_reload_devrc`
(configName `blong_config_hot_reload_dev`, suffix `dev`) with `watch.enabled: true` and
`configReload.namespace.config.reload.marker: one`, and a cleanup helper. Call the helper before
`load(...)` in both `index.ts` and `index.test.ts` so the file is in `watch.configs` at boot, and
remove it after `platform.stop()` in `finally`. In `configReload/test/test/testConfigReload.ts` add
a step that calls `configReloadMarkerGet` (assert `one`), rewrites the same rc file with `two`,
polls the handler until it returns `two` (bounded wait, e.g. 5 s), and restores or removes the file.
The test must fail on the current code reading `one`; keep it separate from the existing
`.blong_config_hot_reload_runtime_devrc` probe so the live watcher is not raced by another test
step.

- verify: run `cd core/config-hot-reload && blong-dev test` once before the blong-gogo fix to
  confirm the assertion fails on `one`, then after Group 1 to confirm it passes; the whole file
  exits 0

## Done

### T-1565 — Extend the config hot-reload integration suite

> _2026-12-21 · core/config-hot-reload · done · sha256:b46269e63e5c_

Extended `core/config-hot-reload` with ConfigRuntime reload/diff/subscriber/restart tests, Watch
config reload path with signal spies, per-port configChanged failure isolation, detached watcher
signal and Watch startup/stop watcher lifecycle; package remains in the coverage package list.
