# Decisions — core/blong-kukum

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`core/blong-kukum`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-081 — kukum lives in a dispatch orchestrator to keep filesystem access narrow

> _2026-09-12 · core/blong-kukum · active · sha256:48cb5127c27e_

The `blong-kukum` capability needs filesystem and registry access, which only port factories get, so
the replica of the `[REUSE_SERVER]` pattern could not stay in an adapter. The choice was
`orchestrator.dispatch` with `namespace: 'kukum'` (registering `ports.kukum.request`) over either an
adapter or adding `platform`/`fs` to `IHandlerProxy`. The latter would have exposed filesystem
writes to every handler in the framework; the orchestrator keeps the blast radius to one layer.
Reconsider if kukum ever needs to be loaded without blong-server.

### D-082 — kukum's API surface is generated from its primitive catalogue

> _2026-09-12 · core/blong-kukum · active · sha256:0347ced8288c_

One `validation` export emits the roughly 70 dotted-triple keys and one `handler` export emits the
matching object map, with `layerProxy` normalizing both. This is the `subject.validation` plus
`blong-mock.validation(models)` pattern rather than a method-by-method hand-written surface. The
consequence is that adding a primitive to `core/blong-kukum/primitives/catalog.ts` adds five routes
with no new files, but the functions must carry an explicit `.name`.

### D-083 — kukum's routes are explicitly unauthenticated

> _2026-09-12 · core/blong-kukum · active · sha256:fc40b699f956_

kukum mutates source files on the local filesystem and is loaded alongside a dev suite, so requiring
a JWT would make it unusable; its own `index.ts` intentionally has no login or access realm, which
is also why the API needs no database. This mirrors `systemDebug` and `RestFs` being dev-oriented.
Reconsider if kukum is ever enabled in a shared or production environment: it then needs the same
`enabled` config gate as `systemDebug`.

### D-084 — kukum ships its own CLI binary instead of a blong-dev subcommand

> _2026-09-12 · core/blong-kukum · active · sha256:86233d4bbe84_

`blong-dev` cannot depend on `blong-kukum`, because `blong-kukum` already devDepends on `blong-dev`
for its `ci-lint` and `ci-test` scripts, so Rush would see a project cycle. Shipping the bin with
the realm also means it works for anyone who installs the realm, without the dev toolchain.
Reconsider if the repo ever gains a tool package that may depend on realms.

### D-085 — The MCP surface is stateful, one transport per session id

> _2026-09-12 · core/blong-kukum · active · sha256:919add13a337_

The protocol requires `initialize` to precede other methods on the same session `Mcp-Session-Id`,
and the stateless per-request pattern answers every follow-up with `Method not found`. Tools are
derived from the gateway's route table through `IGateway.describe()` so the MCP surface cannot drift
from the API, and the item is off by default: kukum's own suite turns it on in `dev`, so the blast
radius is one suite.

### D-086 — kukum's realm primitive copies the blong-kopi template

> _2026-09-12 · core/blong-kukum · active · sha256:7ce999b5a928_

Rather than the descriptor's minimal four files, `realm` scaffolding delegates to the `blong-kopi`
template, read through the host (`../blong-kopi` resolved from `operations.ts`). The realm must not
import `blong-gogo` (the runtime), and `createRealm` lives there, so the template is copied by the
engine. Consequence: the `realm` primitive inherits the template's naming constraint (a single
lowercase word) and the CLI works only where the sibling package exists.

### D-088 — kukum writes compose by default and --replace is the escape hatch

> _2026-09-12 · core/blong-kukum · active · sha256:6c0fd31df2d1_

A second file under `meta/type/` is additive: the framework keys declared schemas as
`schema[<realm>][<object>]` and `layerProxy` merges each `meta/type/*.ts` into
`{[<realm>]: <that file>}`, proven by
`test/blong-int-adapter/mysql/meta/type/{schema.ts, schemaPage.ts}` whose test asserts both entities
land in `objectSchema`. That unblocked real merging: `schema`/`table` writes a sibling
`meta/type/<object>.ts`, `schema`/`register` splices into the existing `tables` map, `test` appends
its group to `integration.watch.test`, and `playwright` appends a `test.describe` block. Marker
detection was chosen over a flag because the marker is the same signal that already decides
hand-written versus generated: a file without it is never rewritten. `mode: 'replace'` maps to the
old regenerate-from-scratch behavior and keeps the lossy-file warning, so that warning is now
accurate rather than a permanent caveat. This supersedes the warning-only decision.

### D-089 — Merge is a per-descriptor compose hook, not a generic diff

> _2026-09-12 · core/blong-kukum · active · sha256:faa758138fe8_

`files(ctx)` still answers "what would this look like in an empty realm" and is used by `get`, while
`compose({host, root, context})` may read disk to return a non-destructive result. Text merging
lives in four narrow pure helpers in `merge.ts` (`appendStringEntry`, `insertMapEntry`,
`appendYamlBlock`, `appendDescribeBlock`), each recognizing one shape a template emits and returning
`undefined` when it does not, so the caller falls back to overwrite plus warning instead of
corrupting the file.

### D-090 — Seed artifacts are per entity, so they never needed merge support

> _2026-09-12 · core/blong-kukum · active · sha256:546b27976f97_

The template writes `meta/db/<subject><Object>Merge.yaml` — one file per entity — so the original
`SHARED_FILES` concern for seeds was unfounded.

### D-091 — Generated test groups are registered, not merely described

> _2026-09-12 · core/blong-kukum · active · sha256:0300fa7be556_

A group missing from `integration.watch.test` silently never executes, and
`discoverRealmTestMethods` only auto-fills that list when a realm is loaded standalone (not as part
of a suite, and never for the browser side). So `test`/`server` and `test`/`browser` now edit
`index.ts` and `browser-test.ts` as part of generating the group; when that bootstrap is missing or
hand-written the result carries a `messages` entry naming the entry to add by hand. A new `notices`
channel on `PrimitiveFile` was chosen over failing the add, because the group file itself is still
useful.

### D-092 — Generated test bodies create a row and assert it comes back

> _2026-09-12 · core/blong-kukum · active · sha256:bb97cd843a68_

`assert.ok(true, 'placeholder')` made "covered by its tests" meaningless, so the server and browser
groups now add a row through the generated handler and assert that `find` returns it. The Playwright
spec drives the generated model page through the shared `browseModel`, `createAndEditModel` and
`cleanupModel` helpers.

### D-093 — The generated model spec carries a browse table and edit cards

> _2026-09-12 · core/blong-kukum · active · sha256:790ab81ce69d_

A model with only `cards` renders no browse table, so the Playwright helpers could not drive it. The
generated spec now carries `nameField`, `schema.properties.<object>` with `filter`, `sort` and a
`columns` widget, `cards.browse` and `cards.edit` plus a `browser` toolbar, mirroring the
`blong-kopi` template. Its path was also aligned to `<subject><Object>Model.ts` with a lowercase
subject, as the template writes it, so regenerating replaces the scaffolded model instead of leaving
two models claiming one entity.

### D-095 — The fixture splits template output and API output across two entities

> _2026-09-12 · core/blong-kukum · active · sha256:8c08fec164a6_

`widget` is pure template output and stays untouched as the working baseline, while the API's own
output is a second entity, `gadget`. Adding `gadget` to the template's `widget` would have meant two
tables claiming one entity and a model overwriting the template's.

### D-096 — The fixture covers only primitives its three legs can exercise

> _2026-09-12 · core/blong-kukum · active · sha256:794bb40d2c64_

The added set is deliberately small: table, registry entry, test seed, model, and one test per
platform. Adding `adapter`, `storybook` or `component` would have produced artifacts that no test in
that realm could exercise, quietly making the coverage assertion vacuous.

### D-097 — A generated test seed also grants the entity's actions

> _2026-09-12 · core/blong-kukum · active · sha256:9a0a6f60b2c6_

`seed`/`test` now composes the realm's `accessAuthorizationMerge.yaml`, adding the entity's five
actions to the `<realm>Manage` capability. Without it the generated entity is scaffolded but
unusable: every call is denied through the gateway, which is exactly what the browser leg reported.

### D-104 — The hand-written marker applies to code files only

> _2026-09-12 · core/blong-kukum · active · sha256:8cc92df51211_

The generated marker is a TypeScript sentinel, so treating a `.yaml` or `.sql` artifact that lacks
it as hand-written made seeds and stored procedures permanently unrefreshable. Non-code artifacts
are now always regenerable, composition into them is still opt-in per descriptor (the RBAC seed),
and reading them uses a marker-free helper.

### D-105 — The kukum Playwright leg borrows Vite from blong-browser

> _2026-09-12 · core/blong-kukum · active · sha256:ebbd41889387_

The fixture is not a Rush project, so it has no `node_modules`: `blong`, `blong-watch` and
`playwright` come from blong-kukum's tree and Vite from blong-browser's, both only put on PATH for
these runs. Adding `vite` to blong-kukum's own devDependencies would be cleaner but needs a
`rush update`.

### D-106 — Baselines are refreshed by a script and never by the test

> _2026-09-12 · core/blong-kukum · active · sha256:8a3963d13442_

`node --run kukum:fixture:update` regenerates the fixture and runs with `--update-snapshots`; the
test itself only ever compares. The update script carries the committed PNGs across the regeneration
by hand, because deleting the tree would otherwise take them with it.

### D-107 — The fixture's generated files are ignored, only baselines are committed

> _2026-09-12 · core/blong-kukum · active · sha256:136c95167b9d_

`test/fixture/e2e-realm/**` is gitignored except `test/e2e.play.ts-snapshots/`, using the standard
nested-negation idiom, so `e2e.test.ts` regenerates the fixture in place on every run instead of
comparing against a committed copy. It is the committed screenshots that lock the generators: a
template change that alters the rendered page fails until `node --run kukum:fixture:update`
refreshes them. The earlier "generate into a scratch directory and compare byte for byte" assertion
is gone — with the generated files uncommitted it would have compared the generators against
themselves and asserted nothing. What was lost is template-drift detection for non-UI files; what
was gained is a much smaller diff, no generated TypeScript in the package's lint surface, and a
drift check that only fires on changes a human can review.

### D-108 — Generated tests filter by the created row's name, not by paging

> _2026-09-12 · core/blong-kukum · active · sha256:04e2353fdc0f_

Four options were weighed for the `find`-returns-nothing bug: raise `pageSize`, order by primary key
descending, reset the fixture database each run, or filter by the unique name the test just created.
The filter won because it is the only option that stays correct no matter how the table grows, and
it needs no database lifecycle change; `search` (ILIKE) was rejected as looser than the exact
`filterBy`. The template now returns the created name from the `add` step so the `find` step can
filter on it, and `filterBy` turned out to be accepted over HTTP too, not just for in-process
dispatch — the passing browser leg is the proof.

### D-109 — The fixture race stays open rather than fixed with glob tricks

> _2026-09-12 · core/blong-kukum · active · sha256:8af0acdb5198_

Re-verifying that positional globs ignore `--exclude` (tap still lists the fixture test) confirmed
the analysis already recorded in the friction and decision documents: the options that would fix the
race — a dot-directory, a temporary-directory swap, or a `blong-dev test` change honoring tap config
— either do not fully close the window or have repo-wide blast radius. It is not re-opened without a
deliberate decision to change `blong-dev test`.

### D-110 — kukum keeps pure operation modules beside thin library bindings

> _2026-09-12 · core/blong-kukum · active · sha256:bea517876e57_

It looks redundant but is deliberate: the pure `operations/*.ts` modules, which take `host` and
`registry` explicitly, are what keep the existing `operations.test.ts` and `engine.test.ts` passing
untouched, and the `library()` bindings are what make the realm read like a normal Blong realm
(handler to library to operation). The bindings are one line each and are tested by calling the
factory with a stub api and the result with a fake `this` — the only way to prove a binding is thin,
since a value captured in the factory would still pass an integration test.

### D-136 — A handler-group file name matches its endpoint path minus the namespace

> _2026-09-12 · core/blong-kukum · active · sha256:6cc2067c60a3_

The rule, described by the user as the generic one: the file name must match the API endpoint path
minus the namespace; a file handling more than one path may use a generic word for the segment that
differs, or skip that segment entirely; double duty must be avoided. Applied in
`core/blong-kukum/orchestrator/kukum/`: `kukum.primitive.find` is `primitiveFind.ts`, the
`kukum.activation.find`, `method.find` and `tree.find` group is `activationFind.ts`, `methodFind.ts`
and `treeFind.ts`, `kukum.source.get` and `source.check` are `sourceGet.ts` and `sourceCheck.ts`,
and the 14 primitives that share `kukum.<id>.add/edit/find/get/check` use bare `add.ts`, `edit.ts`,
`find.ts`, `get.ts` and `check.ts`. The per-primitive files skip the differing segment rather than
using `primitive` as the generic word, because `kukum.primitive.find` is a real endpoint, so
`primitiveFind` is already the catalogue's file and reusing it would be double duty; skipping is the
only collision-free option. Checked against the framework library names (error, assert, decide,
render, timing, checkpoint, snapshot, yaml, platform, registry) with no collisions — rechecked
2026-09-23 when the snapshot marker was renamed, and no kukum file is named `snapshot*` or
`decide*`. The rule is not stated in `_shared/conventions.md` or the blong-handler skill, and
changing shared framework docs affects other realms, so it was left as a todo.

### D-137 — kukum's operations became the library functions, with no operations layer

> _2026-09-12 · core/blong-kukum · active · sha256:43db39131b42_

There is no separate `operations/` layer delegating into `orchestrator/kukum/`: the operations ARE
the library functions. Shared plumbing (types, the `descriptorFor` guard, `contextOf`, `baseResult`,
`collectWarnings`, `toResultFile`, `diagnoseFor`, `diagnose`, `methodName`, `describePrimitives`,
`REALM_TEMPLATE_ROOT`, `SHARED_FILES` and `KukumLibContext`) lives in the package-root
`operation.ts`, which cannot live in `orchestrator/kukum/` because every `.ts` in a handler-group
folder is loaded as a handler and a helpers module has nothing for the loader to classify. Each of
the 12 library files reads `this.platform` and `this.registry` and holds the real logic, moved
verbatim from `operations/<name>.ts`. The guards survived the move: `methodName` lives in
`operation.ts`, "Unknown primitive" was folded into `descriptorFor`, and "Unsupported predicate"
became structural because each predicate is its own file and only registered predicates appear in
the generated methods. `libContext.ts` was deleted, its type now living in `operation.ts`. Tests
kept their `operate(...)` call sites and gained a small shim that builds the `library()` factory and
calls it with the `this` the framework seeds, while `libraries.test.ts` still asserts binding
thinness. Verified: lint clean, 490 of 490 tests including the byte-identical fixture and the real
JSON-RPC suite, and CLI output byte-identical to the pre-collapse baseline for `primitive find` and
`instruction find --target=.`.

### D-306 — The storybook descriptor has a portal kind, mirroring the marine realm

> _2026-09-28 · core/blong-kukum · active · sha256:c66f5c00690f_

demo/blong-marine had a portal story (src/stories/Marine.stories.tsx, title Marine/Portal, export
Marine = portal()) that the descriptor did not generate, so a realm generated from kukum shipped
model-page stories but no way to open the whole shell. The storybook descriptor now has a portal
kind emitting `src/stories/<Subject>.stories.tsx` with the same shape, the marine file gained the
same one-line doc comment so it is exactly the descriptor output, and the template ships a tokenized
copy as `src/stories/$Subject.stories.tsx`. Kinds are now main, preview, story, portal; the model
story stays model-page-only because a component handler is not importable by a story.

### D-309 — A file a compose hook splices into is written even when it is hand-written

> _2026-09-28 · core/blong-kukum · active · sha256:fe4c757ca14b_

A hand-written file is normally refused by `apply`, because regenerating it would drop the realm's
own edits. A compose hook does the opposite of regenerating: it reads the file and inserts one entry
into a list the file already holds, so nothing in it can be lost. `PrimitiveFile.composed` is how a
descriptor says which kind of write it produced, and `plan` then skips the ownership check for that
file. Without it the storybook hook would splice `meta/fixture` into exactly the realms that need it
— a hand-authored `browser.ts`, like marine's or blong-access's — and `apply` would skip the write,
leaving every story empty with only a warning to explain it. The flag stays opt-in per file, so a
descriptor that regenerates a file still cannot touch a hand-written one.

### D-313 — Which copy of a Storybook artifact wins, and what the parity test asserts

> _2026-09-28 · core/blong-kukum · active · sha256:4123ae048021_

The descriptor under primitives/ and the file in blong-kopi are two hand-edited copies of the same
text, and they had drifted in both directions. Reconciled by asking at each difference which copy
was better rather than which one was newer: preview.tsx takes the descriptor's four-line note,
because it is the one that names the realm-versus-suite case a reader gets wrong; the Open story
takes the template's wording, because it names the fixture file whose first row has to carry the
key; and both stories take the template's import order, which is arbitrary (no lint rule sorts
imports and the repository is split 38/36) but should at least be the same in both files of one
folder. meta/fixture stays a structural comparison: the descriptor promises a row of entryId and
entryName, while the template's rows mirror its own test seed and its Open story, so demanding byte
equality would either hard-code a status field into every entity's fixture or strip the template of
its sample data. The test asserts equality for the four Storybook files, and for the fixture the
handler name, the keyed object, and that the template's first row carries every field the descriptor
declares.

### D-332 — The storybook templates and the seed RBAC grant carry the new toolbar

> _2026-09-30 · core/blong-kukum · active · sha256:1354ae09ee19_

Four descriptor templates moved with the kopi template, because engine.test.ts compares them token
for token: preview now emits the defineBlongStorybookPreview one-liner, story opens record 101, the
model fixture mirrors the seed ids with a (fixture) marker, and the test-seed compose grants a new
entity's actions to the Manage, Maintain and View capabilities rather than only Manage — without
that a scaffolded realm would show an empty page for the toolbar's Manager and Guest roles.

### D-560 — kukum.source.check keeps its package-wide type check

> _2026-10-16 · core/blong-kukum · active · sha256:32c7561e0ec5_

`kukum.source.check` is asked to check the files a caller names, and the call cannot be made cheap,
so the API keeps a package-wide type check rather than growing a narrower mode. `lintCollect` runs
tsc over the whole package even in `changed` scope, because naming individual files on the tsc
command line breaks tsconfig inheritance and cross-file resolution; cspell, eslint and markdownlint
do narrow to the files named. The cost is therefore a fixed package-wide type check per call, which
is what ran past the gateway test's 60s ceiling on a loaded runner (@@F-540) — the fix there is the
runner's own budget rather than a smaller lint.

### D-567 — A group types lib once and handlers destructure it

> _2026-10-17 · core/blong-kukum · active · sha256:9e53ba8d3f4d_

The first cut of the library primitive had handlers take the whole lib object through a cast (const
model = lib as unknown as AccessModelLib), because a destructured member is LibFn and a constant
cannot be typed at all. That forced every handler into a block body, one extra indentation level,
and lost the destructure that makes the used members visible. The framework now exports
`handlerGroup<L>()`, which is `handler` with the api `lib` typed as `L` and `ILib`: each group binds
the intersection of its bundles once in its own `handlerGroup.ts`, a file name the loader skips
beside `layer.*`, `config.*` and the test files, and every handler in that folder destructures `lib`
with full types. TypeScript has no directory-scoped ambient typing: anything declared ambient in a
folder applies to the whole program, so within one realm tsconfig a folder augmentation would be
promised to every other group. Destructuring also keeps the lib proxy in the path, so an unknown
member is still reported with the list of available ones.

### D-683 — The seed grant follows the production RBAC seed, not the seed kind

> _2026-10-29 · core/blong-kukum · active · sha256:ae767c6e7513_

The seed primitive appends a new entity's actions to the realm's production RBAC seed
(meta/db/accessAuthorizationMerge.yaml) whether the seed being added is a production or a test one;
the old code did it only for a test seed. The grant edits a production file in either case, because
Admin, Manager, Customer and Guest are production roles and the capabilities are the realm's own
provisioning, and only the accounts holding those roles live in meta/dbTest. The rows a seed carries
have no bearing on whether the entity may be called: the gateway refuses every method the capability
does not list. The append is idempotent, so re-adding an entity leaves the file unchanged. Kept the
kind-independent behaviour over the old one because a realm scaffolded with only a production seed
would otherwise be unreachable through the gateway with nothing to say why.

### D-1171 — Kukum owns the tree audit and the CI gate

> _2026-12-11 · core/blong-kukum · active · sha256:3efa66d4c76c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

The loader sees only what it imported; the audit sees the file a developer forgot to import and the
folder nothing scans. It also runs `tsc`/`eslint` over what it names, which is the TypeScript half
of the request. Keeping the two on one table (first decision) means a rule lands in both places by
construction. The audit is the gate, so it runs in CI: a repository-level tap test in
`core/blong-kukum` walks `realm/`, `core/`, `demo/` and `suite/` and fails the package's `ci-test`
on the first mis-filed primitive. It is not wired into the developer's local `lint` loop yet — that
waits until the tree is clean — but CI runs it from the change that adds the test, which lands after
Group 2 has fixed the tree.

### D-1172 — One deliberately broken realm pins both halves

> _2026-12-11 · core/blong-kukum · active · sha256:70f82563d4fd_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

The loader test and the audit test read one fixture realm with a case per failure mode, rather than
two fixtures that drift. A case table in the fixture names which half sees each case: the loader
asserts the warnings, the summary, the single aggregate failure and the skipped-import probe; the
audit asserts the on-disk findings. A runtime-only case (`schema()` returning an array) is expected
to be invisible to the audit rather than mistaken for a gap in it. The fixture lives under
`core/blong-gogo/test/fixture/broken-realm` and is excluded from `tsc` and lint, because it is
broken on purpose; kukum already depends on gogo, so its test reads that path without a reverse
dependency.

### D-1254 — Public API is the RBAC-guarded route surface, derived from validations, not the handler list

> _2026-12-14 · core/blong-kukum · active · sha256:22b3b44a12ef_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

The scanner reads explicit `gateway/**/*.ts` validation definitions, the standard operations
`subject.validation` publishes for `public: true` models, and handler files with a
`type Handler = (` declaration that generate `~.schema.ts`. Routes that bypass the authorization
hook (`auth: false`, `auth: 'login'`, `skipAuthorize: true`), the authorize hook itself
(`access.authorization.list`), and routes with `authorizeAs` (the generated `scan`, required as its
target action) are not separate capability entries. OpenAPI `api()` routes are mounted by
`ApiSchema` with `auth: false`; `.dev` gateway groups load only in the dev intent; and
`subject.object.schema` is defined by `core/blong-server`, which ships no seed. A dynamic or
unparseable definition is reported as a finding rather than skipped.

### D-1256 — Kukum owns the scanner, the command and the CI gate

> _2026-12-14 · core/blong-kukum · active · sha256:0d95f0724f61_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

`@@D-1171` gives kukum the tree audit and the CI gate. The pure module sits beside `engine.ts` and
`operation.ts` (package root, so the loader never treats it as a handler), is called from the
existing `gateway` descriptor's `audit` hook, and is exercised by a tap test that walks the
repository. `blong-dev` gains no second scanner. The audit accepts either a realm root or a
repository root (`realm/` present) so one command covers both. The kukum CLI exits non-zero when a
`check` result carries audit messages; `add` notices keep today's exit code.

### D-1257 — Seed scaffolding stays inside the rule

> _2026-12-14 · core/blong-kukum · active · sha256:ad7319331788_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

`kukum seed add` already appends an entity's CRUD actions to `<subject>Manage/Maintain/View`. It
gains `report` and `${subject}.dropdown.list` so a scaffolded entity's generated model operations
are covered from the start; `scan` needs no grant because it is authorized as `remove`.

### D-1258 — Public API is the RBAC-guarded route surface, derived from validations, not the handler list

> _2026-12-14 · core/blong-kukum · active · sha256:00a942fceb8a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

The scanner reads explicit `gateway/**/*.ts` validation definitions, the standard operations
`subject.validation` publishes for `public: true` models, and handler files with a
`type Handler = (` declaration that generate `~.schema.ts`. Routes that bypass the authorization
hook (`auth: false`, `auth: 'login'`, `skipAuthorize: true`), the authorize hook itself
(`access.authorization.list`), and routes with `authorizeAs` (the generated `scan`, required as its
target action) are not separate capability entries. OpenAPI `api()` routes are mounted by
`ApiSchema` with `auth: false`; `.dev` gateway groups load only in the dev intent; and
`subject.object.schema` is defined by `core/blong-server`, which ships no seed. A dynamic or
unparseable definition is reported as a finding rather than skipped.

### D-1259 — Coverage is a grant in the owning realm's seeds or, for library realms, the shared seed

> _2026-12-14 · core/blong-kukum · active · sha256:2da8d90905bf_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

The owning realm is the package containing the file that defines the method. Production methods
require a grant in that realm's `meta/db`; a test-only implementation (handler under `dbTest`,
`test`, `sim` or `.dev`) may be covered by the realm's `meta/dbTest`. The one allowance is a library
realm — `realm/blong-core` and `core/blong-realm` — which ships no `adapter/db`, so a seed asset of
its own would be dispatched to the generic knex merge and fail at boot; its methods are granted in
`realm/blong-access/meta/db/accessAuthorizationMerge.yaml` (`@@D-636`). No other realm qualifies: a
method granted only in the shared access seed or in another realm's seed — `feedback.session.add` in
the shared seed today, or `sport` naming `party.dropdown.list` — is a finding, and Group 3 moves the
feedback grant into its owning realm's seed. Comparison uses `methodId` (lowercase, dots stripped)
because that is how `access.authorization.list` compares actions, so `sportAthleteFind` and
`sport.athlete.find` are the same grant.

### D-1261 — Kukum owns the scanner, the command and the CI gate

> _2026-12-14 · core/blong-kukum · active · sha256:18e740d93d74_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

`@@D-1171` gives kukum the tree audit and the CI gate. The pure module sits beside `engine.ts` and
`operation.ts` (package root, so the loader never treats it as a handler), is called from the
existing `gateway` descriptor's `audit` hook, and is exercised by a tap test that walks the
repository. `blong-dev` gains no second scanner. The audit accepts either a realm root or a
repository root (`realm/` present) so one command covers both. The kukum CLI exits non-zero when a
`check` result carries audit messages; `add` notices keep today's exit code.

### D-1262 — Seed scaffolding stays inside the rule

> _2026-12-14 · core/blong-kukum · active · sha256:43f2e53d537b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

`kukum seed add` already appends an entity's CRUD actions to `<subject>Manage/Maintain/View`. It
gains `report` and `${subject}.dropdown.list` so a scaffolded entity's generated model operations
are covered from the start; `scan` needs no grant because it is authorized as `remove`.

### D-1355 — Kukum model templates enable the opt-in; realm scaffolding does not

> _2026-12-18 · core/blong-kukum · active · sha256:f21b051d866a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

The `model` primitive template in `core/blong-kukum/primitives/model.ts` includes
`storedProcedure: true` with a short comment so newly generated kukum models track their procedure.
The `blong-kopi/meta/model/$subject$ObjectModel.ts` realm template leaves it unset, so scaffolding a
new realm keeps the opt-in off by default. Tests pin both template outputs.

### D-1495 — Grant core.counter.next from a shared access capability

> _2026-12-23 · core/blong-kukum · active · sha256:2ca104ac9456_

`core.counter.next` was added to the library realm after the plan was written. Its grant now lives
as the shared access seed capability `coreCounter: core.counter.next` so the library-realm coverage
rule is satisfied without widening the shared role map; the agent realm keeps its own `agentCli`
grant and runtime role behaviour unchanged.

## Superseded

### D-087 — kukum add and edit report the files they replaced

> _2026-09-12 · core/blong-kukum · superseded · sha256:3709682f469a_

`add` and `edit` return a `warnings` array naming any file they replaced, calling out the two shared
ones (`meta/type/schema.ts`, `meta/db/db.ts`) as lossy because they hold every entity in the realm.
Implementing a merge mode was not an option at the time: the framework keys declared object schemas
as `schema[subject][object]`, so it was not obvious that a second file in the `meta/type` group is
additive. The warning text is mode-aware for the same reason the skip logic is, so a hand-written
file left untouched is never reported as replaced.

### D-094 — The kukum end-to-end fixture is reproducible, not idempotent

> _2026-09-12 · core/blong-kukum · superseded · sha256:6901a51e23c4_

It is committed at `core/blong-kukum/test/fixture/e2e-realm/`, where the `fixture/` segment is tap's
own convention for "never run me", which at least stops tap's defaults from discovering it. The
suite generated the same tree into `.kukum-test/regen` and asserted both the file set and the bytes
matched, which locked the templates against drift without depending on `realm add` being re-runnable
in place — it is not.

The generated fixture tree is now gitignored and regenerated in place; the committed Playwright
screenshots are what lock the generators, so the byte-comparison assertion is gone.

Superseded by `D-107`.

### D-566 — A library primitive bundles helpers in one file, not one file each

> _2026-10-17 · core/blong-kukum · superseded · sha256:62f477c83bc0_

The primitive has two kinds: function (one helper in its own file) and bindings (every helper of a
concern in one file, given by --members). The bindings kind exists because one file per helper stops
paying off past the second: every file is another lib merge and another file to open. The generated
bundle exports its object type beside the factory, and a handler takes the whole lib object through
that type (lib as unknown as TheLib) rather than destructuring, because a destructured constant is
typed LibFn and a generic function loses its signature; one cast keeps functions, generics and
constants typed. The descriptor also owns the audit that finds a plain module in a handler group
(the shape that logs a load error on every run) and discovery that looks one level below a layer, so
kukum library check --target=DIR is the gate for that rule.

Superseded by `D-567`.

Reversed: handlers keep destructuring lib, typed once per group by `handlerGroup` instead of a
per-handler cast.
