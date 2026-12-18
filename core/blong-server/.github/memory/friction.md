# Frictions — core/blong-server

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `core/blong-server`; anything cross-cutting belongs in the repository-root
memory.

## Open

### F-623 — upgrade dies at subject.validation with rpc-core

> _2026-10-28 · core/blong-server · open · sha256:808934d91fc5_

blong index.ts upgrade in both realm/blong-feedback and the reference realm/blong-sport ends with
RequestError getaddrinfo EAI_AGAIN rpc-core after the schema has been synced and the seeds applied.
The dispatch that leaves the process is core.translation.model, made by subject.validation while it
enumerates public models: the process holds no local binding for the core browser model on the
server platform, so the handler proxy resolves the namespace as a remote service. The schema work is
complete before the failure, so a database is usable, but the process exits non-zero. The same
serving problem blocks Playwright in this environment: the dev server answers 5173 but
/rpc/login/.well-known/mle is 404 and the login form never renders, and the reference spec
test/portal.play.ts fails identically, so a red UI run here is not evidence about the change under
test. Not chased yet: it needs a decision on whether the server should load a library realm
meta/model or whether validation should skip a model the process cannot answer before calling it.

### F-992 — structuredClone drops TypeBox's non-enumerable kind and Decode skips defaults

> _2026-12-18 · core/blong-server · open · sha256:44c232cc5831_

`structuredClone` keeps enumerable schema keys but drops TypeBox's non-enumerable `~kind` marker.
The cloned object still passes `Value.Check`, but `Value.Decode` no longer applies JSON-Schema
`default` values — so a nested `type.uuid()`/`type.ulid()` key stopped receiving its marker and
inserts failed with `Field '<key>' doesn't have a default value`. A deep clone that copies every own
property descriptor (including non-enumerable ones) preserves the marker; `Value.Clone` is the
TypeBox-native alternative when the package depends on `typebox/value`.

## Resolved

### F-415 — A released db adapter imported nothing, so no schema existed

> _2026-10-07 · core/blong-server · resolved · sha256:e6a8a7d278da_

The release block of the db adapter escaped its import patterns one level too deep (a literal
backslash before every dot), so /\\.db$/ matched no group name and a deployed process attached no
schema contributor, no model and no fixture: the adapter connected, synced nothing, and the first
seed insert died on a missing core_type. Every table list in the cluster was empty and login
answered Knex Error, which is what sent the tenant hunt through resolvers and volumes. The
microservice and dev blocks beside it hold the same patterns spelled correctly, so the two differ by
one backslash and nothing verified the released spelling.

The release imports now read exactly like microservice and dev; the migration step of a release-only
deployment created the schema (24 tables) that login then used.

### F-435 — A handler call made while the process is loading goes over the socket

> _2026-10-08 · core/blong-server · resolved · sha256:b2ab22f6bea8_

core/blong-server/orchestrator/subject/validation.ts called `handler['subjectModelList']({}, {})`
inside the validation factory, and the module is not attached to the `srv.subject` port: the port's
`createHandlers` is called with `kind=handler` and `kind=model`, never `kind=validation`, and the
map a sibling handler of the same folder could see through the config was not visible to it (F-437).
So the proxy the module holds is not the port's, `handles` answers false for its own namespace, and
the call is dispatched over the socket — while the process is still loading. In the dev cluster it
appeared as `method: subject.model.list` with `connect ECONNREFUSED 10.43.178.61:8091` (the stale
`subject` Service), and after that Service was deleted, as
`getaddrinfo ENOTFOUND subject.blong-suite.svc.cluster.local`: the error text followed the cluster,
the defect did not. Pods of the same artifact that log `srv.subject dispatch event adapter.ready`
before the validation never make the call at all, which is why most of them served while a few
crash-looped. Lesson: a call through the handler proxy from a module that no port owns is a network
call, and its failure arrives as a connection error rather than as a name that is simply not there.

orchestrator/subject/validation.ts now reads the collected models from subjectModels.ts
(subjectModelFind) instead of calling the sibling through the proxy, which is the route this entry
named. Verified on the dev cluster: the four tenant deployments reached Available, the migration Job
completed, and the whole k3d cycle ran green — the boot no longer dials a namespace no process
answers.

### F-437 — The local read that looks equivalent to the call publishes no validations

> _2026-10-08 · core/blong-server · resolved · sha256:8cee6f73bf1e_

The tempting fix for F-435 is to read the collected models instead of calling `subjectModelList`.
The first attempt read `config.context.subjectModels`, which is the port's own slot, and saw zero
models while the port had already collected thirteen. The order was never in question: measured on
`realm/blong-gateway` with a temporary log on both sides, the port collected models 1 to 13 at lines
48 to 73 of the run and the validation factory read the map at line 110. The view was the problem —
the validation module is not attached to the `srv.subject` port, so the `config` it is handed is a
slice of its own module and never carries what the port wrote. Lesson: the config a definition reads
is owned by the module that carries it, and two files in one folder can be owned by different
things; a shared module is what makes a writer and a reader agree, which is what `subjectModels.ts`
now is.

Resolved by D-459: the collected models live in core/blong-server/subjectModels.ts, a module at the
package root rather than a slot on the port's config, so the port's writes are what the validation
reads. The lesson stands and is what the friction was kept for; the 13-against-zero disagreement it
describes is gone.

### F-767 — ci-lint errors in `../blong/` were a missing types: `[node]`, not the change

> _2026-11-19 · core/blong-server · resolved · sha256:9886a3c136d1_

Adding a new file to `core/blong-server` made `ci-lint` report 24 errors, none of them in the file:
`Cannot find name 'Buffer'` in eleven places in `../blong/knex.ts` and thirteen in
`../blong/types.ts`. The package's `tsconfig.json` had no `"types": ["node"]`, and because this repo
exports sources rather than declarations a consumer's type-check compiles the dependency's files and
inherits the gap — so the package had been linted without node's globals all along and nothing
failed until a file in it reached them. `core/blong-mock` and `core/blong-asset` both carry
`"types": ["node"]` at line 17; that is the convention, and adding the one line made the package
clean. The lesson is the order: when `ci-lint` reports errors in files you did not touch, compare
the package's `tsconfig.json` against a sibling that compiles the same imports before suspecting the
change.

### F-973 — A CI-shaped local run writes into the live tenant database

> _2026-12-13 · core/blong-server · resolved · sha256:25228bb1034c_

A local run of a realm's own suite went into the live tenant database. The shared db adapter
declares the database per activation, and the `dev` block derives one that belongs to the person
running it (`<suite>-<user>`, here `blong-agent-kalin`), which is why a plain run is safe. The `ci`
block names the suite itself instead — correct on a runner, where the database service is ephemeral
and the name belongs to nobody. The two blocks are merged in the order the intents are given, and
the agent realm's test entry lists `dev` before a `ci` that is appended when `CI` is set, so a
CI-shaped _local_ run resolves to `blong-agent`: the name of the tenant a deployment owns, on the
cluster MySQL this machine reaches. Schema sync, seeds and the suite's fixtures then write there,
and the damage is not obvious — a session list looks plausible, and only the worker ids (`host-a`,
`feed-…`, `local`) and the titles (`Agent ticket 1`) say they are fixtures.

The trap is that `CI=1` is the documented local invocation, for the Playwright preflight rather than
for the database, so the safe path is the one nobody takes. Evidence measured on 2026-12-13: the
live database held 110 sessions and 96 tickets created minutes apart at the times two `CI=1` suite
runs ran, while `blong-agent-kalin` held the runs that had no `CI`. Cleaned up from a
`blong-dev db backup` snapshot, keeping the sessions a real channel names and the three mirrored
plan tickets.

The lesson: an activation that names a database is a statement about _where_ the process runs, and a
name that a deployment also uses must not be reachable from a developer's machine. `blong-dev test`
should refuse the shape rather than trust the caller to omit `CI`.

Fixed: db.ts adds a -default suffix to the default database and names the deployment database in
release; dev and ci share one derived name for both (`runDatabase`) and ci also sets createDatabase;
core/blong-server declares the exclusion group `[['ci', 'release']]` and the loader's check now sees
the ci it appends itself, so a release started on a CI runner is refused before any block merges;
the mysql manifest pre-creates only blong-integration.

## Retired

- F-970 — renumbered to F-973 (2026-12-16)
