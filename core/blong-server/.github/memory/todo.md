# Todo — core/blong-server

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`core/blong-server`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-223 — A microservice process crashes validating a model it cannot call

> _2026-10-05 · core/blong-server · open · sha256:379d14f241c9_

Reproduced without a cluster: run the blong-suite entry with the microservice intent and the dev
database overrides, and the process dies in Registry.start, while the same suite under dev starts.
subject.validation calls every model named by subjectSubjectModelList, and the kustomize realm
answers a model that this process never registers, so the call resolves to undefined and the old
symptom was Cannot read properties of undefined (reading object) raised from a map that named
nothing; the validation now names the model instead. In the cluster the same crash crash-loops the
suite Deployment and fails the migration Job, which is where this was found. Next: make the model
list describe what the process can actually call, or make the validation skip an unanswered model
and say which one it skipped. The dev intent loads the kustomize meta folder and microservice does
not, so the two differ in what exists at validation time.

### T-276 — Guard that subject.validation derives the CRUD validations

> _2026-10-08 · core/blong-server · open · sha256:07a2b391e53a_

Nothing asserts that `subject.validation` derives the CRUD validations for the public models, and
the failure is silent in both directions: reading the wrong place published no validations at all
and every test still passed, and the deployed suite served requests without validating them while
`scripts/k3d-e2e.sh` passed. A guard needs a suite that loads `srv` with a public model plus a way
to read the gateway routes: `Gateway.describe()` is public and a tap entry such as
`test/framework/index.test.ts`, which loads the registry directly, can reach the port through
`registry.ports`. `test/framework` does not load `blong-server`, so the guard belongs to a package
that does or to a new one.

On probing a deployed suite from outside, which is the cheap way to see the same thing: a missing
validation and a working one both answer through the same route, so only a request the _schema_
refuses distinguishes them. An empty params object is valid for a reference model (a role was
created with an auto-generated name), an unknown property is stripped rather than refused, and those
two probes prove nothing. A wrong _type_ does: `{"role":{"roleName":12345}}` answered
`Validation failed: must be string`, which no handler would have said.

## Done

### T-1167 — No intent set from a developer machine may name a deployment database

> _2026-12-13 · core/blong-server · done · sha256:77f8f0a73cf5_

The `ci` activation of the shared db adapter names the deployment's database
(`core/blong-server/adapter/db.ts`: `database: '${suite}'`), and because it merges last it wins over
the `dev` block's person-scoped name for any local run that sets `CI` — which is the documented way
to run a suite locally. Fix it so no intent set reachable from a developer's machine can resolve to
the name a deployment owns.

Options, in the order worth trying: give `ci` a name of its own that no deployment uses (a `-ci`
suffix, or the same `<suite>-<user>` derivation `dev` has, since a runner's database service is
ephemeral); and make `blong-dev test` refuse the combination — `CI` set with no runner marker in the
environment — rather than trust the caller. Whichever is chosen, pin it with a test that resolves
the merged config for the intent sets a package's test entry actually passes (`microservice`,
`integration`, `dev`, `dev`+`ci`) and asserts the database each one names, so the next entry that
adopts the `CI` convention is caught where it is written.

Related: friction F-973 records the contamination this caused (110 sessions and 96 tickets in the
live `blong-agent` database, cleaned from a `blong-dev db backup` snapshot). The user's own manual
list already carries the goal as "guard live databases against test intents"; this entry is the
concrete work.

Done with the same change: the release database is named in the release block, ci names the
runner's, and ci with release is refused as an exclusion group.

### T-1305 — Feed subject validation the collected table schemas

> _2026-12-18 · core/blong-server · done · sha256:44ece889ed1f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

In `core/blong-server/orchestrator/subject/validation.ts`, pass the validation context `schema` map
as the second argument to `@feasibleone/blong-mock`'s `validation(models, schema)`. Update the
`blong-mock` declaration/index type for the optional schemas argument and keep model enumeration,
`validations` filtering, warnings, and `subjectObjectSchema` unchanged; explicit gateway overrides
still win through registry precedence.

- verify:

  ```text
  blong-dev lint --files core/blong-server/orchestrator/subject/validation.ts && cd core/blong-mock && blong-dev test
  ```

Implemented and verified in group 1.

### T-1329 — Load model handlers into the database adapter for schema migration

> _2026-12-18 · core/blong-server · done · sha256:e3d20bb86e8b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

Add `/\.model$/` to the `upgrade` intent imports of `core/blong-server/adapter/db.ts` (and its
upgrade config block), so the migration process receives model handlers just as dev and release do.
Verify through the adapter config test or a config merge assertion that the upgrade intent's db
adapter imports models and that other intents keep their existing import sets.

- verify: `cd core/blong-server && blong-dev test "src/*.test.ts"`

blong-server adapter/db.ts now imports .model$ for the upgrade intent and carries handler source
paths for procedure generation.

### T-1512 — Pass clean table schemas and type the schema introspection response

> _2026-12-21 · core/blong-server · done · sha256:d332c935e9c4_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

In `core/blong-server/orchestrator/subject/validation.ts`, stop merging the model's UI overlay into
the table schema used as validation input: clone the table schema separately for the `validation()`
call so `required: true` or widget metadata never becomes a column rule, while preserving model
metadata needed for detail resolution. Type the `subject.object.schema` result as a record of
subject -> object -> open TypeBox schema object (or the agreed introspection shape) instead of
`type.Unknown()`. Add a test that a model UI overlay field does not alter table validation.

- verify: `node --run ci-test` in `core/blong-server`

subject.validation now clones clean table schemas without UI overlay keywords and types
subject.object.schema as an open record envelope; blong-server validation test and ci-test pass.

## Retired

- T-1140 — renumbered to T-1167 (2026-12-15)
