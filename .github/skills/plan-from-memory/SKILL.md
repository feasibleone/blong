---
name: plan-from-memory
description:
    Plan work from the repository's memory tree — discover a group of related open todos and
    frictions with `blong-dev memory group` or `blong-dev memory search`, pull the full entries with
    `blong-dev memory show`, scaffold a draft plan that links them with `blong-dev plan
    from-memory`, and hand it to the plan workflow. Use this skill whenever the task is to turn open
    memory entries, Hindsight observations or a search result into a plan, or to write a plan's
    rationale.
---

# Plan from memory — grouping, rationale and scaffolding

A plan's starting point is already written down: open todos, the frictions that motivated them and
the decisions and rationales that constrain them. This skill turns a related group of those entries
into a draft plan without copying them — the plan links the entries and `plan init` moves the
overview into a rationale entry.

## [CRITICAL_GUARDRAILS]

- The memory entries stay the source of truth. Link them; never paste their text into the plan.
- Do not create a duplicate entry for work an existing todo or rationale already describes.
- Use `blong-dev memory add rationale` whenever a session, not only `plan init`, records a problem
  and its design intent — the standing rule is in `.github/copilot-instructions.md` →
  `[CRITICAL_OBSERVABILITY]`.
- Record every wide, non-obvious choice as a `decision` entry with `--plan <slug>` (or `--no-plan`
  when it belongs to none) once a plan is active.
- The plan format and the publish/execute commands belong to the
  [blong-plan skill](../blong-plan/SKILL.md); load it for the document contract.

## Discover a group

```bash
blong-dev memory group                          # observation themes, when the bank has them
blong-dev memory group "handler naming"         # budgeted recall across open work
blong-dev memory group T-001 T-004              # seed from entries you already know
blong-dev memory search "…" --kind todo,friction --status open --max-tokens 2400
```

- `memory group` defaults to open `todo` and `friction` entries and accepts
  `--kind decision,rationale` as context, `--status open,planned`, `--area <package>`,
  `--size <10-20>` and `--json`.
- Grouping is a discovery read, not an FAQ question: it records nothing.
- Read the full entry with `blong-dev memory show <id>` before deciding what the group means, and
  read any decision or rationale it cites.

## Choose the problem and scaffold

1. Pick the coherent problem the group describes. Decide the package that owns it (`primaryArea`) —
   a package folder, never a reserved root area.
2. Scaffold the draft:

    ```bash
    blong-dev plan from-memory <slug> <id...> \
      --title "<title>" --primary-area <package>
    ```

    The draft links each todo as a task line (checked when done) and lists the selected decisions,
    frictions and rationales under `## Decisions and frictions`. Existing files are refused unless
    `--force`.

3. Fill `## 1. Overview` — **The problem.** and **What we are building.** — and the rest of the plan
   sections. Cite `@@T-`, `@@D-`, `@@F-` and `@@R-` entries rather than restating them.
4. Run `blong-dev plan check <slug>` until it reports no problems.
5. Hand the draft to the [blong-plan skill](../blong-plan/SKILL.md): `blong-dev plan init` creates
   one rationale `R-` entry in the plan's `primaryArea` package from the two overview paragraphs,
   replaces them with the linked `**Rationale.**` reference, writes `primaryArea` into the front
   matter, and is idempotent on a second run.

## Rationale entries

A rationale (`R-`) records the problem and design intent of a piece of work. Its meta date is when
it was planned; an implemented rationale also carries one `Implemented: YYYY-MM-DD` line.
`plan init` creates one for a plan, `plan release` of a complete plan marks it implemented, and
`blong-dev memory add rationale` writes one directly whenever the work records a problem and its
design intent outside a plan.

| Command                    | Effect                                            |
| -------------------------- | ------------------------------------------------- |
| `memory add rationale`     | writes a planned `R-` entry                       |
| `memory close R-…`         | moves it to `Implemented` with the date           |
| `memory reopen R-…`        | returns it to `Planned` and removes the date line |
| `plan rationale --tickets` | backfills rationale from GitHub-mirrored tickets  |

## Related

- Document format and board: [blong-plan](../blong-plan/SKILL.md)
- Planning craft: [blong-planner](../blong-planner/SKILL.md)
- Memory pattern: [memory](../../../docs/blong/docs/patterns/memory.md)
