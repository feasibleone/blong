# Todo — test/framework

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`test/framework`; anything cross-cutting belongs in the repository-root memory.

## Open

## Done

### T-1555 — Add a full-stack Gateway lifecycle integration group

> _2026-12-21 · test/framework · done · sha256:7b42773352e5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

Add a browser-to-server test group (or extend the existing demo group) that boots the real gateway
and covers: anonymous/public/login methods, valid and invalid bearer tokens, expired or missing
credentials, expected errors versus unexpected errors, schema validation 400s, method resolution and
route configuration, CORS, raw/limited bodies, static files, Swagger/SystemDebug endpoints and
REST/ApiGateway dispatch. Assert status codes and JSON-RPC bodies at the HTTP boundary, then add the
group name to `integration.watch.test` in `test/framework/browser.ts`. Aim at the unused branches in
`Gateway.ts`, `RpcServer.ts`, `ApiGateway.ts` and `jwt.ts`.

- verify: `cd test/framework && blong-dev test`; compare `Gateway.ts` and `RpcServer.ts` in the
  merged report before and after.

Gateway lifecycle group covers MLE well-known keys, bearer 401s, MLE login, authenticated call,
validation 400, expected/unexpected domain errors, 404 route, docs, system debug, CORS and static
serving over the real gateway.

### T-1556 — Extend MLE and JSON-RPC end-to-end coverage

> _2026-12-21 · test/framework · done · sha256:036cca8f9814_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

Extend `test.codec.mle` (and add a plain `codec.jsonrpc` group) through a real gateway: key
handshake, encrypted request and response, failed login, token refresh and forced 401, browser
reload key reuse, multiple calls sharing a session, and error decryption. Include the
`errorReceive`/`receive` branches in `codec/adapter/mle/ready.ts`, `codec/adapter/jsonrpc/` and
`mle.ts`. Keep the test traffic on the real browser codec stack rather than calling the codec
functions directly where the full path is available.

- verify: `cd test/framework && blong-dev test`; assert new lines in `mle/ready.ts` and
  `jsonrpc/{send,receive}.ts` are non-zero in the merged report.

JSON-RPC codec group covers MLE handshake/login, shared session calls, decrypted
validation/login/refresh errors, forced 401 and JSON-RPC send/receive branches.

### T-1557 — Cover the streaming protocol through a real HTTP connection

> _2026-12-21 · test/framework · done · sha256:e4ec5d9a5242_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

Add a full-stack streaming group for a method that yields values: plain and sealed streams, SSE/text
and binary accept types, the refusal when a caller does not ask for a stream, a non-iterable
producer error, abort/cancel and a coalesced batch. Cover `gatewayStream.ts` and the stream branches
in `Gateway.ts` without relying on a test double for the socket path.

- verify: `cd test/framework && blong-dev test`; check `gatewayStream.ts` and `Gateway.ts`
  line/branch coverage.

Streaming group covers plain text, plain binary, sealed binary, keepalive frames, non-iterable
producer error, coalesced text/binary batches and reader abort over real HTTP; notes the non-stream
caller path answers normally because envelopeOf guards the stream route.

### T-1442 — Pass the framework boot suite against the upgraded gogo

> _2026-12-20 · test/framework · done · sha256:740848e6fcb7_

Planned in [the plan](https://github.com/feasibleone/blong/issues/574).

Run `cd test/framework && blong-dev test --jobs=1`. This boots the framework through the workspace
`@feasibleone/blong-gogo` link and is the downstream check that the loader, gateway and adapters
start with the upgraded dependency tree.

- verify: `cd test/framework && blong-dev test --jobs=1` exits 0.

test/framework blong-dev test --jobs=1 exited 0: 46 tests and 3 test files passed.

### T-1524 — Type framework demo handlers and gateway validations

> _2026-12-21 · test/framework · done · sha256:d14075cc3293_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Replace `unknown` in `test/framework/demo/orchestrator/subject/subjectHello.ts` and regenerate
`test/framework/demo/orchestrator/subject/~.schema.ts`; type the params/results of
`test/framework/ctp/gateway/payshield/echo.ts` and `test/framework/parking/gateway/parking/test.ts`
(`payshield` echo data as its codec/message shape, parking test params as its actual input object)
and add/update the framework/test route assertions.

- verify: `node --run ci-test` in `test/framework`

Typed subjectHello, payshield echo, parking test and the demo stream validations, regenerated
subject/~.schema.ts and kept stream frame fields optional for the non-stream serializer;
test/framework ci-test 3 suites pass and lint passes.
