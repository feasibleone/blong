# Rationale — core/blong-browser

The problem a plan starts from and the design intent behind it, kept after the plan is released.
Entries here concern `core/blong-browser`; anything cross-cutting belongs in the repository-root
memory.

## Planned

### R-012 — Session expiration — a login popup everywhere, granted roles ticked, user details as cards

> _2026-12-21 · core/blong-browser · planned · sha256:5bdd3a7bd637_

**The problem.** The browser has two wrappers that decide what an auth failure means — the handler
proxy in `core/blong-browser/src/context/BlongContext.tsx` and a second copy of the auth-type set in
`src/components/Error/Error.tsx` — and several page-open paths bypass the first wrapper or mask the
error before it reaches it. `subjectObjectBrowse`, `subjectObjectNew`, `subjectObjectOpen` and
`subjectObjectReport` capture the raw `layerApi` handler from `orchestrator/portal.ts`; their
deferred `component()` closure calls `subjectObjectSchema` on that raw handler when a menu entry is
clicked. `Portal.command` catches every failure and does nothing, so an expired session produces
neither a tab nor a login prompt. `AccountMenu.openProfile`, `useAction.open` and `Model` have the
same raw-descriptor pattern, and `useAction.open` turns the failure into an `error.component.load`
dialog. The MLE codec's automatic refresh decrypts only `body.result`, not `body.error`, so a
refused refresh loses `login.refreshTokenExpired` and reaches the UI as a generic
`rpc.refreshFailed`; callers that then call `showError` put the generic error dialog on screen
instead of the login popup. In `realm/blong-access`, `accessUserGet` builds its `role` rows from
`edgeRowsWithNames` without `granted: true`, so the `role` pivot's boolean cell never ticks. The
user model also still places Credential and Role in their own tabs.

**What we are building.** One browser-side session-expiry contract in `core/blong-browser`: a single
auth-error classifier and login-prompt helper shared by the handler proxy, page-open paths, the
error dialog and the action hook; a guarded handler for model page descriptors so deferred schema
loads cannot bypass it; and an error dialog that hands auth failures to `LoginPopup` instead of
showing itself. In `core/blong-gogo`, the MLE refresh path decrypts its error envelope and keeps the
server's error type before throwing, so `login.refreshTokenExpired` is recognized as an auth error.
In `realm/blong-access`, `access.user.get` marks every returned `hasRole` row with `granted: true`,
and the user model's first edit tab stacks the credential card below the user details card with the
role card in the column to the right.

Planned in [#584](https://github.com/feasibleone/blong/issues/584).

### R-034 — Portal analytics — a realm read from the browser's server-side configuration

> _2026-12-12 · core/blong-browser · planned · sha256:81326c8f832e_

**The problem.** Three things are missing and they are the same thing. The portal has no way to say
which analytics account it belongs to, because the bundle is built in CI before a deployment exists.
Its identity — title, logo, organisation, theme — is written in `index.browser.ts` and compiled, so
a tenant changes a logo by releasing the suite again. And the browser has no configuration channel
at all: a realm's settings live in the rc file, which only a server process reads, and nothing
composes them for a UI.

**What we are building.** A configuration channel for the browser platform, owned by
`core/blong-browser`, plus its first consumer. The channel: a server half of `blong-browser` answers
`browser.config.get` — public, no session — with a **realm-keyed document**, the same shape as the
build-time browser configuration (`ui`, `analytics`, `feedback`), so the two merge field by field;
the value a deployment writes lives in the `browser.config` block of its rc file, and the method
merges a database half reached by a method name that is empty until `blong-core` provides one. The
browser half merges what the server answered over what the bundle was built with, once at startup,
and every setting the shell reads (title, brand, theme, languages, home) comes from the merged
document. The consumer: `realm/blong-analytics`, which reads `analytics.measurementId` from that
document, installs the GA4 tag and sends a `page_view` on every active-tab change.

Planned in [#505](https://github.com/feasibleone/blong/issues/505).

### R-035 — Core configuration — a realm-keyed store and an editor composed from realm models

> _2026-12-13 · core/blong-browser · planned · sha256:b7a928476d66_

**The problem.** Three things are missing and they are the same thing. A configuration value lives
in the rc file, so a realm cannot persist one, an operator cannot edit one without a release, and a
database backup does not carry it. The browser configuration channel the analytics plan builds has a
database half that is only a method name (`@@D-1215`). And the model system can render a realm's
form but cannot build one page from parts another realm declares, so a configuration editor that
names every realm would be a page in `blong-core` importing every realm's package — which the
composition guardrails forbid.

**What we are building.** A realm-keyed store in `blong-core`: `core.config` (one row per realm, the
realm's identity and version) and `core.configProperty` (one row per leaf property), so a property
is read and joined by realm and path. Two APIs over it: a **public** `core.config.get` /
`core.config.edit` the editor calls through the gateway, and a **private** `core.config.read` a
realm calls in-process, which no validation publishes as a route. A realm describes its own
configuration as a model whose object is `config`; `blong-browser` gains a composition capability,
so the `core.config` model composes the loaded realms' config models into one editor — one left tab
per realm, built from that realm's schema and cards. The editor is proved in the sport portal, with
`core` and `sport` as the two contributing realms.

Planned in [#507](https://github.com/feasibleone/blong/issues/507).

## Implemented

### R-045 — Configuration UI — expose the settings worth changing without a release

> _2026-12-27 · core/blong-browser · implemented · sha256:52bf70c1f226_

Implemented: 2026-12-27

**The problem.** The configuration UI and the public browser document are two halves that do not
meet. `core.config.get` returns the realm-keyed stored document and `core.config.edit` writes it;
the `core.config` editor model auto-discovers every loaded `object: 'config'`, `pages: 'none'` model
and draws a left tab per realm (`@@D-1228`). But only `sportConfigModel` contributes fields, and its
two fields are placeholders nobody reads, while the settings the portal genuinely reads from the
browser document — portal title, brand, theme and `analytics.measurementId` — live in the bundle and
the rc file only. `browser.config.get` merges build-time and rc, and its third layer is a method
name the deployment never sets. So the UI writes values that change nothing, and the settings worth
exposing cannot be edited there. #505 deferred the database half and the editor to #507; #507
deferred the browser seam back to a todo (`@@T-1097@core/blong-browser`); neither plan closed the
loop.

**What we are building.** The missing half between the two plans, in `core/blong-browser`,
`realm/blong-core`, `realm/blong-analytics` and the sport deployment:

Planned in [the plan](https://github.com/feasibleone/blong/issues/641).
