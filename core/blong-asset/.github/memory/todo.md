# Todo — core/blong-asset

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`core/blong-asset`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-1618 — Verify Fastify validation and OpenAPI paths on fast-uri 3.1.9/4.2.4

> _2026-12-26 · core/blong-asset · open · sha256:b6e7eab32c31_

Planned in [the plan](https://github.com/feasibleone/blong/issues/625).

`core/blong-asset` and `core/blong-gogo` run Fastify 5.12.10: `@fastify/ajv-compiler` 4.0.5 and
`ajv` 8.18/8.20 load fast-uri 3.1.9, while `fast-json-stringify` 7.0.1 loads fast-uri 4.2.4;
`fast-json-stringify` 6.3.0 and `json-schema-resolver` 3.0.0 stay on 3.1.9. Run both package suites
and ensure a Fastify route with schema validation and response serialization still compiles and
serves, and that OpenAPI `$ref` resolution through `@apidevtools/swagger-parser`/`ajv` is unchanged.
Do not relax validation error assertions.

- verify: `cd core/blong-asset && blong-dev lint && blong-dev test`
- verify: `cd core/blong-gogo && blong-dev test`

## Done

### T-1199 — Make blong-asset path trimming linear

> _2026-12-17 · core/blong-asset · done · sha256:55ca5656fa0e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix `js/polynomial-redos` at `core/blong-asset/src/paths.ts` line 79 by replacing `/^\/+|\/+$/g`
with a linear leading/trailing slash strip. Extend `src/paths.test.ts` with long slash runs and
relative `..` paths.

- verify: `cd core/blong-asset && blong-dev test`

Replaced asset path slash trim regex with linear loop; blong-asset tests pass.
