# Todo — realm/blong-login

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`realm/blong-login`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-074 — `cli` intent plus `blong-login` crashes the suite on load

> _2026-09-12 · realm/blong-login · open · sha256:7bf7a2d0c870_

`realm/blong-login/orchestrator/login/token.ts:27` destructures `gateway` from the layer api and
calls `gateway.config()` during handler creation to get the public signing keys. The `cli` intent
sets `gateway: false`, so the infra item is never built and the load dies with
`TypeError: Cannot read properties of undefined (reading 'config')`. Reproduced with
`node core/blong-gogo/bin/blong.ts cli` in `demo/handler-test-poc`, which is a two-platform suite
that includes login.

The consequence: the claim that `cli` is framework-level, so any realm or suite is drivable from a
terminal, holds only for suites without `blong-login` — blong-access, blong-suite, blong-marine and
handler-test-poc all fail. It does not block Stage 4, because the planned `core/blong-kukum/cli.ts`
is a kukum-realm-only server suite and `blong cli` there exits 0. Two candidate fixes, neither done:
make the `gateway.config()` read lazy in `blong-login`, moving it inside `jwks()`, which is the
better design since the keys are only needed per call; or keep a config-only gateway under `cli`, an
infra item that answers `config()` but never listens. The first is preferable — the second re-opens
the question of which components `cli` switches off.

### T-167 — The login session cleanup params have no test seam

> _2026-09-28 · realm/blong-login · open · sha256:9a62d3e8a63c_

The deleteAfter wiring passes login.expire.deleteAfter into the four access.session.cleanup calls
through a new sessionCleanupParams helper in orchestrator/login/sessionLib.ts, but nothing asserts
the value arrives. The helper is not in the package exports, so a unit test cannot import it, and
observing the effect end to end would need deleteAfter 0 in the test config, which flips the session
flow's revoked-versus-notFound assertions into each other. The wiring was checked by running the
access integration file: the login token create and authorization flow groups pass with deleteAfter
3600 flowing through the handler proxy. A seam worth adding later is a recording wrapper around
access.session.cleanup wired through login.methods.sessionCleanup, which would assert the params
without changing the shipped path.

## Done

### T-1481 — Use injected secret and blong apiDocs helpers in login, kustomize, and doc realm

> _2026-12-20 · realm/blong-login · done · sha256:b23f083fbe9d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

Move `realm/blong-login/orchestrator/login/refresh.ts` to the injected `cipherPair`/`ICipher`
helpers (from `lib`), change `core/blong-realm/orchestrator/doc/blongDocFind.ts` and
`realm/blong-kustomize/generator.ts`/`plan.ts` to `@feasibleone/blong/apiDocs`, and remove
`blong-lib` runtime imports from those packages. Keep `realm/blong-kustomize/bin/provision.ts`
working through the same blong subpath if it still needs secret helpers; `bin/` remains outside
deployed source.

- verify: `cd realm/blong-login && blong-dev test && blong-dev lint`;
  `cd core/blong-realm && blong-dev test && blong-dev lint`;
  `cd realm/blong-kustomize && blong-dev test && blong-dev lint`

Login refresh uses injected lib.cipherPair/ICipher; blong-realm and kustomize use
@feasibleone/blong/apiDocs; kustomize bin uses blong/node secret helpers; removed blong-lib runtime
deps; lint/tests pass.
