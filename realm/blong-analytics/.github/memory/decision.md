# Decisions — realm/blong-analytics

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`realm/blong-analytics`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-1219 — A page view is a tab activation, because the portal has no router

> _2026-12-12 · realm/blong-analytics · active · sha256:dec9e34ed113_

The shell opens tabs and never changes the URL, so the `page_view` `gtag('config')` sends on its own
would report one page per session. The tag is installed with `send_page_view: false` and the realm
sends a `page_view` per active-tab change, with `page_title` the tab's title and `page_location` the
document URL plus the tab's method as the path.

The alternative, reporting the document URL alone, measures a portal of one page and cannot tell
which page a person opened.

### D-1221 — The content security policy is the deployment's statement, not the realm's

> _2026-12-12 · realm/blong-analytics · active · sha256:8d2749151664_

`core/blong-asset` builds the policy and a suite shapes it; a realm has no way to change a header
after the tree is written, and one that injected directives would decide for every other script the
deployment loads. The README carries the exact list and `blong-sport` sets it. A directive supplied
through `csp.directives` replaces that directive's default list, so each restated one keeps what it
depends on (`script-src` keeps `'unsafe-eval'`) — the failure is silent.

The alternative, a realm contributing CSP directives through its own configuration, was rejected
because a policy is a statement about the whole page rather than about one realm's script.

### D-1332 — The browser-only analytics realm runs Playwright against Vite only

> _2026-12-18 · realm/blong-analytics · active · sha256:cde32ace9b7a_

The analytics realm has no server half, so its playwright.config.ts overrides the shared webServer
list to start only the Vite dev server on the resolved frontend port, and the spec stubs /rpc/** in
page.route for the MLE handshake and browser.config.get. A real gateway is unnecessary for the
empty-portal baseline and the gtag stubs.

### D-1566 — The analytics realm contributes a config model even though it has no server half

> _2026-12-27 · realm/blong-analytics · active · sha256:55b7b5777df1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/641).

Its one setting is a key of the public browser document, and the #505 revision left it without an
editor description because the browser document had no stored half then. With the store wired, the
model is the declaration (`@@D-1228`): the store key `analytics` equals the document slice key, the
deployment names it public, and the model stays browser-only so the realm still ships no server
code.
