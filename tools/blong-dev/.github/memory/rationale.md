# Rationale — tools/blong-dev

The problem a plan starts from and the design intent behind it, kept after the plan is released.
Entries here concern `tools/blong-dev`; anything cross-cutting belongs in the repository-root
memory.

## Planned

### R-001 — Planning from memory — Hindsight groups and rationale entries

> _2026-12-20 · tools/blong-dev · planned · sha256:7cf4eef9bfc4_

**The problem.** The memory files hold hundreds of open tasks and frictions, but the only ways to
read them are lexical `memory list --search` and semantic `memory search`, which returns eight
unconnected hits for one query. There is no view that says "these twenty entries describe the same
problem". Hindsight already indexes every entry, and observation consolidation is already switched
on in the running bank (`http://ms-02:9999/api/banks/blong/config` shows
`enable_observations: true`). The bank was configured directly and has not been re-provisioned
recently, so `common/hindsight.sh` is stale: it still writes `enable_observations: false` and omits
every other consolidation override, which would regress the live bank on the next provisioning run.
The live configuration still consolidates by kind, area and status scope (`consolidation_strategies`
matches `kind:*`, `area:*`, `status:*`), has `observations_mission` unset and
`max_observations_per_scope: -1`, which leaves hundreds of observations per scope and no shared
theme across kinds: a todo, the friction that motivated it and a decision that constrains it never
consolidate together. The bank holds no entities either (`/entities` returns empty): with
`retain_extraction_mode: chunks` nothing is extracted and no retain item supplies entities, so the
entity link is unused. Recall also cannot ask for several kinds at once or spend a token budget that
yields 10–20 results.

**What we are building.** A `rationale` memory kind (`R-`, states `planned` and `implemented`, each
with the date it was entered), stored as `rationale.md` in the plan's primary package. `plan init`
creates it from the draft's two overview paragraphs and replaces them with a linked entry reference;
`plan check` and `plan sync` keep the link in step; releasing a completed plan marks the rationale
implemented. A backfill extracts rationale from the plan tickets in the blong-agent ticket database
whose mirror is GitHub, including completed ones.

Planned in [#566](https://github.com/feasibleone/blong/issues/566).

### R-017 — Memory summary in the CI table and diff-guard annotation — implementation plan

> _2026-12-19 · tools/blong-dev · planned · sha256:cb4dc1adf9d2_

**The problem.** In `.github/workflows/build.yaml`, the `memory` job's `Publish memory summary` step
appends `## Memory summary` and a fenced `node tools/blong-dev/bin/blong-dev.ts memory summary`
output to `GITHUB_STEP_SUMMARY`. That output has one `# <file>` section per memory file (about 130
sections across the root scope and more than fifty packages) and repeats the overall totals at the
bottom, consuming most of the run summary's vertical space with a view already outlined by the
package table below it. Separately, the `classify` job's `Run the release-please diff guard` step
appends `## Release-please diff guard`, duplicating the kind, base relationship and reasons that the
step already passes to later steps and that the decision and release-gate sections repeat. Meanwhile
the table in `tools/blong-dev/src/report/renderReport.ts` has per-package rows but no totals row:
the counts, test time and deltas it columns are repeated in the bold prose line above it, and the
memory counts are absent from the table entirely.

**What we are building.** The CI Summary table gains one column per memory kind (`Todo`, `Friction`,
`Decision`, `FAQ`) for every package row, a `(root)` row for the repository-level `.github/memory/`
scope, and a bold totals row directly under the header that sums the test counts, test time and
coverage across packages and sums the memory columns across packages and the root scope. The totals
row takes over the values that already have a column, and the prose keeps only what the table cannot
express. `blong-dev ci-report` computes the memory counts itself from the checkout, so the report
renders the same locally and in CI; the `memory` job keeps its `memory check --refs` gate but stops
publishing a summary. The classify step drops its step-summary block in favour of a `::notice`
annotation.

Planned in [#561](https://github.com/feasibleone/blong/issues/561).

### R-018 — Plan init checksums and last-sender channel routing — implementation plan

> _2026-12-19 · tools/blong-dev · planned · sha256:8f7897dea99f_

**The problem.** In `tools/blong-dev/src/commands/plan.ts`, `rewriteProvenance` edits memory files
with `readFileSync`/`writeFileSync` and a plain string replacement. Every memory writer that
properly renders an entry goes through `entryLines` → `signMeta`, so rewriting the body this way
leaves the entry's existing checksum mismatched (and provides no checksum if the entry was not
signed). Separately, `agentChatReceive` finds the session to continue with `findOpenChatSession`,
which filters `source: 'chat'` and picks the first open session for the channel key. A plan's
planning session is a `chat` session on that channel; after approval the plan ticket's execution
session speaks in the same channel (start announcement, questions), but its row is a ticket session
with no `channelKey`, so the next user prompt continues the planning session instead of the
execution session.

**What we are building.** A signed provenance rewrite in the memory domain, used by `plan init`,
`plan sync` and `plan release`; and an agent-side outbound-sender record on the session row
(`channelKey` plus a new `channelSentAt`) written whenever a session sends a message to a channel,
with inbound channel messages routed to the open session that most recently sent to that channel.

Planned in [#560](https://github.com/feasibleone/blong/issues/560).

### R-024 — Conflict-free memory files — derived totals, signed entries and semantic merge

> _2026-12-17 · tools/blong-dev · planned · sha256:d05a12186531_

**The problem.** `tools/blong-dev/src/memory/memoryIndex.ts` writes a generated block into every
memory file containing status totals (`open (95)`, `done (403)`, …) and a bullet per entry. The
block is derived from the entries, but it is committed with them, so every `memory add` and
`memory close` rewrites lines that every other branch also rewrites. Even two branches adding
completely unrelated entries with distinct counter-allocated ids conflict in the totals and in the
index list. The entry bodies themselves conflict too: `insertEntry` appends to the end of a section
and `close` moves a block between sections, so git sees overlapping edits when two branches touch
the same file.

**What we are building.** Three reinforcing changes in `tools/blong-dev`:

Planned in [#537](https://github.com/feasibleone/blong/issues/537).

### R-028 — CI e2e diagnosis — a verb for the Kustomize E2E workflow

> _2026-12-12 · tools/blong-dev · planned · sha256:55580e5fb58c_

**The problem.** `@@F-622` records the gap: the Kustomize E2E workflow is a second workflow beside
`Build`, and `blong-dev ci` reads only the latter. `ci failures` has no failure bundle to read, no
operation summary in the job log, and no `reports` artifact, so every e2e investigation starts with
the same two manual calls. The order matters and is not obvious: the artifact first, because a
reconcile pass that throws before it writes the CR status says so only in the operator's log, which
the runbook's "Collect the cluster state when a step failed" step tails into `cluster-state.txt`;
the step log second, because it names the step that gave up.

**What we are building.** A new verb, `blong-dev ci e2e`, in `tools/blong-dev`. It resolves a run of
the `Kustomize E2E` workflow with the existing selectors (`--pr`, `--run`, `--sha`, `--branch`),
downloads the run's `kustomize-diagnostics` artifact, reads the failure signals out of
`cluster-state.txt` and `ci-diagnostics.txt`, and only then prints the tail of the failed step. It
speaks the same three surfaces as `ci failures`: the console view, `--json`, and `--write`. The
artifact is the only witness to the reason, so it is read by default; the step log is the second
half, not the first.

Planned in [#497](https://github.com/feasibleone/blong/issues/497).

### R-046 — Upgrade Rush and pnpm to their latest major versions — implementation plan

> _2026-12-27 · tools/blong-dev · planned · sha256:f0780aac174a_

**The problem.** `rush.json` pins Rush `5.181.0` and pnpm `11.28.5`, while the registry's latest
releases are Rush `5.183.0` and pnpm `12.31.0`. Rush `5.183.0` is the release that adds PNPM 12
support (requiring pnpm `12.8.0` or newer) and the install/update/`rush-pnpm` fixes pnpm 12 needs;
pnpm 12 has breaking changes around workspace settings, canonical cyclic peer resolution, git
dependency identity, optional-dependency engine checks and flag parsing. The repository is a
64-project Rush workspace using pnpm workspaces, global overrides and build allow-lists, with CI,
deploy and artifact flows keyed to the lockfile and install layout, so an unverified bump can break
installs, deploy trees or tests even when application source is untouched.

**What we are building.** A toolchain-only upgrade: update `rush.json` to `rushVersion` `5.183.0`
and `pnpmVersion` `12.31.0`, refresh the four generated bootstrap scripts from
`@microsoft/rush-lib@5.183.0`, regenerate `common/config/rush/pnpm-lock.yaml` with a plain
`rush update`, audit the lockfile for pnpm 12 resolution changes, and verify cold install, build,
lint, tests, deploy artifacts, framework boot, the framework image and the full CI gate. No
application source or dependency ranges change.

Planned in [the plan](https://github.com/feasibleone/blong/issues/643).

## Implemented

### R-042 — Plan agent workflow — question-driven turns, reliable claims and failure diagnostics

> _2026-12-26 · tools/blong-dev · implemented · sha256:7b6f3dd63eed_

Implemented: 2026-12-27

**The problem.** Every item below is a hand-off between a person and an agent, and each currently
loses either the person's answer or the record of what the work was: plan questions never reach the
card UI, so a question ends the turn as text and an answer is a new manual prompt; draft approval
has no single operation that publishes and commits, so memory files are assembled by hand; a
finished plan does not ask commit / PR / review, so the repo is left in whatever state the model
chose; the channel's purpose (Slack's readable title) carries no state; `recordChannelSender` stamps
`#blong-ask` on ticket sessions, so the fallback channel can continue a ticket rather than the
ad-hoc chat; chat and page follow-ups on a released ticket do not re-lease, re-tag or re-assign it;
and a reasoning-lost failure records only the provider's sentence, not the synthetic tool turn and
background-shell notification that preceded it.

**What we are building.** A question-driven plan lifecycle across three surfaces: the plan skills
carry the card rules; `blong-dev` gains `plan approve` and a draft-aware `plan check`; and the
agent/chat realms gain the channel-purpose state indicator, the fallback-channel exclusion, a shared
ticket-activation path for follow-ups, and a reasoning-lost diagnostic event captured from the
runtime's own event tail. An end-to-end BYOK scenario and the planning pattern page pin the
behaviour.

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).
