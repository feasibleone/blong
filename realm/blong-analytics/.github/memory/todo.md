# Todo — realm/blong-analytics

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`realm/blong-analytics`; anything cross-cutting belongs in the repository-root memory.

## Open

## Done

### T-1083 — Scaffold the browser-only analytics realm

> _2026-12-12 · realm/blong-analytics · done · sha256:97833c428534_

Create `realm/blong-analytics` from the framework template (`blong realm analytics`) and strip what
this realm does not need: no `server.ts`, no `adapter/`, no `gateway/`, no `meta/`, no schema, no
migration, no seed, no model, no fixture. What stays is `browser.ts`, `index.ts`, `index.browser.ts`
(the standalone run and Storybook), `src/`, and the template's package, tsconfig and eslint files.
Add the `rush.json` project entry at the end of the realms array, never re-sorted.

verify: `cd realm/blong-analytics && node --run typecheck` and
`node common/scripts/install-run-rush.js update`

Scaffolded and stripped realm/blong-analytics to browser.ts, index.ts, index.browser.ts, src and
config files; added rush.json entry; typecheck and rush update pass.

### T-1084 — Install the Google Analytics tag from the merged configuration

> _2026-12-12 · realm/blong-analytics · done · sha256:727b2dd2cf43_

`src/analytics.ts` holds the pure part: whether a configuration enables analytics, the loader URL
and the `gtag` argument list. `browser/orchestrator/component/analyticsStart.ts` answers
`analytics.start` with a component whose effect reads `useBrowserConfig().analytics?.measurementId`
(the `component` group is what the portal orchestrator imports, so the realm needs no port of its
own), installs `dataLayer`/`gtag`, appends the loader once and calls `config` with
`send_page_view: false`. No account, a malformed value or a page with no configuration leaves the
portal working and analytics off; the component renders `null`.

verify: `cd realm/blong-analytics && blong-dev test`, with cases for no account, a valid account and
a malformed one, plus the installed tag's URL and arguments

Added src/analytics.ts and analyticsStart mount; tests cover no account, valid account, malformed
account, loader URL and gtag arguments; Playwright confirms the script loads once and configures
with send_page_view false.

### T-1085 — Report a page view when the active tab changes

> _2026-12-12 · realm/blong-analytics · done · sha256:ed036f1e1a0d_

Subscribe to the active tab in the app store and send `page_view` with `page_title` the tab's title
and `page_location` the document URL plus the tab's method as the path. The first activation after
installation is a view; an unchanged tab is not; a closed-and-reopened page is. The mapper is a pure
function in `src/analytics.ts` so the rule is testable without a browser, and the subscription is
torn down when the mount unmounts.

verify: `cd realm/blong-analytics && blong-dev test`, where open, switch, re-open and a repeat of
the same tab produce the expected number of `page_view` calls

startAnalyticsSession in src/analytics.ts reports page_view on first activation and tab changes,
skips an unchanged tab, reports a closed-and-reopened page and tears down on unmount; tested pure
and in Playwright.

### T-1086 — Verify analytics is inert without an account and reports one view per tab

> _2026-12-12 · realm/blong-analytics · done · sha256:da777cf744ef_

The browser proof, against the realm's own `index.browser.ts`: with no account the page loads with
no `googletagmanager` request at all, and with one the loader is requested once and a view follows a
tab change. The `googletagmanager` request is stubbed in the spec so the run needs no network and no
account, and the screenshot baseline is deterministic: a portal with no tab open.

verify: `cd realm/blong-analytics && blong-dev test && blong-dev playwright && blong-dev lint`

Playwright spec against index.browser.ts stubs googletagmanager and RPC; no account leaves no tag
script, an account requests the loader once and reports a view per tab change; screenshot baseline
committed; blong-dev test, playwright and lint pass.

### T-1093 — Write the analytics realm's README: include, configure, verify

> _2026-12-12 · realm/blong-analytics · done · sha256:d89052021024_

Four steps: add the child and its block, name the mount, put `analytics.measurementId` in the rc
file's `browser.config`, and add the CSP directives to the deployment's asset server, noting that a
supplied directive replaces the default list. Then how to prove it: the network tab shows one
`gtag/js` request, GA4's Realtime shows the page, and with no account there is no request at all.
Say what is deliberately not sent (no user id, no custom dimensions) and that a deployment is
responsible for whatever consent its jurisdiction requires.

verify: `blong-dev lint --files realm/blong-analytics/README.md`, with every command in a code block
existing in the tree

Wrote realm/blong-analytics/README.md covering include, mount,
browser.config.analytics.measurementId, CSP directives, verification, privacy and consent; blong-dev
lint --files passes.

### T-1670 — Give the analytics realm a configuration model for its measurement account

> _2026-12-27 · realm/blong-analytics · done · sha256:e0c6b5f761ff_

Planned in [the plan](https://github.com/feasibleone/blong/issues/641).

Add `realm/blong-analytics/meta/model/analyticsConfigModel.ts`: `subject: 'analytics'`,
`object: 'config'`, `pages: 'none'`, schema rooted at `analytics` with a string `measurementId`
titled "Measurement ID" whose `pattern` comes from the same constant `measurementIdOf` uses (export
the pattern from `src/analytics.ts` instead of duplicating it), and one card whose widget is
`analytics.measurementId`. Load the model in the browser-only realm:
`realm/blong-analytics/browser.ts` globs `./meta/model/**/*.ts` and sets `meta: true` beside its
existing `orchestrator` and `component` flags. The realm keeps no server half; the deployment's
`publicRealms` entry is what carries the stored `analytics` slice to the portal. Add a unit test
that the schema root and card path match the browser document key and that the pattern rejects
`UA-…` and accepts `G-…`.

- verify: `cd realm/blong-analytics && blong-dev test`

Added analyticsConfigModel with shared MEASUREMENT_ID_PATTERN exported from src/analytics.ts,
browser.ts globs meta/model with meta: true, and a tap test passes.

## Retired

- T-1088 — retired 2026-12-13 — The analytics key lives in the public browser.config document and is
  documented by the realm README (T-1093); the editor's per-realm contribution is the model-system
  form of plans/core-config, so a second description protocol is not written
