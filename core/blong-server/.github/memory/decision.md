# Decisions — core/blong-server

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`core/blong-server`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-032 — A meta/dbTest YAML filename names the handler that merges it

> _2026-08-23 · core/blong-server · active · sha256:71fde35b71f5_

The last `-`-separated segment of the YAML filename maps to the handler method:
`commander-accessAuthorizationMerge.yaml` is merged by `access.authorization.merge`. Any realm's
`meta/dbTest/*.yaml` is auto-bound as `<realm>.dbTest.asset` — `meta` is a well-known
auto-discovered layer and nested `db`/`dbTest` folders are scanned as handler groups — and the
shared `srv.db` adapter's `processSeedAssets` merges the YAML by dispatching
`ctx.handle(params, {method})`.

### D-459 — The collected models live in a shared module, not on the port config

> _2026-10-08 · core/blong-server · active · sha256:4d2d164d5b86_

The models `subject.ts` collects live in `core/blong-server/subjectModels.ts`, a module at the
package root, and not on the port config as before. The config a definition is handed is a
per-module slice: `subject.validation` is not attached to the `srv.subject` port, so its config
never carried the `context.subjectModels` slot the port filled, and it read zero models while the
port had collected thirteen (F-437). A module is one instance per process for every importer, so the
port writes are the validation reads and `subjectModelList` answers from the same place - the three
files can no longer disagree. The slot is gone from the port rather than kept beside the store,
because two places holding the same map is how the disagreement started.

### D-1336 — `subject.validation` feeds the collected table schemas into the validation generator

> _2026-12-18 · core/blong-server · active · sha256:182f1fe5e85d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

`subject.validation` already has the model list and the validation context's `schema` map (the
collected `meta/type/schema.ts` object schemas); it passes that map as the second argument to
`core/blong-mock`'s `validation(models, schemas?)` instead of copying table schemas into model specs
or adding a per-realm validation layer. Model enumeration, opt-out filtering, `subjectObjectSchema`
and explicit-override precedence stay unchanged.

### D-1351 — Schema migration generates and syncs model procedures, with models loaded in `upgrade`

> _2026-12-18 · core/blong-server · active · sha256:3c71f59b0e5d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

`blong-server/adapter/db.ts` adds `/\.model$/` to the `upgrade` imports so the migration job has
model handlers. In the knex adapter `ready()`, after tables and constraints sync, opted-in models
are turned into procedure definitions and passed to the existing `schemaProcedureSyncImpl` (body
comparison keeps repeated runs cheap); the generated `.sql` beside the model is written when its
source path is known and writable in dev/upgrade. In release/microservice starts without schema
sync, the adapter builds the same model-to-procedure map and verifies the procedure exists, warning
and falling back to the existing path if absent. The loader records source paths for loaded
handler/model modules so the generator can find the model file's directory.

## Superseded
