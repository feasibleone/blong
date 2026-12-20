# Frictions — core/blong-realm

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `core/blong-realm`; anything cross-cutting belongs in the repository-root
memory.

## Open

### F-181 — the realm scaffolder hangs instead of scaffolding

> _2026-09-17 · core/blong-realm · open · sha256:b1b8cff6d3ef_

blong realm blong --object flow printed nothing and had to be killed after 120 seconds, leaving an
empty directory: the CLI appears to continue into running the suite rather than exiting after the
scaffold, and there is no target flag for a folder outside the default location. Worked around by
copying core/blong-kopi and pruning, which is what the scaffolder would have written anyway. Worth a
look before the next realm is created this way.

### F-182 — four wrong shapes before the realm routed

> _2026-09-17 · core/blong-realm · open · sha256:db99b11192ff_

Making blong.flow.find answer cost four runs. Declaring the subject namespace let the CRUD machinery
own the name, so the call became a select from blong_flow. Removing it made the namespace route to a
remote port of the same name, giving a 404 on the ports endpoint. Naming the adapter after the
namespace routed correctly but crashed inside the http base adapter, which reads this.config in a
hook and got undefined. Removing extends altogether made the suite hang with no output, because a
port with no base never becomes ready. The shape that works is a differently named port plus a
dispatch orchestrator whose destination is that port.

### F-183 — in process calls to another realm port 404 from a test group

> _2026-09-17 · core/blong-realm · open · sha256:c6e76a851dee_

The realm grant test called login.token.create from a server test group and got a 404 on the ports
endpoint for the login namespace, although the login realm is loaded and answers that method over
HTTP. Naming the realm explicitly in the suite own children changed nothing, so it is not the
auto-inclusion: the in-process proxy does not reach a sibling realm port from this harness. The
grant is therefore asserted in the database and, end to end, by the page test that a real browser
session drives, which is where a 403 and a 200 mean something.

### F-185 — the tap runner loads a realm component layer

> _2026-09-17 · core/blong-realm · open · sha256:63f949821978_

Adding component/ with React pages broke the realm own tap suite: the browser platform of the tap
runner discovers top-level browser layers by folder, so it loaded a page component, which imports
PrimeReact and failed with ERR_UNSUPPORTED_DIR_IMPORT rather than simply not rendering. The fix is
the one the template already uses for the orchestrator layer: component false in the tap browser
realm config. A layer activation file on the server side did not help, and was removed again rather
than left in with a claim I had not proven.

### F-188 — A browser realm without portalConfigGet breaks the portal after login

> _2026-09-17 · core/blong-realm · open · sha256:9fdf3d2e4b20_

App.tsx calls handler.portalConfigGet({}, {}) unconditionally after login. This realm provided only
a menu-list handler (blong.portal.params), so the browser threw "Handler portalConfigGet not found"
and the menubar never rendered - every page looked unreachable while the realm itself was healthy,
and the only visible symptom was a login timeout. Fixed by adding
browser/orchestrator/portal/portalConfigGet.ts, the shape blong-realm-commander uses, which the
portal orchestrator imports by its portal folder.

### F-189 — A realm's methods are routed only if its gateway layer declares them

> _2026-09-17 · core/blong-realm · open · sha256:5fb11d479a0d_

Every blong.* call from the browser answered JSON-RPC -32000 Not Found while the realm own tap flow
passed, because in-process calls resolve against the whole server registry and never touch the
gateway routes. The pattern to copy is blong-commander: one validation handler per method under the
gateway layer (gateway/commander/commanderBranchList.ts is the shape), whose doc comment says it
registers the RPC route. Verify routing with blong-dev proxy (plain JSON in front of MLE) rather
than inferring it from an error message.

### F-190 — A capability must list called method names, not handler names

> _2026-09-17 · core/blong-realm · open · sha256:3ebb5d5ceec4_

The test seed listed non-dotted handler names (blongFlowFind...) while gateway.authorize checks the
method the request asked for, so the grant matched nothing and every read was refused: Authorization
denied: method blong.flow.find not allowed. The production seed in meta/db had it right (dotted).
Symptom is a page-level error dialog on every page, which look like broken pages rather than a bad
grant.

### F-192 — A DataTable's empty state is a row, so tbody tr matches it

> _2026-09-17 · core/blong-realm · open · sha256:12a884862112_

The diagram spec clicked the empty-state row and reported that no diagram appeared, while the row it
clicked read 'Nothing observed yet'. model.ts already documents the same trap and excludes the row
by its text, which it calls brittle. The exact fix is to recognise a data row by a cell it renders
(here the flow-execution testid the captures mask) instead of excluding the empty state by class or
text. A second, related trap: a capture whose filter text matches nothing shows the empty state,
which is indistinguishable from a realm that observed nothing.

### F-251 — The realm page snapshots encode live service state

> _2026-09-24 · core/blong-realm · open · sha256:16c9d57873b7_

Updating the flow page snapshot also rewrote four unrelated ones (incident, refused, search,
template), because those pages render counts and bars taken from what the service has observed:
running the flow spec a few times is enough to move them. They were reverted, and the diff kept to
the page this change is about. Either mask the live values as the commander spec does, or accept
that these snapshots drift with test data and say so where they are compared.

### F-565 — The template baseline pictured the load errors the fix removed

> _2026-10-17 · core/blong-realm · open · sha256:f606af58c43a_

The template baseline (blong-template-linux.png) was a picture of a broken realm: its table held
four rows reading that a handler group folder probably holds generic source code, which is the load
error the handlerGroup.ts convention removed. With the errors gone the page differed by 106256
pixels, a ratio of 0.08, well past the budget, so build #630 reported blong-realm as the only
failing operation and the release pull request stayed red on a baseline rather than on code. A
baseline is the render of the code at capture time, so a fix that removes a log row invalidates it;
the capture belongs on the runner, because the page's rows come from the live semantic log server
and a developer machine renders a different table. The Playwright baselines workflow is the way to
do it, but a token without the workflow scope cannot dispatch it (HTTP 403), and the fallback that
worked was to take the actual screenshot the failed run left in its reports artifact: it is the
runner's own render of the fixed code, which is what an update-snapshots run there would have
written. Verify a local capture is comparable before trusting it, by regenerating a baseline whose
test passes (here blong.digest.browse) and checking that git reports no change, then run the whole
file: 8 passed with the adopted image.

## Resolved

### F-228 — A mask hides a value's pixels, never its width

> _2026-09-22 · core/blong-realm · resolved · sha256:68b5db68a96e_

CI failed core/blong-realm's digest capture, and it failed deterministically: the committed baseline
and a freshly regenerated one both mismatched, with every glyph in the row drawn a pixel or two off.
The page masks its When cell, and masking paints over the value without touching its width - an ISO
timestamp is as wide as its digits happen to be in a proportional font - so each run shifted every
column after it, and the comparison failed on a value nobody could see. Fixed by giving the masked
element a fixed box (D-250): the mask then covers a stable rectangle. Lesson: a masked region is
only as stable as the box it is drawn over, and a variable-width masked cell is the same class of
flake as a timestamp in a baseline. It also went unnoticed for a day because the failure is
invisible in the two images a reviewer sees.

Fixed: the masked cell renders in a fixed-width box on both pages (D-250); the digest capture then
passed four consecutive full runs.

### F-229 — One reading of a page that refreshes on a timer is a coin flip

> _2026-09-22 · core/blong-realm · resolved · sha256:403df298f702_

The realm diagram spec asserts the page layout, and it did so with a single page.evaluate reading
the two scroll boxes and the panel. The list on that page refreshes on a timer, so one run in four
caught the DOM while a re-render had the boxes unmounted, and the assertion failed reporting nothing
about the layout it was written to defend. Fixed by asserting with retrying matchers (toHaveCSS and
expect.poll), which wait for the page to settle instead of sampling it once: four consecutive full
runs pass. Lesson: a spec that asserts a steady state has to ask repeatedly - a page with a timer is
not a value to read once.

Fixed: the layout assertions use toHaveCSS and expect.poll, which retry until the page settles; four
consecutive full runs pass.

### F-994 — A new Observe menu provider changes the portal group id and order

> _2026-12-18 · core/blong-realm · resolved · sha256:9ba829bdc869_

Adding the `blong.doc` model makes the model aggregator contribute the `Observe` group before the
browser suite merges `blong-realm`'s hand-written `Observe` group. The portal derives a group's
`data-testid` from the first provider's id or its first child method, so the suite menu group id
moved from `portal-menu-blong` to `portal-menu-observe`, and the model-provided group moved ahead of
`Kustomize`, changing the menubar screenshot. The realm's own and the gateway's portals keep
`portal-menu-blong` because their provider order differs. Updated the suite selector and baseline;
the differing id across suites is a trap for anyone adding another menu provider.

Updated suite/blong-suite/test/portalMerge.play.ts to portal-menu-observe and refreshed
portal-merged-suite-linux.png; gateway and realm Playwright suites pass unchanged.

### F-1006 — The browser realm glob pulled a test file into the portal bundle

> _2026-12-20 · core/blong-realm · resolved · sha256:228b161fbd6c_

After removing Watch and making typebox-codegen opaque, the sport portal build still failed because
core/blong-realm/browser.ts globbed meta/model/**/*.ts and included blongDocModel.test.ts, which
imports tap. Negative globs for test, play and story files keep the browser graph clean, and the
Vite bundle guard now fails a build when a test or server-only module is reached.

Fixed with negative browser globs and the Vite bundle guard.
