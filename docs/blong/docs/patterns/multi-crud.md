# Multi-crud

Edit one main record together with rows of related tables through the model pages. The model
declares the related tables through `details`, the data integrity aggregate response carries them as
sibling keys, and writes send a per-table `{added, edited, deleted}` envelope. For the idea and its
trade-offs see the [concept](../concepts/multi-crud.md) and the
[rationale](../rationale/multi-crud.md).

An opted-in model (`storedProcedure: true`) persists `get`/`add`/`edit` through one generated MySQL
stored procedure; a model without the opt-in keeps the generic path, and a handler that needs to
compose the half with another realm calls the same procedure directly (the athlete profile does).

The worked example is `sport.athlete` with `sport.participation`, `sport.campaign` and
`sport.qualification` rows in `realm/blong-sport/meta/model/sportAthleteModel.ts`; the declaration
lives in `realm/blong-sport/meta/model/sportAthleteDetails.ts` and is shared by the model and the db
handlers. `campaign` is a card in the Olympic tab and `qualification` gets a generated detail tab;
the retired read-only `campaigns` projection/card leaves `conferrals` and `attachments` as the
remaining read-only projections.

---

## Declaring a related table

A detail extends the existing `details` declaration. A same-subject model is named by its object; a
model in another realm uses the qualified `realm.table` reference.

```typescript
details: [
    {object: 'participation', foreignKey: 'athleteId'},
    {object: 'campaign', foreignKey: 'athleteId', presentation: 'card', tab: 'olympic'},
    {object: 'qualification', foreignKey: 'athleteId'},
    // A future separate document realm:
    // {object: 'document.attachment'},
],
```

`object` is the related model reference. Defaults fill the rest:

- `keyField` — the related model's key field, or `<object>Id`.
- `foreignKey` — `<hostObject>Id` (`athleteId` for the athlete model).
- `presentation` — `'page'` (default) or `'card'`.
- `tab` — the existing tab id that receives the generated card when `presentation: 'card'`.

Optional `schema`, `cards` and `layouts` overrides replace the matching pieces of the related model
without dropping unrelated defaults. Host inline schema/columns and host cards win over the related
model's pieces. The FK column to the host is removed from the embedded table columns and the
embedded schema, so the back end owns it.

A related model is reused when it is loaded in the portal model list. Resolution warns through
`modelWarnings` when the referenced model is not loaded, refuses a self-reference, and does not
expand the related model's own details recursively yet. Legacy inline detail declarations (no
related reference hints and host inline fields) keep their existing table behaviour.

### Default page and card placement

Each detail generates its own page/tab in the generated New/Open pages by default. The athlete model
uses this for the Results tab: the tab's widgets reference the generated `details-participation`
card and the participation fields come from `sport.participation`.

Setting `presentation: 'card'` places the same related editor as a dedicated card in an existing
tab:

```typescript
details: [{object: 'participation', foreignKey: 'athleteId', presentation: 'card', tab: 'results'}],
```

The `details-<object>` card is added to that tab's widgets without generating a duplicate tab. Both
placements reuse the related model's schema and cards. When the related model declares cards and
layouts, the row add/edit form reuses them (with the row wrapped as `{[object]: row}`); a related
model with no cards falls back to the editable table row editor.

---

## Data integrity aggregate responses

Reads and save responses return the full data integrity aggregate keyed by the main object and the
related table names:

```json
{
    "athlete": {"athleteId": "…", "firstName": "Nadia", "athleteStatus": "active"},
    "participation": [
        {
            "participationId": "01J…",
            "athleteId": "…",
            "editionId": "…",
            "sportId": "…",
            "participationFormat": "individual",
            "participationStatus": "confirmed"
        }
    ]
}
```

Related tables ride as sibling keys beside the main object, never nested under it. Generated primary
keys and server-derived values (for example `personName`) come back in this response.

## Change-envelope writes

A save request keeps the main object complete and carries only the related tables that changed:

```json
{
    "athlete": {"athleteId": "…", "firstName": "Nadia", "athleteStatus": "active"},
    "participation": {
        "added": [
            {
                "editionId": "…",
                "sportId": "…",
                "participationFormat": "individual",
                "participationStatus": "planned"
            }
        ],
        "edited": [{"participationId": "01J…", "participationStatus": "withdrawn"}],
        "deleted": ["01J…"]
    }
}
```

An omitted related key means the table is unchanged. Row identity follows one rule:

- Missing, null or empty-string primary key — the row is in `added`.
- Present key matching a baseline row — the row is in `edited` when any non-synthetic field differs;
  the complete row is sent.
- A baseline key absent from the current rows — listed in `deleted` as primary-key values.
- The table widget's synthetic `__key` never leaves the browser.

`core/blong-browser/src/model/multi.ts` holds the pure diff and response helpers. On submit the
Editor diffs the form value against its baseline, calls `add` in `new` mode or `edit` in `edit`
mode, replaces the form value and baseline with the response, and switches from create to edit. The
response's generated keys become the new baseline, so the next save sends only deltas against the
server state; a row the server returned without a key remains in `added`.

The main model's standard `get`/`add`/`edit` actions carry the data integrity aggregate and
envelope. No separate multi-crud action names are introduced.

---

## Generated gateway validation

`core/blong-fn/model/validation.ts` builds multi-crud validation for every model whose related
detail verifies against the table schemas; `core/blong-server/orchestrator/subject/validation.ts`
passes the collected table-schema map to it. Verification checks that the related table schema
exists, `keyField` is a property, and `foreignKey` appears in `constraints.foreign` pointing at
`${host.subject}.${host.object}.${host.keyField}`.

For a verified related detail:

- `add` params carry the main table object without the main key (the server or party generates it);
  `edit` params keep the main key required; `get` params require the main key.
- Each related table is an optional `{added, edited, deleted}` envelope with
  `additionalProperties: false`. Added rows omit key/foreign-key requirements, edited rows require
  their key and omit the foreign-key requirement, and `deleted` is an array of key values.
- `get`/`add`/`edit` result schemas describe the main object and related arrays with the table
  schema's row types, while keeping `additionalProperties: true` so derived values (`personName`),
  labels and read-only projections survive gateway serialization.

A detail whose table schema or foreign-key constraint does not match the declaration falls back to
the existing detail validation. Legacy inline details (`accessUser.credential`,
`accessRole.capability`, `ticketTicket.assignee`) keep their optional sibling arrays unchanged, and
`find`/`report`/`remove`/`scan`/`dropdown.list` are unchanged.

One classification marks a related detail once: `withDefaults` records `modelReference` for the
browser model resolution and the server validation generator, so both agree on which details carry
the change envelope.

## Persistence

The server owns keys, the foreign key and row scope:

- An `added` row ignores any client-supplied key or foreign key, filters columns to the table
  schema, generates the key from the column's `ulid`/`uuid` default marker (encoded for
  `binary(16)`), and sets the foreign key to the host key.
- An `edited` row requires its key, updates only the matching row whose foreign key is the host,
  rejects a key not owned by the host, and never moves the foreign key.
- A `deleted` key removes only the matching row whose foreign key is the host; a key owned by
  another host leaves its row untouched.

### Handler-managed path

Without a generated procedure, the handler that owns the data integrity aggregate performs these
writes. The athlete profile (`realm/blong-sport/adapter/db/profile.ts`) is the worked example:
`sport.athlete`'s PK is shared with `party_person`, so the helper splits the flat payload, calls the
party handler and then writes the sport half and its details. With `storedProcedure: true` it calls
`_sport_athleteMultiCrud` for the athlete table and all three detail envelopes; the party person
call stays outside the procedure and outside its transaction. A profile without a procedure falls
back to one knex transaction that writes the profile row and applies the related envelopes with the
same key, foreign-key and scope rules. The derived `personName`, generated keys and the read-only
`conferrals`/`attachments` projections keep their shape.

## Generated stored-procedure persistence

A model opts in with `storedProcedure: true` on its `IModelSpec`. The generator lives in
`core/blong-gogo/src/adapter/schema/knex/multiCrud.ts` and resolves the main table and every
declared detail from the collected `meta/type/schema.ts` definitions; a missing table, key property
or single-FK relation (`foreignKey` pointing at `<subject>.<object>.<keyField>`) throws a clear
migration error.

### Generated procedure and artifact

One private procedure per opted-in model is named `_<subject>_<object>MultiCrud` (for the athlete,
`_sport_athleteMultiCrud`) and takes `IN pOperation VARCHAR(16)` (`get`|`add`|`edit`) and
`IN pPayload JSON`. Schema sync generates it after tables and constraints, writes the deterministic
`.sql` file beside the model (`meta/model/_sport_athleteMultiCrud.sql`, no timestamps or machine
paths), rewrites it only when the content differs, and syncs it through the existing procedure sync
(`information_schema.ROUTINES` comparison skips unchanged bodies). Writing is best effort when the
deployed source tree is read-only; procedure sync still uses the generated SQL. The `upgrade` intent
loads model handlers so migration can generate the procedures; release/microservice runs verify the
procedure exists and fall back to the inline path with a warning when it is missing. Generated
procedure text is rendered by a literal-safe formatter (`sqlFormat.ts`) that uppercases keywords and
indents clauses, block bodies and comma lists while leaving literals, backtick identifiers, comments
and token separators byte-identical; the output differs only in whitespace and keyword case, so the
`normalizeSQL` comparison in procedure sync stays stable.

### Payload and SQL

The normalized data integrity aggregate/envelope payload is processed through `JSON_TABLE` sources
generated from each table schema: the main row from `$.<object>`, added/edited/deleted rows from
`$.<detail>.added[*]`, `$.<detail>.edited[*]` and `$.<detail>.deleted[*]`. Binary `binary(16)`
columns use `FROM_BASE64`, date strings are normalized to the column day, presence flags keep
omitted edit columns unchanged, and static schema defaults apply on insert. When a table declares
audit columns the adapter strips caller-supplied values and passes `$audit.actorId`; the procedure
stamps `<object>CreatedAt`/`CreatedBy` and `<object>UpdatedAt`/`UpdatedBy` from `CURRENT_TIMESTAMP`
and the actor on insert, and the updated pair on update — see [Audit columns](./audit.md). The
adapter generates main and added-row keys from the column `ulid`/`uuid` markers, ignores a
client-supplied key or FK on added rows, and stamps the host FK; edits require their key and update
only rows matching both key and host FK (refusing an edited key owned by another host, while a
wrong-host deleted key silently deletes nothing, preserving the scope rules above). Every operation
runs inside the procedure's transaction with `DECLARE EXIT HANDLER FOR SQLEXCEPTION` rolling back
and emitting the reserved error pair.

`core/blong-gogo/src/adapter/schema/knex/procedure.ts` provides the knex chain builder: it records
query builders like a `knex.transaction` callback, compiles them with `toSQL()`, inlines bindings as
safe MySQL literals and emits `CREATE PROCEDURE` with a `START TRANSACTION`/`COMMIT` wrapper and the
error handler. The same builder powers ad-hoc custom sequences through
`runAdHocProcedure`/wrapped-knex `adhocProcedure`: a safe random name is created, called, its
resultsets read, and the procedure dropped in `finally` on success and failure. MySQL procedure DDL
implicitly commits, so ad-hoc sequences cannot nest inside a caller transaction and generated
procedures are called on the top-level query builder. Procedure text compiles through the
compile-only pretty MySQL `QueryCompiler` subclass (`prettyCompiler.ts`); that client never connects
and is used solely for procedure rendering — the runtime adapter connection keeps the stock `mysql2`
compiler.

### Resultset pair protocol

Every CALL returns, per involved table in main-then-details declaration order, an odd metadata
resultset naming the data resultset (`resultSetName`) and carrying `details` (`{table, operation}`),
followed by an even data resultset with the table's rows. On failure the procedure rolls back and
returns only the reserved pair: metadata names `__error` and the data row carries
`{errorName, errorMessage, errorDetails}` with `sqlState` and `mysqlErrno`. The adapter reads all
resultsets, discards partial pairs on an error, maps the error row to a typed `knex.procedure` error
and otherwise assembles `{main, detail…}` with binary values converted back to base64.

### Core helper procedures

Core-schema bookkeeping is delegated to private helper procedures in
`realm/blong-core/meta/db/schema/` (`_core_typeEnsure`, `_core_resourceEnsure`,
`_core_resourceRename`, `_core_tripleSync`), wired through core's `procedurePaths` and synced before
generated model procedures. A resource-backed main table calls `_core_resourceEnsure` before its
insert and `_core_resourceRename` on an edit that changes its display name; a model declaring
`edges` calls `_core_tripleSync` to reconcile `core_triple` and bump the
`access_pathRefresh.generation` counter in the caller's transaction. Detail tables carry no core
bookkeeping.

### Athlete usage and what stays unchanged

`sportAthleteModel` sets `storedProcedure: true`, `sportAthleteDetails` declares participation,
campaign (card in the `olympic` tab) and qualification, and
`realm/blong-sport/adapter/db/profile.ts` uses `_sport_athleteMultiCrud` for the athlete table and
all three detail envelopes on `get`/`add`/`edit`; the party person call stays outside the procedure
and outside its transaction. The flat person+profile response, derived `personName`, generated keys
and the `conferrals`/`attachments` read-only projections keep their shape. Kukum's model template
enables `storedProcedure: true` while the `blong-kopi` realm scaffold leaves it off.

`remove`, `find`, `report`, `scan`, `dropdown.list`, merge/bulk operations and cross-realm party
composition stay on the existing generic path; non-MySQL clients and legacy inline details are
unchanged.

## Testing

- The generated gateway validation is covered by `core/blong-mock` validation tests.
- `realm/blong-sport/server/test/test/testMultiCrud.ts` covers the athlete tap path against the real
  handlers and database; `realm/blong-sport/test/multiCrud.play.ts` proves the round trip through
  the portal: saved participation changes survive a fresh `sport.athlete.get`/reload, and
  create-to-edit uses the server-returned keys.
- The real-MySQL generated-procedure round trip lives in
  `test/blong-int-adapter/mysql/test/test/testMysqlMultiCrud.ts`; unit and golden SQL tests live in
  `core/blong-gogo/src/adapter/schema/knex/` (`procedure.test.ts`, `multiCrud.test.ts`,
  `multiCrudExec.test.ts`).
- Kukum and `blong-kopi` template tests pin the model opt-in on and the scaffold default off.

The data integrity aggregate key names, row identity rules and envelope semantics above are the
contract the browser, validation generator and procedure consume rather than re-derive. See
`@@D-1318`, `@@D-1319`, `@@D-1320`, `@@D-1321`, `@@D-1322`, `@@D-1323`, `@@D-1324`, `@@D-1325`,
`@@D-1333`, `@@D-1334`, `@@D-1335`, `@@D-1336`, `@@D-1337`, `@@D-1338`, `@@D-1339`, `@@D-1340`,
`@@D-1341`, `@@D-1345`, `@@D-1346`, `@@D-1347`, `@@D-1348`, `@@D-1349`, `@@D-1350`, `@@D-1351`,
`@@D-1352`, `@@D-1353`, `@@D-1354`, `@@D-1355`, `@@D-1363`.
