# Todo — demo/handler-test-poc

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`demo/handler-test-poc`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-135 — The demo alt-and-note test is blocked by the missing test entry

> _2026-09-23 · demo/handler-test-poc · open · sha256:16cd74c53214_

The plan wanted a demo test asserting the alt block and the note end to end for a graduated handler.
It is blocked by the package having no `tap` dependency and no test script (F-243), so the
equivalent evidence lives in `core/semantic-log` (the flow tests assert the region span; the diagram
unit tests assert the block) and in `core/blong-gogo`'s `SemanticLog.test.ts` (a framework record
carries the branch and the points). Revisit only if this package gets a working test entry.

## Done

### T-1525 — Type the handler-test-poc order gateway validations

> _2026-12-21 · demo/handler-test-poc · done · sha256:008e27d822d2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Replace the three `type.Unknown()` results in `demo/handler-test-poc/order/gateway/order/*.ts` with
the order result shapes used by the handlers and tests (`orderId`, status/confirm and flow result
fields). Keep the gateway schemas in sync with the `order` orchestrator and verify the existing
handler tests.

- verify: `node --run ci-test` in `demo/handler-test-poc`

Replaced the three handler-test-poc order result Unknown schemas with the actual create/confirm/flow
result shapes; handler-test-poc ci-test 24 tests pass and lint/typecheck pass.
