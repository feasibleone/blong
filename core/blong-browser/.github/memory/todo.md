# Todo — core/blong-browser

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`core/blong-browser`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-063 — blong-browser model CRUD Playwright tests are flaky on first attempt

> _2026-08-21 · core/blong-browser · open · sha256:01a4153ab9a9_

The generic blong-browser model CRUD Playwright tests (`model.ts`) are flaky on first attempt —
screenshot/timing related, passing on retry — observed in blong-access ("create access
role/capability", "cleanup access user") and in blong-party. Worth a retry/stability pass.

### T-064 — Wood theme items deferred during the design-match pass

> _2026-09-12 · core/blong-browser · open · sha256:b7bb5897ab46_

Four things were deliberately left undone in the wood-theme design-match work, none of them
requested and all chosen for scope. The Habitat grid stays `repeat(4, 1fr)` sized by its container,
so its column pitch (165.6 CSS px in `editor--wood`) is wider than the reference's ~122 px; that is
a card-width difference (reference cards ≈532 px, the story's ≈578 to 662), not a styling one, so do
not "fix" it by switching to content-sized columns without re-measuring. `.blong-inspector__body`
keeps a `max-height` plus scroll (raised to 420px with a thin warm scrollbar) although the reference
shows no scroll container at all, because removing it would let very large JSON dumps push the plate
arbitrarily tall. The inspector's wood margin is `0.7rem/0.8rem` (≈11.2 px) against the reference's
≈11 px, which is fine, but if the plate padding is ever changed, `:last-child`'s `flex: 1` makes the
change invisible except in that margin. Finally, row/table hover and `p-highlight` colours are
interpolated from the design's static pixels, because the reference has no hover state to measure.

### T-069 — PrimeReact's theme cascade resets structural geometry; wood is patched

> _2026-09-12 · core/blong-browser · open · sha256:d60f2cde30b4_

`primereact/resources/primereact.min.css` is now an explicitly empty stub ("has been deprecated …
included in the build as an empty file") and the real structural CSS is injected by each component
inside `@layer primereact`, while `themeRegistry` injects `theme.css` separately. Some of those
theme rules use shorthands that reset geometry the structural sheet set — the ActionHint caret
(`.p-overlaypanel:before { border: solid transparent }` wiping `border-width: 10px`) is the one
found so far.

Only the wood variant is worked around, by restating
`.blong-theme-wood .p-overlaypanel::before/::after` unlayered with `!important`. The glass variant
and every stock PrimeReact theme still render a nub instead of a caret. The proper fix is either to
inject `theme.css` into `@layer primereact` before the structural sheet, or to raise the structural
layer's priority — worth doing centrally rather than per variant. Audit other components for the
same pattern, meaning any theme rule that sets a `border`, `margin` or `padding` shorthand over a
structural rule: `p-overlaypanel::before/after` is the only caret in this app today, but Tooltip,
ConfirmPopup and others may have equivalents.

### T-070 — ActionButton's error state is wired to a hard-coded 2000 ms

> _2026-09-12 · core/blong-browser · open · sha256:081540dd295e_

`ActionButton` sets `blong-action-error` for a hard-coded 2000 ms, mirroring `ActionHint`'s
auto-dismiss, rather than tracking the hint's actual lifecycle. That is fine today, but if the hint
duration ever becomes configurable, the two will drift.

### T-071 — `plans/theme/wood.md` is historically inaccurate and left untouched

> _2026-09-12 · core/blong-browser · open · sha256:4b729ead5d95_

`plans/theme/wood.md`, the original blueprint, is now historically inaccurate: it still documents
the gradient-only card and hex screws. It was left untouched as a design-input record.

### T-098 — Pivot dropdown lists load every option; add paging/search for large record sets

> _2026-09-16 · core/blong-browser · open · sha256:5993af23bbbb_

A pivot materialises all dropdown options as rows and the dropdowns are unpaged, so an ACL list over
a large record universe (persons, invoices) is unusable - which is why the design puts scopes in the
pivot and per-record exceptions on a searchable page. A searchable, server-paged multi-select (or a
paged dropdown) would let the pivot itself handle long lists.

### T-117 — useDarkMode now has no consumer in the repository

> _2026-09-21 · core/blong-browser · open · sha256:7dca8f8ab764_

The diagram renderer was its only use, and it now reads the palette from the theme system instead
(D-238). The hook is still exported from the package root with its own tests, so it is a public
utility with no caller in-tree: either retire it, or wire it to the theme so its toggle drives the
palette (which is what its API implies and what nothing currently does - nothing writes its
localStorage key). Left alone rather than deleted because removing a public export is a decision of
its own.

### T-118 — The theme context value is a fresh object on every render

> _2026-09-21 · core/blong-browser · open · sha256:dbb06d63761b_

Theme builds `contextValue` inline, so `useTheme()` hands out a new object per render - the same
identity landmine as F-212, where an object in an effect dependency list re-ran the effect forever.
No consumer is caught by it today (ThemeSwitcher reads primitives and stable callbacks, and the test
probe reads primitives), so this is recorded rather than fixed. A memoised value needs care because
`config` and `option` are rebuilt per render too.

### T-119 — A page taller than its tab is still clipped by the shell

> _2026-09-21 · core/blong-browser · open · sha256:7866de897dab_

The panel that hosts a page is bounded (flex-grow with min-height: 0) but does not scroll, and
.blong-app clips at overflow: hidden, so a page whose content does not bound itself is unreachable
below the fold - the flow page was, and the digest page still is (its list of digest blocks
overflows today). Bounding each page (D-243) is the fix the diagram needed; a page nobody bounds
stays broken. The shell-level fix (overflow: auto on .p-tabview-panel) was reverted because it makes
page captures run-dependent (F-222), so it needs the captures anchored to something stable first.

### T-120 — The diagram framing has no committed test

> _2026-09-21 · core/blong-browser · open · sha256:2e998c290439_

`captureDiagram` now frames the whole drawing before capturing (D-248) — it grows the viewport until
the element is inside its scrolling box and the window — but the committed tests only ever exercise
the path where the diagram already fits, so the loop can be deleted without a test noticing.

Reproducing the path it was written for needs a page whose diagram box is shorter than the drawing:
the gateway spec's own panel can be pinned
(`[data-testid="flow-executions"]{flex:0 0 700px !important}`) which produced exactly the CI
geometry by hand (element top 551.359375, bottom 906.36 against a box ending at 900, captured
1600x356 before the fix and matching the baseline after it).

Two ways, both undecided: a spec in `realm/blong-gateway` that pins the list and asserts the capture
is unchanged (a second baseline that duplicates `observed-flow-gateway.png`), or a test of the
failure path — pinning the list tall enough that no window can frame the diagram and asserting the
`does not fit` error — which needs no baseline at all. The second is cheaper and covers the part a
reader is least able to check by eye.

### T-128 — File and image widgets have no upload transport

> _2026-09-22 · core/blong-browser · open · sha256:5e38b3ae4293_

The `file`, `image` and `imageUpload` widgets exist and work, but their values have no transport: a
chosen `File` rides along in the form value as an object, and no `FormData` / `multipart/form-data`
path exists anywhere in the repository, so nothing can serialise it. No realm uses a file or image
field yet either. Documented honestly in docs/blong/docs/concepts/editor-features.md section 13;
implement the upload step (or a realm that consumes a File) before claiming the feature.

### T-129 — A generated report page cannot be filtered

> _2026-09-22 · core/blong-browser · open · sha256:2fa5a7af2d72_

A generated report page (model spec `report: {...}`) renders a params card above the Results table,
but its filter fields are not editable: filling one times out waiting for the field to become
editable, so the report can only be run unfiltered and a user cannot narrow it. Discovered while
photographing the Coral report page for docs/blong/docs/patterns/blong-model.md; the committed
picture therefore shows the whole table, residue rows included, and the doc says so. Fix the
Editor's report mode to render the params card as editable (or drop the card and make the report
self-filtering) before claiming the feature.

### T-145 — The screenshot tolerance hides drift that is small but meaningful

> _2026-09-24 · core/blong-browser · open · sha256:821d44e7909b_

expect.toHaveScreenshot is configured with maxDiffPixelRatio 0.01 in src/playwright/config.ts: 14400
pixels on a 1600x900 shot. A whole menu group is 772 pixels, so sixteen commander baselines stayed
stale through the change that added the flow realm to the portal and nothing failed - the drift only
appeared when a capture also shifted by 2 pixels or more, which is what redis-keys and k8s-pods did.
The ratio was generous on purpose (cross-machine antialiasing, F-224), so the fix is a policy rather
than a smaller number: an absolute cap (maxDiffPixels of a few hundred) alongside the ratio, a
per-suite override where small areas matter, or a stricter comparison in the suite that owns the
chrome. Whichever is chosen, the baseline set was swept with the tolerance at zero and is accurate
now; leaving the ratio at 1% means the next such change can hide the same way.

### T-164 — Portal.tableRowClick cannot match a real table cell id

> _2026-09-27 · core/blong-browser · open · sha256:15e840a9d0b9_

Portal.tableRowClick(fieldName, rowIndex) in core/blong-browser/src/playwright.ts builds its locator
as getByTestId(`${fieldName}-${rowIndex}`), but a table cell's id is built by TableWidget as
`${tableId}-${rowIndex}-${field}` (TableWidget.tsx, cellId in the body renderer). No spec calls the
method, so nothing fails; it is a stale public API that would fail for the first caller. Fix by
taking the field as well — the table id and the row index are not enough to identify a cell — and
cover it with a test that clicks a known cell of a browse table, or delete the method and let
callers use getByTestId directly. The docs and the blong-playwright skill were corrected to state
the real id shape rather than the method.

### T-193 — Editor features page: three sections cannot be photographed yet

> _2026-10-01 · core/blong-browser · open · sha256:54ec648178e9_

Sections 11 (Polymorphic Layout / typeField) and 13 (File Upload's transport) describe features that
are not implemented, so `Editor/TypeField` is a stub and no story uploads a file; section 14 (Event
Bus Integration) has no visual state to photograph. Give each a picture when the feature lands, or
when a story shows it (the `Editor/Events` story's computed total is the closest thing to one).

### T-288 — The page-capture helpers mask but cannot redact

> _2026-10-10 · core/blong-browser · open · sha256:57e009a94a87_

`openPages` (in `pages.ts`) and the doc-capture helper (`docs.ts`) still express a volatile value
only as `mask`, an element box. They deserve the same `redact` option the model helpers now take: a
documented page whose captured row carries a minted id wants that id hidden while its column, its
label and the shape of the table stay in the picture. Each is a list of patterns applied before the
capture, so it is a few lines per helper; it was left out of this change because only the model
helpers were asked for.

### T-332 — The shared screenshot budget can hide a wrong baseline

> _2026-10-12 · core/blong-browser · open · sha256:7af28cd7a087_

The default in `defineBlongConfig` is `toHaveScreenshot: {maxDiffPixelRatio: 0.01}`, a share of the
image rather than a size, and on a 1600x900 viewport that is about fourteen thousand pixels.
Measured on the deployment page: the difference between a baseline showing an error dialog over an
empty table and the healthy page listing a ready Deployment is 12316 pixels, 0.86 percent — inside
the budget, so the suite stayed green for a day against a baseline anyone would call wrong (F-507,
and the realm workaround is D-534). Every suite that relies on the default, including the realm own
`blong-dev playwright` runs, can be blind in the same way, and the budget is what makes it invisible
rather than the miss. Next: consider a noise-sized default (`maxDiffPixels`) with redaction as the
documented answer for content that legitimately moves, or at least a warning when a comparison
passes with a diff close to the allowance, since that is exactly the state a stale baseline
produces.

### T-368 — TestRun phase 1 leftovers

> _2026-10-18 · core/blong-browser · open · sha256:7a105a906feb_

Open after the first Storybook milestone: add group bands to the dependency graph; expose the replay
as a reusable FixtureRunSource instead of the story-local useReplay; replace the hand-authored
fixture with a recorder that writes the recording format from a real run. Theme variants were
explicitly left out of scope by the review. The component, stories, tests and the progress checklist
are in core/blong-browser/src/components/TestRun, and the plan is
[#297](https://github.com/feasibleone/blong/issues/297).

### T-409 — Set the formatting layers from config and the profile

> _2026-10-25 · core/blong-browser · open · sha256:6a946f6c3ad7_

Nothing in the app currently calls `setFormat`, so the user and system layers stay empty and every
value formats from the language default. Wire the system layer from the suite/realm/portal
configuration at start-up, next to where the app already registers translations and the PrimeReact
locale, and load the user layer with the profile so a person's preference survives a reload; the
profile is `realm/blong-access`, and the setting belongs in the same record that already carries the
language. The two stories `FormattingSystem` and `FormattingUser` in
`src/components/Editor/stories/TableColumns.stories.tsx` show the shape the layers take once set.

### T-410 — Format reports, Text and the date range through the shared formatter

> _2026-10-25 · core/blong-browser · open · sha256:c4466be372dc_

`formatValue` is now reached only by `TableWidget`, through the `useFormatValue` hook. The report
viewers (`src/viewers/`), the `Text` component used with `translation: true`, and
`src/components/DateRange/DateRange.tsx` still format on their own: the report path has its own
branches and the date range builds a compact `toLocaleString` label with two-digit parts regardless
of the resolved locale. Route each of them through `useFormatValue` so a report cell and a filter
label agree with the table they came from, and give the date range's compact presentation its own
preset rather than a second implementation.

### T-436 — The resource half of the seed writer has no writer left

> _2026-10-26 · core/blong-browser · open · sha256:4d1f4d371c42_

The browser no longer sees an untranslated record name, so report.missingResources is never filled
and the translation half of the Playwright seed writer has nothing to write: the
bg-coreTranslationSeed.yaml file is authored content now. Either delete the resource path from
playwright/translate.ts (collect.ts, ISeedReport, the run summary line and the seed option) or give
it a reader, for example the untranslated-strings page listing resources without a translation in
the active language, which the database can answer. Decide before the next harvest run is
documented.

### T-437 — A five second table wait flakes under parallel load

> _2026-10-26 · core/blong-browser · open · sha256:2d6917091150_

waitForTableData bounds its row wait by BLONG_ELEMENT_TIMEOUT, five seconds. With four Playwright
workers on a loaded machine the edit sport category test timed out on the browse table once and
passed when re-run alone. Raising the budget would slow every spec that legitimately has nothing to
show; consider a separate, longer timeout for the data wait, or making the guard distinguish "still
loading" from "never rendered" so the failure names the real cause instead of a bare locator
timeout.

### T-438 — The harvest records record names as label keys

> _2026-10-26 · core/blong-browser · open · sha256:cb3fbad12b2a_

The first working harvest run added 85 empty keys and about a dozen of them are not labels: test
record names (ENT-PLAY-SP-01 Sport and its siblings), a page title composed from a record name
(Browser Athlete followed by a timestamp), and document titles a spec created (European Championship
Protocol, Olympic Quota Confirmation 2024, Coach Certification Register Extract). They arrive
because useTranslate records whatever string it is handed, so a component that passes a record name
into it makes data look like a label. Find those call sites (Deck tab titles, card headers, anything
title-shaped) and give them a way to render a value without translating or recording it, then re-run
the harvest and commit only the genuine gaps such as Observe, Test runs, Sign out and the Browse
page titles. The seed was restored rather than committed with the leaks.

### T-605 — Cheaper Playwright boot: run the specs against a bundled build

> _2026-11-03 · core/blong-browser · open · sha256:33b8eb24e9dd_

The harness exists and has run in CI (2026-11-03, marine, median per leg): dev 3658 ms, dev + trace
4519 ms, build 2678 ms, with the same 272 scripts on the dev legs and 107 on the build legs. The
whole difference sits in loading and mounting the app — `goto` 633 against 215 ms and `boot` 2602
against 1911 — while `submit` (298 against 283) and `menubar` (245 against 238) barely move, because
they wait on the gateway rather than on modules. So a bundled app is worth about 1 s per test on a
CI runner, against 45 ms on a warm laptop: the cost is CPU-bound parsing, which a slow runner pays
and a fast one does not. Collecting a trace costs about 860 ms per test, which is what every failure
pays.

The decision this feeds is the author's and is still open: asked on 2026-11-03, answered away, so no
route was taken. The three are Serve a build to the CI Playwright run, which saves about 1 s per
test and costs one build per run — net positive beyond roughly twenty specs — but breaks both the
browser V8 coverage that maps dev-server URLs to source (a build needs source maps and a second
mapping in `coverage.ts`) and the `integration` intent's rerun in place; pre-bundling the browser
package in the app's dev config (`optimizeDeps.include`), which cuts the 93 package modules a dev
boot fetches without leaving the dev server, at the price of hot reload for that package in an app's
dev loop and a risk of a second copy of its React contexts; and accepting the cost, which keeps
a 3.7 s test and a simple runner. Do not choose one on the way past — the runner shape is the
author's call.

### T-612 — The sherpa engine is untested against a real module and model

> _2026-11-04 · core/blong-browser · open · sha256:1f0c33728e07_

The browser runtime exists now: `core/blong-browser/public/speech/sherpawAdapter.js` implements the
engine's contract on top of sherpaw, a WebAssembly build of sherpa-onnx published as ES modules with
its own `asr.wasm`. Run in Storybook against the real Bulgarian model it got all the way to the
microphone: the runtime imported (13.8 MB wasm), the four model files were fetched and written into
the emscripten filesystem (73.6 MB), and a recogniser was constructed from them — `getUserMedia`
then failed because this machine has no microphone, which is the only step left to try on a laptop.
Two things to know before the next attempt: the adapter caches model files by URL and the engine
caches one recogniser per config, because a **second** recogniser over the same 73 MB doubled the
heap and took the tab down when a probe built one; and the model is loaded before the microphone
opens, so a slow first phrase is a download rather than a hang. Serving the adapter needs
`.storybook/main.ts` to keep the `public/` static directory; a deployment serves the same file from
its own origin and names it in `portal.feedback.speech.sherpa.module`.

### T-901 — Re-measure the Playwright boot and page costs on CI

> _2026-12-04 · core/blong-browser · open · sha256:b39cfb8fb2a5_

Where a Playwright run spends its time, from run #742 of `Build`: the whole `Run Tests` operation is
throughput bound — 58 operations, 32 minutes with `--parallelism=2`, and the sum of the operation
times is about twice the wall time, so shortening one package helps only by what it removes from the
total. The three slowest are `realm/blong-sport` (12 m 8 s: 667 s of Playwright for 138 tests),
`realm/blong-access` (5 m 19 s: 291 s for 32 tests, `workers: 1` on purpose) and `realm/blong-party`
(4 m 2 s: 182 s for 18 tests). The six slowest single tests are all in
`realm/blong-sport/test/bgModels.play.ts` at 23 to 47 seconds, and they were the last file booting
per test: the fixture now shares one session and resets the translation collector per test
(`@@D-1094`).

That change is measured locally, where the file went from 1.1 m with two retries to 34.8 s with
none, and its harvest output is byte-identical to the per-test run's. What is left is the per-page
cost — a screenshot compare plus a 350 ms search debounce each — and the boot, which is what serving
a build would remove. That route is `@@T-605` and stays the author's decision: it also breaks the
browser V8 coverage mapping and the `integration` rerun. The next measurement to take is therefore
on CI, where the boot is worth about a second a test rather than a warm laptop's 45 ms; the
instrument is `demo/blong-marine/test/latency.play.ts`, which prints dev against build per boot and
runs there unconditionally.

### T-1606 — Add WebAuthn browser helpers and passkey auth orchestrators

> _2026-12-26 · core/blong-browser · open · sha256:ba0300a749eb_

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

Add `src/lib/webauthn.ts` with `isPasskeySupported()`, base64url ↔ `ArrayBuffer` conversion,
`getPasskeyAssertion(options)` and `createPasskeyCredential(options)` wrapping
`navigator.credentials.get` / `create`, and serialization of `PublicKeyCredential` to the JSON shape
`@simplewebauthn/server` expects (`id`, `rawId`, `type`, `authenticatorAttachment`,
`clientExtensionResults`, and the response's `clientDataJSON`, `authenticatorData`, `signature`,
`userHandle`, `attestationObject`, `transports`). Add unit tests with a mocked
`navigator.credentials`. Extract the post-login application of token, permissions, profile, language
and app-store state from `orchestrator/auth/authLogin.ts` into a shared helper, then add
`orchestrator/auth/authPasskeyLogin.ts` (options → assertion → verify → apply session) and
`orchestrator/auth/authPasskeyRegister.ts` (registration options → credential → add), returning the
same `{step, token?, error?}` result shape `authLogin` uses.

- verify: `cd core/blong-browser && npm run test -- src/lib/webauthn.test.ts && blong-dev lint`

### T-1607 — Add the passkey sign-in button to the Login screen and App wiring

> _2026-12-26 · core/blong-browser · open · sha256:604096993d6d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

In `src/components/Login/Login.tsx` add a
`passkeyLogin?: {onPasskey: () => Promise<void>; label?: string}` prop: when supplied, render a
secondary "Sign in with a passkey" button below the password form (keeping the existing form, OTP
and new-password steps), show its loading state and surface errors in the existing error area; add
the matching styles in `Login.css`. Extend `Login.test.tsx` and the Storybook story for the passkey
variant, and add the new strings to `src/i18n/bundled.ts` with the i18n test updated. In
`src/components/App/App.tsx` and the config type in `src/context/BlongContext.tsx` add
`login.passkey?: boolean`; when it is true and `isPasskeySupported()`, pass `passkeyLogin` calling
`handler.authPasskeyLogin({}, {})` and surface a failed result as an error.

- verify: `cd core/blong-browser && npm run test -- src/components/Login/Login.test.tsx`
- verify: `cd core/blong-browser && npm run test -- src/i18n/i18n.test.ts`
- verify: `cd core/blong-browser && blong-dev lint`

### T-1619 — Verify mermaid rendering and Allure reports on dompurify 3.5.2

> _2026-12-26 · core/blong-browser · open · sha256:0e1460ae1593_

Planned in [the plan](https://github.com/feasibleone/blong/issues/625).

After the `allure` upgrade the only dompurify resolutions are on the clean 3.5.x line:
`mermaid` 12.3.0 (`^3.4.17`) and `@allurereport/web-commons` 3.34.1 (`^3.5.0`) both take 3.5.2, with
no 3.4.1 copy left. Run the Markdown/mermaid tests and `src/browserBundle.test.ts`, and generate a
small Allure report through `core/blong-allure` (or `tools/blong-dev` report) to confirm the HTML
report is produced and sanitized rendering still works. Keep the existing `mermaid: 12.3.0`
override; do not move to mermaid 13 in this plan.

- verify: `cd core/blong-browser && node --run test -- src/browserBundle.test.ts`
- verify: `cd core/blong-browser && node --run test -- src/components/Markdown/Markdown.test.tsx`

### T-1679 — Expose the portal feedback settings in the configuration editor

> _2026-12-27 · core/blong-browser · open · sha256:28fc1a92ff54_

The browser portal's feedback settings (`ui.portal.portal.feedback.*`) are a configuration candidate
deferred from the configuration editor: `useFeedbackConfig` reads the static portal config and the
composed feedback config, but the served browser document is not merged into it. Unblocked by
merging the browser document's `ui.portal.portal.feedback` slice into `useFeedbackConfig`, then
adding those paths to `uiConfigModel`.

### T-1680 — Expose structured portal languages and home settings in the editor

> _2026-12-27 · core/blong-browser · open · sha256:5801a5bfa9fc_

The browser portal's `ui.portal.portal.languages` (an array of language entries) and
`ui.portal.portal.home` (an action object) are configuration candidates deferred from the
configuration editor: both are structured values the current editor has no widget for. Unblocked by
a form widget that edits an array of language entries and an action object, then adding those paths
to `uiConfigModel`.

## Done

### T-367 — Test UI phases 2-4: runner, host, Playwright

> _2026-10-18 · core/blong-browser · done · sha256:924a0e8701a8_

The Test runs console is complete: browser-local runs, the picker and catalog guard, the polling
source and registry, server-hosted runs through realm/blong-test, source pointers and the Playwright
captures. The browser page calls backend/test.run.\*; the backend adapter strips the prefix and the
gateway validations reach the blong-test testDispatch port. The access spec captures the session and
authorization browser flows and the server-hosted login flow. Seeded test-run actions (skipAuthorize
removed), bounded results, unload cancel and visual baselines are also complete. Optional follow-ups
are the stateful server scenarios and a result-redaction policy.

### T-369 — Resolve TestRun source pointers from a real run

> _2026-10-18 · core/blong-browser · done · sha256:5cf301bbafe1_

Resolve the TestRun source pointers from a real run instead of the hand-authored fixture. The test
executor or test layer must record the step's `sourceLocation` and each assertion's message and
`source` (file, line, column, symbol) into `assertionLog`, so the bottom details panel can link
them; the UI and the link rules are in @@D-573.

Decide how an assert helper passes its source through the chain step and how a browser-local run
captures it; do not hard-code paths.

A step source pointer now falls back to its first assertion source (real file/line/column);
assertions already capture their own stack. Covered by the browser source test.

### T-401 — File cells with download links in a table

> _2026-10-25 · core/blong-browser · done · sha256:bcb9d91b503b_

File body and file editor: a stored file value (a name, a url, or `{name, objectURL}`) renders as a
link when the column sets `widget.download`, using `basePath` and `pathField` (default `hash`) to
build the URL from the row; without `download` it lists the names. Ask the owner what a stored file
value looks like in blong before wiring the editor, since no realm stores files yet (T-390 is the
document-files todo in the sport realm).

A file cell lists its names, and with widget.download it links each one from the item's own url or
basePath + the row's pathField; the editor hands back the chosen files. Verified by unit tests; a
realm has to store files before it matters (T-390).

### T-402 — Sort a form table and filter its options by a sibling value

> _2026-10-25 · core/blong-browser · done · sha256:5289034ed8e6_

Sorting: the list mode already sorts through the server, while a table whose value is a form array
ignores the sortable flag, so wire onSort to a local sort of displayRows. Option filtering: a
dropdown column should narrow its options by a sibling value and an optional matcher, which is the
same idea as the cascaded parent the sport realm needs (T-399) and is the cheapest way to get there.

A form table sorts on screen without touching the stored order, and optionsFilter (or parent)
narrows a pick-list to the row it belongs to, in the cell editor and in a form dropdown.

### T-403 — Route table cells through Text and the shared value formatter

> _2026-10-25 · core/blong-browser · done · sha256:ca46f8debbd6_

A cell renders raw strings and `toLocaleDateString`/`toLocaleString` today, while the rest of the UI
formats dates and numbers through the formatter the portal already provides. Wrap the body in the
Text component when the column asks for translation and pass `formatOptions` (date, time, dateTime,
currency, percent) to one shared formatter, so a table and a form show the same value the same way.

lib/format.ts formats date, time, number, currency and percent through Intl with the column's
formatOptions, keeping the numeric defaults the old toLocaleString produced; translation routes a
text cell through Text.

### T-404 — Render a changed value beside its old one in a table

> _2026-10-25 · core/blong-browser · done · sha256:7aac93427335_

The `compare` column: when the row carries the old value in a second field, the cell shows both, the
new in one colour and the old in another, instead of only the current value. Useful for an audit or
an import preview; decide where such rows come from before building a view on it.

A column naming widget.compare shows the value the cell had under the current one, both through the
same body; unit-test covered.

### T-405 — Add radio and select-table-radio cells to a table

> _2026-10-25 · core/blong-browser · done · sha256:6679a4572f61_

Implement two cell types this table lacks: `radio`, a disabled radio showing a single boolean, and
`select-table-radio`, which toggles a row-flag and writes it back through the row editor while
honouring a selection set. Add both once a model needs one, and decide then whether the flag write
belongs in the row edit or in a direct commit like the cycle cell.

radio reads one boolean and refuses to write when the table is read-only; selectTableRadio is a new
WidgetType committing directly, like a cycle cell, rather than through external selection set.

### T-406 — Edit a table cell without switching the row to edit mode

> _2026-10-25 · core/blong-browser · done · sha256:12f95ffff209_

ut-prime carries an `inlineEdit` mode where a cell edits in place and commits on change, with the
row keyed by the column index rather than by the row key — no pencil column and no row-edit state.
Our table edits through PrimeReact row editing, whose copy is what `onRowEditComplete` merges, so an
inline mode needs its own commit path: write the value straight into the form array like the cycle
cell does, and keep the dropdown label and `lookup` writes with it. Decide whether a cell opts in
per column or the table does.

InlineCellEditor renders the editor as the cell in a table declaring widget.inlineEdit; the commit
writes the value, its label and its lookup fields into the form array, and the cell holds the typed
text until the commit returns. Covered by two widget tests and the InlineEdit story.

### T-420 — Bundle default translations and compose dictionary layers

> _2026-10-25 · core/blong-browser · done · sha256:72ffa00e3316_

Add src/i18n/bundled.ts with the pre-session dictionary, compose the active dictionary as bundled
then portal translations then the database bundle, and add translationBundle, resourceTranslations,
setTranslationBundle, languageActivate and setTranslationLoader to appStore. Read the two reader
method names from the merged portal config, extend IPortalConfig with translation.load, and activate
after authLogin and authSessionGet. Mark html data-language so a test can wait instead of guessing.

Bundled dictionary, three-layer composition, setTranslationBundle, setTranslationLoader and
languageActivate are in appStore; App registers the loader from portal.translation.load and
activates after login and restore. Evidence: 10 i18n unit tests pass, including composition order,
one load per language and a failing loader leaving the bundle intact.

### T-421 — Translate dropdown options and generated page titles

> _2026-10-25 · core/blong-browser · done · sha256:bf78c93b19c7_

Add useOptionLabel and useResourceLabel and apply them in DropdownWidget, DropdownTreeWidget,
MultiSelectWidget, MultiSelectTreeWidget, MultiSelectTreeTableWidget, SelectTableWidget,
widgets/table/model.ts, useTableDropdowns and the Card list renderers, translating option labels
before filtering so search matches what the reader sees. Replace the direct translations reads in
Card and primereact index with the hooks. Keep party-backed dropdown labels untranslated because
they are proper nouns.

useOptionLabel and useResourceLabel translate dropdown options before filtering, multi-select chips,
table cells (translatedLabel) and card titles; portal menu labels and report titles go through
useTranslate. Evidence: widget, card, form and portal/report suites pass (143 tests).

### T-422 — Move untranslated strings onto Text and useTranslate

> _2026-10-25 · core/blong-browser · done · sha256:434b6ee013ff_

Walk the inventory the plan recorded (section 7 of
[#295](https://github.com/feasibleone/blong/issues/295)) and put every literal or computed visible
string through Text or useTranslate at its render site, including aria-label, title, placeholder,
tooltip and empty messages. Cover Editor, Commander, Explorer, Report, Deck, the Login family,
Error, LanguageSwitcher, ThemeSwitcher and the TestRun family. Wrapping adds a span, so refresh the
English baselines in the same change and review them.

Toolbars, placeholders, empty messages and headings now translate through useTranslate at the render
site: Editor toolbar, Commander, Explorer, Report, Deck,
Login/LoginPopup/SelfRegistration/OAuthCallback, LanguageSwitcher and ThemeSwitcher; Error and
LanguageSwitcher button labels already went through the Button wrapper. Evidence: 52 Editor tests
and 702 blong-browser tests pass, the ValidationBG story expects the translated toolbar name, one
English sport spec (16 tests) and the 46-test Bulgarian spec still match their baselines, and the
skill plus i18n doc no longer claim the toolbars are untranslated.

### T-423 — Add the rendered-string collector

> _2026-10-25 · core/blong-browser · done · sha256:6ad47c00a77c_

Add src/i18n/collect.ts with a module-level Set, a start and stop switch, recording from useText and
the option helper, and a report method returning the language, the rendered keys and the missing
keys. Expose it on window only when collection is enabled by an init script or by the portal
translation.collect flag. Unit test the missing rule including empty values. Keep the module free of
node builtin imports.

src/i18n/collect.ts records rendered keys from useText and useTranslate, publishes
window.\_\_blongI18n for tests, and reports the unanswered keys. Evidence: the collector describe
block passes, including the empty-value rule and the disabled state.

### T-424 — Write Playwright translation seeds safely in parallel

> _2026-10-25 · core/blong-browser · done · sha256:e63aeedf8866_

Add blongLanguage and blongTranslationSeed to the Playwright fixture and defineBlongConfig. Each
test writes its own pending file under a run token created in globalSetup, atomically via a
temporary file and rename, and only globalTeardown merges into the seed, re-reading it under an
advisory lock just before an atomic write. Refuse to harvest when a shard is configured. Add
translate.ts with pure parse, merge, sort and serialize functions plus tests for duplicate keys,
existing empty lines and a concurrent teardown.

blongLanguage and blongTranslationSeed fixture options, per-test pending reports, a run token in
globalSetup and a locking globalTeardown that merges and sorts. Evidence: 8 unit tests on
translate.ts, and the 46-test Bulgarian run used the fixture path.

### T-425 — Add the untranslated-strings page

> _2026-10-25 · core/blong-browser · done · sha256:4be4be23fe28_

Add a component handler ui.i18n.missing in blong-browser that renders the collector report for the
current session: key, language and count, sorted, with a button that copies the keys as seed lines.
Reachable from a menu entry only when portal translation.collect is on, so it never appears in a
normal portal. No server call and no persistence; the Playwright writer covers harvesting across
specs.

The untranslated-strings page is a component handler ui.i18n.missing backed by
src/pages/i18nMissingPage.tsx, listed and copied as seed lines, and its menu entry is added by
withTranslationReport only when portal.translation.collect is on. Evidence: 5 unit tests cover the
listing, the copy, the empty state and the idempotent menu entry.

### T-426 — Keep the seed writer out of the app bundle

> _2026-10-25 · core/blong-browser · done · sha256:e87a1b1abdd1_

Prove the seed writer cannot reach the app bundle. Keep translate.ts and the fixture behind the
playwright exports, keep collect.ts browser-safe, and add a test that walks the static import graph
from src/index.ts and fails on a node builtin or a playwright module. Cite the package exports map
in the test comment.

src/i18n/bundle.test.ts walks the static import graph from src/index.ts, fails on a node: specifier,
and asserts the writer is absent and the collector present. Evidence: the test passes and the
package exports keep . and ./playwright apart.

### T-432 — Translate record names in the read, not in the widgets

> _2026-10-26 · core/blong-browser · done · sha256:aa51993446fd_

Remove the resource map from the store and the widget/cell translation, leave useOptionLabel for
static labels, and clear the dropdown registry plus invalidate the queries on a language switch.
Evidence: 702 vitest green and the Bulgarian baselines show translated data.

resourceTranslations, useResourceLabel and translatedLabel's map are gone; LanguageDataRefresh
refetches on a switch; 702 vitest green.

### T-433 — Type the Playwright config's global hooks

> _2026-10-26 · core/blong-browser · done · sha256:d5122e323a1f_

Build globalSetup/globalTeardown before defineConfig and spread them in, destructuring the caller's
own out of the rest. Evidence: get_errors clean on playwright/config.ts.

Hooks are built before defineConfig and spread in; get_errors reports nothing.

### T-461 — Add the feedback slice to appStore

> _2026-10-28 · core/blong-browser · done · sha256:78e2684e5fd1_

active, items and hoveredId plus feedbackActivate, feedbackAdd, feedbackUpdate, feedbackRemove and
feedbackReset, with the draft guard on exit. Unit-test the reducers. Plan section 4.1.

appStore gains IFeedbackDraft {active, items} and
feedbackActivate/feedbackAdd/feedbackUpdate/feedbackRemove/feedbackReset. Covered by
src/feedback/feedback.test.tsx: add is idempotent per target, update patches one item, remove drops
it, activate keeps the draft and reset clears it.

### T-462 — Build the feedback layer, outlines, callouts and submit bar

> _2026-10-28 · core/blong-browser · done · sha256:f8998decc913_

src/feedback with FeedbackLayer, FeedbackOutline, FeedbackCallout, FeedbackToggle, FeedbackSubmitBar
and feedback.css, and the placement solver as a pure function. Unit-test the solver on the four
placements, collision preference and viewport clamping. Plan sections 4.3 and 4.4.

src/feedback holds FeedbackLayer, FeedbackOutline, FeedbackCallout, FeedbackSubmitBar,
FeedbackToggle, feedback.css, the pure placement solver and ids.ts. Vitest covers the solver
(right/left fallbacks, viewport clamping, avoiding a placed box, batch solving), the callout render
and the identifier grammar. 19 new tests, whole suite 721 green.

### T-463 — Publish the model context and add the target hook

> _2026-10-28 · core/blong-browser · done · sha256:6485f7923908_

Editor takes feedbackContext with subject, object and page, publishes it through
FeedbackModelContext and labels its root; the four generated entry files (browse, new, open and
report) pass it, with the report page using the report prefix plus the resolved report id.
useFeedbackTarget, useFeedbackPageTarget and useFeedbackTargetFactory return inert values when the
mode is off. Covered by the target-hook tests in feedback.test.tsx.

### T-464 — Annotate every supported target

> _2026-10-28 · core/blong-browser · done · sha256:988104e94679_

Annotated: Portal menu items (blong.portal.menu with the method as the last segment) and tab headers
(blong.portal.tab plus the tab id), Card body (card plus cardName), FieldRow (field plus baseName)
in both the loading and the normal branch, TableWidget and Explorer column headers (column plus the
field), Text (label plus the English key), and the Editor page root. Every annotation is inert when
the mode is off, and the two header wrappers exist only while it is on, which is why the whole
existing suite of 702 tests still passes untouched.

### T-465 — Freeze the UI with a capture-phase guard and pausable timers

> _2026-10-28 · core/blong-browser · done · sha256:36f46dc5c564_

Install the document listeners only while the mode is active, exclude the callout layer, swallow
Escape outside it and pause the ActionHint and Hint timers. Unit-test that an open panel survives
the activation and a click. Plan section 4.2 and D-659.

guard.ts installs one capture-phase listener set (pointerdown, mousedown, touchstart, click,
keydown) while the mode is active: it stops events on an addressable element and calls
preventDefault, passes `[data-feedback-ui]` through, swallows Escape everywhere else and reports the
clicked element to the layer. Timers: useFeedbackFreeze pauses ActionHint's two seconds with its
remainder, and Hint re-shows a toast with a long fixed life while the mode is on. Tests assert a
click on a target reaches nobody and still reports the element, and that callout events pass.

### T-466 — Capture the screen at submit

> _2026-10-28 · core/blong-browser · done · sha256:7bd16adde619_

getDisplayMedia with preferCurrentTab, a canvas downscale, a JPEG quality ladder and a byte cap, the
overlay hidden through data-feedback-capture, tracks stopped in a finally, and the denied and
unavailable outcomes recorded rather than thrown. Unit-test with a stubbed stream. Plan section 4.5
and D-658.

capture.ts uses getDisplayMedia with preferCurrentTab and selfBrowserSurface, hides the overlay
through data-feedback-capture for the whole capture including the picker, draws the frame to a
canvas downscaled to 1600px, exports JPEG down a quality ladder under the byte cap, and stops the
tracks in a finally. Tests: missing API -> unavailable, NotAllowedError -> denied, and the attribute
is set during the capture and removed afterwards.

### T-467 — Add the menubar switch, the shortcut and the config type

> _2026-10-28 · core/blong-browser · done · sha256:360f11823baf_

Mount the toggle in the App menubarEnd, add the shortcut listener and extend IPortalConfig and
IBlongPortalConfig with portal.feedback. Prove a suite without the block renders the old menubar.
Plan section 7 and D-662.

IPortalFeedbackConfig added to types/portal.ts and to IBlongPortalConfig; App mounts FeedbackToggle
in menubarEnd and FeedbackLayer beside ActionHint; the toggle renders only when enabled and the
permission allows, stops pointerdown so activation cannot close an open overlay, and parses Alt+f
(parseShortcut/matchesShortcut are unit-tested). sport sets the block in index.browser.ts.

### T-468 — Translate every new feedback string

> _2026-10-28 · core/blong-browser · done · sha256:407dad77bfbe_

Wrap the new labels in Text and add the Bulgarian keys to the sport label seed. Verify the label
collector reports no missing key on the feedback surfaces. Plan section 8.

Every new user-visible string goes through Text or useTranslate: the submit bar count uses
params={{count}}, the callout's placeholder and remove title are translated, and the toggle and
discard-confirmation use t(). The Bulgarian keys were added in sorted position to
realm/blong-sport/meta/db/bg-coreLabelSeed.yaml: 1 comment, {count} comments, Discard, Discard the
comments and leave feedback mode?, Feedback mode, Feedback submitted, Remove this comment, Submit,
What is wrong here?.

### T-475 — Cover the feedback primitives with vitest and stories

> _2026-10-28 · core/blong-browser · done · sha256:a28418ce8473_

Store, solver, guard, capture and identifier units, plus a Components/Feedback story set for
inactive, active, three callouts and submitted. Verify npm test and blong-dev lint. Plan section 8.

src/feedback/feedback.test.tsx adds 19 vitest cases across the draft, the identifier grammar,
placement, the guard, the capture, the shortcut, the target hook and the callout;
src/feedback/Feedback.stories.tsx adds a Components/Feedback set (Inactive, Active, Callouts,
SubmitBar, Callout, Outlines). Full package run: 74 files, 721 tests green; tsc --noEmit and
blong-dev lint clean for every changed file.

### T-487 — Path identifiers name the nesting, not a flat suffix

> _2026-10-29 · core/blong-browser · done · sha256:22a82fd3826d_

Replace the dotted suffix grammar with a page id plus slash-separated kind:name segments, so an
identifier reads as the path a person walked:
sport.club.open/editor/card:clubDetails/field:clubShortName/label:clubs. A path context carries the
parent, each addressable component appends its own segment, and nothing may use an array index as a
name. Update the review page, the prose sentence about finding a segment, the stories and the
Playwright spec, and keep targetId inside the 255-character column.

Built: ids.ts carries pageIdOf, segmentOf, appendSegment and shortTargetId; FeedbackPageContext
carries the page, FeedbackPathContext the nesting, useFeedbackNode/FeedbackTarget/Factory compose
from them. Editor, Card, Text, Button, ActionButton, TableWidget, Explorer and Portal now nest, and
the tests in feedback.test.tsx pin the grammar, the badge tail and the nesting.

### T-488 — Buttons and toolbar controls are addressable

> _2026-10-29 · core/blong-browser · done · sha256:6dc928002ba9_

The mode skips buttons, so the most-commented control of all cannot be pointed at. Annotate the
PrimeReact Button wrapper, ActionButton and the Editor's raw toolbar buttons with kind button and a
stable name taken from the action (save, cancel, edit, refresh, design) or the slug of the English
label, never from the visible translated text and never from the array index. The toolbar itself
becomes a named segment so a button reads as editor/toolbar/button:save.

The Button wrapper names a button by its action when the caller has one and by the slug of its
English label otherwise, and publishes its own path so its label reads as button:save/label. The
editor's raw toolbar buttons and ActionButton carry names too, and the toolbar is a step of its own.

### T-489 — A callout is moved, resized, and points at its element

> _2026-10-29 · core/blong-browser · done · sha256:c3c56f870eee_

The solver places each callout once and the person cannot argue with it. Let a drag on the callout's
top bevel move it, a corner handle resize it, and record the box it ends up in; draw a
border-to-border connector with an arrowhead from the callout to the element it is about. Persist
the box as fractions of the capture region so the review page draws it on the picture at any scale,
and show the same connector there. geometry stays in placement.ts as pure functions with unit tests.

placeCallout now leaves a 22px gap so the arrow has length; connectorOf, arrowHeadPoints, moveBox
and resizeBox are pure and unit-tested; the layer keeps boxes in local state, drags the bevel,
resizes the corner and draws one SVG line with an arrowhead per callout. Both boxes are stored as
fractions and the review page draws them with the same border-to-border rule.

### T-490 — The submission picture is cropped to what matters

> _2026-10-29 · core/blong-browser · done · sha256:f11aeb74f63f_

A full-viewport capture carries whitespace that tells a reviewer nothing. Let the person drag a
rectangle over the frozen page before submitting and crop the captured frame to it; anchors and
callout boxes become fractions of that region so the review page overlays them on the cropped
picture without a scale factor. The control lives in the submit bar, the default is the whole
viewport, and a refused or unavailable capture leaves the fractions as the whole viewport.

The submit bar gains Crop/Done/Edit picture; FeedbackCrop is a dashed rectangle that dims everything
outside it and moves or resizes with the same drag helper. captureScreen takes the region, crops the
frame by the surface ratio and stores anchor and callout as fractions of it, which also removed the
review page's shotWidth/1000 guess.

### T-491 — The mode's chrome gets out of the way

> _2026-10-29 · core/blong-browser · done · sha256:c9461d00ae84_

Three small corrections to the overlay. The keyboard shortcut is F2 rather than Alt+f, because Alt
combinations are claimed by the browser and the desktop. An outline badge shows the short tail of
the identifier — the last named segment plus whatever unnamed parts follow it, as
`clubShortName.label` — with the full path in its title attribute, so a badge is readable without
being useless. A callout loses its separate borders: one solid bevel around the text area, thicker
at the top so it reads as the handle it is, with the remove button and the resizer on it and no
identifier line inside.

Default shortcut is F2; the outline badge is `shortTargetId` with the full path in its title; the
callout is one bevelled box — a thick top bevel as the drag handle, a borderless text area, the
remove button and a corner resizer — with no identifier line inside. The same pass settled its
typography and size at article width: a callout is 212 by 128 pixels, set in the theme's font
at 0.72rem rather than the user agent's, which is what removed the clutter the embedded story
showed.

### T-602 — A browse filter on a joined column builds the wrong table alias

> _2026-11-02 · core/blong-browser · done · sha256:e5028093acf0_

A browse column that comes from a joined table cannot be filtered. The Legal Name column of
`sport.club.browse` is read from `party_organization`, and filling its column filter sends
`where sport_club.legalName = ?`, which the database rejects with
`Unknown column 'sport_club.legalName' in 'where clause'` and the page answers with an error dialog.
The query is built from the column's `fieldName`, which names the column rather than the table that
carries it, so a joined column needs its alias. Until it is fixed the feedback spec empties the
table through the browse search box instead (`realm/blong-sport/test/feedback.play.ts`).

Fixed in D-743: the generic find filters a label through the join alias attachLabelJoins reports,
and the sport profile helper qualifies each filter, search column and order term with the table that
carries it (sport.table or the party table). Verified against the sport database: sport.club.find
with filterBy.legalName returns one row where it used to answer Unknown column
'sport_club.legalName'; a new spec (test/clubFilter.play.ts) asserts the UI answer.

### T-603 — Choose how realm baselines stop colliding with the suite that hosts them

> _2026-11-03 · core/blong-browser · done · sha256:225a9fc0c3e8_

The diagnosis is settled (F-680): a realm's Playwright baselines live beside its tests and carry the
package-derived project name, so `demo/blong-marine` and every suite that lists it in
`realmPackages` write one set of files while rendering different menubars.

The fix is a choice the repository owner has to make, because each option changes a different part
of the tree and the baseline capture follows from it.

Option A (preferred): in `defineBlongConfig` give a composed realm project a `snapshotPathTemplate`
that carries the host package, e.g. `portal-home-blong-suite-blong-marine-linux.png` for the suite
run while the realm's own run keeps today's names. Needs the new baselines captured by the
`baselines.yaml` workflow on the runner, not locally (fonts differ, T-123), and a line in the
`blong-playwright` skill next to the `realmPackages` paragraph.

Option C: add the `access`, `blong` and `kustomize` browser children to `demo/blong-marine` so the
demonstration app renders the same menubar as the suite and the shared baseline is honest. Changes
what the demo app is.

Option B: drop `realmPackages` from `suite/blong-suite/playwright.config.ts`. No new baselines, but
the realm's pages stop being exercised inside the suite; `test/portalMerge.play.ts` still covers the
suite's own menu.

Whichever is chosen, also state in the skill that `reuseExistingServer` (on outside CI) lets a
server started by the other package answer a run, which makes an update capture the wrong
application.

Implemented as option C: the marine demo app mounts access, blong and kustomize and declares the
packages, so one portal shell renders in both apps (D-741 in demo/blong-marine).

### T-611 — Enable dictation in a demo suite and refresh its baselines

> _2026-11-04 · core/blong-browser · done · sha256:ad0836a5c7a9_

Dictation is implemented and unit tested in `core/blong-browser/src/feedback` (speech.ts,
useFeedbackSpeech.ts, FeedbackMicButton.tsx) but no suite turns it on, so nothing exercises the
layer wiring in a real browser. Turn it on in one demo suite the way its feedback block is declared
(`realm/blong-sport/index.browser.ts`, `ui.portal.portal.feedback`), add
`speech: {engine: 'webSpeech'}`, then refresh the feedback Playwright baselines in
`realm/blong-sport/test/feedback.play.ts` — the mic button in the callout bevel changes every
callout screenshot. Verify by hand that a click on a target with the microphone already granted
starts listening, that focusing the text area of an existing box does too, and that the interim
caption never lands in the comment text.

Turned on in blong-sport with the webSpeech engine, added a live Dictation story that the app
decorator's own layer drives, and covered the mode with a stubbed-recogniser Playwright test in
feedback.play.ts. The existing captures needed no new baselines because headless Chromium has no
recogniser (D-759).

### T-669 — The reference resolver and `BlobImage`

> _2026-11-14 · core/blong-browser · done · sha256:3570c3f0ea6e_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`src/blob/assetReference.ts` resolves a stored value to a `src`: `blob://<realm>/<key>` becomes
`/a/<realm>/<key>`, an absolute or relative URL is left alone, and an empty value is `null`
(@@D-842). `BlobImage` renders it at the size the caller asks for, falls back to the `thumbnail`
variant, and to the initials of a name when there is nothing to show — the behaviour the account
menu already has.

- verify: `npm run ci-test` in `core/blong-browser` covers the three shapes and a blob URI with an
  encoded key.

`src/blob/assetReference.ts` resolves the three shapes (`blob://<ns>/<key>` -> `/a/<ns>/<key>`, a
URL or relative path left alone, empty -> null) and refuses a reference the contract itself rejects;
src/components/BlobImage/BlobImage.tsx renders the picture, its thumb variant when the record names
one (one blob.blob.get, no state set from an effect), or the initials of a name and finally a
generic person, with the box size and shape kept. deriveInitials moved from AccountMenu into
src/lib/initials.ts so both use one behaviour. The browser build and vitest now alias
@feasibleone/blong/blob to its source. Package: 838 tests pass, ci-lint clean.

### T-670 — The `AssetWidget`

> _2026-11-14 · core/blong-browser · done · sha256:cfe8c560b83d_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`src/widgets/AssetWidget.tsx` — a PrimeReact `FileUpload` that calls `blob.upload.prepare`, `PUT`s
the file to the route it answers, commits, and hands the form the `blob://` reference. An unmount
with no value discards the key it reserved, and so does a failure: a blob nobody references would
sit in the store until the sweep found it (`@@D-840`). The picture comes back through `BlobImage`,
whose record read says what the file is; a pasted link needs no store at all (`@@D-842`).
`assetIcon` and `assetLabel` turn a type, a name or a `data:` URI into an icon and a readable name,
and the field fills the sibling fields its model names from the committed record (`@@D-852`).

### T-671 — Register the widget, translate the labels, write the stories

> _2026-11-14 · core/blong-browser · done · sha256:c93e2ac5ca5f_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`widgetRegistry` gains `asset` and the `WidgetType` union in `core/blong/widget.ts` gains it too,
`schema.widget` accepting `accept`, `maxSize`, `variant` and `download`; the labels go through the
`Text` component and the `translations` store like every other widget (**blong-i18n**). Stories in
`src/widgets/stories/AssetWidget.stories.tsx` cover an empty widget, an image, a PDF and a read-only
value, and the visual snapshots are captured.

- verify: `npm run test && npm run storybook:test` in `core/blong-browser` passes, with the new
  story in the snapshot list.

AssetWidget registered under 'asset'; WidgetType union and IWidgetConfig (namespace, scopes,
variant, accept, maxSize, download) carry it; four labels go through useText and the translations
store. Snapshot exposed two real gaps, both fixed: a data: URI image showed a plain file icon
(assetIcon now reads the media type before the bytes) and the whole base64 printed as the field's
name (new assetLabel shortens a data URI to its type, a reference and a URL to their last segment).
Stories: Empty, Picture, Document, ReadOnly; storybook build indexes all four, the test-runner suite
(37 suites / 157 tests) passes with Widgets/AssetWidget among them, and widgets.test.tsx captures
the three DOM snapshots this repo keeps. Storybook's main.ts gained the same
'@feasibleone/blong/blob' alias vite and vitest carry, since the subpath's default condition points
at a build artefact. 857 unit tests, ci-lint clean.

### T-673 — Group 4 verification

> _2026-11-14 · core/blong-browser · done · sha256:b089efca9896_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

The group is done when a realm's model can name `asset` as a widget and the storybook shows one.

- verify: `npm run ci-test && npm run ci-storybook` in `core/blong-browser`.

npm run ci-test: 84 files, 867 tests pass (the 'Error: no store' line is the expected-failure case
the new scope test prints). npm run ci-storybook: builds, Widgets/AssetWidget among the indexed
stories. A realm's model can name 'asset' as a widget (registry + WidgetType) and the storybook
shows one.

### T-736 — Give the browser platform a vocabulary

> _2026-11-19 · core/blong-browser · done · sha256:b4811735d5a5_

Three level calls remain, all in `core/blong-browser`: `orchestrator/auth/authLogin.ts:36,72` and
`src/model/component/subjectObjectComponent.ts:36`. They are blocked on the **browser half** of the
vocabulary seam, not on the conversion: a page's component reaches no `signal` because `BrowserLog`
carries no `signalFor`, and `load.ts` skips the attacher for the browser platform.

Three changes, in this order. `BrowserLog` gains `signalFor(name, level)` built the way
`LukaotLog`'s is — `signalView` over a registry composed from what packages contributed — writing
through its own logger so a page's records keep the component's name; the loader stops resolving the
attacher to `undefined` for `rootKind === 'browser'`, which is now safe because lukaot's root has no
`node:` import (the reason the skip existed is gone, `@@D-912`); and `core/blong-browser` declares
its names in a `lukaot/` layer, so its orchestrator and component handlers have a vocabulary to
call.

Convert then, with the shapes the other packages use: the login failure as an error or a warn that
names the case, the token warning as its own identifier, and the component warning likewise. Verify
with `blong-dev legacy check` (it must report nothing), `core/blong-browser`'s own suite, and a
browser build of a page that logs — `core/blong-kukum`'s e2e is the one that exercises a real page,
and it is the proof that the attacher does not reintroduce a node import.

Closed: the loader attaches in the browser too, BrowserLog gained signalFor over the contributed
vocabularies, core/blong-browser/lukaot/signal.ts contributes browserLoginTokenMissing,
browserLoginCallFailed and browserModelIncomplete, and the three call sites call them. blong-dev
legacy check reports zero level calls in the tree; the browser bundle test still finds no node
builtin; core/blong-browser 876 tests and blong-kukum 669 (with its real page) pass.

### T-741 — Give the portal a menu entry that opens the log viewer

> _2026-11-20 · core/blong-browser · done · sha256:032af9430d8c_

This becomes the viewer realm's browser layer rather than a separate contribution (D-946): a portal
module in that realm, a component that renders the existing LogViewer from @feasibleone/blong-log,
and a menu entry whose presence the same capability decides (log.viewer.open). The realm's browser
layer already runs in the portal, so it needs no transport of its own: it asks log.entry.find on an
interval instead of holding a WebSocket, which is the trade D-946 records - the reader becomes an
ordinary authenticated request at the cost of the last few hundred milliseconds of immediacy.

What it needs that does not exist yet: the realm (T-740) and its gateway group to read from. Then
the page is small: a browse list, the same component the standalone viewer renders, and the filter
and detail behaviour it already has.

### T-749 — Give the browser a way to read a stream, and the page a wake

> _2026-11-21 · core/blong-browser · done · sha256:73743b9c4806_

The framework serves a stream (`@@D-948` `@@D-949`) and no browser can read one, so the viewer page
still polls at 1s. This is what is in place and what the rest of the path needs.

In place and tested: `readStream` in `core/blong-mle/src/streamRead.ts` — the consumer half, one
place that knows both envelopes, the frame format, the per-frame decryption and the length cap, and
yields **values**. It flattens a batched frame (`STREAM_FLAG_BATCH`) and never assumes one value per
frame, which is what a writer buffering a burst needs. `codec.jsonrpc`'s `send` asks for a stream
when the call carries `$meta.stream` (a string picks the envelope, `binary` for the machine one),
and the browser `adapter.http` now answers `responseType: 'stream'` with `res.body` unread.

The dispatch map, established by reading it rather than guessing: a browser call resolves through
`Remote._findMethod` to `ports.<realm>.request`, which the realm's own
`browser/orchestrator/subject/init.ts` registers; that port is a `orchestrator.dispatch` with
`destination: 'backend'`, and the `backend` port (`adapter.http` extended, `namespace: 'backend'`)
is where `codec.jsonrpc`/`codec.mle` run. So an iterable has to survive the dispatch hop — it is
in-process (`canSkipSocket: true`), and the dispatch port has no codecs, so identity conversions
apply, but that is exactly the kind of thing to prove with the page rather than assume.

What is left. `codec.jsonrpc.receive` must turn a streamed body into values: unsealed it can call
`readStream(response)` directly; sealed it cannot, because the key needs the client's private
encrypt JWK, which lives in `codec.mle`'s closure — so jsonrpc should hand the response to the outer
codec (`{stream: response}`) and `codec.mle.receive` should derive with `deriveStreamKey` from
`resolveKeySpec(config.<encrypt key>)` against the gateway's public encrypt key and the announced
salt, then `readStream(response, {key, info})`. Then the page: `LogViewerSource` gains `subscribe`
beside `load` and the poll stops, proved by the realm's Playwright spec opening the page and seeing
a row appear without waiting for a poll.

### T-753 — The portal names a font it does not ship

> _2026-11-21 · core/blong-browser · done · sha256:b8148f8a2a97_

The portal's font stack names a font it does not ship, so a page that also carries a font face for
it asks the browser for a file it has to refuse. PrimeReact's theme sets --font-family to a stack
containing Roboto, and the log viewer's vendor stylesheet declares Roboto and Open Sans faces that
point at cdn.svar.dev; the browser resolves the page font through those faces and requests six
files, which the deployment's CSP blocks and an offline cluster could not answer. The stylesheet
that carries the faces is @svar-ui/react-grid/all.css, which cannot be dropped for the smaller
style.css because all.css carries 588 widget selectors the viewer uses. Restating the faces as
local-only in gridIcons.css works in the standalone bundle and is dropped by the portal's CSS
pipeline, so the next attempt should either put the faces into the grid's own import path, or take
Roboto out of the portal's --font-family so nothing names a font the bundle does not carry.

Fixed by the entry's second option: the portal's own stack no longer names Roboto. browser.css
redeclares --font-family on body (so the theme cannot outrank it) and its fallback drops Roboto;
Loader.css inherits the page font instead of naming Roboto, and the TestRun and feedback stacks drop
it too. A fourth viewer spec asserts the page asks no third party for a font, and it fails with the
two cdn.svar.dev URLs when Roboto is put back. viewer Playwright 4/4, blong-log 135/135 and 27
visual baselines unchanged, tsc/cspell/eslint clean on browser and log.

### T-758 — Build the TestRun console against the recorded fixture

> _2026-11-23 · core/blong-browser · done · sha256:f6a4dd16dfef_

Phase 1 of the plan: the console as a component, confirmed in the Storybook of `core/blong-browser`
against a rich fixture rather than a live run. It added `src/types/testRun.ts` with the draft model,
the event union and the view props; `src/components/TestRun/` with `TestRun.tsx`, `TestRun.css` and
the subcomponents `TestRunStatusBar`, `TestRunTreeTable`, `TestRunBars`, `TestRunGraph` and
`TestRunDetails`; `testRunModel.ts` with `reduceTestRunEvent`, `deriveTestRun`, `recordingFromRun`,
`replayTo`, `progressTree` and the formatting helpers; and `testRunLayout.ts` with the graph levels
and positions, the tree rows with envelope spans, the ticks and the scale helpers, as pure functions
unit-tested before they were drawn.

The fixture in `fixtures/sessionFlow.ts` was hand-authored from `testSessionFlow` — eleven steps,
two dependency chains, wide parallelism, realistic durations and assertion counts — plus a failure
variant, a pending variant and a dense synthetic variant; the story drives it with a replay (play,
pause, speed, restart). The stories are `Replay`, `MidRun`, `Completed`, `Failure`, `Dense`,
`Collapsed`, `Pending`, `Empty`, `Error`, `Narrow`, `Details`, `Live` and `Page`, and
`TestRun.test.tsx`, `testRunModel.test.ts` and `testRunLayout.test.ts` cover render, selection, the
details panel, log and assertions, source links, keyboard, collapse, failure and the empty state.

The acceptance criteria it met: eleven fixture steps visible without page scroll at 1920x1080; a
selection emphasised in both cards at once; the graph holding exactly the fixture's context edges;
bars agreeing with the ruler with a now marker across every row; a collapsed group keeping its
envelope bar; colours from theme variables only; a details panel that toggles at the bottom and is
not closed by a step change or `Escape`; counters announced politely; reduced motion honoured; and
`npm test` plus lint green for the package.

Recorded while it was built: `@@D-571` (a custom treegrid instead of PrimeReact's TreeTable),
`@@D-572` (parent bars and graph orientation), `@@D-573` (the bottom details panel, log first, and
source pointers) and `@@F-567` (a hidden page throttles the replay clock while the replay is
inspected).

### T-840 — The grid's CDN font faces still load on the deployed viewer

> _2026-11-27 · core/blong-browser · done · sha256:5ea8d8daff9e_

The deployment still logs six font-src violations from the log viewer, reported again on 2026-11-27
against chat.feasible.one. `@@T-753` removed Roboto from the portal's own stack, which was necessary
but not sufficient: the faces themselves never left the page. Reproduced with the deployed
`logViewerPage-DpUP8ug6.css` alone, under `font-src 'self' data:` — the browser attempts all six
cdn.svar.dev files and logs the same twelve messages, with no element on the page naming a family.
`document.fonts` holds twelve faces there: the six vendor ones and the six `local()` restatements
from `gridIcons.css`, so a later `@font-face` with the same family and weight is added rather than
substituted, and a local restatement cannot disarm the vendor face; emitting the local block before
the vendor one behaves identically.

Nothing requests the faces when the page carries no CSP, which is why the fourth viewer spec in
`realm/blong-viewer/test/viewer.play.ts` is green: the dev page has no `font-src`, so an unused face
is never fetched and the assertion is never exercised.

Two ways out. The cheap one is to import `@svar-ui/react-grid/style.css` instead of `all.css`: the
vendor's `dist/index.css` carries no `@font-face` at all (13 KB, 84 `wx-` classes) while
`dist-full/index.css` carries the faces and every widget (380 classes). The 296 classes `style.css`
lacks are the other widgets — calendar, checkbox, radio, slider, tabs, textarea, comments, tasks,
the colour and time pickers, modal, notice, filter builder and editor, toolbar, menubar, avatar and
pager; the viewer renders only the grid, filters rows in its own search box rather than through the
grid's filter row, and does not paginate, so the swap may be enough. Verify with the 27 visual
baselines and the four viewer specs, and watch the generic state classes `style.css` does not carry
(`wx-active`, `wx-error`, `wx-focus`, `wx-pager`).

The other is to keep `all.css` and strip its six `@font-face` blocks at build time — a CSS transform
in `core/blong-browser/src/vite.ts` for the portal and the storybook, and in
`tools/blong-log/build-client.js` for the standalone page — which preserves every selector.
Whichever is taken, the guard spec has to become real: serve the test page with the deployment's
`font-src 'self' data:`, or assert that the built CSS holds no third-party font URL, because the
current spec passes while the deployed page fails.

Fixed by stripping the vendor's six cdn.svar.dev @font-face rules from every build (framework Vite
plugin plus the log viewer's esbuild and Storybook configs); style.css was measured and rejected at
15 of 241 theme variables. The six local() restatements left gridIcons.css, the Storybook stack lost
Roboto and its 27 baselines were regenerated, and the viewer spec now reads CSSFontFaceRules.
Reasons in @@D-1033.

### T-887 — Render comment markdown from a shared browser component

> _2026-12-03 · core/blong-browser · done · sha256:83f32643d397_

markdownProse/markdownBlocks/markdownCode moved into core/blong-browser/src/components/Markdown with
a Markdown.tsx renderer and a classPrefix so the agent page keeps pre.agent-code; the agent page now
mounts it and blong-browser exports it (declarations rebuilt, @speed-highlight/core added and rush
update run); the ticket timeline renders each comment through it. 28 vitest assertions pass (24
moved tap tests converted to vitest, 4 new component tests including a list, a fence and the pending
case); agent realm 35 tests and ticket realm 38 green; lint clean on the component, its test and
both pages.

### T-1077 — Add a server half to blong-browser that answers its configuration

> _2026-12-12 · core/blong-browser · done · sha256:90376c20811b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/505).

`core/blong-browser/server.ts` is a realm whose `config.default` declares
`k8s: {k8sRealmRole: 'companion'}` (carried by every process, so the gateway that serves the page
can answer, and with no Service of its own) and whose `validation` declares the keys it accepts.
`adapter/config.ts` claims `namespace: 'browser'` with `imports: ['browser.config']`;
`adapter/config/browserConfigGet.ts` exports `browserConfigGet` and answers `this.config` (the realm
block); `gateway/browser/browserConfigGet.ts` declares the method with `auth: false`, an empty
`params: type.Object({})` and a result that is a record — `{additionalProperties: true}`, because a
realm adds a key without the framework's schema knowing it. The server entry must not import
`browser.ts` or any React module: the server platform loads layers, and a browser import would drag
PrimeReact into a process that serves JSON.

The answer drops the keys the port itself owns — `namespace`, `imports` and the `databaseSource`
seam — because they configure the loader rather than the deployment (`@@D-1224`). Typecheck the
server half through a narrow include in `tsconfig.json`: `tsconfig.realm.json` does not typecheck
its own sources (`@@F-965`).

- verify: `cd core/blong-browser && blong-dev test` — a tap case loads `server.ts` alone in a Node
  process and asserts the method registers

Landed core/blong-browser/server.ts, adapter/config.ts, adapter/config/browserConfigGet.ts,
gateway/browser/browserConfigGet.ts and the browser subject namespace binding; serverConfig
companion loads the adapter on the server without browser layers.

### T-1078 — Publish the server half so a released artifact carries it

> _2026-12-12 · core/blong-browser · done · sha256:702fc2cc91c5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/505).

`package.json` gains an `exports["./server.ts"]` entry beside `./browser.ts`, and the package's
publish allow-list admits the file — the blob plan's `blob.ts` was declared in `exports` and shipped
to nobody while every test it listed passed (`@@F-746`). No React or browser-only module may be
reachable from `server.ts`, which the publish guard proves by packing the tarball a consumer would
get.

- verify: `cd tools/blong-dev && node --run test -- publishGuard` and `blong-dev publish --dry-run`
  for `@feasibleone/blong-browser`

Exported ./server.ts; npm pack --dry-run includes server.ts, the serverConfig wrappers, adapter and
gateway files; publishGuard passes. Package has no .npmignore so nothing is filtered; blong-browser
is private with .ci-publish and outside the published-tarball guard.

### T-1079 — Merge the build-time, served and database configuration into one document

> _2026-12-12 · core/blong-browser · done · sha256:dc20e1ac9702_

Planned in [the plan](https://github.com/feasibleone/blong/issues/505).

`src/browserConfig.ts` holds `IBrowserConfig` and `mergeBrowserConfig(built, served, database)`, a
pure recursive overlay that ignores absent members and never mutates its inputs.
`src/state/appStore.ts` gains a `browserConfig` slice with `setBrowserConfig`, and
`src/hooks/useBrowserConfig.ts` reads it. `orchestrator/portal/ready.ts` reads `browser.config.get`
once, best-effort — a method-not-found, a 401, a malformed answer or no server half at all leaves
the static document — merges, stores and renders. One call per page load, not one per realm.

- verify: `cd core/blong-browser && blong-dev test` — the merge is unit-tested for overlay, absence,
  `null` and nested objects; a ready test asserts one call and a stored result, and one asserts a
  rejected read still renders

Added src/browserConfig.ts, appStore browserConfig slice, useBrowserConfig and ready.ts one-shot
read; full npm run test in core/blong-browser passes 99 files and 956 tests including merge and
ready tests.

### T-1080 — Take the browser's own server half through a database seam that is empty today

> _2026-12-12 · core/blong-browser · done · sha256:1db532569ecc_

Planned in [the plan](https://github.com/feasibleone/blong/issues/505).

`browser.config.databaseSource` names a method; when non-empty `browserConfigGet` calls it through
`runtime.handler` forwarding `$meta` and merges its answer over the static block, and when empty
nothing is called — no lookup, no log line. The merge order is stated once, in the library:
build-time < static rc < database. `blong-core` is not a dependency but a name in configuration,
exactly as `translation.load.label` names `core.label.list` (`@@D-630`).

The store this seam will reach and the change that points it there belong to `plans/core-config`;
this task builds the seam and leaves it empty, so neither plan implements the other's half
(`@@D-1225`).

- verify: `cd core/blong-browser && blong-dev test` — a port test with a stub source asserts one
  call and that its value wins; one with the key absent asserts no call

databaseSource seam added to adapter config and handler; tests cover empty seam making no call and a
named source called once with and merged over the static block.

### T-1081 — Verify a configuration answer never leaks what the deployment did not publish

> _2026-12-12 · core/blong-browser · done · sha256:7515037d7a8e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/505).

The block is public, so the answer is exactly `browser.config` and nothing beside it: not the
realm's neighbours, not the process's own `srv`/`login`/`gateway` slices, not the rc file's other
keys. The test asserts that shape against a config carrying a password beside it, which is the
mistake a public method must not make twice.

- verify: `cd core/blong-browser && blong-dev test && blong-dev lint`

Handler strips namespace, imports, databaseSource, id and pkg; browserConfigDocument and
serverConfig tests cover the exact answer; sport dev run with overrides returned exactly the
deployment document.

### T-1082 — Read the portal's identity from the merged configuration

> _2026-12-12 · core/blong-browser · done · sha256:e147ed68cfec_

Planned in [the plan](https://github.com/feasibleone/blong/issues/505).

`App` reads `title`, `menuTitle`, `brand`, `theme`, `home` and `languages` from the merged document
instead of the compiled slice, falling back to the compiled value when the server named none — which
is what makes a logo, a title or a theme change without a rebuild. The login screen keeps painting
the static values until the read lands and then updates. The menu is not taken from the document: it
stays the suite's static menu plus the realms' `portalConfigGet` answers.

- verify: `cd core/blong-browser && blong-dev test` — a component test renders with a served brand
  and title, with a served theme, with neither (static), and with the menu unchanged

App reads title, menuTitle, brand, theme, home and languages from the merged document while the menu
stays composed; App tests cover served overlay, static fallback and login screen identity.

### T-1098 — Add the model-composition types and a pure composer to blong-browser

> _2026-12-13 · core/blong-browser · done · sha256:1d5d2dc11450_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

`core/blong/model.ts` gains `pages` and `compose` on `IModelSpec`, the `IModelComposePart` and
`IModelCompose` types, and the resolved spec carries the two fields.
`core/blong-browser/src/model/compose.ts` exports `composeModel(raw, models)`: it takes the
composing model's own `schema.properties[object]` and cards, re-roots them under its subject,
resolves each part by `${subject}.${object}`, places the part's `schema.properties[object]` under
`properties[as]`, re-keys its cards as `<as>.<card>` with `object.` prefixes rewritten to `as.`, and
builds `layouts.edit` as
`{orientation: compose.orientation ?? 'left', items: [own tab, ...part tabs]}`. A part whose model
is absent is skipped. The module imports only types.

- verify: `cd core/blong-browser && npx vitest run src/model/compose.test.ts` — a two-part model, a
  missing part, and a nested field path.

Added pages/compose types to core/blong/model.ts and pure composeModel in
core/blong-browser/src/model/compose.ts; vitest compose.test.ts passes.

Revised after review (D-1273): the compose field was removed;
core/blong-browser/src/model/compose.ts now exports resolveModelReferences, which resolves qualified
card references (`<subject>.<object>.<card>`) in existing layouts and auto-discovers config parts.

### T-1099 — Teach the model aggregator to compose references and honour the page kinds

> _2026-12-13 · core/blong-browser · done · sha256:8d6709cdacd3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

`src/model/component/subjectObjectComponent.ts` first collects the models by `${subject}.${object}`;
a model with `pages: 'none'` registers nothing and gets no menu entry; a composed model applies
`withDefaults` and then replaces `schema`, `cards` and `layouts` with the composer's answer; a
`pages: 'single'` model registers only `open`. `src/model/menu.ts`'s `menuLeaf` names
`<subject>.<object>.open` for a single model and the browse method otherwise.
`core/blong-mock/defaults.ts` defaults `pages: 'all'`, passes `compose` through, and `modelWarnings`
skips the paged-sort warning when there is no browse page.

- verify: `cd core/blong-browser && npm test` — the aggregator registers no browse page for a part
  model and one open page for a single model.

Aggregator composes referenced parts, honours pages none/single/all, and defaults/menu warnings
updated; browser 936 tests pass.

Revised after review (D-1273): the aggregator resolves card references in existing layouts (e.g.
editThumbIndex.items.widgets) and auto-discovers object:'config', pages:'none' models for the
editor; there is no compose field.

### T-1100 — Use the composed schema in the generated open page instead of the server's

> _2026-12-13 · core/blong-browser · done · sha256:5183968cddd7_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

`src/model/component/subjectObjectOpen.ts` (and the new/open path where a composed model can be
created) skips `blong.handler.subjectObjectSchema` when the model is composed and uses
`model.schema` as the complete schema; otherwise it keeps the merge. The single page passes no
`loadParams`, so `core.config.get` is called with `{}`, and its save calls `core.config.edit` with
the form value.

- verify: `cd core/blong-browser && npm test` — a composed page resolves its fields from the model
  and makes no `subjectObjectSchema` call.

Composed open page uses the composed schema without subjectObjectSchema and single pages pass no
loadParams; browser tests pass.

Revised after review (D-1273): a pages:'single' model uses its model schema directly without
subjectObjectSchema and passes no loadParams; the compose test moved to that signal.

### T-1101 — Prove the composition with a part-only and a two-part model

> _2026-12-13 · core/blong-browser · done · sha256:9dcd4481c604_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

`src/model/compose.test.ts` (vitest) pins: a `pages: 'none'` part contributes its schema and cards
under its alias; two parts produce two tabs in declaration order with `orientation: 'left'`; a
missing part produces no tab and no throw; a nested field path is prefixed; the composing model's
own card is the first tab; a card left out of a part's schema is filtered by `useLayout`'s existing
rule, not invented.

- verify: `cd core/blong-browser && npm test` and `cd core/blong-browser && npx tsc --noEmit`.

compose.test.ts pins part aliases, two tabs, missing part, nested paths, own first tab and schema
filtering; all 7 cases pass.

Revised after review (D-1273): compose.test.ts now pins qualified card references in
editThumbIndex.items.widgets, missing references dropped, config auto-discovery and schema
filtering.

### T-1160 — Give portal toolbar buttons a download flag backed by the handler result

> _2026-12-14 · core/blong-browser · done · sha256:94cb0820b1a6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/516).

Add `download?: boolean` to `IToolbarButton` in `core/blong/widget.ts` (with a short comment on the
result contract). In `core/blong-browser/src/components/ActionButton/ActionButton.tsx`, capture the
result of `perform`/`call` and, when `download` is true, download `{filename, content, contentType}`
via `URL.createObjectURL(new Blob([content], {type}))` and a temporary anchor; fall back to a
generated filename and show the failure hint when content is absent. Keep existing
action/method/confirm/refresh behaviour unchanged. Add cases to `ActionButton.test.tsx` (with
URL/Blob stubs) for successful download filename/type/content and for a result without content
failing without a download. Update the widget type tests/build if needed.

- verify:
  `cd core/blong-browser && node --run test -- src/components/ActionButton/ActionButton.test.tsx`
  and `cd core/blong && node --run ci-lint`

download flag on IToolbarButton and ActionButton Blob download with tests; browser tsc and vitest
pass

### T-1194 — Make blong-browser markdown parsing linear for fences and inline spans

> _2026-12-17 · core/blong-browser · done · sha256:0a35a68d7b3d_

Fix the 8 `js/polynomial-redos` findings in `core/blong-browser/src/components/Markdown/`: `FENCE`
in `markdownBlocks.ts` (lines 43, 55, reused 2 hits) and `HEADING`, `BULLET`, `NUMBERED` and the
inline alternation in `markdownProse.ts` (lines 49, 100, 140, 141, 149, 150). Trim leading
indentation once and match against `[  ]*` disjointly; replace the overlapping inline alternation
with a single-pass tokenizer or disjoint scan. Preserve rendered block and inline spans. Add
pathological tab/`$`/bracket/asterisk inputs to `markdownBlocks.test.ts` and
`markdownProse.test.ts`.

- verify: `cd core/blong-browser && npm test -- src/components/Markdown/markdownBlocks.test.ts`
- verify: `cd core/blong-browser && npm test -- src/components/Markdown/markdownProse.test.ts`

Replaced markdown fence/heading/list/inline regexes with linear scanners; markdown tests pass.

### T-1195 — Make blong-browser asset, explorer, feedback and latency regexes linear

> _2026-12-17 · core/blong-browser · done · sha256:231070e770e7_

Fix the 4 `js/polynomial-redos` findings in `src/blob/assetReference.ts` (line 45, trailing
slashes), `src/components/Explorer/Explorer.tsx` (line 183, template placeholder match),
`src/feedback/ids.ts` (lines 64-69, slug hyphen handling) and `src/playwright/latency.ts` (line 212,
trailing `#\d+`). Use suffix loops for slashes and hyphens and bounded scans for placeholders/leg
labels. Add long-input assertions to `assetReference.test.ts`, `Explorer.test.tsx`,
`feedback.test.tsx` and `latency.test.ts`.

- verify: `cd core/blong-browser && npm test -- src/blob/assetReference.test.ts`
- verify: `cd core/blong-browser && npm test -- src/components/Explorer/Explorer.test.tsx`
- verify: `cd core/blong-browser && npm test -- src/feedback/feedback.test.tsx`
- verify: `cd core/blong-browser && npm test -- src/playwright/latency.test.ts`

Replaced asset/explorer/feedback/latency regexes with linear loops; browser tests pass.

### T-1278 — Render link widgets in browse table cells

> _2026-12-17 · core/blong-browser · done · sha256:a7e5469bf8b1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/542).

Add a `link` case to the table body renderer so a `widget.type: 'link'` column draws an anchor with
the widget's label, `target="_blank"` and `rel="noopener noreferrer"`. Accept the absolute URLs
`LinkWidget` already accepts and root-relative same-origin paths such as `/documentation/core`;
reject protocol-relative `//` and non-URL text as plain text. Extract a shared URL classifier from
`LinkWidget` if that avoids two rules. The same `renderBody` path is used by the card grid view, so
the link renders in both table cells and cards. Test an absolute URL, a root-relative path, a
rejected value and an empty cell.

- verify: `cd core/blong-browser && blong-dev test`

Added shared linkHref classifier, LinkWidget uses it, and table cells render link/widget anchors
with target _blank and rel noopener noreferrer; covered by LinkWidget.test.tsx and widgets.test.tsx.

### T-1282 — Add a card grid view to TableWidget

> _2026-12-17 · core/blong-browser · done · sha256:7ad96e577208_

Planned in [the plan](https://github.com/feasibleone/blong/issues/542).

Add `view?: 'table' | 'grid'` to `IWidgetConfig` in `core/blong/widget.ts`. In
`core/blong-browser/src/widgets/TableWidget.tsx`, when `view === 'grid'` on a read-only or list
table, render the visible rows through PrimeReact `DataView` as a responsive grid of cards instead
of `DataTable`; each card shows the declared columns as label/value pairs using `renderBody` and the
same field schemas, so link, date, select and formatted cells look the same. Keep the existing
toolbar, search, pagination and selection; clicking a card selects its row and the card grid reuses
the selection state. Editing tables stay in table view because a card has no row editor; document
that rule beside `view`. Add `.blong-table-grid` and `.blong-table-card` styles similar to
Explorer's grid cards, a Storybook story with model-like columns including a link, and tests for
card rendering, selection and search/pagination. The API docs model is the first consumer.

- verify: `cd core/blong-browser && blong-dev test`

Added IWidgetConfig.view, TableWidget grid cards via PrimeReact DataView with
selection/search/pagination preserved, TableWidget.css, a Storybook story and widget tests; editable
tables remain table view.

### T-1285 — Resolve a related model's schema, cards and layouts into the host model

> _2026-12-18 · core/blong-browser · done · sha256:8b8f567886b6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

Extend `resolveModelReferences` in `core/blong-browser/src/model/compose.ts` (and the model map
built in `subjectObjectComponent.ts`) so a detail declaration resolves the loaded related model
(same subject by default, or the qualified `realm.table` named in `object`), resolves that model's
defaults, and merges its schema properties (field widgets, column lists, items properties), cards
and layouts under the related key. Host inline schema and detail/card/layout overrides win; the FK
column to the host is removed/marked hidden in the embedded schema and table columns; a detail that
names an unloaded model reports a `modelWarnings` warning; a cycle is refused or warned and does not
recurse. Placement resolution produces either an auto-generated page/tab per detail (default) or,
when `presentation: 'card'`, the generated `details-<object>` card wired into the named existing
tab's widgets (or the host layout's explicit card reference), without auto-generating a duplicate
tab; the same related schema and cards back both renderings. Leave legacy inline detail declarations
behaving as before. Cover same-subject resolution, cross-realm resolution, host override precedence,
FK hiding, page-vs-card placement and missing-model warning in
`core/blong-browser/src/model/compose.test.ts`; verify `accessRoleModel`, `accessUserModel`,
`ticketTicketModel` and the kopi template pages still compose unchanged.

- verify: `cd core/blong-browser && npx vitest run src/model`

Resolved related models in compose.ts (same-subject and qualified), merged schema/cards/layouts with
host precedence, hid FK, added page/card placement and missing-model/self-reference warnings, and
covered with compose tests.

### T-1286 — Render editable related pages, tabs and cards from resolved model schema

> _2026-12-18 · core/blong-browser · done · sha256:351f364147ca_

Make the generated New/Open pages (`subjectObjectNew.ts`, `subjectObjectOpen.ts` and the defaults in
`core/blong-mock/defaults.ts`) render a page/tab per resolved related model by default as an
editable table keyed by the related `keyField`, with Add/Edit/Delete actions and columns/widgets
from the related model's schema. Honour the `presentation: 'card'` override so the same related
editor renders as a dedicated card inside the named existing tab (via the generated
`details-<object>` card referenced by the host tab's widgets) without a duplicate auto-generated
tab. For a related model that declares cards/layouts, the row add/edit form reuses that model's
resolved cards/layouts (wrapping the row as `{[object]: row}` and rendering through the existing
Form/Card/layout primitives) so all of the model's fields are editable, not only its browse columns;
a related model with no cards falls back to the editable table row editor, and legacy inline details
keep the current inline table behaviour. Host cards/layouts and per-detail overrides can replace or
extend the related editor. Add/extend component tests with a resolved related model that has cards
and a field outside the browse columns, covering both the default auto-generated page/tab and the
card-in-existing-tab override, and ensure the existing kopi/access detail pages still render and
pass their tests.

- verify: `cd core/blong-browser && npx vitest run src/model` and
  `cd core/blong-mock && blong-dev test`

Rendered editable related detail tables and card placement from resolved schema; added related-model
card/layout row editor dialog in TableWidget and wired New/Open pages.

### T-1287 — Verify model resolution reuses schema and keeps existing details intact

> _2026-12-18 · core/blong-browser · done · sha256:5c108ba2fe8f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

Run the model-system test suites and lint after the foundation changes and fix any regression in the
existing master-detail models. Confirm with the `core/blong-browser` and `core/blong-mock` suites
that the sibling-array contract (`@@D-056`) and legacy inline details still behave as before, and
that a related model's schema/cards/layouts are actually reused (no repeated field schema) in the
resolution tests.

- verify: `cd core/blong-browser && npx vitest run src/model && cd ../blong-mock && blong-dev test`
  and `blong-dev lint` in both packages for the touched files

Verified model resolution tests and legacy inline detail behaviour; blong-mock and blong-browser
model tests and lint pass.

### T-1288 — Add baseline diff helpers for add, edit and delete change envelopes

> _2026-12-18 · core/blong-browser · done · sha256:4d6f51736d45_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

Add `core/blong-browser/src/model/multi.ts` with pure helpers that, given a resolved model's related
details, a loaded/saved baseline aggregate and the current form value, produce the save request: the
main object unchanged plus one `{added, edited, deleted}` envelope per related table whose rows
changed (omitting unchanged tables). Treat missing/null/empty-string PKs as added, key matching rows
as edited when any non-synthetic field differs, and baseline keys absent from the current array as
deleted (PK values); strip the table widget's synthetic `__key` and never mutate inputs. Add helpers
to apply a save/get response as the aggregate form value and new baseline. Cover added, edited,
deleted, unchanged-row omission, empty-PK new rows, and an unchanged save producing no related
envelopes in `core/blong-browser/src/model/multi.test.ts`.

- verify: `cd core/blong-browser && npx vitest run src/model/multi.test.ts`

Added core/blong-browser/src/model/multi.ts pure baseline diff/request/response helpers and
multi.test.ts coverage.

### T-1289 — Wire Editor load and save through the multi-crud envelope and response

> _2026-12-18 · core/blong-browser · done · sha256:3c0b768e50ca_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

Give `Editor` (and the New/Open page factories that instantiate it) the resolved related detail
metadata when the model declares related tables. On load, keep the aggregate response as the
baseline; on Save in `new` mode, build the request from the current form value with no baseline (all
related rows added), call the model's `add`, replace the form value with the returned aggregate,
update the baseline, and switch to `edit`; on Save in `edit` mode, build the change envelope against
the baseline, call `edit`, and replace the form value/baseline with the returned aggregate. Reset
restores the baseline-loaded value; models with no related details keep the current request/response
behaviour exactly. Ensure `isDirty` still follows related table edits, and keep existing
server-error and query/dropdown invalidation handling.

- verify: `cd core/blong-browser && npx vitest run src/model` (or the Editor tests covering the new
  props)

Wired Editor multi-crud save/load with baseline, create-to-edit transition and reset restoring
baseline; New/Open pass resolved details and modelObject.

### T-1290 — Prove create-to-edit keeps returned keys and sends only later deltas

> _2026-12-18 · core/blong-browser · done · sha256:65262c007766_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

Add a component/unit test (mock handler proxy or React test) that saves a new aggregate whose add
response assigns keys and derived fields to the main object and related rows, asserts the form value
and baseline become that response, that the Editor is in edit mode, and that a subsequent save calls
`edit` with only edited/deleted rows plus any newly added row relative to the returned keys. Also
assert that a related row added during create whose response has no key remains in `added` on the
next save.

- verify: the new test in `cd core/blong-browser && npx vitest run <the test file>`

Added Editor create-to-edit aggregate test proving returned keys become baseline and later save
sends only deltas.

### T-1291 — Verify multi-crud model and editor tests and lint pass

> _2026-12-18 · core/blong-browser · done · sha256:976af8486c6d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

Run the browser model/editor suites and lint after the change-envelope work, confirming the existing
single-object model pages still send their original request shapes and no test relies on the old
`editor` behaviour for unrelated screens.

- verify: `cd core/blong-browser && npx vitest run src/model` and `blong-dev lint` for the touched
  files

Browser model/editor suites and lint pass with existing single-object behaviour preserved.

### T-1301 — Supersede the nested master-detail decision with the sibling payload contract

> _2026-12-18 · core/blong-browser · done · sha256:25261e587684_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

Once the plan's decisions are created, close `@@D-039` (nested child arrays) with a reference to the
new sibling-payload decision (`blong-dev memory close D-039 --by <new decision id>`), noting that
the implemented details and multi-crud contract carry related tables as sibling keys beside the main
object, and update any related code comment or doc that still claims nesting.

- verify: `blong-dev memory refs --dangling` and `blong-dev memory check --refs`

Superseded D-039 with D-1319 and updated model.ts comment to sibling detail wording.

### T-1306 — Use the shared detail classification in browser model resolution

> _2026-12-18 · core/blong-browser · done · sha256:bd051ea995ed_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

Remove the local `hasRelatedHints`/inline decision from `core/blong-browser/src/model/compose.ts`
and read `detail.modelReference` from `withDefaults` while keeping self-reference guards,
missing-model warnings, host override precedence, FK hiding, and page/card placement unchanged.
Existing `accessUser`, `accessRole` and `ticketTicket` details must keep their current rendering.

- verify:
  `cd core/blong-browser && npx vitest run src/model/compose.test.ts src/model/multi.test.ts`

Implemented and verified in group 1.

### T-1409 — Fail portal Vite builds that pull server-only or test modules

> _2026-12-20 · core/blong-browser · done · sha256:6481722dfc85_

Planned in [the plan](https://github.com/feasibleone/blong/issues/567).

Extract the forbidden-module inventory (server-only `blong-gogo` modules, codec/adapter server
halves, fastify/cacache/got/Kubernetes/SDK stacks, `typebox-codegen`, `tap`, `chokidar`, test and
storybook modules) into `core/blong-browser/src/bundleGuard.ts` and use it in both
`browserBundle.test.ts` and a build-only Vite plugin registered inside `defineBlongViteConfig`
(enforced on `apply: 'build'` and skipped in dev to keep hot reload fast). The plugin builds the
import chain from the module graph and fails the build with `module -> ... -> importer`; allow the
existing known-good builtin pairs only through the same table so a new node-only dependency is
visible. Add a fixture test that a build importing a forbidden module fails and that sport/agent
configs satisfy the guard. No dependency list changes to `package.json` are required in this task.

- verify: `cd core/blong-browser && blong-dev test`; `cd realm/blong-sport && npm run build`;
  `cd realm/blong-agent && npm run build` all exit 0 with no forbidden-module finding

Added bundleGuard.ts shared inventory and build-only Vite plugin, wired into vite.ts, skipped for
Storybook, with bundleGuard.test.ts and browserBundle.test.ts coverage.

### T-1410 — Verify both portals build clean and pass their bundle tests

> _2026-12-20 · core/blong-browser · done · sha256:ece6c67ac34e_

Run the browser package's tests and lint, build both realm portals, and record the resulting asset
count and JavaScript size difference in the plan's measurement file for the docs task.

- verify: `cd core/blong-browser && blong-dev test && blong-dev lint`;
  `ls realm/blong-sport/dist/assets | grep -E 'typebox-codegen|Watch-'` prints nothing; same for
  `realm/blong-agent`

Full browser vitest suite 989 tests pass and lint passes; both sport and agent portals build clean
(45 MB/1143 files and 44 MB/1024 files, no typebox-codegen or Watch assets); measurements recorded.

### T-1482 — Use injected model helpers in server validation and browser model composition

> _2026-12-20 · core/blong-browser · done · sha256:b80ac339dd05_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

Read `validation` from the injected lib in `core/blong-server/orchestrator/subject/validation.ts`;
read `withDefaults` and `modelWarnings` from the `blong` proxy/lib in
`core/blong-browser/src/model/component/subjectObjectComponent.ts` and pass them into `compose.ts`
rather than importing `@feasibleone/blong-mock`. Keep the Storybook-only dynamic mock import out of
deployed server code (or behind a Storybook entry) and remove `blong-mock` from runtime dependencies
where it becomes unnecessary.

- verify: `cd core/blong-server && blong-dev test && blong-dev lint`;
  `cd core/blong-browser && ./node_modules/.bin/vitest run src/model && blong-dev lint`

subject.validation reads lib.validation; browser model composition reads withDefaults/modelWarnings
from blong.lib and passes them into compose; Storybook mock moved behind storybookMock entry;
browser model tests 36 pass, lint green.

### T-1492 — Centralize browser auth-error classification and login prompting

> _2026-12-21 · core/blong-browser · done · sha256:ff213c1fe7fb_

Planned in [the plan](https://github.com/feasibleone/blong/issues/584).

Add `src/lib/authError.ts` exporting `AUTH_ERROR_TYPES`, `isAuthError(error)` and `promptLogin()`
(which sets `loginPrompt: true` and clears the error dialog). Include the current
identity/login/rpc/gateway auth types and 401 status shapes (`statusCode`, `res.statusCode`,
`response.statusCode`, including a nested `params.code` for codec-wrapped responses where present).
Replace the duplicate sets in `src/context/BlongContext.tsx` and `src/components/Error/Error.tsx`,
and use the helper from `Portal`, `AccountMenu`, `useAction`, `Model` and `LoginPopup`. Add
`src/lib/authError.test.ts` covering each type and status shape, including
`login.refreshTokenExpired`, `login.sessionExpired`, `rpc.refreshFailed`, nested
`res.statusCode: 401`, `response.statusCode: 401`, and a non-auth error remaining false.

- verify: `cd core/blong-browser && npm test -- src/lib/authError.test.ts`

Added src/lib/authError.ts (AUTH_ERROR_TYPES, isAuthError covering typed and 401 shapes,
promptLogin, guardAuthHandler), removed duplicate sets in BlongContext/Error, added
authError.test.ts; all browser tests pass.

### T-1494 — Guard model page descriptors and page-open paths against auth errors

> _2026-12-21 · core/blong-browser · done · sha256:1f309999f051_

Planned in [the plan](https://github.com/feasibleone/blong/issues/584).

Wrap the handler proxy passed to `subjectObjectComponent` / `subjectObjectBrowse`,
`subjectObjectNew`, `subjectObjectOpen` and `subjectObjectReport` with the shared auth guard so
their deferred `subjectObjectSchema` reads invoke `promptLogin()` on auth failures. Update
`Portal.command`, `AccountMenu.openProfile`, `useAction.open` and `Model` catch blocks to call
`promptLogin()` for auth errors before swallowing; for non-auth errors preserve existing reporting
(`useAction.open` still raises `error.component.load`, `Portal` leaves dispatch's error behavior
intact). Add unit tests using a fake handler whose `subjectObjectSchema` rejects with a 401/typed
auth error, asserting `loginPrompt` becomes true and no tab is opened.

- verify: `cd core/blong-browser && npm test -- src/components/Portal`

Guarded model page descriptors at subjectObjectComponent boundary;
Portal/AccountMenu/useAction/Model catches route auth failures to promptLogin with non-auth
reporting preserved; compose guard test added.

### T-1495 — Route auth errors away from the error dialog to the login popup

> _2026-12-21 · core/blong-browser · done · sha256:8c534639384f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/584).

Update `src/components/Error/Error.tsx` so an auth-classified `error` does not render the error
dialog: trigger `promptLogin()`, clear the stored error and render nothing for that error. Ensure
`wrapHandlerProxy` clears an existing error dialog when it opens the login prompt and that
`LoginPopup` closes cleanly and clears any pending error on successful `authLogin`. Keep non-auth
errors rendering the existing error dialog with its Close action. Add tests asserting an auth error
results in the login popup and no error dialog, while a validation/server error still renders the
error dialog.

- verify: `cd core/blong-browser && npm test -- src/components/Error src/components/LoginPopup`

ErrorDialog renders null and triggers promptLogin for auth errors; LoginPopup clears pending error
on close/success; tests added and full browser suite passes.

### T-1499 — Cover menu-click session expiry and refresh-token expiry in browser integration tests

> _2026-12-21 · core/blong-browser · done · sha256:2514682f5475_

Planned in [the plan](https://github.com/feasibleone/blong/issues/584).

Add focused tests (portal shell plus `LoginPopup`/`ErrorDialog`, with a fake handler proxy) for the
two reported flows: (1) click a menu entry while `subjectObjectSchema` fails with an auth error →
login popup appears, no error dialog, no tab; (2) a handler call failing with
`login.refreshTokenExpired` (and the raw `rpc.refreshFailed` fallback) → login popup appears, not
`ErrorDialog`; (3) a non-auth failure still shows `ErrorDialog` and leaves `loginPrompt` false. Also
cover the success path: submitting valid credentials closes the popup and clears the pending error
while keeping the current tab.

- verify: `cd core/blong-browser && npm test -- src/components/App`

Added sessionExpiry.test.tsx covering menu-click expiry, refreshTokenExpired/rpc.refreshFailed popup
routing, non-auth error dialog, and successful re-login keeping the tab; full browser suite passes.

### T-1668 — Serve the stored browser configuration only for realms the deployment names

> _2026-12-27 · core/blong-browser · done · sha256:514f9797a305_

Planned in [the plan](https://github.com/feasibleone/blong/issues/641).

In `core/blong-browser/adapter/config.ts`, add `publicRealms?: string[]` to
`IBrowserConfigAdapterConfig` and `publicRealms: []` to the adapter activation defaults, so the
default serves nothing from the store. In `src/browserConfig.ts`, add `publicRealms` to the control
keys `browserConfigDocument` strips (`@@D-1224` `@@D-1330`) so it never leaks into the public
answer. In `adapter/config/browserConfigGet.ts`, when both `databaseSource` and a non-empty
`publicRealms` are set, call the named method with `{realms: publicRealms}` and the caller's
`$meta`, and merge its answer over the rc document (`@@D-1215`); call nothing when either is
missing. Update `src/serverConfig.test.ts` to assert the call argument, the stripped control key,
the no-call cases, and that a realm absent from the allowlist cannot appear in the answer.

- verify: `cd core/blong-browser && npm test`

browser.config adapter gains publicRealms default [], browserConfigDocument strips it,
browser.config.get calls databaseSource only when both keys are set with {realms} + $meta and
filters answer to allowlist; serverConfig/browserConfig tests updated and pass.

### T-1671 — Give the browser realm a configuration model for portal identity and theme

> _2026-12-27 · core/blong-browser · done · sha256:0c30de9925de_

Planned in [the plan](https://github.com/feasibleone/blong/issues/641).

Add `core/blong-browser/meta/model/uiConfigModel.ts`: `subject: 'ui'`, `object: 'config'`,
`pages: 'none'`, schema rooted at `ui.portal.portal` (the browser document slice, `@@D-1214`) with
`title`, `menuTitle`,
`brand.{logoUrl, markUrl, markHeight, logoHeight, logoIcon, orgTitle, orgLogoUrl, orgIcon}` and
`theme` as a select whose options are `THEME_OPTIONS` ids and labels from
`src/components/Theme/themeRegistry.ts`; cards group them as Identity, Branding and Appearance.
Leave `languages` and `home` out (an array and an action; no form widget yet — the record below
tracks them). Load it from `core/blong-browser/browser.ts` with the `./meta/model/**/*.ts` glob and
`meta: true`, and add `meta/**/*.ts` to `core/blong-browser/tsconfig.json`'s `include`. A unit test
asserts every field path is a `PORTAL_SETTING_KEYS` entry or a `brand` subfield read by `App.tsx`,
so a rename cannot silently stop applying.

- verify: `cd core/blong-browser && npm test`

Added uiConfigModel rooted at ui.portal.portal with Identity/Branding/Appearance cards and theme
options from THEME_OPTIONS; browser.ts globs meta/model and meta: true, tsconfig includes meta, unit
test guards paths; browser suite green.

### T-1672 — Keep only configuration fields with a runtime reader in the editor

> _2026-12-27 · core/blong-browser · done · sha256:6086abb46f56_

Planned in [the plan](https://github.com/feasibleone/blong/issues/641).

Apply the selection rule: search the tree for a reader of every field exposed by a config model. The
`sport` model's `sport.competition.defaultRoundCount` and `sport.club.renewalNoticeDays` are read by
nothing but the Playwright spec, so delete `realm/blong-sport/meta/model/sportConfigModel.ts`; if
the audit finds a real sport setting with a consumer, declare that instead. Retarget
`realm/blong-sport/test/config.play.ts` in the same change so no test references the removed fields.
Record each deferred candidate as a memory todo naming what unblocks it: `login.expire.*` (the
reader runs at layer assembly), `ui.portal.portal.feedback.*` (the browser document is not merged
into `useFeedbackConfig`), `languages` and `home` (structured values without an editor widget). The
deployment keys (`fs`, `blob`, `kustomize`, gateway, ports, targets, access password parameters)
stay in the rc file; the Core tab stays as the editor's own slice, empty until core has a real
setting.

- verify: every field path in the remaining config models names its reader;
  `grep -rn "sportConfigModel" --include='*.ts'` finds no code reference

Deleted sportConfigModel.ts, rewrote config.play without its fields; recorded deferred todos T-1678
(login.expire), T-1679 (feedback), T-1680 (languages/home); no sportConfigModel code references
remain.

### T-1675 — Verify the exposed settings round-trip and lint cleanly in every touched package

> _2026-12-27 · core/blong-browser · done · sha256:dd1e87dd4982_

Planned in [the plan](https://github.com/feasibleone/blong/issues/641).

Run the package suites and lint for the touched packages in one pass, confirming the store
round-trip, the public filter, both models, the portal merge and the sport deployment together
rather than one package at a time.

- verify: `cd core/blong-browser && npm test && blong-dev lint`,
  `cd realm/blong-core && blong-dev test && blong-dev lint`,
  `cd realm/blong-analytics && blong-dev test && blong-dev lint`,
  `cd realm/blong-sport && blong-dev test && blong-dev lint`

Verified: blong-browser npm test (1006) and lint green; blong-analytics blong-dev test (36) and lint
green; blong-sport blong-dev test (26) and lint green; blong-core direct node index.test.ts (20) and
lint green (blong-dev test hits known tap loader friction F-971).

### T-1097 — Point the browser configuration seam at the core.config store

> _2026-12-13 · core/blong-browser · done · sha256:7c9e23150279_

The drafted core-config plan builds the store and leaves the browser channel's seam empty, because
which realms a public browser document may expose is its own decision. The follow-up is a
`core.config.public` read that answers only the realms that decision names, and a deployment's
`browser.config.databaseSource` set to it; nothing else changes, because the merge already treats
the database layer as last. Until then `browser.config` is the rc file alone.

- verify: a suite that names the method answers the served document's database half in
  `browser.config.get`, and one that does not names nothing and makes no call

Absorbed by the config-ui plan's public browser configuration seam (core.config.public +
browser.config.publicRealms), landed in Group 1.

## Retired

- T-1087 — retired 2026-12-13 — Replaced by the model-system composition of plans/core-config: a
  realm contributes a model whose subject is its realm name and whose object is config, and the
  core.config model composes its cards
