# Todo — test/blong-sim-api

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`test/blong-sim-api`; anything cross-cutting belongs in the repository-root memory.

## Open

## Done

### T-1558 — Expand the OpenAPI codec scenarios in sim-api

> _2026-12-21 · test/blong-sim-api · done · sha256:846cc24c68a3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

`test/blong-sim-api` already drives the OpenAPI codec end to end against an easy-to-simulate mock
server. Add scenarios for a namespace that is not allowed, Swagger v2 versus OpenAPI v3 URL
construction, header, query, path, formData and body parameters, default values, response-type
selection and an operation the codec does not own. Preserve the existing local mock server so no
network is required.

- verify: `cd test/blong-sim-api && blong-dev test`; check `codec/adapter/openapi/*` in the merged
  report.

Added test/blong-sim-api/openapi.test.ts covering Swagger v2 and OpenAPI v3 URL construction,
operation-scoped servers, header/query/path/formData/body params with defaults, response-type
selection, body default fill, namespace allowlist refusal and pass-through of unowned operations;
sim-api passes 17 tests.
