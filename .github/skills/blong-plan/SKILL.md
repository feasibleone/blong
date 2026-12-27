---
name: blong-plan
description:
    Write, keep and execute a Blong implementation plan — the `plans/<slug>/plan.md` format, the
    task line `blong-dev plan` parses, the front matter, and the tooling that turns an approved plan
    into memory tasks, a GitHub issue and a Slack channel. Covers drafting and the approval command,
    then working one task at a time (read the detail, close it, record decisions and frictions with
    `--plan`), syncing the board and the issue, and closing the plan out. Use this skill whenever an
    explicit plan exists or is asked for — `plans/<slug>/plan.md` named in the task, a plan handed
    over to execute, a task whose detail lives in a memory entry, or any work tracked through
    `blong-dev plan` — even if the words "plan file" or "todo entry" are not used.
---

# Blong plan — the format, the board and the tooling

A plan is not a document written once. It is a board the owner watches, a set of memory tasks the
executing agent works through, and a GitHub issue the rest of the team reads. This skill carries the
**format and the tooling**, which are the same before and after approval (@@D-824); the planning
craft — what makes a plan reviewable — belongs to the
[blong-planner agent](../../agents/blong-planner.agent.md).

Moments that use it:

- [Planning from memory](../plan-from-memory/SKILL.md) — when the plan starts from a group of memory
  entries: discover them with `memory group`, scaffold with `plan from-memory`, fill the overview
  and hand it here.
- [Writing a plan](#writing-a-plan) — draft it from the template below, get it approved, run one
  command to publish it.
- [Reviewing a draft](#reviewing-a-draft) — when the plan was started from a chat channel, publish
  it as a draft issue and put its link in the message that asks for the review.
- [Publishing a plan](#publishing-a-plan) — Once approved, publish the plan to create a ticket and a
  Slack channel (if it does not exist).
- [Claiming a plan](#claiming-a-plan) — The plan is in a ticket that must be claimed before
  executing the plan.
- [Executing a plan](#executing-a-plan) — `plans/<slug>/plan.md` exists and its tasks are memory
  entries. Read the detail from the entry, close tasks as they land, record decisions and frictions
  on the board, and keep the issue and the channel in step.

Use the `blong-dev plan` commands without exploring, looking at the configuration or the
environment - they are supposed to be configured for the expected behavior.

## Self improvement

If you see opportunities to improve the plan approach, its tools or the skill itself - they are your
own, you are welcome to improve them. You can ask the user for a decision when alternative ways
exist about how to improve.

## [CRITICAL_GUARDRAILS]

Apply these rules when starting writing or execution, unless explicitly prompted something else:

- Check the git status and ALWAYS ask the user to confirm if the work can continue, if you found a
  dirty workspace, a current branch which was not pushed, etc.
- The plan should start on the main branch, which is up to date with the remote.
- You can switch to the main branch without confirmation if the current is different, clean and
  pushed.
- You can pull the main branch branch without confirmation if it is clean, to make sure it is up to
  date with the remote.

## Writing a plan

### The file layout

One folder per plan, `plans/<slug>/`, holding what the plan was asked to answer and what it decided.

```text
plans/<slug>/
├── plan.md            the plan — front matter, sections, work breakdown
├── plan.prompt.md     the request it answers, verbatim
└── <support>.md       evidence, measurements, source material the plan consults
```

`plans/` is gitignored: the plan is local and the GitHub issue is the shared copy. Never move a plan
into a package, and never edit a plan's progress by hand — `blong-dev plan` and
`blong-dev memory close` own the checkboxes.

### What the front matter holds

`plan init` writes it, and `plan sync` fills in a key it finds missing:

```yaml
slug: plan-workflow
title: Plan workflow — tracking, issues and Slack
status: approved # or `draft`
repo: feasibleone/blong
issue: 250
issueUrl: https://github.com/feasibleone/blong/issues/250
# Or, when the plan is tracked as a ticket instead of an issue (`--tracker` at init, see
# [Where the plan is published](#where-the-plan-is-published)):
tracker: blong-ticket
ticketId: 01J…
ticketUrl: https://chat.feasible.one/ticket/ticket/open/01J…
platform: slack
account: blong-bot
channelName: plan-workflow
conversationId: C0CGV5Y70LS
channelUrl: https://slack.com/app_redirect?channel=C0CGV5Y70LS
created: 2026-11-11
approved: 2026-11-11
draft: 251 # the issue the plan is reviewed in before approval; `plan draft` writes it
draftUrl: https://github.com/feasibleone/blong/issues/251
maxTurns: 40 # optional: the turns a session working this plan may spend before it asks
claimed: ms-02 # the host working it; `claim` writes this, `release` drops it
claimedAt: 2026-11-11
claimedBy: kalin # the GitHub login, when `gh` can say
```

`primaryArea` names the package that owns the plan's rationale entry (a package folder, never a
reserved root area). `plan init` resolves it from the front matter, `--rationale-area` or the first
package task or decision, writes it back, and creates the rationale from the two overview
paragraphs:

```markdown
## 1. Overview

**Rationale.**
[@@R-001 Planning from memory — Hindsight groups and rationale entries](../../pkg/.github/memory/rationale.md#r-001--…)

**Done means.**
```

A draft with `**The problem.**` and `**What we are building.**` becomes a single `R-` entry in that
package's `rationale.md`; `plan sync` keeps the link in step and `plan release` of a complete plan
marks it implemented.

`maxTurns` is the plan's own turn budget: `init` and `sync` write it onto the ticket, and the
session the claim opens takes its ceiling from there — the deployment's `maxTurns` only applies to a
plan that names none, which is what lets a small test plan reach a limit without changing the
deployment.

`conversationId` is what `chat.prompt.ask` addresses and `channelUrl` is where a person opens the
channel; both are recorded so the plan answers "where is the conversation" without a lookup. The
issue link leads the channel's topic, so a reader who lands in Slack can click straight to it. A
plan whose `status` is `approved` is the active one; the newest is the one being executed. The three
claim keys are the exception to "approved is active": a plan nobody has claimed is not being worked.

### The plan document

Use these sections in this order. Skip one only when it would be empty, and say why in `Tracking`.
Keep each section to what its reader needs: the owner deciding, and the agent executing. A
measurement table, a long transcript or a design essay belongs in a support file the plan cites, not
in the plan.

````text
# <Title> — implementation plan

<One paragraph: what this plan builds and the decision ids it rests on.>

**Status: draft.** <what approval needs to settle, or the answers that shaped it>

## 1. Overview

**The problem.** <what is broken or missing, in Blong terms>

**What we are building.** <the realm/layer/package boundary in one paragraph>

**Done means.**

- <a verifiable sentence — a command, a passing test, a visible behaviour>
- <one per acceptance criterion>

## 2. Technical approach

### Decisions this plan takes

- <The choice, as a statement> · area: <package folder or reserved area>

    <Why this and not the alternative. The consequence a later reader needs.>

- <The next choice> · area: <area>

    <Why.>

### Where the capability lands

- **<concern>** — `core/blong-gogo`, `src/adapter/server/<file>.ts` (<decision>)
- **<concern>** — `realm/<realm>`, `<layer>/<group>/` (<decision>)

### <The shape that needs explaining>

<The handler vocabulary, the table set, the configuration block, the sequence — with the reasoning
that is not obvious from the code.>

### Configuration

```yaml
# realm/<realm>/.blong_devrc
<the keys a deployment sets, with one comment each>
```

## 3. Work breakdown

### Group 1: Foundation — <what it makes true>

- [ ] <Task title> · area: <package folder or reserved area>

    <What to change, where, and how it is verified. This is the detail that moves to memory.>

    - verify: `<exact command or assertion>`

- [ ] <Task title> · area: <area>

    <detail>

### Group 2: Functionality — <what it makes true>

- [ ] <Task title> · area: <area>

    <detail>

### Group 3: Tests

- [ ] <Task title> · area: <area>

    <detail>

### Group 4: Docs

- [ ] <Task title> · area: docs

    <detail>

## 4. Tracking

Where the plan lives, where its issue and channel are, and the order the groups land in. Every task
above becomes a memory todo when the plan is approved.

## 5. Considerations

**Assumptions.** <what the plan takes as given, each falsifiable>

**Constraints.** <framework rules, deployment limits, credentials, ports that shape the design>

**Risks.** <what could make it fail, and the mitigation or the test that would catch it>

**Not included.** <what was deliberately deferred, with the todo or decision that records it>
````

`## Decisions and frictions` is the one section the tool writes rather than the author: the first
`memory add … --plan <slug>` appends it, and `plan sync` keeps every line it holds in step with the
entry. Do not draft it by hand, and do not move it — the section is found by its heading.

#### The decisions list

A plan makes choices before it is approved — which store, which layer, which default — and they used
to live in the prose, which meant that by the time the work started nobody could cite them. List
them instead, as the first subsection of `## 2. Technical approach`:

```text
### Decisions this plan takes

- A blob is addressed by a scope, not a namespace · area: realm/blong-blob

    A scope is what the cookie carries, so a read proves the caller owns the bytes. A
    namespace would have to be checked against the party on every request.

- The upload route asks for its stream body · area: core/blong-gogo

    A parser registered at the root makes every route accept what it cannot read.
```

- A decision is `- <title> · area: <area>` — a plain bullet, never a checkbox, so the task parser
  ignores it. Its detail is a blank line and then a paragraph indented four spaces, in the same
  shape a task uses.
- The heading is exactly `### Decisions this plan takes` (level 2–4). The list ends at the next
  heading of the same or a higher level, so keep the whole list in one block.
- `plan init` (and `plan tasks --apply`) creates one `D-` entry per line, moves the detail into it
  and leaves `- [@@D-861](link) <title>` behind — exactly what happens to a task. `--no-decisions`
  leaves the list as prose; there is no reason to use it.
- Nothing here is a second board: `plan check` reports an uncreated or drifted decision, `plan sync`
  re-renders its line, and `plan status` counts it beside the execution-time entries.

A decision taken _while the plan is executed_ is not added here — it goes in with
`memory add decision --plan <slug>`, which lists it on the board the tool owns. The difference is
what a reader is looking for: this list is the approach's premises, the board is the record of what
changed on the way.

#### The task line

The work breakdown is a contract `blong-dev plan tasks` parses, so it is stricter than the prose
around it:

- One task is one **scoped change** with its own verification, not a phase.
- A task line is `- [ ] <title> · area: <area>`. The title becomes the memory entry's title and is
  limited to 100 characters; the area is a package folder (`realm/blong-agent`, `core/blong-gogo`)
  or a reserved root area (`docs`, `skills`, `ci`, `cross-cutting`).
- **The title names the thing, not its position.**
  `Verify the store is a configuration value, not a code path` — not `Group 3 verification`, which
  is the same title in every plan, so two entries carry it and neither can be found by search. The
  entry is read on its own, long after the group numbering is gone; `plan check` reports a
  positional title and one that repeats an existing entry's.
- The detail is a **blank line** and then a paragraph **indented four spaces** — the shape prettier
  leaves alone, since it re-flows a lazy continuation into the title's paragraph and glues a
  `- verify:` to the prose above it. It becomes the entry's body, so it may hold paragraphs, lists,
  fenced snippets and a `- verify:` item of its own — but **never a heading**, because a memory
  entry holds prose, not sections.
- **A title may be wrapped by the formatter, and the parser reads it as one line.** Prettier
  re-wraps anything past its print width at a space, so a long title ends with `· area:` and its
  value on the next indented line; everything up to the first blank line belongs to the title, and
  the detail starts after it. Write the title on one line; do not shorten it to dodge the wrap.
- A checkbox outside the work breakdown is not a task. Keep decision lists and other checklists in
  plain bullets.
- A decision line is the same contract without the checkbox: `- <title> · area: <area>` with its
  detail indented. See [The decisions list](#the-decisions-list).
- Never put an `@@T-` reference on a task yourself: `plan tasks` writes it, and `memory close` flips
  the box through it.

After approval the same lines read:

```markdown
<!-- prettier-ignore -->
- [ ] [@@T-531 Scaffold the realm](../../realm/blong-agent/.github/memory/todo.md#t-531--scaffold-the-realm)
```

The title inside the link to the entry, because a token a reader has to search for is a worse table
of contents than a link. `plan check` reports a task that names its entry without one, and
`plan sync` writes it. The issue published from the plan rewrites the same link to a github.com URL,
so the issue is navigable too. To change the detail, change the memory entry (`memory edit`), never
the plan.

The `<!-- prettier-ignore -->` above a list is written by `spaceOutPlan` and never by hand: a long
title makes a long line, and a formatter that re-wrapped it would split the link across two lines,
which the board reads as two tasks. One guard covers a whole list; prose, headings and tables stay
the formatter's.

#### What a good task says

- **Where**, by path and symbol, so the executing agent does not have to rediscover it.
- **Why**, when the change is not obvious from the code — with the decision id.
- **How it is verified**, as an exact command (`blong-dev test`, `blong ./realm/x/index.ts`,
  `blong-dev sql "…"`) or an assertion a test will make.
- **What it must not break** — the existing behaviour the release relies on.
- **A title that stands alone**, because it outlives the plan: the group it was written under, the
  numbering, and the order are all gone by the time someone searches for it.

## Reviewing a draft

When the planning was started from a chat channel, the person who has to approve it is not at the
host that writes it. So the plan is published where they are — as a **draft issue** — and the review
happens in its comments.

```bash
blong-dev plan draft
```

- **Run it when the plan is ready to be read**, and again after every round of feedback: the same
  issue is rewritten, so the link already in the conversation stays valid.
- **Put the link in the message that asks for the review**, and in every message that asks for the
  next round or the approval. The command prints exactly one line for that —
  `# draft https://github.com/…` — after any note saying which issue it used.
- **End the turn with the confirmation card.** Ask through the question tool (`askHuman` in a native
  session, the editor's question tool in an editor session, `blong-dev call chat.prompt.ask` only
  when no tool is available): text "Confirm the draft or leave it for review?", options
  `{value: confirm, label: "Confirm and publish"}` and
  `{value: review, label: "Leave it for review"}`, placeholder "Type your review comments". A typed
  channel reply supersedes the card and continues as the review (`@@T-1095`); a confirm answer
  proceeds to `plan approve`.
- **It publishes the whole plan**, every section and the detail under each task, because `plan init`
  is what later moves that detail into memory entries and leaves titles behind: a reviewer shown the
  trimmed form would be approving a list of headings (`@@D-1163`).
- **One draft serves every plan.** A draft this plan already has (`draft:` in its front matter) is
  updated; a draft an earlier plan **released** is taken over, which means reopening the closed
  issue (`@@D-1163`); only when neither exists is a new issue created. `plan init` releases the
  draft on approval, and `plan release` releases it when a plan is dropped, which is what keeps the
  pool at one. Releasing **closes** the issue, so the pool it draws from is the closed `draft`
  issues.
- **It does nothing without a channel.** With no `BLONG_CHANNEL_ID` there is nobody to publish for:
  the person is at this machine and the plan file _is_ the review. The command then publishes
  nothing, prints nothing and succeeds — no link is offered because there is none to offer, and a
  claim that one was published would be a lie.
- The draft carries the `draft` label and **no status label** — a draft is a document, not work a
  worker may take, and a status label put it in the same column as planned work (`@@D-1163`). It is
  claimed with the same labels a plan is, so a second host cannot draft into it while this one is
  writing.

The front matter keeps `draft:` and `draftUrl:` for the issue, which is the handle the approval uses
to release it.

### A plan tracked as a ticket

When the plan's tracker is `blong-ticket`, `blong-dev plan draft` publishes the draft on its
**ticket** instead of a GitHub issue. It creates or edits the ticket in `backlog`, records its
`ticketId` in the front matter and prints `# ticket <id>`; the ticket's description holds the whole
plan, and its channel fields carry the conversation the plan came from. With `--no-mirror` — or
`plan.mirror: false` in `.blong_callrc` — the ticket is unmirrored (`mirrorId: null`), so no GitHub
call is made at all.

Approval finalizes the same ticket: `blong-dev plan init --no-claim` edits that ticket rather than
creating a new one, links the created task and decision ids in its description, and leaves it in
`backlog`; a claimed plan is moved to `todo` by the claim. The draft is finalized on approval like
any other plan, and the ticket stays the record the claim and release act on.

## Publishing a plan

After the draft plan is approved, it must be published with the `init` verb. Use these rules:

- When the plan started from a channel, approving it means to publish it without claiming it, then
  pushing the memory entries, and a commit message `plan: <slug> #<issue>`.
- When the plan has no channel yet, approving it means to publish it as claimed.

### A plan started from its own channel

A session opened from a chat channel is told which one in its instructions (`Channel id`, and
`Channel name` when the realm kept it). That is the whole input the plan tooling needs, and it is
also why such a plan is **not** published the usual way: the channel already exists, so nothing is
created, nothing is invited, and no persona is asked for — a channel made for a plan is created
bound to the `plan` workflow, so its agent answers as the workflow's persona from the first message
(`@@D-1159`).

When the work is a plan, this is the command:

```bash
blong-dev plan init --no-claim
```

- **The channel is already there, and the runtime says which one.** Everything the agent runs in a
  chat session carries `BLONG_CHANNEL_ID`, `BLONG_CHANNEL_NAME`, `BLONG_CHANNEL_PLATFORM` and
  `BLONG_CHANNEL_WORKFLOW` — exported into every command a step engine runs, or served on a socket
  in the workspace when the session's shell lives on the runtime host (`@@D-1160`) — and `plan init`
  records the channel from them when `--channel` is not given. The flag exists to override, not to
  be remembered.
- **The plan names itself.** The channel is `plan-<slug>` (`plan-seed-audit`), so the folder under
  `plans/` is that name without the prefix (`seed-audit`) and no argument is needed — the name was
  chosen when the channel was opened, so it is the one a reader already sees. Name the plan only
  when you are publishing one the channel does not name — an older plan being republished, or a
  second plan in the same channel.
- **The plan's front matter gains `conversationId` and `channelUrl`**, which is where
  `chat.prompt.ask` sends every question the plan raises, and where the execution session's answers
  arrive.
- **`--invite` is not passed.** The people who answer are already in the channel, and Slack has no
  route to add them to one this tool did not create (`@@D-805`).

**Its first line says whether a channel named the plan**, so an agent does not have to know in
advance whether it is in one — run the command with no argument and read what it answered:

- `# plan: seed-audit — named by the channel plan-seed-audit` — the channel named the plan, and
  `# channel plan-seed-audit (C…) recorded for slack/blong-bot` follows once its address is on the
  plan (`@@D-1161`).
- `# plan: demo — the only plan under plans/, no channel named it` — there is no channel in this
  run; the plan was found because it is the only one under `plans/`.
- `name a plan — this run is in no chat channel to take the name from, and plans/ holds …` — the
  same conclusion with more than one plan to choose between, so name the one you mean.

A ticket session gets the third answer, which is the sentence that stops an agent publishing a plan
under a name nobody chose.

A channel that carries the `plan` workflow and no `conversationId` yet is a plan waiting to be
written, not a chat to answer: state the plan at `plans/<slug>/plan.md`, then run the command above
so the board, the issue and the questions all point at the conversation the person is already
reading.

### Publishing in a new channel

Always try to run `blong-dev plan init` first, so that it can check if the channel already exists.
Look at the output to see what it reported, then proceed with the command below, only if needed.
Only use the `--invite` flag if the prompt mentioned the user, the config is expected to hold the
default user to invite.

```bash
blong-dev plan init <slug> --repo feasibleone/blong --invite <slackUserId>
```

**Pass `--invite` with the owner's Slack member id** (`U…`, never the email). The channel is
private, so an invite nobody received means a channel nobody can open — and the invitation cannot be
added later: Slack answers `name_taken` for the name, and the chat realm has no route that invites
into an existing channel. `plan init` warns when the list is empty for exactly that reason, and
reads `plan.invite` from `.blong_callrc` when the flag is absent — the id is a fact about the person
rather than about the plan, so it is recorded there once and every plan afterwards inherits it. If
the id is not to hand, Slack's member list in the workspace admin shows it, or the owner invites
themselves from the channel's _Add people_ dialog once somebody has opened it.

### What publishing a plan does

It creates a memory todo per task and a `D-` entry per decision, trims the plan to titles plus
linked `@@T-…` / `@@D-…` references, mirrors the plan into a GitHub issue, opens the plan's private
Slack channel (if it does not exists) and records the issue, the conversation id and the channel
link in the front matter. It also **claims the plan for this host** — the section below says what
that buys (`--no-claim` publishes it unowned). From then on the plan is the board and the memory is
the detail. An issue that already exists is adopted with `--issue <url>` instead of being created.

If the plan was reviewed as a draft, publishing **releases** it
(`# draft 44 released — the next plan takes it over`): the review is over, and the issue goes back
to the pool for the next plan rather than staying claimed by one nobody is reading (`@@D-1163`).

A publish made while the semantic index was unreachable leaves its entries out of the bank: the
warning is on stderr, the files are written, and
`blong-dev memory index --semantic --plan <slug> --missing` sends exactly the entries the plan named
and only the ones the bank lacks. Do not repair it with `--files`, which re-embeds and
re-consolidates every entry in those files. `blong-dev plan init --help` lists the rest — the issue
label, the channel (name, target, account), `--draft`, and the skips (`--no-issue`, `--no-slack`,
`--no-tasks`, `--no-decisions`).

### Where the plan is published

A plan is tracked in GitHub by default. `--tracker blong-ticket` publishes it as a **ticket** in a
realm that answers the ticket API instead, which is what makes the plan claimable by a worker. The
tracker flag is usually not needed, unless testing a specific tracker or the prompt mentioned one.
The configuration holds the default tracker.

```bash
blong-dev plan init ticket-ui --tracker blong-ticket --repo feasibleone/blong
```

- The answer is written into the front matter as `ticketId` and `ticketUrl`, beside `issue` and
  `issueUrl`; a `blong-ticket` plan is edited by `plan sync` and printed by `plan status` from those
  keys.
- **The ticket is created in the backlog, and the run says so.** Publishing a plan is a request for
  a person to read it, so it must not be work a host can take: the worker pool draws from `todo`,
  and a plan that landed there would be claimed by the host that had just written it, on its next
  free pass (`@@D-1162`). Moving the ticket to To Do — on the portal board, or on its issue, which
  the next pull carries in — is the decision to execute it; `plan claim <ticket>` from a prompt is
  the other way in, and it takes the ticket straight to In Progress.
- The key may also be declared in the front matter (`tracker: blong-ticket`) before approval, or
  once for every plan in `.blong_callrc`:

    ```yaml
    plan:
        tracker: blong-ticket
    ```

- The route the publish goes through is `plan.tracker` in `.blong_callrc`, so a tenant points it at
  its own gateway; the ticket realm and the ticket's shape are described in the
  [ticket pattern](../../../docs/blong/docs/patterns/ticket.md).
- An unknown tracker is refused, rather than falling back to `gh`.

## Claiming a plan

A plan published as a ticket is worked by an agent once somebody asks for it — never on its own,
because `init` leaves it in the backlog (`@@D-1162`). Before executing a plan, it must be claimed by
the host that will work it:

```bash
blong-dev plan claim <ticket>   # a ticket id, or …/ticket/ticket/open/<id>, or GitHub issue URL
```

It rebuilds `plans/<slug>/plan.md` from the ticket's description, claims the file for this host, and
writes the ticket: state `inProgress` and the `plan-host:<host>` tag in one edit, then the account's
GitHub login as an external assignee through `ticket.ticket.assign` — keeping the tags and assignees
it found. The login is recorded as `claimedBy` in the plan so the release knows whose assignment to
clear. From there the plan is worked the way any other plan is — one task at a time, every decision
and friction recorded with `--plan`. Once the plan is claimed, it allows the safe progress over its
tasks (and their memory entries), updating the plan content locally and syncing it to the ticket so
the progress is visible elsewhere.

The ticket API is **not** the tool while the work runs: `init`, `claim` and `release` are the only
verbs that write the ticket's state, so an edit by hand is a second author of the same fact.
(Claiming a ticket somebody else's `plan-host:` tag holds is refused unless `--force`.)

A plan ticket's **tasks are its definition of done**: `blong-dev plan release` refuses while any is
open, and otherwise moves the ticket to `review`. A session that has to hand the work back early
releases it as `inProgress` with `--force` — the one case where review is not the answer.

A plan's folder is gitignored, so it exists on the machine that created or claimed it and nowhere
else. Two hosts working one plan therefore edit two memory trees that only agree by accident: a
`memory close` on one is invisible to the other, and both go on ticking a board the other cannot
see. The claim is what stops that.

- **`blong-dev plan claim <plan path|slug>`** takes it: the host and the day go into the front
  matter, the plan becomes the active one (`memory add` then demands `--plan` for a decision or a
  friction), and the issue is republished with a header that names the host, a marker line
  (`<!-- plan-claim host="…" -->`) a machine reads back, and two labels — `plan-claimed` and
  `plan-host:<name>` — so the issue list says who holds the plan without opening it. `--host` names
  another machine, `--force` takes over a claim somebody else holds (and takes the previous host's
  label off).
- **`blong-dev plan claim <ticket|issue>`** takes a plan this host has no folder for: it reads the
  issue, strips the preamble the tool published above the plan, writes `plans/<slug>/plan.md` with
  its front matter restored from the comment the issue carries — the approval and close dates, the
  Slack channel, a `closed` status, because a rebuild cannot invent them and the issue is the source
  of record (`@@T-761`) — and claims it. The slug is guessed from the title (`--slug` when the guess
  is wrong) and the claim is this run's. An issue published before that comment existed rebuilds
  from defaults, and the run says so. The support files beside the plan (`plan.prompt.md`,
  `model.md`) do not travel with the issue, and a body GitHub truncated comes back partial — both
  are said rather than assumed.
- **A plan the issue says nobody holds** can be claimed from either side: locally, or from the issue
  after a release removed the file.
- **A plan another host holds is refused by every verb that writes** — `tasks --apply`, `sync`,
  `adopt`, `init`, `claim` and `release` — with the host and since when named in the error. The
  check reads the marker out of the issue first, because the issue is the only place two checkouts
  can see each other; a stale local copy must never take a plan somebody else is working.
  `plan check` and `plan status` report the claim without refusing.
- **`blong-dev plan release <plan>`** lets it go: the claim is cleared, the issue header says no
  host holds it, and the active pointer is cleared if it named this plan. Release it when the plan
  is finished or when it is suspended for somebody else. `<plan>` is the folder, or the published
  issue number the local plan carries in its front matter — the handle a host that claimed from the
  issue still has at hand. For a plan published as a ticket, the release also **moves the ticket**
  into `review` — or back to `inProgress` with `--force` — because the ticket's state is what the
  board and the next host read (`@@D-1113`), removes the `plan-host:` tag, and clears the account
  login recorded in `claimedBy` through `ticket.assignee.sync` while leaving tags and assignees
  people added alone.
- **`blong-dev plan release <plan> --remove`** also deletes `plans/<slug>/plan.md` — the folder and
  its support files (`plan.prompt.md`, `model.md`, …) stay — and its header says the issue is the
  source of record. A plan with no issue cannot be removed without `--force`, because nothing would
  be left of it.

The provenance sentence an entry opens with names the plan's **issue** from the moment it is
published — `plan init` rewrites what `tasks` wrote a moment earlier, `plan sync` catches plans
published before that rule, and only an entry written for a plan with no issue yet names the folder.
The issue is the record a reader can open from anywhere, and it says itself whether a local copy
exists, so the entry does not wait for a release to stop pointing at a file.

The workflow is therefore: `init` (or `claim`, for a plan published earlier) on one host, work it
with `--plan <slug>` on every decision and friction, `sync` as you go, then `release` — with
`--remove` once the issue carries everything a reader needs.

## Executing a plan

Process each task from the plan in order. Before the first task the plan must be claimed by this
host. Working a plan another host holds is refused rather than warned about, because the two would
tick two memory trees that never meet.

1. **Read the detail** from the entry, not from the plan: `blong-dev memory show @@T-xxx`. After
   approval the plan keeps titles; the reasoning is in the entry. A decision the entry cites is
   already recorded — read it (`memory show @@D-xxx`) and follow it rather than taking it again.
2. **Do the work** the entry describes, including its `verify:` command.
3. **Close it**: `blong-dev memory close @@T-xxx --note "<what landed>"`. The close ticks the plan's
   box and keeps the entry's detail.
4. **Record what the work taught** as a decision or a friction, with `--plan <slug>`, which lists it
   on the board:

    ```bash
    blong-dev memory add decision --title "<choice>" --area <area> --body-file <file> --plan <slug>
    blong-dev memory add friction --title "<what cost effort>" --area <area> --plan <slug>
    ```

    The entry is written as usual and a linked line joins the plan's `## Decisions and frictions`
    section; `memory close` rewrites the status there, and `plan sync` re-reads the whole section. A
    todo is never listed this way — it belongs in the work breakdown, so `memory add todo --plan` is
    refused.

    **The flag is not optional while a plan is active.** `plan init` and `plan sync` record the plan
    being executed in `plans/active.json`, and `memory add` for a decision or a friction then fails
    on a call that says neither `--plan <slug>` nor `--no-plan`, naming the plan and both flags
    (@@D-916). `--no-plan` is for an entry that genuinely belongs to no plan — the tooling, or a
    finding made outside the work — and is the sentence that says so rather than a silent omission.

5. **Sync** after a batch and before handing over: `blong-dev plan sync <slug>`, and
   `blong-dev plan status <slug>` for the one-screen progress the owner reads.

A follow-up on a released plan re-runs `blong-dev plan claim <slug>` before changing anything, so
the local front matter, the active pointer, the ticket's `plan-host:<worker>` tag and its assignee
agree with the ticket again. The agent realm re-leases a ticket-backed session's ticket on every
channel message, page prompt and queued turn, but the claim is what restores the local plan's
record.

A question asked while executing uses the question tool (`askHuman` in a native session, the
editor's question tool in an editor session, `blong-dev call chat.prompt.ask` only when no tool is
available) and surfaces in the plan's channel, whose id is the front matter's `conversationId` — the
[blong-ask skill](../blong-ask/SKILL.md) carries the call, the surfaces and the timeout. Never leave
a question in prose for the next reply.

### Continuity

When executing a plan, at the end of the turn, ask the user how to continue through the question
tool (`askHuman` in a native session, the editor's question tool in an editor session) and provide a
list of options (check boxes or buttons), or just continue / stop for review buttons. The continue
option means continue as per the plan. If the answer says the user is away, repeat the question in
chat with blong-ask. Never leave the continuation question in prose.

The conversation element is part of the continuity: a message in the channel continues the session
the channel is having, whatever the last turn's status was — a run that ended `failed` keeps its
transcript, and the next message carries on from it rather than opening a session that knows nothing
(`@@D-1175`). Only `/new`, or a persona switch, ends it. A session opened before the channel had a
name takes the channel name on its next turn, so the session list shows the channel rather than its
id.

### What executing a plan has taught

- **A memory file is written only through the CLI, and merged only by the driver.** Run
  `blong-dev git merge-driver install` once in the checkout so `git merge`/`rebase` combines entries
  by id; GitHub does not run custom drivers, so resolve a reported memory conflict locally with the
  installed driver or `blong-dev memory merge <base> <ours> <theirs> --output <path>`, never by
  hand-editing a conflict marker. Each entry carries a `sha256:…` digest: an intentional edit made
  through `memory edit` is signed, and a reviewed manual edit is re-signed with
  `blong-dev memory sign <id>` before `memory check --refs` passes. Totals and the index are derived
  (`memory summary`, `memory list`) and are never stored in a memory file.

- **A `verify:` command runs from the package that owns the tool, and names the gate that can
  fail.** `npx tap` from the repository root tries to install tap and blocks on a prompt; the same
  command from the package that declares it runs. A task that adds a file to a publishing package
  owes two things a package-local test run never checks: the file in the package's `.npmignore`
  allow-list, and `tools/blong-dev/src/publish/publishGuard.test.ts`, which packs the tarball a
  consumer would get — the blob plan's `blob.ts` was declared in `exports` and shipped to nobody
  while every test it listed passed (@@F-746).
- **A baseline is a picture of a state, not of the screen.** A screenshot that captures whatever a
  previous run left — a register with rows in it, a dialog carrying its history — passes today and
  fails tomorrow. Make the state deterministic in the spec (purge first, capture the empty register)
  or leave the capture out.
- **A lint finding is not a decision.** Markdown repair is `blong-dev lint --fix --files <paths>`,
  which is the editor's formatter; a paragraph re-wrapped or a table re-aligned by hand is work the
  tool would have done, and a script that does it is worse. Confirm the fix landed (`git diff`) —
  prettier silently skips an ignored path.
- **The plan is not the place to correct the detail.** A task that turned out wrong is corrected in
  its entry (`memory edit`), and `plan sync` carries the title back. Editing the plan risks the two
  saying different things, which is what `plan check` then reports.
- **A created task is one line, and its title is the link text** — `- [ ] [@@T-531 <title>](…)`
  under a `<!-- prettier-ignore -->` the tooling writes (@@D-917 @@D-919). The two-line form this
  replaced — the link, then the title indented under it — wrapped at the formatter's whim, and the
  next render then could not tell a wrap from a leftover: that is how titles came to be written two
  and three times in one plan (@@F-768). `plan sync` compares a block line by line, so a wrapped
  leftover is repaired rather than preserved.

### Closing it out

After all tasks are closed, `blong-dev plan sync <slug>` and the verification commands pass, post
the summary as a message — it is a record, not a question — and then ask how the finished work
should be delivered through the question tool (`askHuman` in a native session, the editor's question
tool in an editor session; `blong-dev call chat.out.messageSend` and `chat.prompt.ask` only when no
tool is available). Send the summary with `chat.out.messageSend` in the plan's channel, or reply in
the session's own channel when the session is not in a plan channel:

```bash
blong-dev call chat.out.messageSend '{
  conversationId: C0ABCDEF,
  text: "*Done — plan agent* 6/6 tasks, 0 problems, issue #247 is green.\n• The rule landed in `configValidation.ts`\n• Two frictions, both resolved\n• The deployed realm runs the same artifact"
}'
```

Ask one card with an escape hatch:

- text: "How should the finished work be delivered?"
- options: `{value: commit, label: "Commit to main"}`,
  `{value: pr, label: "Create a pull request"}`,
  `{value: review, label: "Leave the repo for review"}`
- placeholder: "Something else"

The answer's `value` is what code switches on, so the plan names it once and never rewords it; the
shapes and the rest of the rules are in the [blong-ask skill](../blong-ask/SKILL.md).

- **`commit`** — stage the work, commit with a subject prefixed `feat:` or `fix:` chosen from the
  change, push `main`, then `blong-dev plan release <slug>`.
- **`pr`** — create a branch, commit with the same `feat:` or `fix:` prefix, push the branch, run
  `gh pr create`, switch the checkout back to `main` (`git switch main`), then
  `blong-dev plan release <slug>`.
- **`review` or typed text** — stop and act on the review. Never switch branches or commit before
  the answer has arrived; a typed channel message supersedes the card and continues as the review.

`plan release` moves a ticket-backed plan to `review` once its tasks are closed; the commit or PR
happens only after the answer (`@@D-1141`, `@@D-1544`). Closing the plan also releases it, because a
finished plan is nobody's and another host may need the board: `blong-dev plan release <slug>`
clears the claim and the header stops naming a host. Once the issue carries everything a reader
needs, `blong-dev plan release <slug> --remove` deletes the local `plan.md` (the folder and its
support files stay) and points every entry that said it was planned there at the issue.

### Adopting work that exists

A plan may cover work that is already tracked. Adopt rather than duplicate:

- A memory task, friction or decision — `blong-dev plan adopt <slug> @@T-123 @@F-145`. A todo
  becomes a task line the plan's progress follows; a friction or decision is listed as adopted
  context.
- An issue that already exists — `blong-dev plan init <slug> --issue <url>`, or
  `blong-dev plan adopt <slug> --issue <url>` once the plan is approved.
- A plan that inherits another plan's unfinished group — adopt its ids and say in `Tracking` which
  plan they came from.

### Adding new work that was not in the plan

A published plan can be extended while it is being executed, but the new work must be added to the
plan by creating a memory entry and adopting it. Examples:

- Task added through a user prompting for additional work.
- The user provided a review that implied the additional work.
- The agent discovering a missing task or a new issue that blocks the progress.

Never create a second entry for work an existing entry already describes; a duplicate is what makes
`memory audit` useless.

### Before calling a plan done

- `blong-dev plan check <slug>` — every task created, every entry present, titles aligned, every
  task line linked to its entry.
- `blong-dev plan status <slug>` — the progress line the owner reads, with the issue and channel
  links.
- `blong-dev plan sync <slug>` — the plan and its issue say what the memory says. `--topic`
  re-applies the channel topic, which is the issue link a reader clicks; with `--dry-run` it prints
  the topic it would set instead of calling Slack. It is `--topic` and not `--channel` because
  `--channel` takes the channel id on `init` and `draft` (`@@F-941`); `--help` lists the flags.
- `blong-dev memory check --refs` and `blong-dev memory refs --dangling` — a reference that does not
  resolve blocks the change like a failing test.
- `blong-dev memory comply` — the plan's citations of an entry this change edited still hold.
