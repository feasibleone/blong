---
case: plan
about: one task, claimed and released with blong-dev plan — ending in review
expect: done
expectState: review
ticketType: plan
host: copilot@nuc
prepare: rm -rf {workspace}/plans/scenario-plan
verify: cat {workspace}/scenario-plan.txt
expectIn: the plan was executed
teardown: rm -f {workspace}/scenario-plan.txt
timeoutMs: 1800000
conversationId: C0CRB3BV2NM
channelUrl: https://slack.com/app_redirect?channel=C0CRB3BV2NM
---

# Scenario plan — one file · implementation plan

A deliberately small plan, published as a ticket so the plan tooling runs end to end. What follows
is the plan as an approved one reads: the task's detail lives in the memory entry it links, the box
in this list is the same box closing that entry flips, and the release counts it before it hands the
ticket over.

## 1. Overview

**The problem.** No scenario exercises the plan commands against a deployed agent. The other cases
prove what a session does; this one proves what a plan does.

**What we are building.** One file in the workspace, and nothing else.

**Done means.**

- `scenario-plan.txt` exists in the workspace and holds the single line `the plan was executed`.

## 3. Work breakdown

### Group 1: Foundation — the file exists

<!-- prettier-ignore -->
- [ ] [@@T-961 Write the scenario plan file](https://github.com/feasibleone/blong/blob/HEAD/realm/blong-agent/.github/memory/todo.md#t-961--write-the-scenario-plan-file)

## 4. Tracking

The ticket that carries this plan is the board. Section 2 is empty because the plan takes no
technical decision: one file, one line, and the work is the task above.

## 5. Considerations

**Assumptions.** The workspace is a clone of this repository, so `plans/` is ignored and the folder
the plan is rebuilt into never shows up as a change; the entry the task links is in that clone,
because it is committed.

**Constraints.** The plan has one task, so whatever the plan tooling refuses while a task is open is
answered by that one close.
