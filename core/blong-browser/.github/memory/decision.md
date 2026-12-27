# Decisions — core/blong-browser

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`core/blong-browser`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-009 — The profile avatar shows initials only, never a photo

> _2026-08-21 · core/blong-browser · active · sha256:cbe194e4b240_

A photo or upload was considered and dropped: the avatar is initials derived from the `party.person`
name, falling back to the username and then the email address, and finally to the generic `pi-user`
icon when none of them exists. Initials avoid image storage, upload validation and a second avatar
endpoint, and the fallback chain means a user without any name data still gets a coherent avatar
instead of an empty button.

### D-010 — The profile opens as a portal tab from the account menu

> _2026-08-21 · core/blong-browser · active · sha256:2735e85f507c_

The profile is reached as a tab in the portal rather than as a separate page route: the AccountMenu
calls `openTab`, wired through a new `IPortalConfig.profile = {page, get}` entry. Keeping it a tab
means the profile lives inside the same portal layout (menubar, tabs, theming) as the rest of the
application and needs no routing changes.

### D-011 — Profile config nests inside the inner portal key, login stays a sibling

> _2026-08-21 · core/blong-browser · active · sha256:6d7b9c666266_

`profile` must live INSIDE the inner `ui.portal.portal.{...}` block so that `portalConfigGet` /
`this.config.portal` carries it to the AccountMenu. `login` and `google` must stay SIBLINGS of that
inner `portal` key, because `App` reads them from the portal component's config; nesting them inside
the inner `portal` breaks the Register and Google buttons. The two placements look interchangeable
and are not.

### D-012 — Profile page JSX lives in src/pages so tap never loads a .tsx

> _2026-08-21 · core/blong-browser · active · sha256:27373b660964_

The profile page component sits in `core/blong-browser/src/pages/`, outside the well-known browser
layer folders, and is imported lazily. The reason is the Node tap runner: it loads the browser
layers and cannot load `.tsx`, so a page placed in `./browser` breaks `index.test.ts`. Living in
`src/pages` means only Vite ever bundles it.

### D-013 — A Playwright test must request the portal fixture

> _2026-08-21 · core/blong-browser · active · sha256:a029bf414a6c_

A test that only destructures `{page}` never triggers the `portal` fixture, so the page stays
`about:blank` and the failure looks like an application bug. The fixture is what does the `goto` and
the login, so any test that needs a rendered app has to ask for `portal` explicitly.

### D-014 — The UI applies the login language in the auth handlers

> _2026-08-21 · core/blong-browser · active · sha256:9e9f0860633c_

`authLogin` and `authSessionGet` call `setLanguage(profile.language)` as soon as the profile
arrives, instead of each page doing it on mount. Suites therefore need no per-page wiring, and a
reload that restores the session re-applies the stored preference through the same path.

### D-015 — Translations are registered per language in appStore

> _2026-08-21 · core/blong-browser · active · sha256:57c2b5738455_

`setTranslationsByLanguage` registers one dictionary per language and `setLanguage` swaps the active
`translations` table only when dictionaries are registered; an empty `translationsByLanguage` means
the legacy behaviour, so existing tests and stories that call `setTranslations` together with
`setLanguage` are unaffected. Registration order against `setLanguage` does not matter, because both
re-apply.

### D-016 — Each suite owns its translation dictionaries via portal.translations

> _2026-08-21 · core/blong-browser · active · sha256:6e6680ce3933_

Translation dictionaries are suite configuration rather than framework data: blong-access declares
`portal.translations` as `{en: {}, bg: {...}}`, and an empty English dictionary means English
strings fall back to the key itself. Translation keys ARE the English strings, following the
existing `tr()`/`useText` convention, so no separate key catalogue had to be invented.

### D-017 — The Bulgarian PrimeReact locale ships inside blong-browser

> _2026-08-21 · core/blong-browser · active · sha256:8ccc8a9c0ff2_

`bgLocale` lives in `core/blong-browser/src/primereact/locales.ts` and is included in
`DEFAULT_THEME.languages`, so `setLanguage('bg')` cannot crash an app with PrimeReact's "navigation
option not found" error. It is registered always and activated only when the language is `bg`. The
alternative — per-app `theme.languages` through the portal config — was rejected as more plumbing
for no benefit, since the locale data is framework-agnostic.

### D-018 — Tabs get min-height: 0 so a portal page cannot grow past the viewport

> _2026-07-09 · core/blong-browser · active · sha256:126fbd30a9d8_

`.p-tabview`, `.p-tabview .p-tabview-panels` and `.p-tabview .p-tabview-panel` in `Portal.css`
gained `min-height: 0`, so a tab fills the portal body and never grows beyond the viewport — a
573-row table used to stretch the whole page to roughly 18,000 px. This is global: any page that
previously relied on growing beyond the viewport now scrolls internally, which was a bug rather than
a feature. If a non-commander page's Playwright baseline shifts, regenerate it.

### D-033 — The menubar language switch is client-side and not persisted

> _2026-08-21 · core/blong-browser · active · sha256:8d9d7e336282_

The switcher calls `appStore.setLanguage` only; it does NOT persist the choice to the user's profile
— that is the profile page's `preferredLanguage` edit. On the next login the stored preference wins,
so the switcher is deliberately a session-level, ad-hoc control rather than a second place that
writes preferences.

### D-034 — A LanguageSwitcher dropdown sits left of the account menu

> _2026-08-21 · core/blong-browser · active · sha256:a7f5d043b611_

`core/blong-browser/src/components/LanguageSwitcher/` renders a compact `Dropdown` (the
blong-browser wrapper) showing the current language; it is mounted in `App.tsx`'s `menubarEnd`, to
the LEFT of `<AccountMenu />`, and hides itself when fewer than two languages are available.

### D-035 — The switcher's language list comes from portal.languages

> _2026-08-21 · core/blong-browser · active · sha256:530fcc574dae_

`portal.languages: Array<{value, label}>` was added to `IPortalConfig` AND `IBlongPortalConfig`, and
falls back to the keys of `portal.translations`, so any app with translations gets a switcher
without extra configuration. A prop override is supported for tests.

### D-036 — New portal config fields must be added to IPortalConfig too

> _2026-08-21 · core/blong-browser · active · sha256:2746bd498a4e_

The store's `portalConfig` is typed as `IPortalConfig` (`src/types/portal.ts`), NOT
`IBlongPortalConfig`, so a new portal config field — here `languages` and `translations` — has to be
added to `IPortalConfig` as well or tsc fails in the components that read the store.

### D-037 — Adding the switcher invalidates every menubar baseline

> _2026-08-21 · core/blong-browser · active · sha256:55b81cfe0372_

The switcher changes the menubar in every suite that shows one, so ALL Playwright baselines
containing the menubar had to be re-captured — blong-access's full suite was refreshed with
`--update-snapshots=all`. Treat a new menubar widget as a repository-wide baseline change, not a
local one.

### D-038 — Querying a PrimeReact Dropdown means textContent, not role

> _2026-08-21 · core/blong-browser · active · sha256:5c953f3d98d4_

In vitest the dropdown opens with `userEvent.click` on the dropdown root (mousedown toggles the
panel) and its options render as `.p-dropdown-item` in a body portal, so query them by `textContent`
— the `role="option"` name matcher is unreliable there. In Playwright, assert the current selection
on `.p-dropdown-label`, because the root element's text also contains the hidden input value (for
example "EnglishEnglish").

### D-040 — Playwright element waits time out after five seconds

> _2026-08-18 · core/blong-browser · active · sha256:150dd3b323b1_

`BLONG_ELEMENT_TIMEOUT = 5_000` — the upper end of the plan's 3-5 second range — was picked to keep
some CI headroom while still failing fast compared with the 30-second default.

### D-078 — Glass glare is placed per lane, anchored on each lane's top card

> _2026-09-06 · core/blong-browser · active · sha256:13e4b32de873_

The final glass-glare design: the editor re-lays itself between one column (narrow) and two card
columns (wide, beyond about 1200 px), plus a full-width header toolbar and a right Form Inspector
rail, and a single straight glare edge can only cross one vertical lane. So the left lane (header
toolbar plus the left-most card column) shares ONE straight edge, the right card column gets its own
parallel edge because it cannot share the full-width header line, and the Form Inspector is
independent with a fixed `--glare-shift` of 50% ("starting at the middle"). A lane's anchor is its
top-most CARD rather than the header, at `ANCHOR_FRACTION` 0.5 — anchoring on the wide header
stretches and over-lights the narrow cards. `glassReflection.ts` clusters non-header cards by
centre-x (`COLUMN_GAP` 120 px), the header joins `columns[0]`, and `updateGlassReflections` re-runs
on resize so the lanes follow reflow. Verified live at 1500 px by edge constants: left lane
toolbar 23.2 / edit 50 / morphology 35.3 / links 26.6 (C=340.7), right lane taxonomy 50 /
reproduction 42.6 / habitat 36.3 (C=944), inspector 50; in single-column mode header 40.5 / edit 50
through habitat 15.8 all sit on one line.

### D-079 — Playwright ports are derived from the package's rush.json index

> _2026-09-07 · core/blong-browser · active · sha256:03d150f00e41_

Realms running Playwright under parallel `rush ci-test` all defaulted to 8080/5173 and collided with
"http://localhost:8080 is already used". Hand-written unique ports per realm (9001/9101 through
9086/9186) were the first fix but were brittle and easy to forget when a realm was added. The final
design (user-chosen option 1) has `defineBlongConfig`
(`core/blong-browser/src/playwright/config.ts`) derive a per-package port pair from the package's
index in `rush.json` (`backend = 9000 + index`, `frontend = backend + 100`), applied ONLY in CI,
with a local fallback to 8080/5173 so a single local run reuses the running dev server. Priority:
explicit `backendPort`/`frontendPort` option, then
`PLAYWRIGHT_BACKEND_PORT`/`PLAYWRIGHT_FRONTEND_PORT`, then the derived pair in CI, then 8080/5173
locally — using `stripJsoncComments` (rush.json is JSONC) and `findUp` helpers. The hand-written
ports were removed from all seven realm `playwright.config.ts` files, now kopi 9014/9114, commander
9015/9115, marine 9033/9133, access 9035/9135, gateway 9037/9137, party 9038/9138 and suite
9040/9140, verified numerically and by a commander run on both paths. Simulating CI locally is
`CI=1 PLAYWRIGHT_SKIP_INSTALL=1`, because `blong-dev playwright` otherwise runs
`playwright install --with-deps` and prompts for sudo; real CI sets `PLAYWRIGHT_SKIP_INSTALL: '1'`
and pre-installs browsers. Out of scope: `blong-graph/playwright.config.{js,ts}` is a standalone
config with its own `test:server` on port 3000, and the gitignored
`common/deploy/core/blong-kopi/playwright.config.ts` still hardcodes 9003/9103.

### D-080 — The theme switcher lists families, with glass and wood standalone

> _2026-09-12 · core/blong-browser · active · sha256:afc68e4ed354_

The App menubar gained a theme switcher built as one dropdown entry per PrimeReact theme FAMILY (16
families = 32 folders) plus 24 single-variant themes and the blong `glass`/`wood` variants — 42
entries — with a sun/moon light/dark toggle that appears only when the selected option has BOTH
variants. Glass and Wood are standalone (user-chosen): dark base, no light/dark toggle, and their
CSS is dark-only, layered over the config default folder
(`PRIMEREACT_PALETTE_THEMES[type][palette]`). State lives in `appStore.theme`
(`{themeId?, palette?}` plus `setTheme`) and persists to `localStorage['blong.theme']` (read at
store creation, guarded by `typeof localStorage`); the `<Theme>` provider merges it over the
`IThemeConfig` prop so an explicit selection outranks config. `IThemeConfig.switcher?: boolean`
(default true) makes `ThemeSwitcher` return `null`, exposed through the new `useTheme()` context
(`IThemeContextValue`), and the new `IThemeConfig.name?: string` accepts a theme-option id
(`lara-blue`, `glass`) or a PrimeReact folder (`lara-dark-blue`), overriding the legacy `type` plus
`palette` mapping while `type` stays font-size only. CSS is swapped with `?inline` plus a single
`<style id="blong-prime-theme">` (`themeRegistry.ts` `THEME_LOADERS`), which also fixed a latent
bug: side-effect dynamic imports are never re-injected, so revisiting a theme kept losing to a
later-loaded one — exactly one theme is active now, verified by confirming that `?inline` returns
the full 178,538-character vela-blue CSS with a throwaway Vite build. Menubar order is
`<ThemeSwitcher />`, then `<LanguageSwitcher />`, then `<AccountMenu />`; Storybook's `withDispatch`
resets the theme selection per story so `parameters.theme` wins; and files containing theme names
carry a file-local spelling-checker disable comment instead of global dictionary changes. Verified:
36 targeted tests plus the full blong-browser suite at 450 passed, with only the pre-existing
`Editor.test.tsx` failing on `@feasibleone/marine-data`.

### D-142 — A menubar regression is fixed in CSS, not by refreshing baselines

> _2026-09-12 · core/blong-browser · active · sha256:8987897a4db6_

Two independent causes made every `blong-kopi` Playwright test fail after the wood theme commit: the
`?inline` PrimeReact theme CSS was served as raw `text/css`, so the browser refused the module
script and no theme was applied, and `.p-menubar-end` is a block box in PrimeReact, so the newly
added `ThemeSwitcher` plus the account menu stacked into two rows and grew the menubar from 49px to
about 76px, shifting all page content. Both were fixed in `blong-browser` instead of running
`playwright --update-snapshots`: `src/vite.ts` adds `primereact` to `server.fs.allow`, because
Vite's dev fs guard runs the allow-list check on query-bearing requests so a module-graph-only path
is served raw rather than transformed, and `src/components/Portal/Portal.css` makes `.p-menubar-end`
a flex row. The reasoning is that the menubar growth is a genuine layout regression, not an intended
design change: restoring the 49px height returns the diff to under 1%, so the committed baselines
stay valid. Reconsider, meaning update the baselines, only if the taller menubar is actually wanted.

### D-143 — Refreshing baselines on purpose needs --update-snapshots=all

> _2026-09-12 · core/blong-browser · active · sha256:c0e5d8ff7f28_

`--update-snapshots` with Playwright's default mode `changed` is a no-op when the comparison passes:
it only rewrites failing snapshots. The theme switcher's footprint of about 0.3% is under
`maxDiffPixelRatio: 0.01`, so nothing was rewritten by the first attempt. A deliberate refresh needs
`--update-snapshots=all`, run here as
`node_modules/.bin/blong-dev playwright --update-snapshots=all`.

### D-144 — Most refreshed baselines differ because they predate the folder move

> _2026-09-12 · core/blong-browser · active · sha256:98f91f77426f_

The refresh rewrote 198 baselines in 6 packages: access 62, marine 38, party 38, gateway 28,
commander 19, kopi 13; plain runs afterwards passed (commander 10, kopi 4, marine 14, access 21 plus
3 flaky, party 16, gateway 12). 91 of the 198 differ only in the menubar, where the new switcher
sits, and 107 differ elsewhere as well because those baselines are older than the
`fix: split core to folders` move — the move re-pathed them without regenerating content, so they
had accumulated drift under the 1% tolerance. Two examples worth following up: the marine habitat
and species tables render raw enum values (`reef`, `shallow`) where the model defines labels
(`Coral Reef`, `Shallow Reef (0-30 m)`), which is flagged for investigation and is NOT caused by the
wood commit since no rendering code changed, and the kopi editor no longer shows the
`$Object Details` panel header.

### D-145 — An empty dist/ revealed a lib entry-name mismatch with package.json

> _2026-09-12 · core/blong-browser · active · sha256:acd4d326b867_

An earlier `npx vite build` in `core/blong-browser` emptied `dist/`, and the lib config emits
`blong-browser.js` and `storybook.js` while `package.json` references `dist/blong-browser.es.js` and
`dist/storybook.es.js`. The `.es.js` entry shims were re-created from the built entries to repair
the side effect. The underlying mismatch between `vite.config.ts` `lib.fileName` and `package.json`
was left as a todo.

### D-146 — The dark/light control became one borderless icon button

> _2026-09-12 · core/blong-browser · active · sha256:2b14595f43b9_

The segmented Light/Dark `SelectButton` was replaced by a single borderless sun/moon icon `Button`
with `text`, `rounded` and `severity="secondary"`, class `blong-theme-switcher__mode`, a 2.25rem
square hit area and a 1.1rem icon. A first pass removed the theme-family `Dropdown` too and the user
corrected it: the dropdown stays, only the dark/light control changes, so the earlier family-based
theme list decision still holds. Verified by `ThemeSwitcher.test.tsx`, 6 of 6, under
`npx vitest run`.

### D-147 — The mode icon shows the target mode and keeps the palette gate

> _2026-09-12 · core/blong-browser · active · sha256:b8c5965333cd_

Two implied choices in the switcher. The icon shows the mode the button switches TO — `pi pi-moon`
while light is active and `pi pi-sun` while dark is active — with `aria-label` and tooltip "Switch
to dark mode" and "Switch to light mode" translated through `useText`; reconsider if users expect
the icon to depict the current mode instead. The icon also renders only when the selected option has
BOTH variants, exactly as the old control did, so single-variant themes (vela, saga, arya) and the
dark-only Glass and Wood variants still show no toggle; a first-pass fallback that jumped to the
configured family's counterpart was dropped as out of scope once the dropdown was restored.

### D-180 — Playwright model helpers extended for the ACL tabs

> _2026-09-16 · core/blong-browser · active · sha256:795ca22a8628_

Four gaps surfaced when the ACL detail tabs were added. First, a tab whose label differs from the
detail object name (the matrix detail is labelled Record Access, the effective panel Access), so
details[].tab overrides the capitalised object name. Second, no way to skip a capture, and the added
tabs pushed create tests past the test timeout, so details[].screenshots (empty, filled, open,
editDirty) opts out per capture and the shared timeout went to 60s. Third, setCellValue had no
dropdown case, which the matrix Entity column needs; the cell wrapper carries the cell id and always
wraps the trigger in .p-dropdown. Fourth, two specs for one entity compete for the same baseline
files, so createAndEditModel takes a baselinePrefix. skipCreate still covers an entity whose guard
refuses the caller own new record.

### D-182 — Cycle cells: clicking a pivot cell advances its state

> _2026-09-16 · core/blong-browser · active · sha256:1d1f4af8adc2_

The user clarified that tri-state meant clicking a cell to cycle check, cross and empty - not a
select editor behind a row-edit button. IWidgetConfig therefore gained cycle (presets tri-state,
check-empty, check-cross) and states (explicit value/icon/label triples, the null state rendering
blank). TableWidget renders the state in the display path and commits the next state straight into
the form value, so the cell needs no edit mode, and a pivot whose editable columns are all cycle
cells hides the row-edit column (cycleOnly). The ACL matrix uses explicit states (allow, deny,
blank) and fixes its entity column from the pivot defaults as readOnly, so the whole matrix is
click-only. The Playwright helper drives a cycle cell by clicking until the cell title matches the
wanted label.

### D-208 — The portal composes portalConfigGet providers, first provider wins on name/title

> _2026-09-17 · core/blong-browser · active · sha256:773a091f8681_

User-decided while closing the portal-config todo: several realms may answer portalConfigGet, and
the portal composes their answers instead of letting the last one replace the rest. Menus
concatenate in provider order, groups of equal title merge and leaves dedupe by method — mandatory,
because every model provider on the port returns the same accumulated union menu. name, title, home,
profile, languages and translations come from the first provider that sets them, and provider order
is the suite's children order. That flips today's behaviour: the last attached group shadows the
earlier ones in the port prototype chain (core/blong-gogo/src/Registry.ts:338-340), so a suite's own
configured portal title was being replaced by whichever realm loaded last. Shadowing stays as it is
— handlers call their super through it — so the merge is a new, differently named method
(portalConfigMerge) rather than a change to resolution.

### D-234 — The unstable identity is fixed in useDarkMode, not only at its call site

> _2026-09-21 · core/blong-browser · active · sha256:288e5b1e9dde_

The loop (F-212) could have been closed inside MermaidRenderer alone by destructuring isDark out of
the hook before the dependency list. That is done as well, but the hook itself now hands out one
object, because the landmine is the hook shape: any consumer that puts the result in a dependency
list, a useMemo or a memoized child props inherits the same bug, and the next one has no reason to
suspect it. useDarkMode has exactly one consumer in the repository, so the blast radius of the
change is the diagram renderer and the hook own tests. Reconsider if a consumer ever needs the
result object to change identity every render - nothing does today.

### D-235 — Mermaid is re-initialised when the theme changes, not only on the first diagram

> _2026-09-21 · core/blong-browser · active · sha256:d6a019e6144b_

The reported defect was a loop and a capture that grew without bound, and neither needs this change:
the theme was honoured by initialising mermaid once, behind a module-level flag, and the loop is
fixed by the dependency list and the hook. It is done anyway because the effect legitimately depends
on the theme and reads it on every run, so keeping a one-shot initialisation would leave the theme
as a dependency that silently changes nothing. Cost: every diagram now runs one comparison per
render, and a theme change re-initialises global mermaid configuration and redraws. Reconsider if a
page ever needs two viewers in different themes at once - global configuration cannot express that,
and this change does not try to.

### D-238 — The diagram takes its palette from the theme system

> _2026-09-21 · core/blong-browser · active · sha256:658049cce3ca_

The viewer now draws in `useThemePalette() ?? dark` - a new non-throwing accessor beside `useTheme`,
which keeps throwing for components that genuinely need a provider. `useDarkMode` was the wrong
source: it persists to its own key that nothing in the repository writes, so it could only ever
report its initial `false`, while the palette in force comes from `Theme` (App config, the portals
DEFAULT_THEME and the shared story decorator all pass `palette: dark`). Alternatives rejected:
keeping `useDarkMode` and defaulting it to the prefers-color-scheme media query (still a second
source of truth, which disagrees the moment the theme switcher is used), and restoring always-dark
(that is the accident F-216 describes, not a decision). The dark fallback is the platforms own
default rather than a preference, which is why a viewer outside any Theme still draws dark. This
also makes D-235 load-bearing instead of hypothetical: the palette changes at runtime through the
theme switcher, so mermaid must be re-initialised when it does. Reconsider if a deployment ever
wants a diagram in a palette other than its pages.

### D-245 — Storybook background calls are excluded from toasts by one shared list

> _2026-09-21 · core/blong-browser · active · sha256:047aaf3ee0bb_

portalConfigMerge appeared as a toast in nearly every story screenshot, because
.storybook/dispatch.tsx DEFAULT_NOTIFY only excluded portalDropdownList and names ending in
Get/Load/Find/List/Fetch. The names now live in one BACKGROUND_METHODS set read by both the notify
rule (isReadOnlyMethod) and isReadAction, so a new background call cannot be added to one and
forgotten in the other. Deliberately no defaultHandlers entry for portalConfigMerge: returning an
empty object would make the App component call setPortalConfig with it and wipe the decorator's
portal config. Unhandled means undefined, which the App's 'if (config)' guard skips. Adding the name
to isReadAction is inert (App calls the handler proxy directly, not useAction).

### D-246 — The first element after a navigation gets its own boot budget

> _2026-09-21 · core/blong-browser · active · sha256:1cc47e0c8894_

`BLONG_BOOT_TIMEOUT` (15s, `BLONG_BOOT_TIMEOUT` env override) is a second budget alongside D-040's
`BLONG_ELEMENT_TIMEOUT`, used by `Portal.login` for the login form — the app's first paint after
`page.goto()`.

The alternative was to raise `BLONG_ELEMENT_TIMEOUT`, which is what `T-099` recorded as the pending
"framework-wide decision". It was rejected because the two waits are not the same question: an
element wait asks whether a rendered application has this element, and a boot wait asks whether the
application has rendered. One number cannot be both, and raising the element budget would hide
genuinely missing elements behind 15 seconds of waiting.

15s rather than 30s so that the framework default stays inside the tightest test budget in the
repository: `core/blong-realm` runs 20s smoke checks, and a boot wait longer than the test it
belongs to would be cut off by the test timeout instead of reporting itself. Measured need is ~6s.

The page-compile case (`T-099`: the first navigation to a cold page racing the same 5s element
budget) is deliberately **not** covered by this decision — it is a page wait in an application that
has already booted, so it needs its own answer.

### D-248 — The diagram capture frames the drawing and clips it on whole pixels

> _2026-09-21 · core/blong-browser · active · sha256:b6a0702ce751_

`captureDiagram` now styles the capture itself: it frames the whole drawing (growing the viewport
until the element is inside both its scrolling box and the window) and passes an explicitly rounded
`clip` to `expect(page).toHaveScreenshot`.

The alternative — keeping the locator screenshot, which snaps outward and keeps the element's
fractional offset — was rejected because it makes the committed baseline a function of the layout's
sub-pixel arithmetic. The alternative for the framing — clipping the capture to the element's
visible part — was rejected because the size would then follow the panel's split, which follows how
many executions the run recorded: the same run-dependence one level down.

Rounded rather than floored or taken up to the next pixel: `Math.round` puts the clip's edge on the
nearest boundary, so the picture starts on the element's own first pixel and is its own size.
Measured against the committed baselines: byte-identical, so no baseline moved for this.

The viewport is grown (up to `MAX_DIAGRAM_FRAME`, 2000px) rather than fixed at a taller constant,
because the diagram's height is a property of the flow being drawn and the panel's is a property of
the window: a constant would be a second thing to keep in step. Failing with the measurement when
the limit is reached keeps the artifact honest — it is the drawing or it is an error.

### D-263 — A Portal CSS change invalidates baselines in eight packages at once

> _2026-09-24 · core/blong-browser · active · sha256:fff87e91b0f1_

Portal.css is shared, so the nav-strip fix could not be validated inside blong-browser alone: 180
screenshots across realm/blong-commander, realm/blong-gateway, realm/blong-access,
realm/blong-party, core/blong-realm, core/blong-kopi, suite/blong-suite and demo/blong-marine
changed. Two consequences worth remembering. First, demo/blong-marine has no per-package
regeneration path: its 38 snapshots are produced by the suite/blong-suite tests, so 'regenerate
marine' means running the suite package. Second, the drift is only visible under a strict tolerance.
A 1% tolerance on a 1600x900 capture allows 14400px, while a whole missing menu group is 772px, so
16 commander baselines were stale without anybody noticing.

### D-264 — A navigator keeps its selection, it does not toggle

> _2026-09-24 · core/blong-browser · active · sha256:fb873385f497_

The navigator widget used to publish the cleared selection that PrimeReact reports when the
already-selected node is clicked again (metaKeySelection defaults to false, so a plain click
unselects), and a browse page with no master renders no table at all - not the whole table. A
Playwright helper worked around that first by skipping the click when the node was already selected;
that was the wrong layer, because the broken thing is the widget's contract: a navigator has no
masterless state to publish to the page, so no gesture should be able to produce one.
handleSelection now ignores a null key, leaving the node selected - which the controlled
selectionKeys prop keeps highlighted - and the guard is covered by a widget unit test that clicks
the selected node and asserts nothing new is published. The E2E check is that the same tree click
which previously emptied the coral browse page now leaves it intact.

### D-307 — Fixtures are stubbed out of app builds and kept in Storybook

> _2026-09-28 · core/blong-browser · active · sha256:78869ab171bc_

A realm globs meta/fixture in browser.ts so the Storybook mock adapter can read its sample rows, and
that puts the rows in the app bundle too. The glob cannot be made conditional: import.meta.glob is
expanded at build time, so a glob in a module the app bundles ships its matches whether or not the
branch around it is ever taken, and a record built by a ternary still emits every chunk. The line is
drawn in the build instead: defineBlongViteConfig installs a pre-load plugin that replaces every
meta/fixture module with a handler returning no rows, and defineBlongStorybookMain removes that
plugin so Storybook resolves the real file. The stub is a handler rather than an empty module
because the loader logs an error for a handler file with no default export, and the plugin name is
asserted in storybookMain.test.ts because it is a literal in two files (Storybook loads
storybookMain.ts as raw ESM and cannot import the app config). Storybook resolving the project
vite.config is not a guess: removing the stub by hand made the fixture disappear from the Storybook
bundle as well, so the removal is load-bearing. Verified by building demo/blong-marine and
core/blong-kopi both ways — each app build carries only the stub and no marine-data or fixture rows,
each Storybook build carries the real rows. The server platform is untouched (it scans folders
instead of globbing), so config.mock still serves models from the real fixture file.

### D-328 — Only the toolbar choices a reviewer changed are applied to the store

> _2026-09-30 · core/blong-browser · active · sha256:21b478340248_

The Storybook toolbar's presentation globals are applied through the app store, and a story may set
its own args.lang or parameters.theme (the Editor Validation story renders in Bulgarian that way).
Applying the toolbar's defaults unconditionally silently overrode them — a real storybook
test-runner failure, not a unit-test one. changedStorybookGlobals() therefore compares the current
globals with the ones the preview started from and applies only the differences, so a reviewer who
has not touched the toolbar expresses no opinion. Consequence: switching a choice back to its
initial value does not undo the earlier change (reload resets).

### D-329 — The live-backend toolbar switches the backend adapter by intent, not by config

> _2026-09-30 · core/blong-browser · active · sha256:a0944f2cd962_

Two activations were added to adapter/backend.ts — storybookJsonrpc (mock: false, jsonrpc only) and
storybookMle (mock: false, jsonrpc + mle) — and withBlong appends the matching intent to the load()
call. ConfigRuntime collects activation blocks per active intent, so this is the framework-shaped
way to reach the adapter; passing a config override would have had to guess how codec imports
compose. The mock itself is switched off by mock: false, which leaves the model handlers travelling
to the gateway.

### D-334 — The MLE live mode logs in from the page

> _2026-09-30 · core/blong-browser · active · sha256:2b3270a5652c_

Measured against a running kopi gateway: a plain login.token.create does not yield a usable token.
The gateway accepts the request but its preSerialization hook encrypts the response, so the caller
gets a JWE it cannot read. The unbound-token path was therefore removed: the session endpoint
returns the role's credentials for mode mle only, on loopback only, and the story logs in through
the platform's own codec — keeping the browser key pair as the one that signs and encrypts. The
story is held back until that login settles, because a page that fetched first would take a 401 and
stay empty. Verified end to end: with backend mle and role Admin the browse page lists the seeded
rows, and with role Guest it lists them and is refused on add.

### D-340 — Expected browser messages are substrings, declared by the spec

> _2026-10-01 · core/blong-browser · active · sha256:89846d6e7462_

blongExpectedBrowserErrors takes substrings rather than regular expressions because a fixture option
is JSON, and it is declared by the spec that provokes the line rather than in a global ignore list,
because "this spec expects this" is a claim a reviewer can check while a global list would also hide
the line from the spec that does not expect it. The message stays collected in portal.browserErrors
and still appears in the failure a broken page reports; only the echo is dropped. The gateway
reporting-path spec deliberately declares nothing for its page error, since the fixture fails the
spec over it.

### D-341 — The error-mirror mute names what it expects and forwards the rest

> _2026-10-01 · core/blong-browser · active · sha256:22284a8d6e6a_

The vitest helper behind the deliberate-error cases takes the expected mirror as a required second
argument — `muteErrorMirrors(body, ["fail.method failed", "Query failed"])` — and passes every
console.error call that matches none of those substrings to the console that was there before. The
first shape muted console.error for the whole case, which was narrower than the file-wide mute it
replaced but still swallowed a mirror the case did not predict, and a swallowed unexpected dialog is
the one clue to a real breakage. Required rather than optional so a case cannot drift back to muting
everything, and forwarding rather than dropping so a pattern that goes stale shows up as the noise
returning instead of as a lost line. Patterns are matched against every argument of the call, so a
case can name a method name and an error message in the same declaration.

### D-346 — Editor docs images come from blong-browser's own Storybook

> _2026-10-01 · core/blong-browser · active · sha256:b1405c40e71b_

The Editor/… stories live in `core/blong-browser/src/components/Editor/stories` and the Storybook
that serves them is this package's (port 6006), not the realm's — `concepts/editor-features.md`
claimed `cd demo/blong-marine && npm run storybook` served them, which is wrong, so the capture spec
(`test/docs.play.ts`), the Playwright config and the webServer that starts Storybook all live in the
package that owns the stories. The preview decorator renders every component story with
`portal.debug: true`, so a debug Form Inspector sits in every capture; it is hidden with a style tag
rather than cropped, because hiding it also restores the width the form has in an application.

### D-483 — Volatile text is redacted, not masked

> _2026-10-10 · core/blong-browser · active · sha256:044654d46ca1_

Screenshot helpers now offer text redaction beside masking: `src/playwright/redact.ts` exports
`redactText` (pure) and `redactPageText` (the page walk), and a match becomes `###` in place, so the
layout, the columns and the headers survive. `mask` paints an element box, which is right when the
whole cell is noise and wrong as soon as part of it is the point: the commander k8s shots masked
five columns to hide random pod names and uids, and the mask was also hiding `Spec.DnsPolicy` and
`Spec.EnableServiceLinks`, which are stable and informative — the pod name now keeps its workload
prefix and redacts only the generated tail. A string pattern is literal, a RegExp is a pattern and
gains `g` if the caller left it off. Two consequences are documented on the module: it rewrites only
text already on the page, so a breadcrumb rendered by the drill needs its own call after that
navigation, and it lasts for the rest of the test, so a step looking a row up by name must read the
name after the redaction. The model CRUD helpers carry the option too: `browseModel`,
`createAndEditModel` and `cleanupModel` take `redact` and apply it before every capture they take —
redact, then screenshot, pinned by a unit test — so a model spec names a volatile value where it
already names its fields instead of writing a custom spec to mask a column.

### D-519 — The browser bundle stays server-free, and its two node imports are deliberate

> _2026-10-11 · core/blong-browser · active · sha256:c0bb42f8c884_

Checked because it looked accidental. The built suite bundle mentions fastify, cacache and knex once
each and all three are doc-comment prose rather than code, and its only node-shaped imports are the
browser http adapter's own lazy ones: undici and node:fs are held in variables and imported through
@vite-ignore so the bundler leaves them unresolved, which is how a browser build offers a node
fallback without pulling node in. The guard is core/blong-browser/src/browserBundle.test.ts: it
transforms the browser platform's own entry and walks the module graph, failing if a server module
of blong-gogo enters it, and its three assertions pass. So the answer to the housekeeping question
is no, and the property is pinned rather than remembered.

### D-570 — Test UI is fixture-first with a browser host

> _2026-10-18 · core/blong-browser · active · sha256:1ccb38f5dee2_

The TestRun console landed in core/blong-browser with a recorded fixture before a runner existed.
Browser-local execution is the primary host: browser/test groups dispatch through the HTTP adapter,
so their steps never need to cross JSON-RPC and the executor can run in the page. A server-side
runner with cursor polling is the fallback for server/test groups that need server features. The
wire model was drafted before the Storybook review and is now confirmed by the component, the
browser source and the polling source; the plan is
[#297](https://github.com/feasibleone/blong/issues/297) and the model is `src/types/testRun.ts`.

### D-571 — TestRun tree-table is a custom treegrid

> _2026-10-18 · core/blong-browser · active · sha256:23dbecea7863_

The TestRun tree-table is a custom role=treegrid with CSS bars rather than PrimeReact TreeTable. The
sticky ruler, the per-row bars and the now marker must share one percentage scale; a body template
inside a table would need the same math plus more CSS overrides. The custom grid also gives full
control of row height (24px), keyboard navigation and the collapsed-group envelope. PrimeReact is
still used for Button, Card and InputText.

### D-572 — TestRun parent bars and graph orientation

> _2026-10-18 · core/blong-browser · active · sha256:bafc4d6184f3_

A parent row's bar is the union of its leaves' execution spans: the earliest leaf startedAt to the
latest leaf endedAt, in the worst leaf's status colour (failed, then running, then pending, then
completed). The queue line is not part of the parent range.

The graph draws top to bottom when fewer than five steps share a level, because the graph card is
tall and narrow, and left to right otherwise. Components of one or two steps are pulled out into a
flex group beside the drawn graph and reuse the graph node's 128 by 26 rectangle, status border,
status dot and label; the drawn graph keeps only components of three or more steps.

The graph keeps its natural node size and is never scaled up to the measured card; the card scrolls
when the drawing is larger than the space. The whole console inherits the PrimeReact theme font, so
the status bar, tree, graph labels and details drawer share one family. The rules are implemented in
`testRunLayout.ts` and covered by `testRunLayout.test.ts`.

### D-573 — TestRun details panel and source pointers

> _2026-10-18 · core/blong-browser · active · sha256:7cd8104307ad_

The details panel is a 240 px row at the bottom of the console, toggled from the status bar and the
`l` key. It is a plain toggle: a step change updates the content but not the open state, and there
is no backdrop or Escape close. The Log tab is the default; `logRows` interleaves executor lines
with step assertion messages and their captured source pointers.

A step and every assertion carry file, line, column and symbol; `sourceHref` turns a pointer into an
`https` or `vscode` URL only when the optional `sourceLink` base and scheme are configured,
otherwise the pointer is shown unlinked. A real run fills the pointers through the executor; the
hand-authored fixture still fills them for the frozen stories, and a recorder is T-368.

### D-574 — TestExecutor split and browser-local source

> _2026-10-18 · core/blong-browser · active · sha256:42be2d060e89_

The executor implementation is `executor.ts` with no node imports; `index.ts` is the server entry
that injects `node:assert`, and `browser.ts` is the browser entry with a small fallback assert. The
split keeps every existing server caller unchanged while giving the page a module the bundler can
carry.

Assertion calls are wrapped in the executor, not in the browser source, so both hosts record the
same message, outcome, timestamp and source pointer; `step:dependency` is emitted by the tracker the
first time an edge is seen. `BrowserTestRunSource` lives in `core/blong-browser` rather than
`core/blong-chain` because it emits the console's wire model, which the plan allowed as the cleaner
host-package direction; chain stays free of UI types.

### D-577 — TestRun visual baselines use the frozen fixture stories

> _2026-10-18 · core/blong-browser · active · sha256:6c1b28bca19c_

The screenshot spec uses Page in its empty picker state plus Completed, Failure and Dense from the
session-flow fixture, never the live Replay or Live stories. Those stories take no clock, so no now
marker or duration counter moves between runs; the spec still masks the now marker and disables
animations as a guard. A future baseline that needs a live story should freeze its clock through the
replay source instead of loosening the tolerance.

### D-581 — Suite portal menus extend the model menu

> _2026-10-18 · core/blong-browser · active · sha256:0f85da0238fb_

A suite's ui.portal.portal.menu is a contribution, not the whole menu: the model aggregator composes
its generated groups with the configured groups through mergePortalConfigs. A menu group may carry
an explicit id. The Test group needs one because its first child is an access.test.run method, so
the derived group id would otherwise be portal-menu-access and collide with the Access model group,
making menuClick ambiguous.

### D-582 — Source links are build-injected for DEV and CI

> _2026-10-18 · core/blong-browser · active · sha256:df60f8c4a1b9_

The console cannot read process.env, and a run captures either an absolute file URL or a Vite path
relative to the package root. defineBlongViteConfig and defineBlongStorybookMain therefore inject
`globalThis.__BLONG_SOURCE_LINK__` at build time with the workspace root, the package path, CI,
GITHUB_REPOSITORY, the branch and the optional VS Code remote segment. The default config points DEV
at `vscode://file` (or `vscode://vscode-remote/...` when BLONG_VSCODE_REMOTE is set) and a captured
CI run at the GitHub blob URL; an explicit sourceLink still wins.

### D-612 — A table column that names a dropdown renders the label

> _2026-10-23 · core/blong-browser · active · sha256:ba0da5575473_

The reviewer reported base64 strings in the id columns of the browse, cleanup and child tables. The
stored value did reach the table, but the widget type of a column was taken from `widget.type`
alone, so a column declaring only `widget.dropdown` rendered as plain text. `resolveWidgetType` now
maps a named dropdown to the dropdown cell and a static option list to the select cell, and the
table loads the options a column asks for through `portalDropdownList`. PrimeReact keeps a rendered
row as it is and does not redraw it when only the cell `body` callback changes, so options that
arrive after the first paint would leave the id on screen: the table is re-keyed on the loaded
option counts, which remounts it once and is constant for a table without label columns.

### D-613 — Integer grouping is opt-in, number grouping stays default

> _2026-10-23 · core/blong-browser · active · sha256:d2e34c42d142_

The reviewer saw a year rendered as `2,032`. The integer widget asked PrimeReact for grouping, whose
own default is on, so every four-digit year read as a quantity. The integer widget now groups only
when the field sets `widget.useGrouping`, while the number widget keeps PrimeReact's default and
takes `false` to switch grouping off: a number here is an amount far more often than a year, and the
option is declared on `IWidgetConfig` so a field can say which it is.

### D-615 — A table column carries what it needs to read, filter and edit

> _2026-10-25 · core/blong-browser · active · sha256:c5ff798835c3_

Porting the ut-prime column into TableWidget needed a decision per missing feature, and the rule
applied was that a column says what it needs rather than the table guessing. `optionsFilter`
({optionProperty: rowField}) narrows a pick-list to the row it is offered for; an empty row field
leaves the list whole, because the first pick must not be blocked by the value it is about to set,
and `parent` stays as the shorthand for an option that carries the key under the field's own name.
Sorting a form table reorders the view only: the stored row order is the order the record was saved
in and the row key is what an edit lands on, so `onSort` updates local state and never calls
`onChange` — the list mode keeps sorting through the server. `translation` routes a text cell
through the `Text` component and `formatOptions` sends date, time, number, currency and percent
cells through one `formatValue` helper so a table and a form show a value alike; the helper keeps
the numeric defaults the old `toLocaleString` used, so a port does not silently restyle every date
in the product. `compare` renders the value a cell had beside the one it has, through the same body
so a label, a date and a currency read alike in both halves. A `file` cell links only when the
column sets `download`: a url built from a path that is not there is a broken link. The
`selectTableRadio` cell commits directly through the same path as a cycle cell instead of ut-prime's
external selection set, and a cycle or radio cell now refuses to write when the table is read-only —
a read-only card had been able to change the form. Each capability has a story under
Editor/TableColumns (plus OptionsFilter in Editor/CascadedDropdowns), and the set carries the
`table-columns` tag so the interactions are exercised with
`test-storybook --includeTags table-columns` rather than left to a picture.

### D-616 — Formatting is specified, and resolves column, user, system, language

> _2026-10-25 · core/blong-browser · active · sha256:a1c28e610422_

Formatting is specified rather than inherited from the runtime locale, and its settings resolve
through four layers, most specific first: the column's own widget.formatOptions, the user's
preference, the system-wide configuration, and the per-language default. The chain resolves key by
key, so a user who only chose a 24-hour clock keeps the system date style, and a column that only
sets decimals keeps everything else. The locale defaults to the UI language and is never read from
the machine, because the same record must not render differently on two screens. This replaced an
attempt to reproduce the old toLocaleString output exactly: parity with an unspecified behaviour
could not be maintained, and the user rejected it in favour of a specified, uniform one at the cost
of re-recording the Playwright capture baselines.

### D-617 — A row's unsaved picks travel to sibling cells through a context

> _2026-10-25 · core/blong-browser · active · sha256:b4d2679c8765_

A table cell's editor is memoized by PrimeReact on the row data it was given, so re-rendering the
table does not reach a cell whose dropdown list is narrowed by a sibling: the list a new row offers
is whatever the whole table holds, because the sibling is still empty when the row enters edit mode.
The table therefore records the picks made in the fields a cascade depends on (the row side of an
optionsFilter, or a parent) and hands them to the cell editors through a React context, which a
consumer reads regardless of the memoized ancestors above it. The record also means the list follows
a pick in a row that has not been saved yet, and it is cleared when the row stops being edited so a
cancelled edit leaves nothing behind.

### D-618 — Inline editing is a table mode, and the cell holds what was typed

> _2026-10-25 · core/blong-browser · active · sha256:55ebf357995a_

A table declares inline editing once, on the widget, and every column that is not read-only becomes
its own editor: no pencil column, no row-edit state, and each change written into the form array the
moment it happens, carrying the label and the lookup fields a pick brings. The unit of refusal is
the column, because readOnly is already there and a column someone wants back as text is the common
case, while a per-column opt-in would make a table that is half one mode and half the other with
nothing on screen to say so. The cell keeps the text it is showing until the commit returns: an
input bound straight to the committed value loses keystrokes, because the value arrives one render
after the keystroke that caused it, so the cell adopts an outside value only while it is not being
used.

### D-620 — TableWidget is split by feature, not by layer

> _2026-10-25 · core/blong-browser · active · sha256:5780bd4369da_

TableWidget was one 2000-line file, so it was split by feature rather than by layer: cells holds
what a cell reads and how it edits, model holds the pure derivations (a column, an empty row, the
options a pick offers and the fields it carries, the parent key), and the hooks hold the three
pieces of state a table owns — the option lists it loads, the picks a row has made while being
edited, the server read of a list and the rows a page shows. The component keeps what only it can
decide: which mode it is in, where an edit goes, and the JSX that lays the table out. The seams were
chosen where the dependency already ran one way — cells and model never import the component — so a
test or a story can reach a piece without mounting a table, and a change to paging cannot touch a
cell.

### D-632 — Only the Playwright teardown writes a translation seed

> _2026-10-25 · core/blong-browser · active · sha256:0ea929f7884f_

Tests run in parallel workers, so a test never touches the seed file: each test writes one pending
JSON file under a run token created in globalSetup, written to a temporary name and renamed into
place, and only globalTeardown merges. The teardown re-reads the seed under an advisory lock
immediately before an atomic write, so a concurrent run cannot lose the other run additions, and a
sharded run is refused because harvesting is a local single-run activity. The run token also keeps
an aborted run pending files out of the next run.

### D-633 — The seed writer lives behind the playwright exports only

> _2026-10-25 · core/blong-browser · active · sha256:48155962ccc7_

The rendered-string collector must be in the app bundle because useText records through it, so it is
a dependency-free browser module. Everything that touches the file system, the seed parser, the
sorter and the teardown, lives in src/playwright and is exported only from the playwright entry
points, which the app never imports. A test walks the static import graph from src/index.ts and
fails on a node builtin or a playwright module, so the boundary is checked rather than remembered.

### D-634 — An in-app page reports untranslated rendered strings

> _2026-10-25 · core/blong-browser · active · sha256:d72576210569_

The collector is also useful outside Playwright, so it is switched on by portal config
translation.collect rather than only by the test fixture. When on, a menu entry opens a page listing
the keys this session rendered without a translation, with a copy button that yields seed lines. The
page is client-only and persists nothing, because writing the seed is the Playwright teardown job
and both paths must not edit the same file.

### D-635 — A record's name is translated by SQL, only labels by the client

> _2026-10-26 · core/blong-browser · active · sha256:ad1ab9d566d4_

A review rejected translating a record's name in the browser. A label is a string the model
declares, so the client may look it up in the dictionary; a record name is data, and translating it
at render means shipping every resource in every language to every session and letting a dictionary
key collide with a record name (reported when pickPatch copied a translated label back into a
field). The rule is now: labels are translated by the client, data by the SQL that reads it, with
the stored value as the fallback, and the only client-side use of a translated value is pickPatch,
which copies the option the reader chose. The active language travels as the x-blong-language header
(read from `html[data-language]`, which setLanguage sets) and the gateway falls back to the token
claim; the reads left join core_translation and select COALESCE(translatedName, stored name),
covering a row's own name including a table with its own resource.nameColumn, a joined reference
label and a dropdown list. A language switch therefore refetches, which LanguageDataRefresh does by
clearing the dropdown registry and invalidating the queries.

### D-657 — A feedback target is identified by a logical id in data-feedback-id

> _2026-10-28 · core/blong-browser · active · sha256:b76ce6d483a7_

The identity a coding agent needs is the place in the realm, not the DOM node. Every supported
element therefore carries data-feedback-id with the grammar subject dot object dot page dot part dot
partId, for example marine.coral.browse.column.coralName or blong.portal.menu.marine.coral.browse,
and data-feedback-kind plus data-feedback-label beside it. The page segment is browse, new, open,
report or report dot reportId, so a report instance stays distinguishable, and blong is the subject
of the framework own screens that belong to no realm. The id is composed where the element is
rendered, from the model context an Editor publishes downward, which is why the identifier survives
a card rename only if cardName stays stable. A caller that cannot name a realm uses the page route
as the object segment and the element kind alone as the part.

### D-658 — The feedback screenshot uses the Screen Capture API

> _2026-10-28 · core/blong-browser · active · sha256:f80dee01d929_

The requester chose navigator.mediaDevices.getDisplayMedia over a DOM-to-image capture. It needs no
dependency, it needs a user gesture that the submit button already is, and it captures exactly what
the person saw rather than a re-rendered approximation that usually loses cross-origin images and
web fonts. The costs are real and are accepted: it requires a secure context, it shows a picker, and
inside an iframe it requires the display-capture permission, so a Storybook story and a headless
Playwright run cannot use the live API and stub it instead. The frame is drawn to a canvas,
downscaled and exported as a JPEG data URL with a byte cap, and the tracks are stopped immediately
so the capture indicator does not linger. A refused or unavailable capture is not an error: the
session is submitted with shotStatus denied or unavailable and the review page says so.

### D-659 — Feedback mode freezes the UI by event interception, not by pausing React

> _2026-10-28 · core/blong-browser · active · sha256:f8dbf82dcc94_

The mode must not close a menu, a hint or a dropdown that is open when it starts, nor while it runs.
Two mechanisms do that and nothing else does. A capture-phase listener on the document, installed
only while the mode is active, stops pointerdown, mousedown, click and keydown from reaching
PrimeReact whenever the event lands on a feedback target or on the portrait layer, and calls
preventDefault so focus never moves and a Dropdown or OverlayPanel does not see the blur that closes
it. Timers that are ours are paused instead of blocked: the ActionHint overlay keeps its remaining
lifetime and resumes on exit, and a Toast shown while the mode is active is re-shown with a long
fixed life. What cannot be frozen is a hover-only affordance such as a tooltip, because the pointer
has to leave the element to reach the callout, so a tooltip by nature disappears; the plan accepts
that and records the title attribute into the feedback item so the text is not lost.

### D-662 — blong-browser names the feedback methods in portal config

> _2026-10-28 · core/blong-browser · active · sha256:d2ec54a09565_

The browser half of the feature must not depend on the feedback package. The toggle, the overlay,
the callouts and the prose preview are generic; which realm answers them is configuration, exactly
as portal.translation.load names the dictionary readers instead of importing core. portal.feedback
therefore carries enabled, the submit method, the session and shot readers the review page calls,
and the permission each surface checks, and a suite that omits the block renders no toggle at all.
That default is deliberate: the button adds a node to the menubar, and every visual baseline that
predates it would otherwise be invalidated by a feature the suite never turned on.

### D-666 — The feedback wiring is read from the static portal config first

> _2026-10-28 · core/blong-browser · active · sha256:2422ad81b146_

useFeedbackConfig prefers config.portal.feedback — the block a suite writes at ui.portal.portal —
and falls back to the composed portal document. Both are needed: the static block is what the model
aggregator spreads into its portalConfigGet answer, so it is the primary source, while a deployment
that ships the block through a realm's own portal handler reaches the shell only in the composed
answer. mergePortalConfigs now carries feedback through composition as well, because it builds its
result field by field and dropped the block; a composed answer missing it leaves the suite with no
switch. The unit test in src/portalConfig.test.ts pins that.

### D-667 — The mode's activity is a context, not a store subscription

> _2026-10-29 · core/blong-browser · active · sha256:d3f0f0b0ab29_

Every annotated component used to read feedback.active from the store, which is a subscription per
Card, every Text, every Button and every column. They now read FeedbackActiveContext, published once
by App, and each hook answers undefined while the mode is off: no identifier composed, no attributes
allocated, no provider rendered. An optional call is what makes it cheap at the call sites —
factory?.(kind, name, t(label)) does not evaluate its arguments when the factory is undefined, so a
translated label is not computed for a button nobody is annotating. Card and Editor build their
children once and wrap them only when a node exists, so an inactive tree has exactly the DOM it had
before the feature.

### D-695 — The browser honours $meta.expect like the server does

> _2026-10-30 · core/blong-browser · active · sha256:1386b9c31717_

Expected errors were demoted at the adapters and at the gateway, and nowhere else: the browser's
handler proxy logged every failed call at `error` level and raised the global dialog whatever the
caller had declared. A UI flow that asserts a refusal on purpose therefore reached the CI report as
`[browser] error: [blong] ... failed` beside the refusals nobody asked for.

`core/blong-browser/src/expected.ts` restates the server's matching rules (one type, an array, a
trailing `.*` wildcard) because `blong-gogo` is the runtime and never a browser dependency. The
proxy reads `expect` off the call's `$meta`, records such a failure at `debug` level, skips both the
console error and the dialog, and still rethrows so the caller's assertion sees the refusal.

The spec keeps its own statement of what it provokes: `blongExpectedBrowserErrors` names the lines a
Playwright run expects, which is the half no application code can silence — Chromium prints the
console error for any non-2xx response itself.

### D-696 — The unit setup stubs the media and canvas primitives jsdom lacks

> _2026-10-30 · core/blong-browser · active · sha256:1346bdd94dee_

jsdom implements neither media playback nor a 2D canvas, and reports each gap through
`console.error` as `Error: Not implemented: HTMLMediaElement.prototype.play`, which reads as a
failure of the code under test rather than as a gap in the simulator. They come from the screen
capture, which draws a captured frame through a video element into a canvas.

The unit setup now stubs `play`, `pause`, `getContext` and `toDataURL` with the reasoning beside
them. The capture's real path runs in a browser, where blong-sport's `test/feedback.play.ts` stubs
the picker and captures the frame; the unit test asserts only the overlay attribute around the grab,
so it needs the primitives to exist rather than to work. The suite runs its 737 tests with no
not-implemented line left.

### D-734 — The portal brand is one block inside the inner portal key

> _2026-11-02 · core/blong-browser · active · sha256:fa6eb20ac7ba_

The portal brand is one block, `brand: {logoUrl, logoIcon, orgTitle, orgLogoUrl, orgIcon}`, placed
inside the inner `ui.portal.portal` key, so `IPortalConfig` carries it and `portalConfigGet` hands
it to the shell (same placement as `profile`, D-011). Two readers, two sources by necessity: the
login screen reads it from the static browser config, because it paints before a session exists and
composing the merged config needs one, while the menubar and the empty state read it from the merged
portal config. `App` therefore reads `config.portal.brand` and passes the five values to `Login`,
which already accepted `logoUrl`/`orgTitle` and was only ever handed the hardcoded globe.

The toolbar takes the mark at `--blong-portal-brand-height` (a CSS cap, not an attribute) so a 200px
file and a 32px file leave the menubar the height its text always made it: measured 49px with and
without the logo on both deployments. The empty state draws the same file large with the portal name
in an h1 and the organisation beneath it, and it renders only when a suite configured a brand — a
portal without one keeps the empty body it always had, which is what keeps every existing visual
baseline valid (D-011, D-630).

### D-740 — Brand labels render through Text so a dictionary can rename them

> _2026-11-02 · core/blong-browser · active · sha256:f0c724011b9d_

Every brand label renders through `<Text>`: the portal name in the toolbar and in the empty state,
the organisation name beside it, and the same two on the login and self-registration screens. A
suite configures one string and a reader may be in another language, and `Text` looks the string up
in the active dictionary and falls back to it, so a translation renames the product without the
suite knowing which language is active. The class names moved from a plain span onto `Text`
(`className`), so the CSS and the rendering are unchanged in English and the screenshot baselines
did not have to move.

### D-744 — Feedback mode never remounts the page it annotates

> _2026-11-03 · core/blong-browser · active · sha256:641ec8a89a2d_

Feedback mode annotates the page without ever changing the page's tree. `FeedbackRegion` and
`FeedbackPath` now render their provider whether the mode is on or off, with `null` as the path
while it is off, and the call sites that returned their children bare (`Card`, `Editor`,
`TableWidget`) pass `path={node?.path}` instead.

The provider used to appear only when the mode was on, which reads like it costs nothing and is not:
returning `children` bare puts the wrapped subtree under a different parent the moment the mode is
switched on, and React remounts a subtree whose parent changes. A table therefore lost its search,
its column filters, its sort and its page — and re-read the list under the reader — at exactly the
moment the reader was about to comment on it; an editor lost the fields it was about to comment on.
The evidence is a DOM node replaced across the toggle, not a re-render. A provider renders no
element and its `null` is the value a consumer already reads outside one, so the stable tree costs
nothing visible: no layout, no selector, no baseline.

The Explorer's column-header wrapper stays conditional, and that one is deliberate: it adds a real
`<span>` only while the mode is on, and the span is the target. It holds no state — a translated
label — so nothing is lost by remounting it, while always rendering it would change the DOM of every
table header and every visual baseline.

The club browse spec keeps its search term into the capture now instead of losing it to the remount:
the baseline for that shot shows an empty search box, and the delta is inside the suite's pixel
tolerance, so the picture is refreshed whenever that spec is recaptured rather than churned for this
change.

### D-745 — The portal shell imports PrimeReact from primereact/shell.tsx, not the barrel

> _2026-11-03 · core/blong-browser · active · sha256:ad95bdf76d75_

A dev server serves one module per request and does not tree-shake, so one import of
`src/primereact/index.tsx` fetched every PrimeReact component the package wraps. The portal shell
imported three symbols from it and paid for all 45 pre-bundled chunks (1520 KB, of which the shell
draws 308 KB) before the login form could paint, and every Playwright test pays that load in a fresh
browser context.

The wrappers the shell needs now live in `src/primereact/shell.tsx`, and the shell components import
them from there; `index.tsx` re-exports the module, so the public surface is unchanged and widgets
keep importing the barrel. Measured on the marine demo with a warm dev server: 305 scripts and 45
PrimeReact chunks before, 271 and 16 after, and the login form visible at 1047 ms in a test worker
instead of 549 ms. Prod tree-shakes either way, so the split costs nothing there.

The rule for the next component: a symbol the shell renders before a page loads belongs in
`shell.tsx`; anything a page, widget or model renders stays in `index.tsx`.

### D-746 — The Vite dev scan is limited to index.html, not a stale storybook build

> _2026-11-03 · core/blong-browser · active · sha256:9b9a20e56f92_

Vite's dependency scan walks every HTML file it can reach from the project root, and the demo
packages keep a `storybook-static/` build of the blong-browser stories beside their sources. One of
those bundles imports `@sinclair/typebox-codegen`, which is not installed, so the scan aborted with
"Failed to run dependency scan. Skipping dependency pre-bundling" and the dev server served the raw
module graph: every dependency the browser discovered was optimised on the fly, each discovery
rewriting the bundle and reloading the page. A cold Playwright run measured four document loads and
2269 ms before the login form.

`optimizeDeps.entries: ['index.html']` in `src/vite.ts` narrows the scan to the application's own
entry, so the story build is not part of the graph. The same measurement is now one document load
and 977 ms. A package that adds a second real entry (an admin page, a widget bundle) must add it to
that list, or its dependencies fall back to discovery-time optimisation again.

### D-747 — An eager layer imports no page module; the shell warms pages on idle

> _2026-11-03 · core/blong-browser · active · sha256:85a7cdde2a75_

blong-sport's login screen fetched 478 scripts and 11.5 MB, where an app that does not mount the
`party` realm fetched 272 scripts and 5.6 MB. One static import did it:
`realm/blong-party/browser/orchestrator/component/selfRegistration.ts` imported the `.tsx` page at
the top of the module, and that page imports `SelfRegistration` and `useBlong` from the package root
— so every app mounting `party` parsed every widget, viewer, editor, report and test-run module
before the login form could paint. The other realms already hide the page behind
`component: async () => (await import(...))`; this one was the exception.

Two rules came out of it. A page registration is a factory the portal awaits, so a page module is
imported inside the registration and never at the top of the layer file — an eager layer file is
part of the boot, and one root import there is the whole library. And the page system is worth
warming on purpose: `prefetchPageSystem()` in `src/prefetch.ts`, called from `App`'s mount effect,
imports the package root on an idle callback once the shell is painted, so the chunks a page needs
arrive while the reader types a password instead of when they click. It never blocks a paint, it
swallows its own failure (a page opened anyway imports what it needs), and it marks
`document.documentElement.dataset.blongPrefetch` done or failed so a test can wait on the warm-up
rather than race it.

Measured on the sport app, local, fresh context: login form 882 ms before and 880 ms after the
prefetch was added, with the first page open dropping from 314-376 ms to 228-278 ms. The graph went
from 478 scripts to 230 at the form and from 11.5 MB to 5.6 MB.

### D-748 — What a page reads must not outlive the page

> _2026-11-03 · core/blong-browser · active · sha256:579661f5157b_

A signed-in page can be shared across the tests of a file, and the first attempt showed why nobody
had noticed it could not: after the first tests, four of `records.play.ts`'s sixteen failed. The
server log gave the cause — the attachment form inserted a `documentId` that did not exist, refused
by the foreign key — and the id belonged to a document an earlier run had created and the cleanup
had since deleted. Three caches outlive a page and each answered with the session's first answer:
the dropdown registry (`dropdownRegistry`, cleared only on a language change), the portal
orchestrator's `portalDropdownList`, which kept its resolved promise in a module-level map so the
first list of a session was the only list, and TanStack's query cache, which the portal invalidates
only for the namespace it saved. A user met the first two as "reload to see the record you just
made"; a test met them only once a page outlived its test, which is why the suite had never shown
it.

The fixes are one rule: what a page reads must not outlive the page. `portalDropdownList` now drops
its entry when the call settles — the map exists to de-duplicate concurrent widgets, not to cache —
and the portal's `command` clears the dropdown registry and invalidates the query cache at the
moment a page opens, which is the read a reload would have made. With those in place, `shared.ts`
offers a test object a file opts into by importing it: one browser context per worker, the first
test signs in, every test ends with `tabsCloseAll()`, and the page a test gets is the empty portal a
boot would have produced. Measured with `records.play.ts`: sixteen tests went from two minutes and
four failures to 24 s green; `relationships` and `competition` were 39 tests in 32 s and the
remaining eight sport specs 81 tests in 31 s. The specs that harvest translations
(`bgModels.play.ts`) keep the per-test `portal`, because a shared page cannot attribute what it
rendered to one test.

Two consequences for the suite. Grouping the per-model CRUD tests is no longer needed — sharing
removes the boot, which is what grouping was for, and two mechanisms for one saving would only need
explaining twice. And a spec that opts in must set its file-wide options (permissions, language)
with `test.use` before its first test, since those are applied once to the shared session.

### D-758 — Feedback dictation defaults to webSpeech, sherpa is optional

> _2026-11-04 · core/blong-browser · active · sha256:69d121e9f851_

The feedback mode takes dictation through two engines behind one contract. The Web Speech API is the
default because it costs nothing to ship and needs no model download; it is a cloud service in
Chrome, so a suite that must not send audio anywhere selects sherpa, which runs a Zipformer model
locally through WebAssembly. sherpa is loaded by an optional dynamic import the way
core/semantic-log loads @huggingface/transformers: blong-browser must type-check and run with the
package absent, so the module name is configuration and the config carries the four model URLs
rather than a bundle.

Dictation is enabled per suite through portal.feedback.speech, exactly as the mode itself is, so a
portal that never asked for a microphone shows no microphone. The automatic start on creating a
callout or focusing its text hurts nobody because it only runs when navigator.permissions already
reports microphone as granted: an auto-start that raised a permission prompt would ambush a person
who clicked a card, and a denied prompt poisons the origin for the rest of the session. The mic
button is the one place a prompt is allowed, because a click on it is consent.

Interim transcriptions are never written into the draft. The store holds what the person typed and
what the engine already finalised; the phrase still being recognised is drawn as a caption under the
text area, so a person editing while speaking cannot lose their words to a partial result that then
changes.

### D-759 — Dictation is tested against a stubbed recogniser

> _2026-11-04 · core/blong-browser · active · sha256:063de5d92547_

Playwright's Chromium defines no speech recogniser, so `realm/blong-sport/test/feedback.play.ts`
cannot photograph a microphone it did not stub: the existing callout captures stayed byte-identical
after the suite turned dictation on, which reads like the feature missing rather than the browser
lacking a service. The dictation test therefore installs a fake `SpeechRecognition` and a
`permissions.query` that answers granted, and it runs last in the file so the captures taken before
it keep their baselines. The fake is deleted at the end of the test because the page is shared per
worker and a recogniser left behind would put a microphone button into the next spec's screenshots.
The same limitation means a real Chrome is the only place the transcription itself is verified,
which is why T-612 stands.

### D-760 — Speech engines read a standing environment a story can replace

> _2026-11-04 · core/blong-browser · active · sha256:d4f77b7ccc52_

The speech engines take an environment object — the recogniser constructor, the module loader, the
media and audio-context factories — and a story installs a standing one that every engine falls back
to when no caller passes its own. That seam exists because Storybook cannot reach the real thing: it
has no model server and no microphone a test can drive, and the sherpa runtime a browser needs is a
static WASM bundle rather than an importable module. With the seam, the sherpa story is a bench that
takes a runtime URL, imports it for real and runs the actual engine through the layer, so the
failure of the npm `sherpa-onnx` package in a browser
(`NODERAWFS is currently only supported on Node.js environment`) is what the person sees rather than
something a comment claims. `installSpeechEnvironment(undefined)` restores the browser, and the
story calls it on unmount so one story cannot leave another without a recogniser. The alternative —
a scripted fake recogniser in the story — was rejected: it would show a dictation flow that could
not tell the person whether their model, their runtime or the engine were wrong, which is the only
question the story is asked.

### D-761 — Dictation follows the portal's language

> _2026-11-06 · core/blong-browser · active · sha256:6f1867ee48f9_

The engine is handed the language the portal is being read in, ahead of any `speech.language` the
block names; the block's value is only the fallback for a page that has no language of its own, and
the English switch on the callout overrides both. A person reads the application in one language and
describes what is wrong with it in the same one, so a deployment-pinned language would be wrong the
moment the portal was translated. A phrase already under way keeps the language it started in: the
next start reads the new one, which is the price of not restarting the recogniser in the middle of a
sentence.

### D-762 — Unspoken punctuation is written by the mode, not by an engine

> _2026-11-06 · core/blong-browser · active · sha256:e0ad740a85c1_

Neither engine punctuates. The Web Speech API returns bare words and a Zipformer model produces none
at all, so the correction is ours and is a switch the person holds rather than a config field,
because it is a preference about their own dictation. It capitalises a sentence and terminates it
and does nothing cleverer: guessing at commas would put words in the person's mouth. A phrase whose
first words were already taken into the comment is mid-sentence by definition, so its remainder is
left exactly as it was spoken.

### D-763 — Dictation switches live until the page is reloaded, on-device by default

> _2026-11-06 · core/blong-browser · active · sha256:0ee373f60635_

Three preferences sit at module scope in `speech.ts` beside the session — `punctuation` on,
`onDevice` and `english` off — and are never written to storage. They are the person's and belong to
this sitting: the suite decides whether there is a microphone at all, and a persisted choice would
follow them into a portal whose language is not the one they forced last week. `onDevice` sets
`SpeechRecognition.processLocally` and is offered only where the recogniser advertises it, through
the constructor's `available` question or a prototype property. It starts off and falls back to the
service in every doubtful case — a language whose model would have to be downloaded, a recogniser
that refuses the flag outright, or a model that hears a voice and transcribes nothing — for the
reason `D-769` gives. A model that runs in the page is always local and a fixed model cannot be
talked out of its language, so the local and English pills are not drawn for sherpa.

### D-764 — The phrase under way can be taken or dropped before the engine finishes it

> _2026-11-06 · core/blong-browser · active · sha256:cfa2d073e4f8_

A dictation is heard twice — once while it is being recognised and again when it finishes — so a
person who takes the words into the comment before the end would have them written twice. The
session therefore remembers the words already handled and cuts them off the front of everything the
engine reports next, comparing by word and ignoring case because an engine re-cases its interim
result as the sentence becomes clear. Taking and dropping differ only in where the words go: one
appends them verbatim, the other forgets them, and both leave the rest of the phrase to arrive
normally. The words are taken as spoken, without punctuation, because a phrase cut in half is not a
sentence.

### D-765 — A four-second pause ends a dictation session

> _2026-11-06 · core/blong-browser · active · sha256:1205a78e5e52_

Both engines end the session after four seconds without speech instead of holding the microphone
open for as long as the box exists. A recogniser that restarts itself on `onend` would otherwise
keep a box reading as listening long after the person finished, which is a statement about a
microphone that is not true. The Web Speech engine resets the clock on every result; the sherpa
engine resets it only on a frame loud enough to be a voice, because a streaming model never reports
that nothing was said. The close is reported as `silence`, which the session treats as the person
stopping rather than as a failure: nothing is written and no error is shown.

### D-766 — A result reported as a dictation session closes is dropped

> _2026-11-06 · core/blong-browser · active · sha256:6878ac369e93_

A recogniser reports what it heard a moment after it was told to stop, and the engine's result
handler took those words without asking whether the session was still open. The silence close
stopped the recogniser, then the late result republished a listening snapshot and re-armed the pause
clock, so a callout that had just closed itself lit up again and claimed a microphone nothing was
reading. Both halves now ignore a phrase from an ended session: the engine refuses results once it
is closed, and the store refuses them once the session has given up. A person's own stop already
dropped them, because the generation had moved.

### D-767 — A switch pressed while a box is listening starts that dictation again

> _2026-11-06 · core/blong-browser · active · sha256:1a51ee8321ec_

A recogniser reads its language and its on-device flag only when it starts, so a pill pressed
mid-session changed nothing until the box was closed and opened by hand — and the seconds spent
pressing it ran down the four-second pause budget, which is how a person could switch to English and
then speak into a microphone that had already closed. The store keeps the session it started, with
the configuration unresolved, and a switch that actually changes restarts it so every value is read
again. A restart drops `auto`, because the microphone is open already or the session would not
exist, and re-asking the permission question would refuse the restart on a browser that does not
answer it.

### D-768 — The callout reads at the size of a form input

> _2026-11-06 · core/blong-browser · active · sha256:2d198940a2b9_

At 0.72rem the comment was the smallest text on the screen, two thirds of the field it described,
which reads as a tooltip rather than as the thing the person is writing. It is now 1rem, the size a
form input is written at, and the chrome around it — bevel, identifier, pills, phrase buttons —
scaled with it. The default box grew to 244 by 156 so the same number of words still fit. The wood
theme writes its inputs at 1.14rem, so a callout on a wood page is still a little smaller than the
field beside it, which is the right way round for a note.

### D-769 — On-device recognition is the default and gives way to the service

> _2026-11-06 · core/blong-browser · active · sha256:e5e22d7ccc97_

On-device recognition is the default again, and still gives way to the service in every doubtful
case. It was turned off when English dictation went silent while Bulgarian worked, which looked like
a model Chrome reports as available but cannot run; the real cause was the pause clock counting the
recogniser's warm-up (`D-772`), so the switch went back on. What remains is the fallback: a language
whose model would have to be downloaded, a recogniser that refuses the flag outright, and a session
that hears a voice and produces no word before its first-result wait expires all end on the service.
A session that falls back turns the switch off, so the next box does not spend the same wait finding
out again.

### D-771 — A closing dictation keeps the phrase it had already recognised

> _2026-11-06 · core/blong-browser · active · sha256:fd77c895b131_

A session that closed with a phrase still under way dropped it: the engine never finalised the words
the caption was showing, and the close cleared the state. A person who has just spoken expects those
words in the comment, so a close on a pause and a press of the microphone both write what the
caption holds, as it stands and without punctuation, because it is a phrase the engine had not
finished. The rule that a phrase arriving after the close is dropped still holds, so nothing is
written twice.

### D-772 — The pause is measured in tiers, and only once words are coming back

> _2026-11-06 · core/blong-browser · active · sha256:8f08444b22c4_

The four-second pause was a deadline from the moment a session opened, and recognition is not
instant: a service has to be reached or a model loaded, and the first use of a page is the slowest.
That is what closed the microphone in the middle of English speech while Bulgarian was quick enough
to answer first. The clock now runs in three tiers — fifteen seconds before any voice, ten between a
voice and its first word, four once a transcription is coming back — because a pause only means what
it says on a recogniser that is answering. Every result, speech start and speech end restarts it. A
deaf device model is still caught by the middle tier, which is the one that falls back to the
service.

### D-774 — The indicator tells a voice from a sound

> _2026-11-06 · core/blong-browser · active · sha256:1c31fccb8869_

The indicator had two states — a voice or nothing — and the recogniser's own events made it flicker
through the gaps between them, which read as a dot blinking during silence. It now has three: a dim
dot for a room, a still amber one for a sound that is not a voice, and a filled pulsing one for
speech. Both sound events and speech events feed it, and a level that was reached is held briefly
before it falls, so a burst of events cannot make it blink; sherpa decides the same three from the
loudness of each frame with two thresholds, the lower one for sound and the higher one for a voice.
The pause clock still listens only to speech.

### D-775 — The callout draws the wait it has left, and the pause is eight seconds

> _2026-11-06 · core/blong-browser · active · sha256:52e2163350b5_

The wait a session has left is drawn as a thin strip under the caption that drains to the left, and
starts again whenever a result restarts the clock. The engine reports the wait rather than the
callout assuming it, because only the engine knows which tier it is in and a bar that guessed would
lie. The strip also gives the answer to why the pause is now eight seconds: at four, the box closed
on a phrase the engine was about to finalise and the words arrived as the unfinished interim
instead, so the pause sat too close to the engine's own finalisation to be useful.

### D-776 — The switches are drawn on the box in use

> _2026-11-06 · core/blong-browser · active · sha256:4bd661148e04_

The three switches are drawn on the box in use and nowhere else. A page with six comments carried
eighteen pills, all saying the same thing about one page-wide preference, and the setting a person
changes while dictating belongs to the box they are dictating into. They appear when the box is
listening or has focus within it, which is why the box a person clicks is the box whose switches
they see; the rest keep their caption and their text.

### D-777 — A page's menubar placement is the model's own statement

> _2026-11-06 · core/blong-browser · active · sha256:a384294a9e59_

A realm with twenty models had twenty entries in one menubar group, which overflows a laptop screen
and makes nothing findable. Placement is now the model's own statement rather than the aggregator's
default: IModelSpec.classifier marks reference data and lands it in one shared Classifiers root with
a submenu per realm, IModelSpec.menu names a flat group (menu.group), nests (menu.root plus
menu.group) or hides the page, and menuMode replace on ui.portal.portal lets a realm hand-write the
whole menubar. A group title is the merge key across realms, so two realms contributing People and
Organisations produce one group with both sets of pages, and the classifier root is listed last
because reference data is looked up by exception. subjectTitle is honoured from the spec now; it was
silently overwritten with the capitalized subject before, so blong-core's Translations models were
grouped as Core. Group ids are slugs of the title, so they stay language independent and a nested
classifier submenu does not collide with the realm's own group test id.

### D-781 — The portal filters the menubar by the session's actions

> _2026-11-06 · core/blong-browser · active · sha256:06a60f6fc80f_

The menubar listed every page of every realm and left the refusal to the page, so a role scoped to
one realm saw an administrator's menu and learned about a missing grant by clicking and reading an
error dialog. The shell now filters the menu model instead: a page slice declares the action it
needs in permission, and buildMenuModel drops the entry whose action the session does not hold, plus
any group left with nothing to open. Comparison strips dots and case exactly as
access.authorization.list does, because a capability may be seeded as accessUserFind while the model
names access.user.find. That exposed a second bug: the model browse page declared
subject.object.browse, a name no role is ever granted, so the gate would have hidden every model
page; withDefaults now answers find for browse (and remove for delete), which is what the page
really calls. Two fixes went with the report. The error dialog was mounted twice -- App and Portal
both rendered it -- so one failure stacked two dialogs; App owns it now and the standalone Model
view mounts it beside the portal it renders. And Portal.command invalidated every query on every
page open, which refetched a failed tab behind the new page and raised the dismissed error again; it
now invalidates only the namespace of the page being opened.

### D-827 — The navigator is derived from a declared parent, not a boolean default

> _2026-11-12 · core/blong-browser · active · sha256:05beab50e300_

The navigator is now derived from a declared parent instead of being on by default.
`browser.navigator` used to default to true, so every model without a navigator widget rendered a
tree panel reading "No available options" beside its table — a fifth of the page spent on nothing,
on every access, party, gateway and core page. A model now declares `parent` (a string shorthand, or
`{object, field, parentField}`) and `withDefaults` derives the navigator widget, the browse table's
`master` cascade and the panel from it; `browser.navigator` only overrides that derivation.

The same reasoning settled the two ordering rules. The default order of a paged table is taken from
the model's declared `nameField`, never from the `${object}Name` guess: `gateway.application` has no
such column and the guess failed every read with 'Unknown column applicationName in order clause',
which is a broken page rather than an unordered one. The navigator is not ordered server-side at all
— its rows belong to another model's table, whose name may live in core_resource with no column of
its own — so the widget sorts the nodes it received by label and selects the first, which is also
the node at the top of the list.

Rejected alternatives: keeping the boolean default and asking realms to write `navigator: false`
(that is what the 24 declarations across sport, chat and access already demonstrated as noise), and
inferring the parent from a field's dropdown (a model with four dropdowns names no unique parent).

### D-829 — A spec purges what the page can only deactivate through the handler

> _2026-11-12 · core/blong-browser · active · sha256:fc4cd574c18a_

A model whose delete button deactivates keeps its row — that is what deactivate means — so a spec
that creates one record per run adds a row per run, all under the same name. The next run's edit
test opens the first row its search matches, and the older inactive record is as good a first row as
the one that run made; two area baselines were re-recorded picturing last run's deactivated area,
which is how the problem surfaced.

The page cannot clean this up, but the remove handler behind that button is a real delete.
`Portal.call` is that reach, added for the purpose: a spec ends with a purge that finds the rows by
a filter and calls the remove handler with their ids, so the database is left as the run found it.
`deletion.play.ts` already did this with a local helper; the Portal method is the shared version.

The rule to carry forward: a spec that asserts on a row must be able to name it uniquely. Where the
UI cannot delete, purge through the handler; where several rows can share a name, purge before and
after rather than trusting the order the table returns them in.

### D-852 — An asset field fills its sibling fields from the record

> _2026-11-14 · core/blong-browser · active · sha256:e5877d690bac_

A model often has columns for what the store already measured — a document's format and checksum, a
picture's size — and asking a reader to type them is asking for a copy. So an `asset` field
publishes them when the upload commits: `widget.fill` maps a sibling field's own name
(`document.documentFormat`) to the piece it receives (`contentType`, `size`, `digest`, `extension`,
`filename`), and the widget writes through an `onFill` prop that only a form gives and only for a
field whose configuration declares `fill`. The alternative — naming a handler in `widget.onChange`
and calling `form.setValue` there — already exists in the Card, but it is a server call per change
and the widget is where the record already arrives; and a widget rendered without a form keeps
working because `onFill` is simply absent. The format comes from the file's own extension rather
than its media type because the column holds `pdf`, not `application/pdf`.

### D-875 — A parent path is read in full and matched by its leaf name

> _2026-11-17 · core/blong-browser · active · sha256:19e58171463f_

The dropdown cascade had two halves that disagreed once a field stopped being flat. A model stores
its fields under the object's group, so the form path of a competition's discipline trigger is
competition.sportId, while the discipline options the sport adapter answers carry the parent key
under the field's own name, sportId. The widget watched the value at parent and then matched options
by that same string, so the full path found the value and then filtered every option out: a dropdown
that had been disabled while it was declared flat became enabled and empty. parent now says where
the value is read and its last segment says what an option must carry, in a form, in a table row and
in the table's record of unsaved picks, so a realm keeps the path its own schema uses. optionsFilter
stays the explicit form for an option keyed under another name, or for a list narrowed by more than
one field.

Clearing the pick follows the same distinction between the record arriving and the reader choosing.
The effect that drops a pick when its parent moves used to fire on the first arrival too, so a
record whose discipline was saved had it wiped the moment the form loaded its values — and a save
then wrote the wiped field back. A narrowing now invalidates the pick only when a narrowing was
already in force, which is a parent the reader replaced; a field moving from nothing to its saved
value is the record loading, and the pick beside it came from that same record. optionsFilter fields
clear on the same rule, so the explicit form behaves like the shorthand.

### D-981 — Mermaid 12 replaces the langium package extension as the fix for the jsonrpc clash

> _2026-11-23 · core/blong-browser · active · sha256:2f65937d6a93_

The setup job broke because langium, under mermaid 11's parser, deep-imports vscode-jsonrpc without
declaring it and took the hoisted copy the Copilot SDK had moved to version 10, whose exports map
refuses the deep path. A globalPackageExtensions entry pinning langium to vscode-jsonrpc 8.2.0
repaired it without touching any consumer, which is why it was written first; it was replaced
because @mermaid-js/parser 2 dropped langium for chevrotain, so mermaid 12 removes the offending
import from the tree rather than satisfying it. The workspace pins mermaid 12.3.0 with a
globalOverrides entry beside the Playwright one: the docs get mermaid through
@docusaurus/theme-mermaid (>=11.6.0) and every portal through blong-browser, and one copy is what
keeps a second parser out of a browser bundle. The cost is a major upgrade plus five Playwright
snapshots of mermaid drawings re-baselined — the layout is taller and the spacing differs, and the
images were read before being accepted, because a snapshot that merely stopped failing is not the
same as a diagram that still says what it meant.

### D-1033 — The grid keeps its full stylesheet, minus the vendor's CDN faces

> _2026-11-27 · core/blong-browser · active · sha256:ef1461e906ac_

The viewer keeps importing `@svar-ui/react-grid/all.css`. Its smaller sibling, `style.css`, carries
the grid's own rules but only 15 of the 241 `--wx-*` variables, so the Willow theme collapses
without the full sheet — the attempt measured 89% of the dark story's pixels changed before it was
reverted. What is unwanted in the full sheet is its six `@font-face` rules pointing at
`cdn.svar.dev`: a deployment serving `font-src 'self' data:` refuses them, and a declared face is
attempted even when nothing names its family (`@@F-864`).

So the rules are dropped from the stylesheet a build emits. `vendorFontFaces()` in
`core/blong-browser/src/vendorFontFaces.ts` is installed by `defineBlongViteConfig`, which covers
every realm's portal — the artefact that logged the violations — and the framework's Storybook main.
The log viewer's own two builds sit outside that factory, so `tools/blong-log/build-client.js`
(esbuild `onLoad`) and its `.storybook/main.ts` (`viteFinal`) carry the same rule and name this
entry. The transform is content-driven: any `.css` whose rule body names the host loses that rule,
so a vendor bump that rewords a face is covered, and prose that mentions the host is untouched.

The six `local()` restatements in `gridIcons.css` are gone with it: they never substituted for the
vendor's faces, and nothing names those families now. The baselines did change — they had been
rendered in Roboto fetched from the CDN, because the Storybook preview stack named it; the preview
now names the portal's own stack, which does not, and the 27 images were regenerated, so they show
what a `font-src 'self'` deployment actually renders.

The guard is `realm/blong-viewer/test/viewer.play.ts`: it reads every readable `CSSFontFaceRule` on
the page and requires none to name a third-party host, which answers 6 on the vendor sheet and 0 on
the stripped one, whatever policy the page happens to be served with. The request listener beside it
stays as the deployment-shaped half.

### D-1050 — The picture dialog stays open after a picture is chosen

> _2026-11-30 · core/blong-browser · active · sha256:61969215782b_

The picture dialog stays open after a picture is chosen (upload, link, camera, paste). Choosing is
not dismissing: the reader wants to see what arrived — the preview and the record's metadata redraw
in place — and closes with the footer's Close. The dialog therefore keeps its own `chosen` value,
because the caller's prop only comes back after the form's re-render, and a dialog that waited for
it would show the previous photograph for a frame. The commit still hands the value to the field at
once, so a form saved from the dialog carries the picture.

### D-1052 — The upload exchange declares the store's refusals as expected errors

> _2026-11-30 · core/blong-browser · active · sha256:69b37c779829_

The upload exchange declares `$meta.expect: 'blob.*'` on prepare, commit and discard, in the picture
dialog and in the asset field. A store refuses a file it will not keep — a `.png` declared
`image/jpeg` is the cheapest refusal — and both widgets already say so where the reader is looking;
without the declaration the wrapped handler proxy also opened the global error popup on top of that
widget, which covered the message and, in the party profile spec, left the dialog's own Close button
impossible to click because the second dialog's mask took the pointer. The declaration is what the
expected-errors feature is for: the widget handles the refusal, so the framework demotes it
(@@D-695).

### D-1053 — The picture dialog says Just now for a fresh upload

> _2026-11-30 · core/blong-browser · active · sha256:575b73d3a89d_

The picture dialog's "Added" says "Just now" for a record younger than fifteen minutes, and an
absolute timestamp after that. A reader who chose a photograph a second ago learns more from that
than from a clock, and the absolute value was the one field of the metadata a screenshot could not
pin: every capture of the dialog differed from the last by its time. The fifteen minutes leave room
for a slow run between the upload and the capture.

### D-1059 — The master-detail pane is a model option, not a page override

> _2026-12-02 · core/blong-browser · active · sha256:655917dc836d_

A model that wanted its list to stand alone used to declare a browse layout of its own, and the
stylesheet it needed leaked onto every other model page because the page class the framework puts on
a model page is shared. The option is declared where the layout is generated instead:
IBrowserConfig.detail in core/blong is resolved by withDefaults in core/blong-mock, which keeps the
detail card and the split or drops both and gives browse the whole width. A page says detail: false
and writes no CSS.

The panel is visible by default and the editor carries a toggle for it in the right toolbar (pi-eye
/ pi-eye-slash, aria-pressed, data-testid editor-detail); the hidden state travels Editor to Form to
FormContext to Deck, which filters the all-detail panel out of the splitter so the remaining pane
takes the width. A model with detail: false has no panel and no toggle, since a button that toggles
nothing is worse than no button.

The pane is part of the page, not a card on it: Card.css removes the surface, radius and shadow of
the detail card inside a splitter panel and keeps its padding, because that chrome made an empty
pane a bordered box and a selected record a field walled off from its list.

### D-1082 — Markdown is one renderer in blong-browser, not a reader per page

> _2026-12-03 · core/blong-browser · active · sha256:95aa02aa9f34_

Markdown is one renderer in blong-browser, not a reader per page. The three modules it is built from
(markdownBlocks, markdownProse, markdownCode) were private to the agent session page until a ticket
comment needed the same thing, and two readers of the same text is how a fence renders one way in a
transcript and another in a comment. The component takes a classPrefix so a host keeps its own class
names and stylesheet (the agent page passes agent, which is what keeps its pre.agent-code selectors
and its screenshots matching), and none of it builds HTML: a model's answer is text a person reads,
so a renderer that accepted markup would let a transcript run script in the page that shows it.

### D-1088 — A capture redacts form-control values and restores them after the picture

> _2026-12-03 · core/blong-browser · active · sha256:0872a2e3bf5e_

A capture redacts the values of form controls as well as the text around them, and puts the values
back once the picture is taken. A field's text is its `value`, not a text node, so the marker a spec
typed into the browse search box — the same marker its patterns name — stayed in every capture while
the rows it filtered were masked; the title a run typed has the same problem on the edit page. But a
value rewritten for a picture is a value a later save would submit, and the model helpers save after
capturing: `new-filled` is taken and then the form is saved. So the rewrite is paired with a restore
that runs in a `finally`, and the originals live in the page as a closure because a DOM node cannot
cross back out of an evaluation. Only text nodes stay redacted for the rest of the test, which is
what the module says they do.

### D-1093 — A declared browser error names both the proxy line and the network line

> _2026-12-04 · core/blong-browser · active · sha256:03ac14fd4ef7_

The browser reports a refused call twice, and an expectation has to name both. The handler proxy
prints its own "failed" line carrying the error type, and the browser prints the network line for
the status that carried it — "Failed to load resource: the server responded with a status of 403"
plus the URL. The second line contains no error type at all, so a spec that declares only the type
(which is what `core/blong-realm` did with "Authorization denied") still echoed the 403 into every
CI run and left the package marked as having warnings. The rule is now: when a spec provokes a
refusal, look at the line the run printed and declare a substring of it — the type where the proxy
speaks, the RPC path where only the network does. The same applies to a refusal the store answers
with a 415, as `realm/blong-party`'s photograph test does with 'rpc/blob/upload/prepare'. A message
that exists only to prove the reporting path also works, such as a deliberate page error, is
declared expected too: the evidence is the failure message the spec now asserts, not a line printed
beside it.

### D-1094 — A shared session re-boots on an option change and harvests per test

> _2026-12-04 · core/blong-browser · active · sha256:c810b5e7c417_

A worker runs several files one after another, and each file's `test.use` may ask for a different
language or permission flag of which a standing page has only one, so the shared session now records
the options it was booted with and re-boots its context when a test asks for something else. Before
this, the second file in a worker silently inherited the first file's language: an English file
followed by the Bulgarian picture spec would have captured English pictures against Bulgarian
baselines, which is a wrong picture rather than a slow one. Translation harvesting stops being a
reason to keep the per-test fixture as well: the collector is reset with `__blongI18n.start()` when
a test begins, so a shared page still reports the keys that test rendered. The first file to ask for
a session pays the boot either way; what the change buys is that `realm/blong-sport`'s Bulgarian
spec, which used to boot eight times for eight tests of pictures, now boots once.

Two things remain true and are the reason the per-test `portal` still exists: a file that needs a
clean retry of a half-written form, and a spec whose assertions depend on a page that has never
navigated. Everything else should share.

### D-1103 — A read-only detail panel shows values, not disabled controls

> _2026-12-05 · core/blong-browser · active · sha256:0da46b95fd0f_

A master-detail card marked readOnly is a panel somebody reads, so its plain value controls are
drawn as text rather than as disabled inputs or a select whose chosen state the theme draws bold.
The widgets that ARE the value still draw themselves: the markdown renderer, the chips of tags, a
link, a table. An option list makes the text the option's label (To Do, not todo), a boolean reads
Yes or No, and the span carries a normal weight so a theme that bolds controls does not bold facts.
The link widget renders a stored URL as an anchor that opens in a new tab with noopener noreferrer,
and a value that is not a URL stays text, because a link that goes nowhere is a promise the browser
does not keep. This keeps the detail panel honest: the browse page's panel is not a form nobody can
save.

### D-1119 — A widget opens a page through the component route and openTab

> _2026-12-06 · core/blong-browser · active · sha256:91b1c85cfd63_

A widget **can** open another page, and `T-928`'s premise — that a component widget has no way to
switch the app's page — was wrong. The capability was in `useAction` all along for the spelling some
models already use: the ticket model's Browse toolbar declares
`method: 'component/ticket.ticket.open'`, and `useAction.open` called that handler and opened a tab
with what it answered. What was missing is that a **bare page name** (`ticket.ticket.open`,
`agent.session.open`) resolved the same way, so `useAction` now takes `type: 'page'`: an
unregistered name is read as a page and resolved through `component/<name>` — the menu's own route —
while a name that already says `component/…` is called as it is. There is therefore no second hook:
`ActionButton.openPage` is a facade over `useAction(openPage, 'page')`, the ticket's sessions card
opens `agent.session.open` with `useAction('agent.session.open', 'page')`, and a session's status
bar opens the ticket its `source` says it works. A prompt session stands its own id in the
`ticketId` column and a chat session its channel's, so only `ticket`/`issue` sessions offer the
button.

### D-1213 — The configuration channel belongs to `blong-browser`, and no realm ships a config server of its own

> _2026-12-12 · core/blong-browser · active · sha256:47fc6ea613da_

Planned in [the plan](https://github.com/feasibleone/blong/issues/505).

Every browser realm would otherwise repeat the same port, the same public route and the same merge,
and each would need a `server.ts` — including `blong-analytics`, which should stay a browser-only
realm. One channel answers for all of them, keyed the way server config is keyed: a realm's settings
sit under its own name. A realm that contributes settings adds a schema and a key, not a server.

### D-1214 — The document is realm-keyed and has the shape of the build-time configuration

> _2026-12-12 · core/blong-browser · active · sha256:c70412c6146a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/505).

The rc block `browser.config` carries
`{ui: {portal: {portal: {title, brand}}}, analytics: {measurementId}}` — the same paths the bundle
is built with, minus the bundle. That is what makes the merge a deep merge rather than a mapping
table, and what lets a future editor show a card per realm without knowing what any realm means.

### D-1215 — The merge is three layers, and the database is a method name that is empty today

> _2026-12-12 · core/blong-browser · active · sha256:12ea29a48b5f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/505).

Build-time (the bundle) is the base; the rc block is merged over it; and a database half
`blong-core` will own is merged last, reached through `browser.config.databaseSource` — a method
name, absent until there is one, following the precedent `translation.load.label: 'core.label.list'`
sets (`@@D-630`). Empty means the static merge is the answer, so nothing here changes when the
database half lands. `blong-browser` must not depend on `blong-core`.

### D-1216 — The method is public, and the block it serves is therefore public by construction

> _2026-12-12 · core/blong-browser · active · sha256:7b8efac209ca_

Planned in [the plan](https://github.com/feasibleone/blong/issues/505).

The portal fetches its configuration before a session exists — the login screen is a page people
land on — and a route with `auth: false` returns early from the gateway's RBAC check (`jwt.ts`), so
no capability is granted to every role for a page's title. The consequence is a
contract: **`browser.config` is served to every browser, so no secret goes in it.** Private
configuration gets its own authenticated surface later, which is what the owner described.

### D-1217 — The browser merges once, at startup, and exposes the result rather than rewriting `config`

> _2026-12-12 · core/blong-browser · active · sha256:a4cf9a45202f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/505).

`handlerProxy.config` is the build-time object many handlers read, and rewriting it in place would
make a server answer indistinguishable from a compiled default. Instead the shell merges into a
store slice (`browserConfig`) that the shell and any realm read through a hook, and `App` reads
every setting from it. One read, one merge, one place to look when a value is wrong.

### D-1218 — Portal identity is read from the merged document, so a tenant changes it without a rebuild

> _2026-12-12 · core/blong-browser · active · sha256:8f8fe1719f55_

Planned in [the plan](https://github.com/feasibleone/blong/issues/505).

`title`, `menuTitle`, `brand`, `theme`, `languages` and `home` become server-settable. The menu
stays a composition of the realms' `portalConfigGet` answers with the suite's static menu as its
base, because a server-authored menu would be a second author of the same list. The login screen
paints before the merge lands, so it renders the static values and updates — the cadence the brand
already has when `portalConfigMerge` answers.

### D-1224 — The public configuration answer omits the port's own loader keys

> _2026-12-13 · core/blong-browser · active · sha256:6c5789c1f3f1_

The port's config is `browser.config`, and the loader merges the activation defaults into it, so a
literal answer would publish `namespace` and `imports` beside the deployment's document, and
`databaseSource`, the seam below. The handler drops those three and answers what the deployment
wrote, because they describe the port and its seam rather than a setting, and the block is public by
contract. The alternative — a second config key to carry the loader's own keys — would split the
block a deployment writes across two places.

### D-1225 — The configuration editor and its realm contributions belong to the core-config plan

> _2026-12-13 · core/blong-browser · active · sha256:5d8bf9e4d7de_

The core-config plan owns the configuration store, its API and its editor, and a realm's
contribution to it is a model whose subject is the realm and whose object is `config`. This plan
keeps the browser's own channel: `browser.config` in the rc file, served publicly by
`browser.config.get`. The two surfaces stay separate because one is a public document a browser
reads before a session and the other is a permission-guarded server store in the database; a realm
that has both contributes a model to the store and names its browser key in its README. The
`configSchemaGet`/`configSchemaMerge` protocol belonged to neither any more, so it is retired rather
than developed (`@@D-1220`).

### D-1228 — A realm describes its configuration as a model whose object is `config`

> _2026-12-13 · core/blong-browser · active · sha256:b2d4c5e91921_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

`subject` is the realm's name in the suite's children, which is the key its slice takes in the
document. The model's schema and cards are what the editor renders, so a realm adds configuration to
the editor by adding a model file — not by importing it into `blong-core`, and not by writing a
second schema protocol. This supersedes `@@D-1220`'s `configSchemaGet` hook.

### D-1230 — A referenced realm that is not loaded contributes no tab, and that is not an error

> _2026-12-13 · core/blong-browser · active · sha256:dfe32a02df7c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

A library realm loaded by many suites cannot require every other realm. `core.config` references
`sport.config` by name; a suite without `sport` resolves nothing and renders the tabs it has. A typo
looks the same as an absent realm, and the suite that owns the model is where it is noticed.

### D-1233 — The browser configuration channel's database seam is deferred, not wired here

> _2026-12-13 · core/blong-browser · active · sha256:a26eca0eea4d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

`browser.config.databaseSource` (`@@D-1215`) is a method name the analytics plan is adding; this
plan fills the store, not that seam. Wiring it needs a decision about which realms a public browser
document may expose, which is its own change and its own todo.

### D-1267 — The portal download is a generic `download` flag on toolbar buttons

> _2026-12-14 · core/blong-browser · active · sha256:4e289be69712_

Planned in [the plan](https://github.com/feasibleone/blong/issues/516).

Add `download?: boolean` to `IToolbarButton` in `core/blong/widget.ts`. `ActionButton` captures the
handler result and, when `download` is set and the result carries `content`, creates a Blob
(`contentType` default `text/markdown; charset=utf-8`), triggers an `<a download={filename}>` click,
and revokes the object URL. The handler contract is `{filename, content, contentType, sessionId}`; a
result without content fails visibly beside the button. This keeps download behaviour in the action
button instead of a session-specific component, so any model toolbar can export a document.

### D-1272 — The portal aggregator accumulates models across modules so composition sees every realm

> _2026-12-15 · core/blong-browser · active · sha256:daad2f0c8ca1_

Model handlers arrive in one createHandlers call per layer, so sport.config and core.config were not
in the same batch and the composed editor lost the Sport tab. The portal orchestrator now stores
models by subject.object in its config context and passes all accumulated models to
subjectObjectComponent, which resets the generated menu before rebuilding it so repeated calls do
not duplicate entries.

### D-1273 — Cards are reused in existing layouts and config models are auto-discovered

> _2026-12-16 · core/blong-browser · active · sha256:e35168fdb4f4_

The model spec gains no compose field: a layout card name written as `<subject>.<object>.<card>` in
existing widgets arrays (e.g. editThumbIndex.items.widgets) imports that loaded model's card and
schema. The configuration editor (object 'config' with a page) auto-discovers every loaded object
'config', pages 'none' model, merges its schema and cards under its realm key, and appends a left
tab per realm to its declared tab layout; a part model roots its schema at its realm name. This
supersedes D-1229, whose compose field was a second shape for describing the editor.

### D-1315 — A `link` widget renders as an anchor in browse table cells

> _2026-12-17 · core/blong-browser · active · sha256:b8bb2b6cf97c_

Swagger UI is a whole page with its own Try-it-out navigation, so the model's row should leave the
portal in a new tab. The browser's table body currently has no `link` handling; adding it there is a
small, reusable model-system capability and avoids a bespoke page component. The server returns
root-relative same-origin paths and the cell accepts both those and the absolute URLs `LinkWidget`
already accepts. The card grid reuses the same body renderer, so a link behaves the same in a card
and in a table cell.

### D-1316 — TableWidget renders records as cards when its widget asks for the grid view

> _2026-12-17 · core/blong-browser · active · sha256:22df448d05dc_

Planned in [the plan](https://github.com/feasibleone/blong/issues/542).

The TableWidget gains a `view: 'table' | 'grid'` option in `IWidgetConfig`, matching Explorer's
vocabulary. A grid table renders its current rows through PrimeReact `DataView` cards built from the
declared columns and the existing `renderBody`, keeping the toolbar, search, pagination and
selection; clicking a card selects the row and link cells render as anchors. Editing remains in the
table view because a card has no row editor. This gives any model's list page a declarative card
layout without a hand-written component; the API docs page is its first consumer.

### D-1322 — A related model's schema and UI are reused, with host overrides winning

> _2026-12-18 · core/blong-browser · active · sha256:fd910b1599d5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

Composition finds the related model among the loaded models and merges its schema properties, field
widgets, table columns, cards and layouts under the related key. The host model's inline schema,
cards, layouts and per-detail overrides replace the matching related pieces without dropping
unrelated defaults. A model-referenced related entity whose model declares cards/layouts uses the
related model's cards/layouts in its row editor; a related model with no cards falls back to the
editable table editor; inline detail declarations keep the existing table-row behaviour. Existing
details models (`accessRoleModel`, `accessUserModel`, `ticketTicketModel`, the kopi template) must
keep their current pages and tests.

### D-1323 — Details auto-generate a page by default, with card placement as a model override

> _2026-12-18 · core/blong-browser · active · sha256:196a2bdb5fed_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

Each detail auto-generates its own page/tab in the generated New/Open pages by default. A model may
override the presentation with a detail option (`presentation: 'page' | 'card'`, plus the target
tab/card when placing it) so the same related editor renders as a dedicated card inside an existing
tab instead of a separate page. The host model's layouts/cards remain the composition mechanism: a
card presentation emits the generated `details-<object>` card for an existing tab's widgets (or
names that tab), while the related model's schema/UI is still reused rather than repeated. This
covers the "sometimes the details can appear in a dedicated card in an existing tab" case without
inventing a separate page-rendering mechanism; the athlete page uses the default page/tab for
Results and a component/Playwright fixture proves the card override.

### D-1324 — A related row without a primary key is new, a present key is existing

> _2026-12-18 · core/blong-browser · active · sha256:e4cfa8e77e63_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

Diffing treats missing, null or empty-string key values as added rows; rows with a key present in
the baseline become `edited` when any non-synthetic field differs; baseline keys absent from the
current rows become `deleted`. Synthetic row identity fields (`__key`) are not compared or sent.
Composite keys and keyed-by-PK maps are outside phase 1.

### D-1329 — The browser half binds the browser subject namespace

> _2026-12-18 · core/blong-browser · active · sha256:d809408606f1_

A browser platform call to a server subject only leaves through the backend adapter when the subject
namespace is declared in a browser orchestrator subject/init.ts handler.
orchestrator/subject/init.ts returns namespace browser, so browser.config.get reaches the gateway;
without it the handler proxy fails to bind the method and the portal silently keeps the static
document.

### D-1330 — browser.config.get strips the loader's id and pkg keys too

> _2026-12-18 · core/blong-browser · active · sha256:2f8fd3eddc7c_

The port config a handler sees is its activation defaults and deployment slice plus the
loader-injected id and pkg. browserConfigDocument now drops all five loader keys; otherwise the
public answer leaked the whole package manifest as id and pkg even when browser.config was empty,
found against the sport dev server.

### D-1331 — Portal mounts resolve `component/<name>` handlers

> _2026-12-18 · core/blong-browser · active · sha256:9e6b0b505a66_

ui.portal.portal.mount is a list of component handler names such as analytics.start. PortalMounts
resolves each through the portal handler proxy as `component/<name>`, accepts a component function
or descriptor, renders them above the shell and ignores missing or failing mounts so the portal
still paints.

### D-1328 — The server half isolates its layers under serverConfig

> _2026-12-18 · core/blong-browser · active · sha256:0db434750bca_

The browser package's root adapter, orchestrator and lukaot folders belong to the browser platform,
and the server platform auto-discovers those well-known folders whenever a realm's url is the
package root. Loading the root on a server dragged in browser adapters and failed on
adapter.generic. server.ts therefore declares children `['./serverConfig']` and sets adapter,
orchestrator and lukaot false in its default block; serverConfig holds thin re-exports of
adapter/config.ts and adapter/config/browserConfigGet.ts so the plan's file paths stay canonical
while only the companion adapter loads on the server.

### D-1392 — browser.config.get is read over plain JSON-RPC

> _2026-12-19 · core/blong-browser · active · sha256:535659f7a95f_

browser.config.get is a public auth:false route, and the MLE plugin refuses encrypted params on
routes that do not decode MLE with gateway.mleUndecoded (400). The browser MLE codec encrypts every
call once its handshake keys load, so portal ready reads this one document with a plain fetch to
/rpc/browser/config/get, the same pattern access.google.get uses.

### D-1409 — Browser-only UI dependencies are build inputs, not runtime artifact contents

> _2026-12-20 · core/blong-browser · active · sha256:7947cba3506d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/567).

Mermaid, DnD, TanStack Query, `ky`, Zustand and `@speed-highlight/core` in `blong-browser`, and
`primereact` in `blong-realm`, are needed to build the Vite bundle but not by the server entry
(D-1213 and T-1078 keep `server.ts` free of React). Their declarations stay in `package.json` for
workspace and publish consumers; the policy adds them to `dependenciesToExclude` for those two local
projects so Rush does not walk their trees, which also drops `react`, `react-dom`, `primeicons` and
`@types/react` from the artifact. Rejected: moving them to `devDependencies` (breaks consumers
building from a published package).

### D-1411 — The Vite build fails on server-only and test modules

> _2026-12-20 · core/blong-browser · active · sha256:7f97febd19c6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/567).

`defineBlongViteConfig` installs a build-only module-inventory plugin with a forbidden list
(server-only `blong-gogo` modules including `Watch`, `typebox-codegen`, fastify/cacache/got stacks,
test and storybook modules) and fails with the import chain. The same inventory list backs
`browserBundle.test.ts`, and `load.ts` stops putting `watch` in the browser map while `Watch.ts`
stops folding its codegen specifier. Rejected: per-realm assertion tests only (a new realm can omit
them) and an assertion on emitted chunk names (compressed/minified chunks hide the source path).

### D-1451 — One browser module owns auth-error classification and login prompting

> _2026-12-21 · core/blong-browser · active · sha256:660fb1bf13a6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/584).

A single `isAuthError(error)` and `promptLogin()` helper lives outside React so the handler proxy,
`Portal.command`, `AccountMenu`, `useAction`, `Model` and `ErrorDialog` all agree on which failures
need a login prompt. The duplicate type sets in `BlongContext.tsx` and `Error.tsx` are removed.
Classification accepts typed auth errors and HTTP-401 shapes (`statusCode`, `res.statusCode`,
`response.statusCode`) so codec errors and transport errors are treated the same.

### D-1452 — A model page's deferred component load runs under the same session guard as React calls

> _2026-12-21 · core/blong-browser · active · sha256:3d34a9c5e567_

Planned in [the plan](https://github.com/feasibleone/blong/issues/584).

The page descriptor builders receive a guarded handler (or the descriptor is wrapped at the boundary
in `subjectObjectComponent.ts`), so the `subjectObjectSchema` read performed when a menu entry opens
cannot bypass login-prompt handling. `Portal.command`, `AccountMenu.openProfile` and
`useAction.open` still classify their own catches as a safety net for hand-written page descriptors;
a silent catch is no longer allowed for auth failures.

### D-1453 — Auth failures replace the error dialog with the login popup

> _2026-12-21 · core/blong-browser · active · sha256:7bb0f7ace5ec_

Planned in [the plan](https://github.com/feasibleone/blong/issues/584).

`wrapHandlerProxy` clears any pending error dialog and sets `loginPrompt` for auth errors;
`ErrorDialog` does not render itself for an auth-classified error and instead triggers the prompt;
`useAction.open` checks auth before creating its generic `error.component.load` error. Non-auth
errors keep the existing `ErrorDialog` behavior. `LoginPopup` clears the pending error and closes on
success; it deliberately does not auto-retry the failed operation.

### D-1455 — A page-open failure is either a login popup or a visible error

> _2026-12-21 · core/blong-browser · active · sha256:185228c30451_

Planned in [the plan](https://github.com/feasibleone/blong/issues/584).

The catch blocks in `Portal.command` and `AccountMenu.openProfile` currently swallow every failure
on the assumption that dispatch already reported it. After the change their catch routes auth errors
to `promptLogin()` and reports non-auth errors through the existing error reporting path, so a page
click never ends in silence.

### D-1511 — Allow json-schema-ref-parser's guarded dns import in the browser bundle guard

> _2026-12-25 · core/blong-browser · active · sha256:389280fbb5c0_

swagger-parser 13 pulls json-schema-ref-parser 16, whose util/url.js dynamically imports
node:dns/promises only after checking that window is undefined; Vite resolves the dynamic import
statically and externalizes it, so the bundle guard now permits dns/promises from that package with
the reason recorded in ALLOWED_BUILTINS.

### D-1512 — Take the browser branch of p-queue 10's EventTarget setup in jsdom tests

> _2026-12-25 · core/blong-browser · active · sha256:c0a8b687fe78_

p-queue 10 extends EventTarget and calls
process.getBuiltinModule('node:events').setMaxListeners(Infinity, this). jsdom provides its own
EventTarget that Node rejects, while a browser has no process; setup.ts hides node:events from
getBuiltinModule so tests take the browser branch and real browsers stay unaffected.

### D-1564 — A stored realm slice is served publicly only when the deployment names it

> _2026-12-27 · core/blong-browser · active · sha256:adb26e14a3bb_

Planned in [the plan](https://github.com/feasibleone/blong/issues/641).

`browser.config.publicRealms` is the allowlist `core.config.public` serves; an absent or empty list
serves nothing from the store. The deployment is the only party that can decide what is safe without
a session, the browser route is public by construction (`@@D-1216`), and an opt-in on the config
model would be invisible on the server for a browser-only realm such as `analytics` (`@@D-1219`).
Auto-exposing every stored realm was rejected because the store also holds server configuration.

### D-1565 — The portal's stored settings use the realm key `ui`, matching the browser document

> _2026-12-27 · core/blong-browser · active · sha256:1ec3a94fd713_

Planned in [the plan](https://github.com/feasibleone/blong/issues/641).

The browser document is realm-keyed by the browser suite's child names (`@@D-1214`), and the child
for `blong-browser` is `ui` in every suite. Keeping the store key `ui` makes the database layer a
plain overlay of the rc and bundle layers (`@@D-1215`), with no mapping table. The server child is
named `browser`; the config model's subject names the document key, not the server child.

### D-1567 — A setting is exposed when it is non-secret, read at runtime, and safe without a restart

> _2026-12-27 · core/blong-browser · active · sha256:ea1edaf225c5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/641).

A field no code reads is decoration (the `sport` model's two fields); a secret or boot-time value
belongs in the rc file or the vault (`@@D-1231`); and a value read once at layer assembly
(`login.expire.*`) needs its reader changed before it can be exposed. The editor lists what passes
all three; each deferred candidate is recorded as a todo naming what unblocks it.

### D-1568 — A saved change applies on the next portal load and clearing it restores the rc value

> _2026-12-27 · core/blong-browser · active · sha256:d182f05267bf_

Planned in [the plan](https://github.com/feasibleone/blong/issues/641).

The browser merges the served document once at startup (`@@D-1217`); the store's `configVersion`
(`@@D-1232`) is the seam for a future update subscriber, not part of this plan. The database layer
stays the strongest (`@@D-1215`): a stored value overrides rc and bundle, and an absent stored
property leaves the lower layer in force, so an operator clears a field to fall back.

### D-1569 — The model schema is the form rule and the realm's reader remains the runtime guard

> _2026-12-27 · core/blong-browser · active · sha256:f6c148ff2b5a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/641).

`core.config.edit` stays permissive (`additionalProperties: true`), because the document's shape is
the realms' models. The form validates against the model schema (the GA4 pattern for
`measurementId`, the theme option list), and each consumer keeps its own guard — `measurementIdOf`
ignores a malformed value, so one reaching the store through another caller disables analytics
rather than emitting a broken tag.

## Superseded

### D-076 — The first glass glare was one light sweep placed by projection

> _2026-09-06 · core/blong-browser · superseded · sha256:60f70bdca448_

The glass variant's glare was first built as a single top-left light sweep rather than strict line
collinearity: computing each panel's boundary from an exact global straight line (geometry divided
by each panel's axis length) saturated every lower same-column card to fully black at steep angles
of about 140 degrees. `src/components/Theme/glassReflection.ts` projected each panel's top-left
corner onto the shared light direction (sin/cos of `GLARE_ANGLE_DEG`, default 150), normalized over
the live panel stack and spread `--glare-shift` smoothly from 42% (nearest the light) to 12%
(farthest), while CSS reads `linear-gradient(var(--glare-angle, 150deg), ...)` so the JS angle and
the CSS gradient always agree. The knob is `GLARE_ANGLE_DEG` (90..180); verified live, toolbar 42%
down to habitat 12%, with the Form Inspector rail lit less (31% at the same row height as a 41%
card). The 250 ms interval plus resize/load refresh in `Theme.tsx` remains the trigger, because
async story content defeats MutationObserver and ResizeObserver in the Storybook iframe.

### D-077 — The visible glare edge is perpendicular to the CSS gradient axis

> _2026-09-06 · core/blong-browser · superseded · sha256:fb38dfc9fe10_

Raising `GLARE_ANGLE_DEG` from 135 to 150 made the visible edge MORE horizontal, the opposite of the
request, because the user's "gradient line" is the visible light/dark EDGE and that edge is
perpendicular to the CSS `linear-gradient` axis: axis 150 degrees gives an edge of about 30 degrees,
axis 135 about 45, axis 90 is vertical and axis 103 is about 77 (steep). The 90..180 knob stays and
smaller means a more vertical edge. The symptom "tops align, bottoms wrong" meant parallel per-panel
edges placed by projection rather than collinear ones, so the fix was a strict single straight edge:
`shift_i = (edgeC − axis-projection of top-left) / axis span_i`, with `edgeC` taken from the
top-most anchor panel at `ANCHOR_FRACTION` (0.5). Every main-column card then landed on edge
constant 357.8 (toolbar 50, edit 66.3, taxonomy 53.4, reproduction 40.9, morphology 27.5, links
13%). A single steep edge can only cross one vertical column, so the far-right Form Inspector rail
and the last low card fell back to a top-left falloff (`FALLOFF_TOP` 0.4 to `FALLOFF_BOTTOM` 0.1)
instead of pure black, and the CSS fallback in `glass.css` (`var(--glare-angle, 103deg)`) must match
`GLARE_ANGLE_DEG`.

### D-330 — MLE mode seeds a proxy-minted key-less token, with a page login as fallback

> _2026-09-30 · core/blong-browser · superseded · sha256:5bdb76b7383a_

For backend: mle the dev-server plugin mints a token by sending login.token.create as plain JSON,
which leaves enc/sig out of the JWT: the gateway then takes the MLE keys from each request's JWE
header, so the page can use the key pair its own codec generated and keeps a real, self-refreshing
MLE session. The token is seeded through the codec's config (backend: {'codec.mle': {token,
tokenExpire}}). If the gateway will not give such a token up, the endpoint answers fallback: login
and the decorator calls authLogin with the seeded credentials — one round trip, still no login
screen. The key-less path is unverified against a real gateway (no MySQL in the environment that
built it); the fallback is the safety net and the reason the endpoint is loopback-only.

Superseded: the seeding it describes was removed once the unbound token was measured to be
unreadable.

Superseded by `D-334`.

### D-770 — The pause clock restarts with speech, not with the session

> _2026-11-06 · core/blong-browser · superseded · sha256:01fbdce0b414_

The pause clock was armed when the session started, so four seconds of a slow recognition service
was enough to close the microphone in the middle of the sentence whose first interim result had not
arrived yet. It is a pause, not a deadline: the recogniser's own speech events restart it, so the
four seconds are counted from the end of speech rather than from the start of listening. A browser
that does not fire them leaves the clock on results alone, which is the behaviour it had before.

the pause is tiered, so the flat clock it described no longer exists

Superseded by `D-772`.

### D-773 — A dictating callout shows whether a voice is reaching the microphone

> _2026-11-06 · core/blong-browser · superseded · sha256:7868589fc73f_

The longest part of dictating is the wait between speaking and reading the first transcription, and
a caption that says only "Listening…" cannot tell that wait from a microphone that is not working.
The engine reports when a voice starts and stops — the Web Speech engine from `speechstart` and
`speechend`, sherpa from the loudness of each capture frame — and the caption carries a dot that is
dim while the room is quiet and filled and pulsing while someone is speaking into it. It reports
changes only, so a callout is not re-rendered once per audio frame.

the indicator gained a third state, so the boolean it described no longer exists

Superseded by `D-774`.

### D-1220 — Every realm describes its configuration with one hook, composed by one merge

> _2026-12-12 · core/blong-browser · superseded · sha256:6d1a1e203d98_

Planned in [the plan](https://github.com/feasibleone/blong/issues/505).

The editor the owner described composes the realms' contributions as cards or tabs, which is what
`portalConfigGet`/`portalConfigMerge` already do for menus: a port resolves a name to one provider,
so a merge handler asks every provider. `configSchemaGet` is the hook, `configSchemaMerge` composes,
and an answer is `{realm, title, tab, fields}` — a description, not a TypeBox schema, because an
editor renders labels and input kinds and a schema document arrives without them. The page itself is
deferred (§5).

A realm describes its configuration as a model whose subject is its name and whose object is
`config`, and the `core.config` model composes those models into one editor; see
`plans/core-config/plan.md`

### D-1229 — A composed model namespaces every part by its realm and generates the left tabs

> _2026-12-13 · core/blong-browser · superseded · sha256:82467b94aa5b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

A part's `schema.properties.config` becomes the composing model's `properties.<realm>`, its cards
become `<realm>.<card>` and its widget paths are prefixed, so two realms can both have an `enabled`
field. The composing model's own cards become the first tab. The tabs are generated with the
orientation the model declares, which is `left` for the configuration page.

Superseded by D-1273: no compose field; card references use existing layout widgets and config
models are auto-discovered.

Superseded by `D-1273`.

### D-039 — Master-detail models nest the child arrays inside the master object

> _2026-08-18 · core/blong-browser · superseded · sha256:30299441b0c1_

`IModelSpec.details` produces NESTED array properties on the master object schema
(`{invoice: {..., line: [...]}}`), chosen over the kopi override's top-level-sibling shape
`{invoice: {...}, lines: [...]}`. Nesting matches the existing dotted-path form payload and needs no
manual override.

Superseded by `D-1319`.

Related tables ride as sibling keys beside the main object in the aggregate payload, not nested
under it (@@D-1319 @@D-1320).

## Retired

- D-685 — renumbered to D-695 (2026-10-30) - D-686 — renumbered to D-696 (2026-10-30)
