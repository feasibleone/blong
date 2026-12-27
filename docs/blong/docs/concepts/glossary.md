# Glossary

Short definitions of the vocabulary this repository uses with a meaning of its own. Each entry names
one term, defines it in a sentence, and links to the page that explains it — the glossary is a map,
not the territory. The entries are kept in order and checked with `blong-dev glossary`.

<!-- BEGIN GLOSSARY -->

**adapter** — A component that exposes an external system as a high-level handler API and hides the
protocol it speaks. See [adapter](./adapter.md) and the [adapter pattern](../patterns/adapter.md).

**AGER** — Blong's internal name for CRUD: the four single-record standard predicates `add`, `get`,
`edit` and `remove`. See [naming](./naming.md).

**API definition** — The TypeBox schema or OpenAPI spec a handler derives its contract from, and the
source of truth for validation and docs. See [API](./api.md) and [OpenAPI](./openapi.md).

**asset server** — The process that serves a suite's browser bundle under /s/, with the security and
cache headers a page needs; not a realm, and not the blob store, which serves the files people put
in it. See [kustomize](../patterns/kustomize.md) and [blob](./blob.md).

**Bislama** — The Vanuatu creole the framework borrows its vocabulary from, and the name for the
internal API every component speaks. See [API](./api.md).

**blob** — Content the framework stores for a realm under a generated key, held as bytes plus the
record that says what it is; see [blob](./blob.md).

**blob reference** — The string a record holds for a stored blob — `blob://<namespace>/<key>` —
which survives a form and a JSON call; see [blob](./blob.md).

**blob store** — The realm that keeps blobs and serves them at a route a browser element can read;
see the [blob pattern](../patterns/blob.md).

**callout** — The box a feedback comment is typed in, drawn beside its element and joined to it by
an arrow, and stored as a fraction of the picture rather than in pixels. See the
[feedback pattern](../patterns/feedback.md).

**catch-up** — Whether a schedule job runs once for missed occurrences when it was due several cron
steps ago, instead of skipping straight to the next future occurrence; see the
[schedule pattern](../patterns/schedule.md).

**chain** — The ordered list of steps a test handler returns, executed in whatever order their data
allows. See [chain](./chain.md).

**checkpoint** — A progress point a handler reports to explain the shape a run took, drawn as a note
on the lukaot diagram. See [checkpoint](./checkpoint.md).

**claim** — The act of taking a lease on one ticket, so two workers do not run the same work; the
holder renews it and the release gives it back. See the [ticket pattern](../patterns/ticket.md).

**codec** — A handler group an adapter lists in its imports to serialize the messages of a protocol
and match its responses. See [codec](../patterns/codec.md).

**data integrity aggregate** — The whole record a multi-crud operation reads and saves as one unit:
the main object and the rows of its related tables as sibling keys. See
[multi-crud](./multi-crud.md) and [data integrity logic](./definitions.md).

**deployment granularity** — How many processes a suite becomes when it is deployed, chosen by a
kustomize profile rather than by the code. See [kustomize](./kustomize.md), the
[pattern](../patterns/kustomize.md) and the [rationale](../rationale/kustomize.md).

**expected errors** — Errors a test declares up front, matched by `$meta.expect` instead of failing
the run. See [expected errors](./expected-errors.md).

**feedback** — A person's annotation of the running UI — the element they pointed at, what they said
about it, and the picture of the region they kept. See [feedback](./feedback.md) and the
[pattern](../patterns/feedback.md).

**FUMIGRADE** — Blong's internal name for the nine standard predicates — `find`, `update`, `merge`,
`insert`, `get`, `remove`, `add`, `delete` and `edit` — and the verb for aligning an external
vocabulary to them: to fumigrade an API. See [naming](./naming.md).

**gateway** — The public JSON-RPC and REST surface of a suite, which validates and documents the API
and carries little business logic. See [gateway](./gateway.md).

**gogo** — A Bislama marker for an action that keeps going, and the runtime that loads, wires and
keeps a suite running. See [wiring pipeline](../rationale/wiring-pipeline.md).

**handler** — A single function in a single file, named as a `subjectObjectPredicate` triple. See
[naming](./naming.md) and the [handler pattern](../patterns/handler.md).

**handler group** — The folder of handlers that forms one `realmname.foldername` namespace inside a
layer. See [layer](./layer.md) and the [realm pattern](../patterns/realm.md).

**handler-test continuum** — The model in which handlers and tests share one step execution and
differ only by whether assertions run. See the [rationale](../rationale/unified-handler-test.md) and
[chain](./chain.md).

**injected library function** — A helper a handler group shares through the handler proxy, keyed by
a name that is not a triple. See the [handler pattern](../patterns/handler.md).

**intent** — A positional CLI word that selects the configuration blocks, layers and lifetime of a
run. See [intents](./intents.md) and the [rationale](../rationale/intents.md).

**job lease** — The `scheduleRunningUntil` window a claim holds a schedule occurrence for, renewed
while the run is alive so a crashed run frees the slot after one lease; see the
[schedule pattern](../patterns/schedule.md).

**kukum** — The API that scaffolds and introspects realms, suites, layers, handlers and models. See
[kukum](./kukum.md) and the [kukum pattern](../patterns/kukum.md).

**kustomize** — The realm that turns the registry of a loaded suite into a kustomize tree and a
`BlongDeployment`. See [kustomize](./kustomize.md).

**layer** — A named group of handlers inside a realm, such as `adapter`, `orchestrator` or
`gateway`. See [layer](./layer.md) and the [layer pattern](../patterns/layer.md).

**lease** — The window a claim holds a ticket for, renewed while the run is alive; a lease that runs
out hands the ticket back to the pool. See the [ticket pattern](../patterns/ticket.md).

**library realm** — A realm every calling process carries its own copy of, such as `blong-core` and
`blong-access`. See the [rationale](../rationale/library-realms.md) and [realm](./realm.md).

**lukaot** — One declared vocabulary for what a process reports — a line, an error, a captured
payload or a decision — named for the Bislama look out. See [lukaot](./lukaot.md).

**memory file** — A markdown note an agent keeps for frictions, todos and decisions, written through
`blong-dev memory`. See [memory files](./memory.md).

**mirror** — One external system a ticket is copied to, with the scope it lives in; the ticket keeps
the external id beside its own. See the [ticket pattern](../patterns/ticket.md).

**model system** — The browser mechanism that generates Browse, New, Open and Report pages from an
`IModelSpec`. See the [model system](./blong-model.md) and
[schema based UI](../patterns/blong-model.md).

**multi-crud** — Editing one main record together with the rows of its related tables as one
operation: one data integrity aggregate read, one change payload and one database transaction. See
[multi-crud](./multi-crud.md).

**orchestrator** — The component that coordinates adapters and defines an API namespace, and the
place business logic lives. See [orchestrator](./orchestrator.md) and the
[pattern](../patterns/orchestrator.md).

**probe** — An HTTP check Kubernetes runs against a pod to decide whether to restart it (liveness)
or route traffic to it (readiness); see the [probes pattern](../patterns/probes.md).

**prose cross reference** — A source comment or doc sentence that carries a title and a reference to
the entry holding the reasoning, so the prose stays short and the details are maintained once. See
[memory](./memory.md) and the [memory pattern](../patterns/memory.md).

**RBAC** — Role-based access control — roles, capabilities and actions — evaluated over the resource
graph. See [RBAC](./rbac.md) and the [RBAC pattern](../patterns/rbac.md).

**realm** — A business domain boundary that groups layers and can be deployed on its own. See
[realm](./realm.md) and the [realm pattern](../patterns/realm.md).

**resource graph** — The generic subject-predicate-object triples behind `blong-core`, used to
relate and query entities. See [the resource graph](./resource-graph.md).

**retired id** — An entry id whose entry was closed, pruned or renumbered; it keeps its number in
the Retired ledger, so a stale reference warns with its successor. See
[retired id](../patterns/memory.md#retiring-an-id).

**schedule job** — A record the schedule port reads — its cron expression, method, params,
parallelism, catch-up flag and last outcome; see the [schedule pattern](../patterns/schedule.md).

**schema sync** — The declarative database management that reconciles tables, constraints and
procedures from TypeScript and YAML. See [schema sync](./schema-sync.md).

**scope cookie** — The signed, path-scoped cookie that authorizes a browser element's read of a
stored file, carrying the reader's scopes; see [blob](./blob.md).

**session** — A long-lived authenticated connection, with refresh tokens and audit. See
[sessions](./sessions.md).

**shot** — The picture a feedback submission carries — the screen region the person cropped, encoded
by the browser's capture API — and not a replacement for the element path it is submitted with. See
the [feedback pattern](../patterns/feedback.md).

**software factory** — The closed development loop a full-stack framework can host: a plan becomes
an issue, an agent works it on a runtime of its own, and one pipeline tests, reports and releases
the result. See [software factory](./software-factory.md).

**suite** — The top-level unit that groups realms and defines the deployment. See
[suite](./suite.md) and the [suite pattern](../patterns/suite.md).

**thenable proxy** — A proxy whose property read records a dependency and returns a promise for the
result of that step. See [chain](./chain.md).

**third-party service** — A service a suite's adapter implies and its deployment brings — a
database, a broker — declared by a descriptor under `services/` and dialled by an abstract name
through an `ExternalName` alias; the resolved form is a `backingService`. See
[kustomize](./kustomize.md).

**ticket** — A unit of work with a history, a workflow state, an optional sprint and an optional
mirror of an issue. See the [ticket pattern](../patterns/ticket.md).

**upgrade** — The intent that brings a deployed database up to date: it activates the schema sync
and production seeds an adapter declares for it — `schema.sync` and `schema.seed` in the
`blong-server` `db` adapter — and exits when done. See [intents](./intents.md).

**validation** — Schema checks the framework derives from the exported `Handler` type of a handler
and runs at the boundary. See the [validation pattern](../patterns/validation.md).

**watch** — Hot reload of handlers, codecs, stored procedures and config without dropping
connections. See [watch](./watch.md).

**workflow state** — One column of a workflow: an id, a name, an order in the board and a kind that
says whether it is open, active or closed. See the [ticket pattern](../patterns/ticket.md).

<!-- END GLOSSARY -->
