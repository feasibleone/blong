# Todo — test/framework

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`test/framework`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-1442 — Pass the framework boot suite against the upgraded gogo

> _2026-12-20 · test/framework · open · sha256:0c6c1890c756_

Planned in [the plan](https://github.com/feasibleone/blong/issues/574).

Run `cd test/framework && blong-dev test --jobs=1`. This boots the framework through the workspace
`@feasibleone/blong-gogo` link and is the downstream check that the loader, gateway and adapters
start with the upgraded dependency tree.

- verify: `cd test/framework && blong-dev test --jobs=1` exits 0.

### T-1524 — Type framework demo handlers and gateway validations

> _2026-12-21 · test/framework · open · sha256:5776e2eac349_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Replace `unknown` in `test/framework/demo/orchestrator/subject/subjectHello.ts` and regenerate
`test/framework/demo/orchestrator/subject/~.schema.ts`; type the params/results of
`test/framework/ctp/gateway/payshield/echo.ts` and `test/framework/parking/gateway/parking/test.ts`
(`payshield` echo data as its codec/message shape, parking test params as its actual input object)
and add/update the framework/test route assertions.

- verify: `node --run ci-test` in `test/framework`
