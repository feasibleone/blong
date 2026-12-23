# Broken realm — case table

One case per failure mode, and which half sees it.

| Case | File | Loader | Kukum audit |
| ---- | ---- | ------ | ----------- |
| Handler at a layer root | `orchestrator/foo.ts` | yes — placement warning | yes |
| `model()` in `adapter/db` | `adapter/db/spec.ts` | yes — placement warning | yes |
| Plain module in a handler group | `adapter/db/plain.ts` | yes — plain-module warning | yes |
| `schema()` returning an array | `meta/type/broken.ts` | yes — shape warning (runtime-only) | no |
| `handlerGroup.ts` at the realm root | `handlerGroup.ts` | yes — root warning | yes |
| Inactive layer module that throws on import | `sim/boom.ts` + `sim/layer.server.ts` | skipped before import; the module never runs | no |
| `wip` public model without a table | `meta/model/wipModel.ts` | yes — `wip` (survives under `dev`, fails otherwise) | no |
