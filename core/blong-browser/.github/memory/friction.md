# Frictions — core/blong-browser

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `core/blong-browser`; anything cross-cutting belongs in the repository-root
memory.

## Open

### F-175 — Dropping PrimeReact's filter row changes more than the filter UI

> _2026-09-16 · core/blong-browser · open · sha256:25c3ba17a089_

Removing filter + filterDisplay row from TableWidget (so one input serves browse and form tables)
also removed p-filter-column/data-p-filter-column from every header cell in a form table and
re-rendered the selection column's select-all checkbox, which the filter row used to suppress; 15
Editor DOM snapshots changed for that reason. Attribution trick that saved the debugging: git stash
push a single file (the widget) and re-run the failing test file to prove the diff is yours - 52/52
pass without it, 15 fail with it.

### F-253 — A screenshot 28px high: the tab strip was the squeezed flex item

> _2026-09-24 · core/blong-browser · open · sha256:ab1b874e71e6_

The commander redis-keys baseline came out 28px higher than the shot before it, the tab label
clipped and the page drawn over the strip. The pixels said the panels began at 67 where the nav
ended at 95 (nav 49+46, panels 67+833, both correct looked at alone). Hypotheses that cost time: a
stale PrimeReact measurement (its tabview does call scrollIntoView on the header after every
render), a font that had not painted, an ancestor scrolled by a drill, and a long page pushing the
container — resetting every scroll, pinning flex-shrink on the nav, and adding min-height or
overflow to five ancestors all changed nothing. What identified it was reading clientHeight against
scrollHeight on each flex item: .p-tabview-nav-container was 18px tall holding 46px of content
(overflow: hidden), so the portal flex column had shrunk the strip to pay for panels whose page was
taller than the area, and the panels were then laid out from the shortened box. The nav inside
measured its full 46 throughout, which is why measuring it proved nothing. .p-tabview-nav-container
{ flex-shrink: 0 } restores 46/46 and panels at 95, and healed a 2px shift in the k8s pods shot
nobody had noticed. Lesson: when a flex child has less height than its content, walk the chain
reading clientHeight and scrollHeight.

### F-254 — A "race" that was two different baselines and a 1% tolerance

> _2026-09-24 · core/blong-browser · open · sha256:b616a314a3a0_

The todo was written from this reasoning: three commander shots carried the flow realm Observe group
and sixteen did not, so the composed portal menu must land at different moments per page. The
measurements were real, the conclusion was wrong, and it was closed rather than fixed. Sixteen of
those baselines were simply stale, and the shared Playwright config allows maxDiffPixelRatio 0.01 -
14400 pixels on a 1600x900 shot - while the whole missing menu group is 772 pixels, so the drift was
invisible and the tests passed. Probes settled it: four pages loading in parallel, watched every
250ms through login, a page open and a drill, showed one state only (store Observe+Explore, rendered
labels for both groups, marker merged from 1.3s). Nothing raced. The lesson: when two screenshots of
the same page disagree, check what the comparison tolerates before concluding anything about timing,
and prefer a run that shows the same page twice over two files captured months apart. The sweep that
followed needed the tolerance at zero, which is how all of the drift - the menu group in every
suite, the layout fix, and live-data changes that deserve their own look - became visible at once.
The tolerance itself is recorded as a todo, because 1% is enough to hide the next change of this
size.

### F-318 — Storybook does not inherit the app's Vite /rpc proxy

> _2026-09-30 · core/blong-browser · open · sha256:45f38cf3118b_

A Storybook preview resolves the project's vite.config.ts, but the server.proxy it declares is not
merged into Storybook's own dev server, so a live-backend request to /rpc 404s instead of reaching
the gateway. The fix belongs in the dev-server plugin, which must route to the configured
storybook.target itself (the pass-through branch in src/storybookBackend.ts), and any future
Storybook proxy expectation should be probed with curl before it is designed around. Diagnosed by
curling /rpc from the Storybook port and seeing Storybook's own 404 rather than a proxy error.

### F-319 — A Storybook decorator must return an element, not a component

> _2026-09-30 · core/blong-browser · open · sha256:c2e1af0b1437_

A decorator written as a factory returned component (a function returning an element) is called by
Storybook as if it were the story render function, so React reports 'Functions are not valid as a
React child' and the story renders nothing. The decorator contract is (Story, context) =>
ReactElement: return the element (see withBlongStorybookGlobalsFor in storybook.tsx), and keep the
hook-bearing part in an inner component. Cost one broken render and a console-error read.

### F-320 — Importing a raw-.ts workspace package needs allowImportingTsExtensions

> _2026-09-30 · core/blong-browser · open · sha256:4f3e5f773af1_

blong-browser's tsconfig lacked allowImportingTsExtensions, so the moment src/storybookBackend.ts
imported @feasibleone/blong-mle and @feasibleone/blong-dev (both of which export their .ts sources
and use .ts import specifiers internally) tsc reported TS5097 for the dependency's own files. A
package's tsconfig must allow it with emitDeclarationOnly (declaration: true plus
emitDeclarationOnly: true is a legal combination; declaration alone is not), and the fix belongs in
the consumer, not in the dependency.

### F-321 — A gateway that does not log its port costs a guess and a wait

> _2026-09-30 · core/blong-browser · open · sha256:8dcec9031ce2_

Bringing up a backend for the Storybook live modes needed the port to be known to the plugin, and
the gateway logs it only when it picked a random one, at a level dev suppresses (see the todo in
core/blong-gogo). The cost was a stalled boot that looked like a hang, a restart
with --gateway.port=8080 --resolution.portGateway=8080, and polling ss to confirm. The lesson for
feature work that needs a running server: pass an explicit port, and verify the listener rather than
the log.

### F-322 — A read-only role renders a blank page without subject.object.schema

> _2026-09-30 · core/blong-browser · open · sha256:32e27f3a40c0_

The Role item's first read-only run showed an empty story rather than a smaller one: the model page
asks the gateway for subject.object.schema before it asks for rows, and the template's read-only
capability listed only the entity's find and get. The gateway log named the denied method, which is
the fastest way to diagnose a blank story in live mode. The template now grants
subject.object.schema to all three capabilities (Manage, Maintain, View), and kukum's seed compose
inherits the text.

### F-323 — A Storybook 403 reads as a broken theme, not a config gap

> _2026-09-30 · core/blong-browser · open · sha256:9bedc7fad6bd_

The wood theme's images failed to load in a realm Storybook with a 403 from Vite: the URL was an
/@fs path into blong-browser, and the fs.allow list the storybookMain factory assembled held only
the consumed package, the shared node_modules and the realm roots. Setting fs.allow at all discards
Vite's default (the workspace root), so a realm that renders another package's components loses that
package's assets. The factory now also allows the monorepo root and preserves whatever the project
config already allowed; the symptom is worth recognising because the story still renders, only
without its images.

### F-331 — A fixture option reaches the fixture as JSON

> _2026-10-01 · core/blong-browser · open · sha256:d31005e4fc28_

The new blongExpectedBrowserErrors option was typed `string | RegExp` and the realm spec declared a
regex array. Playwright handed the fixture an empty object instead, so the first browser message
threw `_classPrivateFieldGet(...).some is not a function` and the spec failed with a TypeError
naming the fixture rather than the pattern. The unit test constructs Portal directly and passed, so
only running one real spec found it. Lesson: an option that crosses `test.use` is plain JSON, where
a RegExp, a Map or a class instance arrives as something else, and a new fixture option is not
verified until a spec runs. The option now takes substrings.

### F-335 — mockRestore hands back the original, not the spy it replaced

> _2026-10-01 · core/blong-browser · open · sha256:292196a599d2_

The error-mirror mute behind the deliberate-error unit tests was rewritten to wrap one test case
instead of the whole file, and its first version kept vi.spyOn(console, error).mockRestore(). A test
that had installed its own spy before the wrapped body then found the original console.error
afterwards — mockRestore puts back what the object held when spyOn ran, not what the enclosing code
had installed — so the assertion read `Function anonymous` where the spy was expected. The helper
now captures the function it replaced and assigns it back, which also makes two nested mutes behave
and gives a body that patches console.error itself its own function back. Lesson: a helper that
patches a global should restore the reference it captured rather than delegate to mockRestore,
because the caller may have patched it first.

### F-339 — Photographing Editor stories: play races, late toasts and the debug inspector

> _2026-10-01 · core/blong-browser · open · sha256:7a23fc175282_

Four things cost a debugging cycle each in `test/docs.play.ts`. A story's `play` runs automatically
in the canvas and is the only way to the state a picture is of, but it is written for a human-paced
review: `Editor/CascadedDropdowns`'s play queries the option list before it has rendered (the panel
opens asynchronously), so it stops after the first dropdown and the captured state differs run to
run — the spec drives the three fields itself instead. `Editor/Validation`'s play raises the app's
toast seconds after the inline error, so waiting for the toast is what makes the picture one
picture. `Editor/Toolbar`'s play presses Error on purpose and the refusal clears itself after a few
seconds, so the capture waits for it to go. And `toContainText` on the editor element reads the
hidden inspector's JSON, so an assertion can pass without the picture containing anything — assert
on table rows or a visible element instead.

### F-537 — A minified Storybook build drops every realm child

> _2026-10-15 · core/blong-browser · open · sha256:9ccf85b64374_

A realm child is an `async function ui() {…}` and the loader finds that child's config block by the
function's own name:
`const itemName = item.name; const config = mergedConfig[itemName]; if (config) {…load…}` — a child
whose name is missing is skipped in silence, with only a `child.skip` debug line to say so.
Minification removes those names, so a _built_ Storybook served a platform with no `ui` realm, and
the model page stories died in `getPort('ui.portal')` with "Cannot read properties of undefined
(reading 'config')" before they rendered, while the dev server — which keeps the names — showed
nothing wrong. The tell was that the realm's chunk was never even requested. Fixed by not minifying
the Storybook build (`build.minify: false` in `defineBlongStorybookMain`), which is what the app
build does for the same reason; `output.keepNames: true` was tried first and changed nothing on this
Vite — the bundle came back byte-identical. Cost: the staged trees grow about 46% (the suite from 26
MB to 38 MB). The app build is only safe because it does not minify either.

### F-577 — Storybook play functions need storybook/test userEvent

> _2026-10-19 · core/blong-browser · open · sha256:7652c9175c41_

A play function that imports userEvent or within from @testing-library directly bypasses the wrapper
Storybook instruments for its own act environment; on Storybook 10 with React 19 Chromatic failed
with TypeError: t.act is not a function. Import userEvent and within from storybook/test instead.
The same story also asserted a log line that a mid-run model never carries: recordingFromRun emits
run and step events but no log events, so the details Log tab is empty and the stable assertion is
the empty-state text.

### F-588 — A bare --update-snapshots rewrote nothing

> _2026-10-23 · core/blong-browser · open · sha256:562ea5f1ca5c_

Half a session went into a screenshot that would not change: the tab captures were re-run four times
with `--update-snapshots`, each run passed, and every baseline kept its old mtime while the page had
visibly changed. The CLI flag without a value does not rewrite an existing baseline here;
`--update-snapshots=all` does. The cost was diagnosing a rendering bug that had already been fixed,
and the fix was to delete one baseline to see whether the assertion read that file at all — which it
did, and failed, proving the write path was the difference. Use `=all` when a baseline must be
replaced.

### F-591 — A one-row table change is under the screenshot budget

> _2026-10-23 · core/blong-browser · open · sha256:cfc9b9a37c1c_

The athlete Results tab showed the empty state for hours after the row it should show had been
created. Playwright compares with `maxDiffPixelRatio: 0.01`, and one table row whose text covers a
small part of a 1600x900 page differs by well under one percent, so the assertion passed, neither
the strict run nor a bare `--update-snapshots` rewrote the baseline, and the stale image kept saying
the tab was empty. Two habits fix it: force `--update-snapshots=all` when a capture must change, and
when a picture refuses to change, probe the page instead of trusting the file — the spec was reading
the right data the whole time. The budget itself is worth revisiting for table-heavy pages.

### F-592 — A retried create leaves a duplicate the dropdown cannot pick between

> _2026-10-25 · core/blong-browser · open · sha256:264e5c46410a_

A create test that mints a fixed name and is retried leaves two rows of that name: the cleanup runs
once at the start of the file, and nothing removes what the failed attempt created. The next run's
dropdown then offers two identical labels and `fillFields` died on a Playwright strict-mode
violation, which reads as a broken picker rather than redundant data. The pick now takes the first
match, and the confirm-dialog captures made it worse: their baseline pictures the table behind the
dialog, so leftovers changed the picture by a percent and aborted the cleanup that would have
removed them. A capture that includes data a previous failure left behind cannot settle — the fix is
data hygiene first, then a forced re-baseline, never the other way round.

### F-594 — PrimeReact's cell memo blocks a re-render from reaching an editing cell

> _2026-10-25 · core/blong-browser · open · sha256:45d4fb0e2447_

A cascade cell in an editing table row seemed to work only when the row already existed, and no
re-render fixed the new-row case: PrimeReact memoizes the body cell on the row data object it was
handed, and an editing row updates that object in place, so the previous and the next props compare
equal and the cell never re-renders — the list stays as it was computed when the row entered edit
mode. State-driven re-renders of the table are therefore not a way to update a mounted cell's
options; reading the same state through a React context is, because a consumer re-renders whatever
its memoized ancestors decide. The same memoization produced the earlier label bug (D-612), so it is
worth reaching for the context on the first attempt next time a cell must react to something the
table knows and PrimeReact does not.

### F-607 — globalSetup and globalTeardown are paths, so the harvest never ran

> _2026-10-26 · core/blong-browser · open · sha256:8195f89cabe6_

The harvest was installed by assigning async functions to config.globalSetup and
config.globalTeardown after defineConfig. Playwright 1.63 types both as string or string[] and its
runner resolves them against the config root as files, so the functions were never called:
startTranslationRun never minted a run token, writePendingReport returned undefined for every test,
and the teardown never merged anything. The loop looked installed and wrote nothing, and the empty
keys in the seed file had come from an earlier implementation. Two lessons: a hook the runner owns
cannot be a closure in the config, and a test.use() option never reaches the runner process, so the
seed has to be declared at config level (or in the environment) and travel to the hooks that way.
Fixed with two hook files, a constant module the suite config and the spec share, and the seed
passed through BLONG_TRANSLATION_SEED.

### F-624 — Another realm cannot see a new blong-browser field until the package is built

> _2026-10-28 · core/blong-browser · open · sha256:85e181ef9ad8_

realm/blong-feedback type-checks against blong-browser's dist .d.ts, not its src, so
IPortalFeedbackConfig added to types/portal.ts was invisible from the realm and
portalConfig.feedback reported as unknown. The page worked around it with a local cast; the real fix
is either building blong-browser after changing its public types or pointing the realm's tsconfig at
the development export condition. Worth knowing before the next realm consumes a new browser type.

### F-679 — Profile fetch before a session raised a binding error dialog

> _2026-11-02 · core/blong-browser · open · sha256:65ad9a136312_

The account menu's best-effort `profile.get` must wait for a session. It dispatches through the
gateway broker, which exists only once the MLE client does, so an unauthenticated portal load
answered `remote.bindingFailed` and raised an error dialog in front of the login screen. The effect
is now gated on `auth.isAuthenticated` and a render test pins it.

### F-704 — Filling a tab with a scrolling table is a CSS height chain, not a prop

> _2026-11-07 · core/blong-browser · open · sha256:ab2f358c7310_

Making a table fill its tab and scroll its own rows cost most of the session, and every trap was in
the CSS rather than the component. The height only reaches a DataTable with `scrollHeight: 'flex'`
if every box between the split panel and the table has a height of its own, so the card, the
PrimeReact card body and content, the card body, the field row and the row's wrapper all become flex
columns with `min-height: 0`. Three things then bite. `.grid` is a wrapping flex container, and a
wrapping line is as tall as its tallest item, so the table grew the line and overflowed the card
until the row was made `flex-wrap: nowrap`. The field row carries PrimeFlex's `align-items-center`,
which is `!important`, so the widget could not be stretched by its parent and needed `height: 100%`
instead. And `.p-tabview .p-tabview-panel { display: flex }` out-specifies the `p-hidden` class
PrimeReact puts on an inactive panel, which stacked every open tab on screen.

The width bug that followed had the same cause one level up, and it is the reason the tab body is no
longer a flex container at all. A page root is written as `grid col align-self-start max-w-screen`,
and `align-self-start` is inert in a block but means "do not stretch" across the _width_ inside a
column flex container: the page collapsed to its content and every card with it, in every realm —
the access profile page as much as a generated sport page. Making the form a block fixed only the
generated pages, because it left the page root itself a flex item. The rule that holds for all pages
is that the panel stays a block and a page gets its height from `height: 100%`; the panel's
`overflow-y: auto` still reaches a page that overflows, because an overflowing descendant is part of
a scroll container's scrollable overflow. So: never put a page root (or the form inside one) into a
column flex container to hand down a height — give it `height: 100%` and keep the formatting context
a block.

The last trap was quieter: PrimeFlex's `.grid` has a negative margin on each side, so the page is
one gutter wider than its panel, and `overflow: auto` on the tab body turned that into a horizontal
scrollbar with nothing to reach. The panel now clips sideways and scrolls downwards. Everything is
scoped with `:has(.p-datatable-flex-scrollable)` so a form card keeps the layout it had.

### F-706 — A font-family with no generic fallback is a serif

> _2026-11-07 · core/blong-browser · open · sha256:259a0b34b100_

The portal's empty state rendered its title in a serif while the menubar around it was sans, and the
cause was one line in `core/blong-browser/browser.css`: `html, body { font-family: 'Roboto' }`. A
family name with no generic fallback does not degrade to the inherited font — a `font-family` that
matches nothing falls through to the browser's initial value, which is a serif. On a machine without
Roboto (any Linux box that never installed it) every element that inherits from `body` rather than
from a PrimeReact `p-component` was serif, and the welcome title is exactly such an element, so the
bug is invisible on a developer machine that happens to have Roboto and obvious on CI screenshots.

The fix is the theme's own stack with a generic tail: the family is `var(--font-family, …)` with the
PrimeReact stack as the fallback (`-apple-system`, `BlinkMacSystemFont`, Segoe UI, Roboto,
Helvetica, Arial, `sans-serif`). The variable is what the active theme declares on `:root`, so the
app follows the theme and still has a sans-serif before the theme's stylesheet lands. Two copies of
the same reset live in the Storybook canvas (`.storybook/preview.tsx` and `storybook.tsx`) and were
fixed with it — a font stack is worth grepping for rather than retyping.

### F-722 — A stale vite pre-bundle blessed an old picture as a baseline

> _2026-11-12 · core/blong-browser · open · sha256:dada4c7eb7b2_

The marine Playwright run wrote an accepted baseline of the coral browse page showing "No rows." and
then passed against it. The cause is not the spec: the local web servers are reused
(`reuseExistingServer: true`), and `@feasibleone/blong-mock` had been pre-bundled into the package's
`node_modules/.vite` before the edit, so the page ran the old `withDefaults` while the source on
disk was new. `--update-snapshots` then recorded the stale picture as the truth, and the following
runs compared against it and passed.

The lesson: before judging a model-system change locally or re-recording its baselines, delete the
package's `node_modules/.vite` and make sure no dev server is still listening on 8080/5173. A
picture that "passes" right after an update may be the old build's picture. The tell was a warning
that should have appeared in the browser console ("no sort could be determined") never arriving,
while the page still ordered by a column the new code no longer emits.

### F-735 — A new browser export needs the package rebuilt before a realm sees it

> _2026-11-14 · core/blong-browser · open · sha256:b956d8e9509c_

A realm that type-checks against `@feasibleone/blong-browser` reads the package's `types` condition,
which points at `dist/src/index.d.ts` — a build artefact. So a new export (`BlobImage`,
`AssetWidget`) is invisible to `realm/blong-access` until the browser package is rebuilt with
`npm run build` (`tsc --emitDeclarationOnly`), and the error says the member does not exist, which
reads like a missing export rather than a stale artefact. Nothing in the realm's scripts rebuilds
the dependency, so the order is: change blong-browser, build it, then type-check the realm.

### F-754 — A cascade declared with a path filtered every option out

> _2026-11-17 · core/blong-browser · open · sha256:7910d4ef0274_

The parent shorthand was only ever exercised on a flat schema, where the field's own name and its
form path are the same string, so matching options by the parent worked. A model stores its fields
under the object's group and declares parent: 'competition.sportId': the widget watched the right
value and then filtered against a key no option carries, which is an enabled dropdown with an empty
list rather than a disabled one. Nothing failed, because the cascade stories clicked the option
through queryByText and skipped the click when it was absent, so a play function that tolerates a
missing option proves nothing. A scratch probe beside the fix then found a worse half nobody had
reported: the effect that clears a pick when its parent moves also fired when the record loaded, so
opening a saved row emptied its discipline and a save wrote the empty value back. Tests now assert
the narrowed list holds one option and not the other, that a loaded pair survives, and that a
replaced parent clears the pick in the saved payload rather than only on screen.

### F-880 — A field-level visible path was not deterministic in the model create form

> _2026-11-30 · core/blong-browser · open · sha256:ffac285a671a_

The field-level `visible` option takes a form-value path, and the browser honours it in the
storybook (`visible: 'athlete.personName'` hides the field when the value is empty) — but on the
athlete create page captured by the model Playwright helper the field still rendered, twice, even
after deleting the baseline. The cause was not pinned down; the empty read-only input on a new form
was solved instead by a `display` widget, which renders the value as text and renders nothing when
there is nothing to show. Lesson: a presentation detail that must be deterministic belongs in the
widget, not in a visibility path whose result depended on the form's loading state.

### F-881 — A storybook has no blob store, so the picture dialog needs its exchange answered in the page

> _2026-11-30 · core/blong-browser · open · sha256:bb4fac565a01_

A storybook has no blob store, so the picture dialog's exchange (prepare, PUT the bytes, commit) had
to be answered in the page: `src/mock/blobMock.ts` patches `fetch` for its own upload prefix and
holds the bytes, and the commit answers a `data:` URI — a `blob://` reference would draw as a
placeholder because no route serves it in a story. Two traps: `instanceof Blob` fails for a File
created in another realm (duck-type `arrayBuffer` instead, and read the bytes with `arrayBuffer()`
rather than a FileReader), and the mock is wired into both storybooks — `blong-browser`'s
`.storybook/dispatch.tsx` handlers and the realm storybook's mock adapter branch in
`adapter/backend.ts` — because a fixture page uploads too.

### F-908 — A browse capture raced the search and its masks missed half of every stamp

> _2026-12-03 · core/blong-browser · open · sha256:afcaa9bb1fbc_

A browse capture showed the filter box full and twenty rows still in the table, and the cause was
two faults stacked. The widget already puts `search` on every read, and `ticket.ticket.find` had no
such param — the query ignored it and answered the unfiltered page, so nothing in the realm looked
wrong and the page looked merely busy. Then the helper only slept 500 ms after filling the box,
which is a guess at a debounce plus a round trip: `pages.ts` had already solved exactly this by
counting the read and its answer, and the model helper never used it. The masks were the third
surprise: a date and a time are one text in the table (`Dec 3, 2026, 5:37:12 PM`) but the pattern
matched only the `[A-Z][a-z]{2} d, yyyy` head and the `dd:dd AM` tail, leaving `###, 5:###` — and a
value a form control holds is not a text node at all, so the marker in the search box was never a
candidate. Lesson: a redaction is only as good as the exact text the page renders; check the
picture, not the pattern list.

### F-909 — A capture drew a widget that arrived after the save, so the masks ran too early

> _2026-12-03 · core/blong-browser · open · sha256:6ec1c80e97ac_

A capture taken right after a save drew a detail widget unmasked, and nothing looked wrong in the
test: `save()` returns when the icon turns into a check, the history card's events arrive a moment
later, and the redaction had already run on a page that did not yet hold them — so the actor's ULID
and the moment were painted into the baseline, and only the _next_ capture (`open`, after the form
had loaded) was masked. The pattern list was correct all along, which is what cost the time: the
obvious suspects were the ULID and the stamp patterns, and both matched. Lesson: a redaction is a
picture of the DOM at the instant it runs, and "immediately before the capture" has to include
waiting for the page to stop changing — a settle on the mutation stream, not a sleep and not a wait
for the one thing the test happened to know about.

### F-912 — A story's play function reads an empty canvas before the decorator mounts

> _2026-12-03 · core/blong-browser · open · sha256:6c5a74e60821_

Two `BlobImage` stories failed their interaction test in the published build with "Unable to find an
accessible element with the role button and name Change photograph", while the same play functions
passed locally. The interactions panel printed the DOM the query saw — a `<div class="blong-app">`
with no children — so the canvas exists before the decorator's `App` mounts the story, and a `getBy`
read runs against an empty wrapper. The button was never missing: read from the published iframe it
carries `aria-label="Change photograph"` and only `opacity: 0`, which keeps it in the accessibility
tree.

A play function that renders through a decorator awaits the element:
`await canvas.findByRole('button', {name}, {timeout: 5000})`, then clicks it. `findBy` retries, so
the mount race is gone; the timeout is for a runner whose first mount is slower than a dev server's.
A local `test-storybook` run passes with `getBy`, so it cannot reproduce this — the check that finds
it is the interactions tab or Chromatic itself (`@@F-912`).

### F-965 — The realm tsconfig does not typecheck its own sources

> _2026-12-13 · core/blong-browser · open · sha256:56e7264dd645_

The only tsconfig that includes `browser.ts`, `adapter/**` and `orchestrator/**` is
`tsconfig.realm.json`, and it fails on its own sources before any change — a `storagePermissionsGet`
argument, the missing `vite/client` types for `browser.ts` and an import-extension error in
`orchestrator/portal.ts`. The server half therefore could not be typechecked through it, and adding
those folders to the Bundler `tsconfig.json` dragged the same pre-existing failures into
`npm run build`. The fix was a narrow include: `server.ts`, `adapter/config.ts`,
`adapter/config/**`, `gateway/**` and `orchestrator/portal/ready.ts` only. Repairing
`tsconfig.realm.json` is a separate change. The attempt that found this was reverted, so the task is
open again and the narrow include is the shape to reuse.

### F-990 — Legacy inline details must stay out of the multi-crud envelope

> _2026-12-18 · core/blong-browser · open · sha256:efd69e37b311_

Editor treated every resolved detail as a related-model detail, so legacy inline declaration models
sent {added,edited,deleted} envelopes where the gateway still expects sibling arrays (params.line:
must be array). Resolved details now carry a related flag (false for legacy inline declarations) and
Editor filters to related details only; a regression test covers the legacy request shape.

## Resolved

### F-086 — `?inline` CSS is denied under Vitest but loads in the real app

> _2026-09-11 · core/blong-browser · resolved · sha256:b17a28f05d50_

Loading `primereact/resources/themes/*/theme.css?inline` in vitest (jsdom) fails with
`Denied ID … pnpm/primereact@.../theme.css?inline`, because the Rush pnpm store lives outside the
vitest root and `server.fs.allow` rejects it. The real Vite app is unaffected: dev `fs.allow`
includes the workspace root and the build has no restriction, which a throwaway `vite build`
confirmed (the CSS string inlined to 178,538 chars).

Tests are unaffected because the Theme load effect catches the rejection — but do not assert on
`loadThemeCss` in vitest.

### F-087 — Model pages never populated their pivot-table dropdowns

> _2026-08-21 · core/blong-browser · resolved · sha256:b1c646d3b18a_

On `meta/model` pages the pivot `dropdowns` prop was never populated, so the widget showed 'No
available options', and join-only pivots had no assignment mechanism at all. Fix: TableWidget
self-loads pivot dropdowns through `dropdownRegistry`/`portalDropdownList`, mirroring
DropdownWidget. Cost ~26 minutes and 14 attempts in req6.

### F-088 — A screenshot loop that cannot see pixels: verify via the live DOM

> _2026-08-21 · core/blong-browser · resolved · sha256:2a5af7f1c0a0_

`view_image`/`screenshot_page` could not render pixels in this workspace, and a static `http.server`
hit port conflicts. The path that worked was to boot the dev server manually with
`PLAYWRIGHT_BACKEND_PORT=9083`, so the Vite proxy (default 8080) routes to the real backend — which
also fixes the 502s and the MLE-key errors — and then verify through the live DOM.

### F-089 — `ITabLayoutConfig.type` only accepts 'steps'

> _2026-08-21 · core/blong-browser · resolved · sha256:70fba5f66afa_

Tabs are inferred by OMITTING `type`; passing `type: 'tabs'` fails lint with
`'tabs' not assignable to 'steps'`.

### F-151 — A `?inline` request fell through to the static handler and broke MIME

> _2026-09-12 · core/blong-browser · resolved · sha256:620cfc1c62c9_

A Playwright failure on an `?inline` CSS import is a server-side problem, not a browser one. In Vite
8 such a request (`?inline`, `?url`, `?raw`) is only transformed when the resolved file passes the
dev fs access check (`checkLoadingAccess` on both the clean URL and the query-bearing URL); a file
reachable only through the module graph, such as a PrimeReact theme CSS under the pnpm store, falls
through to the raw static handler and is served with its real MIME type, which the browser rejects
for a module script.

Finding it meant unpacking the Playwright `trace.zip` and parsing `0-trace.network` for the exact
failing URL, because the test's HTML and diff output only show the visual consequence.

### F-152 — A menubar height change that looked like a global 1px shift

> _2026-09-12 · core/blong-browser · resolved · sha256:ba31b846e318_

Half of the same Playwright failure was invisible in the screenshot diff, where it read as a global
1 px shift. Measuring the pixel rows and finally the live DOM identified the cause: `.p-menubar-end`
computed `display: block` because of stacked `menubarEnd` widgets.

### F-157 — `?direct` returns raw CSS where the default module request does not

> _2026-09-12 · core/blong-browser · resolved · sha256:ecc53b0edb9d_

When Playwright cannot write screenshot files into the workspace, one fallback is an isolated
`page.setContent()` harness — and getting the theme CSS into it needs Vite's `?direct` query, which
returns the CSS text verbatim. The plain `.css` request comes back as a JavaScript module and cannot
be injected into a `<style>` tag, so the obvious URL yields a harness with no styling.

Fetch the CSS with `?direct`, inject it, then magnify the harness to inspect 1-2 pixel bevel and
recess detail. Magnify with `transform: scale`, not `zoom` (which misbehaves on PrimeReact flex
panels), and clear any inline `zoom` before reading `getBoundingClientRect()`.

### F-212 — A hook's result object in a dependency list loops an effect that writes state

> _2026-09-21 · core/blong-browser · resolved · sha256:bd28a7005185_

useDarkMode() built {isDark, toggle, setDark} as a fresh object literal per render, and
MermaidRenderer put the whole object in its effect dependency list. With a setState inside the
effect, every render produced a new dependency, so the effect re-ran forever and drew a new mermaid
diagram each pass - in Chromatic that is a page that never settles. A bounded React probe proved it
(mount, cap the state writes at 8, count runs): 8 with the object as the dependency, 1 with the
isDark primitive. The regression test now reads the same thing off the effect: on the pre-fix code
mermaid was asked 10 times for one diagram and the id counter had reached 5,606. Lesson: when a hook
returns an object, its identity is part of the contract - hand out one object (this hook does now) -
and a dependency list holds the primitive the effect actually reads.

useDarkMode returns one object, and MermaidRenderer depends on isDark; the regression test fails on
the pre-fix code (mermaid asked 10 times for one diagram) and the real story makes one attempt in
three seconds.

### F-213 — Mermaid leaves its working element on document.body on every failure path

> _2026-09-21 · core/blong-browser · resolved · sha256:f0789c746b82_

mermaid.render(id, text) with no container argument creates a temporary element named `d${id}` (with
its error drawing inside) on document.body and removes it only when the render succeeds. Both
failure stories fail - this is not a diagram is an UnknownDiagramError, and an empty string is a
parse failure too, not an empty diagram - so each attempt left one wrapper behind, and with the
effect loop alongside it there were thousands: Chromatic refused the capture at 1,172x73,509px, over
its 25,000,000px limit. Fix: suppressErrorRendering: true, so mermaid removes its own working
element before throwing, plus a finally that sweeps that wrapper and its sandbox twin whatever
happened (the returned svg is a string copy, so removing the wrapper cannot delete the drawing).
Proven with a jsdom probe: after a failed render the body held one wrapper before, and none after.

suppressErrorRendering: true plus a finally that removes the temporary wrapper and its sandbox twin;
NotADiagram, Empty and ObservedFlow all render in Storybook with no leftover elements and a 739px
page.

### F-216 — A condition that had always been an object flipped the diagram theme to light

> _2026-09-21 · core/blong-browser · resolved · sha256:9494152b9cac_

MermaidRenderer chose its theme by asking whether `dark` was truthy, where `dark` was
`useDarkMode()` - the hook result object, always true. Every diagram this project has drawn was
therefore dark by accident, and the committed captures say so: the diagram snapshots in
core/blong-realm and realm/blong-gateway both show mermaid dark actor boxes. Making the condition
honest (the F-212 fix destructures the boolean) turned both screenshots light, on pages whose
palette is dark, which is how this was reported. Lesson: when a value is used as a condition, check
what it is, because an object literal is always true; and when an honest reading moves a committed
artifact, that artifact was the only place the accident was written down, so read the snapshots, not
only the code.

The viewer reads the palette from the theme system (D-238), so the dark theme is a decision rather
than an accident; the unit test asserts both palettes and the fallback, and the ObservedFlow story
draws #1f2020 again.

### F-222 — A shell-wide overflow fix moved the problem into the page captures

> _2026-09-21 · core/blong-browser · resolved · sha256:0dbefc22c83a_

A page taller than its tab was unreachable (the panel is bounded, the page overflows it, and
.blong-app clips at overflow: hidden), so the first fix made .p-tabview-panel scroll. It does fix
the class: the diagram became reachable and the page fitted. But three realm page baselines then
failed, and stayed failing after regenerating: a page that scrolls can be scrolled by an element
capture, so what a later page screenshot shows depends on the run. The page-level fix (D-243) keeps
the page fitting its panel and has no such effect. Lesson: a scroll container added to the shell is
a shared layout decision - check what the screenshots that pass through it are anchored to before
keeping it, and prefer bounding the content that overflows.

Resolved by fixing the page instead: Flow.tsx bounds its list and diagram (D-243), the shell change
was reverted, and the realm and gateway suites pass twice each.

### F-223 — A login fill was racing the app's boot, not a missing element

> _2026-09-21 · core/blong-browser · resolved · sha256:7bd3a5576aad_

Four CI Playwright failures were all page.fill: Timeout 5000ms exceeded on `input[name=username]`,
reported as 'the login form never appeared'. The traces said otherwise: in every one the app's first
boot log lands 3.3-4.5s after page.goto() resolved with load, and the input does not exist at all
when the fill starts, because the dev server serves the module graph one file per request. The
fill's timeout covers waiting for the locator and filling it, so a 5s budget was spent on the server
compiling. Lesson: 'the first element after a navigation' is a boot wait in element clothing -
measure when the app's first log line appears before deciding an element budget is too small, and
give that one wait its own budget.

Fixed by D-246: Portal.login waits for the login form under BLONG_BOOT_TIMEOUT (15s) and fills it
under the element budget, so the fill no longer spends its 5s on the server compiling. Verified by
A/B with a cold Vite cache: with the wait disabled the form is absent (locator.waitFor Timeout 1ms
exceeded) and with it the same spec passes; realm/blong-party is 16/16 green including the two specs
that failed and the two that were flaky.

### F-224 — A diagram screenshot was 358px tall on one machine and 359px on the next

> _2026-09-21 · core/blong-browser · resolved · sha256:baa71ab9a8ca_

The gateway diagram capture failed as a bare size mismatch: expected 1600x358, received 1600x359,
with the two images identical in content apart from a shift that grows towards the bottom. Decoding
the trace's frame snapshot gave the SVG's viewBox (770x355, so a whole-pixel drawing), and row
profiling showed the wrapper carried 3px of line-box descender: an inline SVG sits on a text
baseline, and those pixels are fractional. Which of 358/359 the clip snapped to then depended on
where the element sat on the pixel grid, which is why the same CI run rendered the realm's diagram
at 358 (passing against a 358 baseline) and the gateway's at 359 (failing). Fix: display:block on
the injected SVG, after which the wrapper is exactly the drawing's 355px. Lesson: a screenshot of an
element whose height is a _sum_ of an integer and a font's descender is a coin flip, and
toHaveScreenshot refuses to compare images of different sizes at all - look for the fractional
addend before accepting a new baseline.

Fixed by MermaidRenderer.css (display:block on the injected SVG) and the two regenerated baselines
(observed-flow-gateway, observed-flow-realm), both now exactly the drawing height of 355px rather
than a font-dependent 358/359. Eight consecutive green runs of the gateway spec, and the realm suite
is 7/7.

### F-226 — A diagram capture followed the element position, not its size

> _2026-09-21 · core/blong-browser · resolved · sha256:0b37ba09a80d_

CI build #574 failed on `realm/blong-gateway`'s diagram spec with
`Expected an image 1600px by 355px, received 1600px by 356px` — one pixel again, after #573's height
fix. Two independent causes, both measured rather than reasoned about:

**The screenshot's size followed the element's position, not its size.** A locator screenshot snaps
the element's box _outward_ to whole pixels. Probe (Playwright 1.63): an element 100px tall at
`y=50.5` photographs as 101 rows whose first row is the page behind it; the same element at an
integral offset gives its own 100 rows. So the same drawing is 355 tall in a run where the layout
lands on a pixel boundary and 356 where it does not — and the element's offset comes from a flex
split (`348.64px` of box in the CI geometry), which is the page's arithmetic, not the code's.

**Rows below the diagram were whatever was painted behind the panel.** The diagram box takes the
height the executions list leaves, so a long enough list makes it shorter than the drawing; the rows
of the element below it are then the page's own colours, and how many there are depends on how many
executions the run happened to record. Reproduced locally by pinning the list to 700px: element
`top=551.359375`, `bottom=906.36` against a box ending at 900.

Lesson: for an element capture, `height` is not the only thing that has to be an integer — the
position has to be too, and everything the capture shows has to belong to the element. Both are
invisible until a second machine lands on the other side of the rounding.

Fixed by D-248: captureDiagram frames the whole drawing (growing the viewport until the element is
inside its scrolling box and the window) and clips on rounded coordinates. Verified by reproducing
the CI geometry locally by hand and matching the committed baseline; realm/blong-gateway 17/17 and
core/blong-realm 7/7 are green with no baseline change.

### F-307 — A fresh app build in the served root made six Playwright tests flaky

> _2026-09-28 · core/blong-browser · resolved · sha256:c31d321c5129_

After running vite build in demo/blong-marine and then its Playwright suite, six tests went flaky in
one run — four browse tests, the portal tab test and a documentation capture that hung for a full
minute before passing on retry — while the same suite had been green in 16 seconds before the build
and was green twice in a row once dist was deleted. It is the failure mode defineBlongViteConfig
already documents for .playwright: the build writes its output into the served root, the HTML in it
is treated as a page, the watcher reloads the browser mid-test. dist was missing from
server.watch.ignored while every other artifact of a run (.playwright, .ci-report, .tap, coverage,
storybook-static, allure) was listed; it is on the list now. The lesson for anyone chasing a
reload-shaped flake is to check what the run itself wrote into the package last.

Fixed: **/dist/** joined the server.watch.ignored list in defineBlongViteConfig, next to the other
artifacts a run writes into its own package.

Fixed: the dist folder joined the server.watch.ignored list in defineBlongViteConfig, next to the
other artifacts a run writes into its own package.

### F-532 — A failed explorer fetch took the page down as an unhandled rejection

> _2026-10-15 · core/blong-browser · resolved · sha256:169463c9cf65_

The explorer's three load paths dropped their rejections. `loadRows` awaited `listChildren` in a
`try` with only a `finally`, and its effect called it as `void loadRows()`; `loadTreeChildren` and
the viewer's `getNode(...).then(...)` had no catch either. The handler proxy had already put the
failure in the app's error dialog, so the page had no reason to die — but the rejection escaped into
the browser, which is where it did damage: the Playwright fixture treats a `pageerror` as fatal
("Rejects as soon as the page throws"), so a backend hiccup aborted a test with `Error: Vault Error`
and a 60-second timeout instead of letting it fail the assertion that names the drill — and because
the fatal path wins, the recorded browser errors (the 500 on `commander.branch.list`) were buried
under a page error rather than read as the cause.

It was found by forcing a backend failure: with the vault adapter pointed at a dead port, the drill
fails, the dialog appears, and the test died of `pageerror: Vault Error` — `jsonrpcEmpty` and the
same page error also appeared when the whole suite ran in parallel and the gateway answered a drill
with an empty response. All three paths now catch, log and return an empty result, so the panel
shows no rows and the failure is the assertion (with the browser errors attached). Verified: no
`pageerror` in the forced failures any more, and `tsc`, `cspell` and `eslint` clean for the package.

Fixed in Commander.tsx: the three load paths (branch list, tree children, node/viewer fetch) catch,
log and return an empty result, so a backend failure no longer becomes a page error. Verified by
forcing a vault failure (0 page errors, adapter restored) with tsc, cspell and eslint clean for
core/blong-browser.

### F-538 — The portal menubar grew to 341px below 960px

> _2026-10-15 · core/blong-browser · resolved · sha256:84b49ee39c13_

The portal is a column flex box and the menubar is one of its items, so a `flex-grow: 1` on the
menubar buys _height_, not width. A rule in `Portal.css` asked for exactly that under
`@media (max-width: 960px)` — where PrimeReact switches to its mobile menubar and hides the root
list behind the button — so below 960px the bar measured 341px against the 49px it is meant to be,
holding one 28px button with the page pushed underneath. Measured in a documentation embed at a
754px frame: 341px before, 42px after, with the body starting immediately below. It is the same
class of defect as D-142 (menubar growth is a regression, fixed in CSS rather than by refreshing
baselines), but a different cause and one no desktop-width story would show: the docs embed made the
narrow frame ordinary, which is how it surfaced. The rule was removed in favour of the menubar
keeping its natural height like the tab strip, and `test/portalMenubar.play.ts` compares two widths
so the guard does not depend on paddings or the theme.

The media query rule was removed so the menubar keeps its natural height, and
core/blong-browser/test/portalMenubar.play.ts compares two viewport widths to keep it that way.

### F-566 — Chain executor is server-only today

> _2026-10-18 · core/blong-browser · resolved · sha256:72c71dcb7e5c_

TestExecutor imports node:assert and node:events for a value, and blong-gogo/chain.ts is pinned as
server-only by browserEagerImports.test.ts, so a browser-hosted run cannot reuse the existing chain
wrapper. The browser test layer also auto-activates only under the integration intent, while a dev
server runs dev. Both facts were found while planning the Test UI. Phase 2 makes the executor
isomorphic (injected assert, no node:events) and adds a dedicated test-ui activation instead of
reusing integration.

The executor is now isomorphic (executor.ts with an injected assert and no node:events), and the
test and browser/test layers activate under test-ui; the browser source runs it in the page.

### F-567 — Hidden page throttles the replay clock

> _2026-10-18 · core/blong-browser · resolved · sha256:4404e74f18ad_

While inspecting the Replay story through the browser tool, the page had document.visibilityState
hidden; Chrome throttled the 100ms clock interval to roughly one tick per second, so the replay
appeared stuck at 40ms while step events still fired. The component was correct; a visible tab runs
normally. When a live story looks stuck, check document.visibilityState before suspecting the clock
or the reducer.

Understood: hidden tabs throttle timers; the replay is correct in a visible tab.

### F-568 — Storybook preview play has no usable userEvent

> _2026-10-18 · core/blong-browser · resolved · sha256:768ddf69849e_

Viewing the MidRun story in the Storybook preview ran its play function with a play context whose
`userEvent` is not the `@testing-library/user-event` instance, so `userEvent.click` threw "is not a
function". Import `userEvent` from `@testing-library/user-event` and call `userEvent.setup()` inside
the play function, keeping `canvasElement` from the context. The custom `{canvas, userEvent}` play
type used by the older stories describes the test-runner context, not the preview one.

Fixed by importing userEvent and calling userEvent.setup() in the play function.

### F-573 — Test menu hid model pages and reused an id

> _2026-10-18 · core/blong-browser · resolved · sha256:fc33ffa7d7c2_

Adding the Test runs menu under test-ui hid every access model page from the portal. The model
aggregator merged the suite's portal slice over its generated menu, and the shallow merge replaced
the menu array. After the menus were composed instead, the Test group derived the same
portal-menu-access id as the Access model group because its first child is access.test.run. Menus
now merge, and a group can set an explicit id.

The model aggregator now composes configured menu groups with the generated ones, and the Test group
sets id: test.

### F-576 — Single-panel PrimeReact Splitter throws

> _2026-10-18 · core/blong-browser · resolved · sha256:793275a2a0dc_

PrimeReact Splitter throws Cannot read properties of undefined (reading size) when it has one panel,
which is what a vertical body/details splitter has while the details panel is closed. The console
renders the steps/dependencies splitter alone when details are closed, and only adds the outer
vertical splitter when details open. The panel heights also need the deck to be height 100% or the
cards stop at their content.

The vertical splitter is rendered only while details are open; the body splitter renders alone when
closed, and the deck is given height 100%.

### F-601 — The Playwright store hook is a no-op without testHook

> _2026-10-25 · core/blong-browser · resolved · sha256:afa80522b004_

The portal fixture reaches window.\_\_blongStore to grant permissions, but BlongContext exposes that
global only when config.portal.testHook is set, and no suite in the repository sets it, so the call
silently does nothing through optional chaining. A fixture that needs to drive the store must
therefore publish its own hook: the collector global now carries activate(language) for exactly
this, set by App and independent of testHook.

Resolved by publishing \_\_blongI18n.activate from App.

### F-602 — Translating data in the client had to be undone wholesale

> _2026-10-26 · core/blong-browser · resolved · sha256:c8f0d0fdb1f9_

The first implementation translated a dropdown's options and a table cell's label in the browser
from a per-language map of resource ids to names, and shipped with a loader entry, a store field,
two hooks and widget wiring. Review rejected the idea outright: a record's name is data, so the map
meant every session carried every resource name in every language, and a dictionary key could
collide with a record name. The rewrite cost the whole client half of the feature plus its seeding
path. The lesson is to classify a string before translating it: a label the model declares may be a
client key, data belongs to the read that produced it. The remaining record is the decision that
replaced it.

Undone and replaced by the SQL-side translation (D-635); the client keeps labels only.

### F-603 — A browse capture raced the unfiltered read

> _2026-10-26 · core/blong-browser · resolved · sha256:863b7cff7827_

A Playwright capture that fills the browse filter and then screenshots raced the read that was
already in flight: the search is debounced 350 ms and runs on the server, so the picture showed the
unfiltered rows with the term typed into the box. Waiting for any response of the page's find method
is not enough either, because the initial unfiltered answer arrives after the fill. The fix is to
wait for the table first, then fill, then wait for the answer to the filtered read, which pages.ts
now does before it captures.

pages.ts waits for the table, fills, then waits for the filtered read's answer.

### F-605 — globalSetup cannot be assigned after defineConfig

> _2026-10-26 · core/blong-browser · resolved · sha256:c8eaef14c466_

defineBlongConfig returned defineConfig(...) and then assigned config.globalSetup = async () => ...
to it. The return value is a resolved config whose globalSetup is a path, not a hook, so tsc
reported not assignable to string | string[] | undefined, and the two writer functions were never
imported. The hooks have to be built before the object literal and spread into it, and the caller's
own globalSetup/globalTeardown destructured out of the rest. Also the seed lookup must read use with
optional chaining: a test that calls the config with no options passes undefined.

Hooks are built before defineConfig and spread in; the seed lookup reads use with optional chaining.

### F-609 — A shared capture helper cannot assume which side filters

> _2026-10-26 · core/blong-browser · resolved · sha256:b7905c5c9774_

A capture helper was changed to wait for the server's answer to a filtered read, assuming every
browse applies its search by asking again. blong-realm's lists filter the rows they already hold, so
no read was ever issued, the 15 second response wait ran to its end on every filtered page, and
three captures crossed that realm's deliberate 20 second test budget in CI while passing locally,
where the same pages finished just inside it. Two lessons: a helper shared by several suites cannot
assume which side filters, and it has to leave room in the consumer's timeout, since the slowest
consumer here budgets a whole test at 20s and its fixture setup already spends 12 of it. It now
settles the page's first read, types, and only waits for a read's answer when the search actually
issued one, which costs a page that filters locally one probe window of 600ms.

The helper settles the page's first read, types, and waits for a read's answer only when the search
issued one; the realm's suite is 8/8 in 16s and the sport captures still pin their row.

### F-677 — A new portal config block is dropped unless mergePortalConfigs names it

> _2026-11-02 · core/blong-browser · resolved · sha256:95596734b8d8_

Adding a block to `IPortalConfig` is not enough to make it reach the shell: `mergePortalConfigs`
builds the merged config key by key, so a provider's answer is copied only for the keys it names.
`brand` was declared, set in both suites' browser.ts and present in the served bundle, and the
menubar still drew no logo — the merged config had the title and not the brand. One build, one
artifact publish and one redeploy cycle went into finding it, because the login screen _did_ draw
the manta (it reads the static config) and that made the config look wired. Any new provider key
belongs in `mergePortalConfigs` in the same change, and `portalConfig.test.ts` now asserts it for
`brand`.

mergePortalConfigs now names brand and portalConfig.test.ts asserts it

### F-680 — A realm's screenshots are shared with every suite that composes it

> _2026-11-03 · core/blong-browser · resolved · sha256:d616969ea0e5_

A realm's Playwright specs run in two applications: the realm's own config, and every suite that
lists the package in `realmPackages` (`suite/blong-suite` lists `blong-marine`). Playwright names a
screenshot after the test file, the project name and the directory the test itself sits in, and
`defineBlongConfig` derives the project name from the package name in both configs (`blong-marine`),
so both applications read and write the same baseline file beside the test.

The two portals differ: the suite also loads the `access`, `blong` (the Observe group) and
`kustomize` browser realms, so its menubar carries three groups the realm-only app does not have.
Whichever package ran `--update-snapshots` last owns the baseline and the other run fails, which
reads as an intermittent rendering difference and is not one. No permission grant adds a menu group:
the portal menu is composed from the models of the realms that are loaded, which is what
`meta/db/accessAuthorizationMerge.yaml` states in its own comment. Chasing this through
`portalConfigMerge`, `findHandlers`, the app store and the `blongPermissions` fixture cost a long
read; the shared file name was the whole answer.

Locally the confusion is worse: `reuseExistingServer` is on outside CI, so a backend or Vite server
left running from the other package silently answers the run, and an update then captures the wrong
application into the shared baseline.

Closed by D-741: both apps mount the same realms, so one baseline serves both and the marine run is
green.

### F-690 — menuClick assumed one menubar group per subject

> _2026-11-06 · core/blong-browser · resolved · sha256:59262291750a_

The shared Playwright helper Portal.menuClick opened the group named after the method's subject
(portal-menu-sport) and then clicked the leaf. That was true only while the aggregator put every
page of a subject in one group: once a model could say where it belongs, the athlete leaf moved to
People and Organisations and the helper opened the wrong submenu, then waited five seconds on a leaf
that was never rendered. The helper now reads the composed menu the portal already holds
(portal.portalConfig.menu through the integration test hook) and clicks the group ids that actually
contain the method, falling back to the subject group when no store is exposed. The cost was a full
ten-minute suite run that reported green with baselines captured from a menu the tests had not
navigated, followed by a reproduction that failed every spec of two files; a helper that assumes a
navigation layout must be re-read whenever the layout becomes configurable.

menuClick now follows the composed menu; the sport suite navigates and re-baselines green

### F-694 — A menu chain opened without a wait leaves the leaf hidden

> _2026-11-06 · core/blong-browser · resolved · sha256:f27af91132da_

`menuClick` opened the group chain with one click each and no wait, so a group click that landed
while the previous submenu was still rendering left the chain half open. The leaf then resolved in
the DOM but stayed hidden, and the click spent its whole element budget on an element no wait could
reveal — reported as a `locator.click` timeout on `portal-menu-<subject>-<object>-browse`. It cost
two intermittent flakes per suite run (`cleanup sport sport`, `create sport document`) and looked
like a data problem because the tests were unrelated.

The fix walks the chain again until the leaf is visible, waiting after each group click for the next
target — the group below it, or the leaf — with a short menu-specific budget, so a closed chain
retries cheaply instead of hanging. Any deeper menu shape makes this race more likely, so a test
helper that opens a menu must assert the item is visible rather than trust that the click that
opened its parent already took effect.

Fixed in playwright.ts: menuClick walks the group chain until the leaf is visible, waiting for the
next target after each group click.

### F-695 — A menu group id comes from the renderer, never from the method

> _2026-11-06 · core/blong-browser · resolved · sha256:ebfd68e587fd_

`menuClick` derived a page's group from the composed config's `id`, and the ids are not the method's
parts: a group is titled `Explore` or `$Subject` while its `data-testid` is `menuGroupId(title)`
(`explore`, `subject`) or, for a group with no `id`, the first child method's subject. Guessing
`portal-menu-<subject>` opened nothing: the leaf stayed hidden and the click timed out on an element
that was in the DOM. Two suites also never render the composed menu until a moment after the menubar
paints, and the kopi/realm apps do not expose the test store at all, so a path read from the store
was empty for them.

The lesson is that a test helper must read the ids the renderer actually produced. The chain now
comes from the DOM: the leaf exists even while its submenu is closed, so each ancestor's own anchor
(`:scope > .p-menuitem-content > a[data-testid]`, not a plain subtree query, which returns the same
top-level group for every ancestor) names a group to open. The store path and the subject fallback
stay for the case where the leaf has not rendered yet, behind a wait for any menu item to appear.

Fixed: menuClick reads the group chain from the rendered DOM, waits for the menu to render, and
keeps the store path only as a fallback.

### F-864 — A repeated font-face is added, not replaced

> _2026-11-27 · core/blong-browser · resolved · sha256:bf957781c2d3_

Cost a cycle and a deployed violation. Assuming that a later `@font-face` with the same family,
style and weight replaces the vendor's rule, the fix to `@@T-753` restated the six cdn.svar.dev
faces as `local()` lookups at the end of `gridIcons.css` — which cannot disarm them: the browser
keeps both sets in `document.fonts` (twelve faces) and still attempts the CDN source, in either
order, so the page kept logging font-src violations. Proving it took a bare page plus the deployed
stylesheet under `font-src 'self' data:`.

The second half of the lesson is about the guard. A spec that watches requests only sees them when
the page is served under the deployment's CSP; without it Chromium never loads an unused face, so
the green spec said nothing about the deployment. Test the artefact the deployment serves, or the
header it serves it with, not the dev page.

Worked around by stripping the vendor faces at build time and by moving the guard onto the CSS
object model, which no longer depends on the page being served with a policy; recorded as @@D-1033.

### F-916 — The app cannot boot locally: node:crypto from blong-lib/secret.ts

> _2026-12-04 · core/blong-browser · resolved · sha256:f7a1640b57a4_

No Playwright run works in this working tree, and it is not the change under test. The app fails at
boot in the browser with 'Module node:crypto has been externalized for browser compatibility' at
`core/blong-lib/secret.ts`, and the same graph makes `core/blong-browser/src/browserBundle.test.ts`
fail with 'crypto <- core/blong-lib/ secret.ts' against an allow-list that permits crypto only from
`ut-function.cbc` and `blong-mle/src/crypto.ts`. Both reproduce with `vite.config.ts` and
`vitest.config.ts` restored from HEAD, so the tree is red independently of any browser edit, while
CI run #742 of `Build` was green on the same commit. The hypothesis is a local install that predates
a resolution change — `core/blong-lib` exports its sources, so nothing hides the module from Vite —
and a fresh `rush install` (or `rush rebuild`) is the first thing to try. Until it is fixed, a
browser or fixture change cannot be verified locally at all: the honest report is "typechecked and
linted, first execution is in CI", which is what this session had to say about the shared-session
change.

Resolved elsewhere on 2026-12-04: blong-lib/secret.ts now imports node:crypto as a namespace, so
Vite no longer destructures an externalized builtin at module load; the app boots,
browserBundle.test.ts is green and this session ran sport, gateway, realm and party specs locally.
The 'rush install' hypothesis was wrong — the fault was the named import.

### F-920 — An empty display field in a watch card still drew its label

> _2026-12-05 · core/blong-browser · resolved · sha256:34c84bad7089_

The browse detail panel's rows come from WatchFieldRow in Card.tsx, which resolves a field through
the watched array's items.properties and then the model's schema properties. A hideWhenEmpty flag
declared on the model's property widget did not remove the row in a Playwright run (the field still
rendered its label with an empty DisplayWidget), and the cause was not established. The fix that
worked is a rule in WatchFieldRow: a display-only widget with no value is not drawn, because a
display field is a server-owned fact and a label beside nothing only says the field could exist. A
model that wants a second such field hidden can still set hideWhenEmpty. When a model-side widget
option appears not to reach a card, check whether the browser merged the model schema over the
server schema before blaming the option.

WatchFieldRow drops a display-only field whose value is empty, and also honours hideWhenEmpty; the
browse capture shows no empty mirror rows.

### F-921 — The shared markdown renderer emitted token classes nothing coloured

> _2026-12-05 · core/blong-browser · resolved · sha256:c23ce667d1cb_

highlightLines emits spans with `.tok-<kind>` classes, but markdown.css had no rules for them: only
the agent session stylesheet coloured tokens, under its own `.agent-code` prefix. So a fence in a
ticket comment, the ticket timeline or the markdown widget rendered flat, and the Playwright capture
of the description showed plain text. The renderer is shared, so its default stylesheet is what must
colour the kinds; a host with classPrefix keeps its own rules. Added a light palette and a
`.blong-app-dark` override scoped to `.blong-md-code`. Lesson: when a shared renderer emits a class
vocabulary, the default stylesheet owns the palette, and a host-specific palette is an override
rather than the only definition.

### F-926 — A component factory that returns a new closure remounts the widget

> _2026-12-05 · core/blong-browser · resolved · sha256:bc51e33a6558_

A component widget's factory must return a **stable** component. `ComponentWidget` keeps what the
factory answered in state and renders it, so a factory that returns a fresh closure on every call —
the natural way to bind a param such as the ticket id — is a new component type on every render.
React unmounts and remounts the child each time, the mount restarts its read, and the state it sets
on the previous instance is dropped before it can be drawn: the card logged `found 1` and rendered
nothing. Return the module's own export where the widget reads its id from `value` (the timeline
does), and cache the bound component per param where it has to (the sessions card does, keyed by
ticket id). The mechanism is in `core/blong-browser/src/widgets/ComponentWidget.tsx`, whose effect
depends on `params` and on `vars` from `getValues()`.

The ticket realm's sessions factory caches the bound component per ticket id; recorded as the lesson
because the framework's factory contract does not say it.

### F-927 — A call to a realm that is not loaded raises a modal dialog over the page

> _2026-12-05 · core/blong-browser · resolved · sha256:bbb27c7f7e93_

A browser call to a method no loaded realm serves raises the **global error dialog**, and the
dialog's mask blocks every click on the page: two ticket Playwright specs timed out on `editor-save`
with "a p-dialog-mask intercepts pointer events" instead of reporting the widget. The handler proxy
in `core/blong-browser/src/context/BlongContext.tsx` shows a dialog for every non-validation
failure, and a `catch` in the component does not stop it. Declare the failure the caller expects —
the proxy skips the dialog for an error named in `$meta.expect`, and the error is still thrown —
which is `{expect: 'remote.bindingFailed'}` for a route a deployment does not load. The type is what
the gateway answers for an unbound method; `access.*` and authorization failures can be named the
same way with a trailing `.*` but were left to raise the dialog, because those are the deployment's
own mistake.

### F-985 — browser.config.get returned id and pkg from the port config

> _2026-12-18 · core/blong-browser · resolved · sha256:d7f118e740ee_

The handler answers this.config per the plan note, but at runtime that object carries the
loader-injected id and pkg beside the deployment block, so the public route returned the whole
package manifest. Adding id and pkg to the stripped loader keys restored the exact document;
verified against the sport dev gateway with overrides.

Resolved by adding id and pkg to the stripped loader keys in browserConfigDocument; sport dev
gateway returns the exact block.

### F-986 — blong-dev test cannot run the blong-browser tap runner

> _2026-12-18 · core/blong-browser · resolved · sha256:d52888d82e1b_

core/blong-browser tests are vitest and the package declares no tap dependency, so blong-dev test
fails with ERR_MODULE_NOT_FOUND tap. The verify command was run as npm run test instead: 99 files
and 956 tests passed, including every new browser config and portal ready test.

Resolved as documented: package tests are vitest and run with npm run test; full suite passed.

### F-984 — Auto-discovered root layers pulled browser adapters into the server realm

> _2026-12-18 · core/blong-browser · resolved · sha256:e776d9934f0e_

Adding server.ts at the blong-browser package root made the server platform discover the existing
root adapter and orchestrator folders and instantiate browser adapters such as adapter.storage,
which extends adapter.generic absent on the server. The k8s run failed with "(intermediate value) is
not a function". Resolved by disabling those layers on the realm and loading a serverConfig
companion folder; other shared-root packages would hit the same trap.

Resolved by server.ts declaring children `['./serverConfig']` and disabling adapter, orchestrator
and lukaot on the server realm.

### F-988 — Detail row dialog inside Editor must stop its form submit from bubbling

> _2026-12-18 · core/blong-browser · resolved · sha256:2596e4061213_

The related-row editor renders a Form inside the Dialog that lives inside the Editor's outer Form. A
submit button on the inner form submitted the outer Editor too, saving the aggregate before the
dialog closed and leaving Save disabled afterwards. Wrapping the inner Form in a div that calls
event.stopPropagation() on submit keeps the inner validation/submit local.

Inner detail-row Form wrapped so submit stops propagating to the Editor form.

### F-1028 — Playwright detail-row selectors assumed one detail table per tab

> _2026-12-22 · core/blong-browser · resolved · sha256:ee981fd639bd_

Before this plan every detail had its own tab, so the generic Playwright helper selected rows with
`.p-datatable-tbody tr:visible` and `nth(rowIndex)` without naming the table. Once credential and
role became cards on the first User tab, the role pivot edit clicked the credential row and the
`role-0-granted` checkbox was never found, timing out for sixty seconds. The helper now scopes row
selection to `[data-testid="${object}"] .p-datatable-tbody` for the detail it is driving.

Fixed by scoping detail-row selectors in the Playwright model helper; the user spec passes.

## Retired

- F-962 — retired 2026-12-13 — renumbered to F-965 because realm/blong-agent holds F-962
