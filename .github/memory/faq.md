# FAQ

Questions asked of the semantic index, the answer found and the evidence behind it. Cross-cutting
entries only: anything specific to one package belongs in that package's `.github/memory/faq.md`.

## Open

## Answered

### Q-007 — Why are the playwright tests slow in CI?

> _2026-12-04 · ci · answered · sha256:c07825a9456e_

Asked: 2026-12-04 — "why are the playwright tests slow in CI"

Answer: A browser run is dominated by two costs. The first is the boot — a fresh context fetches the
dev server's module graph, signs in and waits for the composed portal — which is why every spec that
can share one signed-in page per worker does; the numbers, the three slowest packages and what is
left after the sharing change are in @@T-901, and the fixture's own reasoning in @@D-1094. The
second is the per-page cost of a model test: a screenshot compare plus the 350 ms a search box is
debounced for. Serving a build would remove most of the first cost, and that is @@T-605, still the
author's decision.

Evidence: @@T-690 (0.742) @@D-079 (0.709) @@F-280 (0.706) @@D-493 (0.704) @@T-605 (0.695) @@F-529
(0.666) @@F-282 (0.657) @@T-115 (0.641)

Certainty: 0.85

Confirmed: yes — read from the #742 reports artifact (per-package report.json) and T-605's
measurements

### Q-012 — Database half of the browser configuration core.config store editor page?

> _2026-12-13 · docs · answered · sha256:55e9085acec9_

Asked: 2026-12-13 — "database half of the browser configuration core.config store editor page"

Asked: 2026-12-13 — "core owns a store and a method answering the database half of configuration"

Answer: The browser configuration channel's database half is the core.config store:
browser.config.databaseSource names a method (@@D-1215) and the store answers the realm-keyed
document the channel already merges (@@D-1214). The drafted plan builds the store and its editor,
and defers wiring that seam because it needs a decision about which realms a public browser document
may expose; the editor is a model per realm composed by core.config, which belongs to that plan and
to the analytics plan's split decision (@@D-1225). See plans/core-config/plan.md.

Evidence: @@Q-012 (0.720) @@D-1215 (0.713) @@T-1079 (0.708) @@T-1080 (0.685) @@T-1094 (0.678)
@@T-1077 (0.673) @@D-1214 (0.667) @@D-1117 (0.655)

Certainty: 0.60 — Drafted in plans/core-config/plan.md; the seam is explicitly not included, so
nothing has run yet.

Confirmed: no — not checked yet by analysis or a run

### Q-014 — Rest-fs filesystem realm shell pod watch k8s?

> _2026-12-17 · cross-cutting · answered · sha256:948dfc0e973d_

Asked: 2026-12-17 — "rest-fs filesystem realm shell pod watch k8s"

Answer: The server half is the `RestFs` gateway plugin (`core/blong-gogo/src/RestFs.ts`), off by
default at `/api/fs`, and `ext/rest-fs` speaks it; see @@doc:patterns/rest-fs for the contract. For
watch-mode k8s the draft plan puts a `blong-fs` realm at `/rpc/fs/<pod>/<operation>/<root>/...`,
exposes named roots `suite` and `gogo` (the image's `blong-gogo`, whose edits are pod-lifetime),
lists pods and roots as directories, uses the suite JWT and RBAC, and reaches the named pod through
the Kubernetes API server pod proxy. The extension's watch and overwrite gaps are @@T-161.

Evidence: @@D-845 (0.725) @@T-161 (0.718) @@T-265 (0.697) @@T-1224 (0.659) @@D-429 (0.655)

Certainty: 0.85 — Confirmed by reading the code paths named in the answer

Confirmed: yes — Read RestFs.ts, ext/rest-fs provider/shell code, kustomize generator ingress,
Dockerfile framework path and node.watch wiring, and wrote plans/blong-restfs/plan.md
