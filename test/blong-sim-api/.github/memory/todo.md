# Todo — test/blong-sim-api

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`test/blong-sim-api`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-1558 — Expand the OpenAPI codec scenarios in sim-api

> _2026-12-21 · test/blong-sim-api · open · sha256:43faac020a24_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

`test/blong-sim-api` already drives the OpenAPI codec end to end against an easy-to-simulate mock
server. Add scenarios for a namespace that is not allowed, Swagger v2 versus OpenAPI v3 URL
construction, header, query, path, formData and body parameters, default values, response-type
selection and an operation the codec does not own. Preserve the existing local mock server so no
network is required.

- verify: `cd test/blong-sim-api && blong-dev test`; check `codec/adapter/openapi/*` in the merged
  report.
