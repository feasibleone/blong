# Todo — demo/blong-eip

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`demo/blong-eip`; anything cross-cutting belongs in the repository-root memory.

## Open

## Done

### T-1523 — Give EIP handlers concrete message types and regenerate schemas

> _2026-12-21 · demo/blong-eip · done · sha256:5c0e68b90c97_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Replace `unknown` in the sixteen `type Handler` declarations under
`demo/blong-eip/eip/orchestrator/eip/` with a concrete EIP message/result type matching the pattern
payloads and tests (introduce a shared message type exported from the demo if it stays readable),
type `demo/blong-eip/eip/test/mock/~.schema.ts` mock signatures from their bodies, and regenerate
`demo/blong-eip/eip/orchestrator/eip/~.schema.ts` so it contains no `Type.Unknown()`/`unknown` from
handler types. Update any EIP tests whose payloads need the concrete shape; keep genuinely generic
dispatch points typed as a JSON/open record rather than `unknown`.

- verify: `node --run ci-test` in `demo/blong-eip` and inspect the regenerated `~.schema.ts`

Added concrete EipScalar/EipRecord/EipValue/EipMessage/EipResult types, typed all 16 EIP handlers
and mock schema, and regenerated ~.schema.ts with no Unknown; EIP ci-test 23 tests pass and
typecheck/lint pass.
