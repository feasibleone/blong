# FAQ — core/blong-gogo

Questions asked of the semantic index, the answer found and the evidence behind it. Entries here
concern `core/blong-gogo`; anything cross-cutting belongs in the repository-root memory.

## Open

## Answered

### Q-001 — Lukaot observability vocabulary package?

> _2026-11-18 · core/blong-gogo · answered · sha256:a2ded3095ead_

Asked: 2026-11-18 — "lukaot observability vocabulary package"

Answer: No lukaot package or prior work existed in the tree when the question was asked: a grep for
'lukaot' under core, realm, suite, demo, test, tools and ext found nothing, and the nearest evidence
the bank returned — the semantic-log attachable facade and capability decisions, both retired with
the semantic-log package where they were written — described the system lukaot was planned to
replace. The convergence was specified, not implemented, in the plan
([#277](https://github.com/feasibleone/blong/issues/277)); the decisions it rests on now live in
`core/lukaot`'s memory, and the identity one is @@D-889.

Evidence: @@D-838 (0.631) @@F-542 (0.604) @@D-231 (0.600) @@T-554 @@T-360 @@T-650, plus two
decisions @@T-590

Certainty: 0.85

Confirmed: yes — grepped the tree for lukaot and read core/semantic-log's decision index

### Q-011 — Configuration persistence management config realm core.config?

> _2026-12-13 · core/blong-gogo · answered · sha256:042bdd0f3680_

Asked: 2026-12-13 — "configuration persistence management config realm core.config"

Answer: The store belongs to realm/blong-core: core.config holds one row per realm and
core.configProperty one row per leaf property, so a property is read by realm and path and by a join
of the two tables. core.config.get and core.config.edit are the public, permission-guarded gateway
methods; core.config.read is the private handler no validation publishes. Each realm describes its
part as a model whose subject is the realm name and whose object is config, and the core.config
model composes those models' cards into one left-tabbed page, which replaces the configSchemaGet
hook and fills the database seam @@D-1215 leaves empty. The drafted plan is
plans/core-config/plan.md, not yet approved.

Evidence: @@D-1213 (0.768) @@F-096 (0.760) @@D-1177 (0.737) @@D-1214 (0.697) @@D-1176 (0.683)
@@T-1077 (0.677) @@D-1225 @@D-1215

Certainty: 0.60 — Drafted in plans/core-config/plan.md; the store and the composer are not
implemented, so nothing has run yet.

Confirmed: no — not checked yet by analysis or a run
