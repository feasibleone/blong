# FAQ — realm/blong-agent

Questions asked of the semantic index, the answer found and the evidence behind it. Entries here
concern `realm/blong-agent`; anything cross-cutting belongs in the repository-root memory.

## Open

## Answered

### Q-002 — Syntax highlighting highlighter code colouring dependency?

> _2026-11-25 · realm/blong-agent · answered · sha256:e2b5a8cb3836_

Asked: 2026-11-25 — "syntax highlighting highlighter code colouring dependency"

Asked: 2026-11-25 — "what highlighter library do we use for code blocks"

Asked: 2026-11-25 — "which highlighting library colours the code fences"

Asked: 2026-11-25 — "what highlighter do we use for code blocks"

Answer: Settled: the transcript colours code with `@speed-highlight/core` v2 rather than a scanner
of its own, and `@@D-1011` holds the reasoning — the grammars it brings, the size comparison that
rejected Sugar High and MicroLighter, and the two consequences (a fence tokenized whole and then cut
at its newlines, and the palette split into a light and a dark set). The hits this question was
matched to predate the change: `@@T-799` is the scanner `@@D-1011` replaced, and `@@F-838` is why
the grammars arrive as one registry instead of one subpath per language. Nothing about a
code-colouring dependency is still open to decide.

Evidence: @@Q-002 (0.772) @@D-1011 (0.752) @@F-521 (0.687) @@T-470 (0.662) @@F-647 (0.652) @@F-001
(0.647)

Certainty: 0.85

Confirmed: yes — the implementation in realm/blong-agent, its thirty-odd unit assertions, the
regenerated screenshot and two green Playwright runs

## Retired

- Q-003 — merged into Q-002 (2026-11-25) — the same question asked of the same page in different
  words
- Q-004 — merged into Q-002 (2026-11-25) — the same question asked in different words
- Q-005 — merged into Q-002 (2026-11-25) — the same question in other words
