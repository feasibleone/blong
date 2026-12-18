# Multi-crud

Edit one main record together with rows of related tables through the model pages. The model
declares the related tables through `details`, the aggregate response carries them as sibling keys,
and writes send a per-table `{added, edited, deleted}` envelope. Phase 1 defines and tests the
contract; phases 2 and 3 implement persistence and generated validation.

The worked example is `sport.athlete` with `sport.participation` rows in
`realm/blong-sport/meta/model/sportAthleteModel.ts`.

---

## Declaring a related table

A detail extends the existing `details` declaration. A same-subject model is named by its object; a
model in another realm uses the qualified `realm.table` reference.

```typescript
details: [
    {object: 'participation', foreignKey: 'athleteId'},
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
expand the related model's own details recursively in phase 1. Legacy inline detail declarations (no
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

## Aggregate responses

Reads and save responses return the full aggregate keyed by the main object and the related table
names:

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

The main model's standard `get`/`add`/`edit` actions carry the aggregate and envelope. No separate
multi-crud action names are introduced.

---

## Phase 1 boundary

Phase 1 keeps persistence unchanged:

- `sport.athlete.get` returns current participation rows under `participation`.
- `sport.athlete.add`/`edit` accept the related change envelope but persist only the athlete/person
  record and ignore secondary writes; they return the aggregate shape so the page loads and saves
  honest server state.
- Gateway validation for the athlete methods is manual in
  `realm/blong-sport/gateway/sport/sportAthleteGet.ts`, `sportAthleteAdd.ts` and
  `sportAthleteEdit.ts`, and rejects malformed envelopes.
- Integration-only handlers under `realm/blong-sport/server/test/test/` implement the full
  in-memory contract (generated keys, derived values, `added`/`edited`/`deleted`) for tap coverage
  of the `test.multi.crud` group.

The Playwright spec `realm/blong-sport/test/multiCrud.play.ts` and the athlete tab captures confirm
the detail page rendering, the related row editor, the card-placement override and the post-create
edit state.

## Handoff to phases 2 and 3

Phase 2 replaces the manual gateway validation with validation generated from the resolved model and
table schemas, and specializes the handlers behind the same `get`/`add`/`edit` names to persist the
main table and each related table from the envelope. Phase 2 verifies the single-FK relation against
the table schema constraints (`meta/type/schema.ts`); the declaration's `keyField` and `foreignKey`
names remain its single declaration.

Phase 3 maps the change envelope directly to an operation sequence in a generated MySQL stored
procedure:

- chained knex operations wrapped in one stored procedure;
- `JSON_TABLE` parameter processing for added rows, edited rows and deleted keys;
- two resultsets per involved table — metadata in the odd resultset naming the next resultset or
  details, data in the even one — which the adapter assembles into the aggregate response shape
  above;
- a predefined error resultset name for validation/persistence failures.

The aggregate key names, row identity rules and envelope semantics above are the contract those
phases consume rather than re-derive. See `@@D-1318`, `@@D-1319`, `@@D-1320`, `@@D-1321`,
`@@D-1322`, `@@D-1323`, `@@D-1324`, `@@D-1325`, `@@D-1326`, `@@D-1327`.
