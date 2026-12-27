# Agent session

How to watch an agent session: what the feed carries, how a reader attaches to it, and what the page
draws from it. The [concept](../concepts/agent-session.md) says what the page is for; this page is
the contract between the realm that publishes and the page that reads.

## Run a session against a real runtime

A runtime host is one account per host, and the realm's own script claims the first free ticket,
writes the task as the session's prompt and runs it in the foreground:

```bash
cd realm/blong-agent
./scripts/runTask.sh nuc --task scripts/tasks/ui-tour.md
```

```text
runTask: account nuc, worker ms-02
runTask: claimed T-1002 "Add a regression test for ticket claims", session 972061da-… in native mode
runTask: watch it in the portal — Agent → Sessions → the newest row
runTask: status done
```

The backend must be up first. The intents decide where telemetry goes:

```bash
node --run blong-watch -- microservice integration dev \
    --config /path/to/.blong_devrc --gateway.port=8080 --resolution.portGateway=8080
```

`playwright` in that list switches the feed to the in-memory ring for a browser test; leave it out
and the feed goes to Kafka, which is what a run somebody watches should use.

| Setting                                 | Default           | What it decides                                                       |
| --------------------------------------- | ----------------- | --------------------------------------------------------------------- |
| `agent.agentDispatch.telemetry.source`  | `kafka`           | `kafka` publishes to the broker; `memory` keeps a ring in the process |
| `agent.agentDispatch.questionMethod`    | `chat.prompt.ask` | where `askHuman` asks; a test points it at an echo                    |
| `agent.agentDispatch.questionTimeoutMs` | 30 minutes        | how long a parked question waits                                      |

An account's own `timeoutMs` is the model's budget and belongs in the rc file beside its address.
The copilot SDK waits 60 seconds for `session.idle` unless it is told otherwise, which a task that
sleeps between steps outruns.

## The feed

One Kafka topic, `blong.agent.telemetry`, namespaced by the realm that owns it. A record is one
event, keyed by the session id so a session's events share a partition and keep their order. The
**first** batch of a session waits for its delivery report, because the report is where a partition
becomes a fact; later batches are produced without waiting and the key keeps them together.

A deployment with no broker sets `source: memory`, which is the same contract read from a ring in
the process — the page cannot tell the two apart.

### Reading it

`agent.session.watch` is a stream route, so its handler answers an async iterable and every frame is
sealed like any other reply.

| Parameter   | Meaning                                                 |
| ----------- | ------------------------------------------------------- |
| `sessionId` | the session to read                                     |
| `tail`      | how many partition messages to replay before going live |
| `after`     | resume from a cursor, as `<partition>:<offset>`         |
| `details`   | send `{partition, offset, size}` and no events          |

A frame carries `events` and `last`, the cursor for the next `after`. A frame is capped at 1 MiB and
the writer and reader both enforce the cap; a keepalive frame travels in the binary envelope so a
quiet session is not mistaken for a dead connection.

### Events

| `kind`             | Payload                                                                          | The page draws                                  |
| ------------------ | -------------------------------------------------------------------------------- | ----------------------------------------------- |
| `reasoning`        | `{text}`                                                                         | thinking, collapsed unless it is the newest     |
| `message` / `text` | `{text}`                                                                         | the assistant's words, as markdown              |
| `tool`             | `{toolCallId, toolName, arguments}`                                              | a call, inside the run it belongs to            |
| `tool-result`      | `{toolCallId, toolName, durationMs, success, shellExecution, result, fileEdits}` | the call's answer                               |
| `status`           | `{state, text?, usage?}`                                                         | a state; `finished` carrying text is the answer |
| `step`             | `{text, finishReason}`                                                           | the realm's own record of a turn                |
| `answer`           | `{promptId, text}`                                                               | the answer a person gave a parked question      |

A text kind appends to the open section of its kind, a tool call opens a card that its result
closes, and anything the page does not model is still shown as a note rather than dropped. `running`
and `done` are the status bar's business and are not rows; a state a person must act on (`awaiting`,
`failed`, `suspended`, `aborted`, `blocked`) keeps its row even when it says nothing else.

The engine reports its last assistant message as a `message` and not a second time on the `finished`
state — one answer is one message. A kind that reports no message keeps its text on the state.

## While the page stays open

The page keeps its session current for as long as it is open rather than reading the row once.

- **The row is polled, not pushed.** One `agent.session.get` runs immediately on opening a session
  and then every ten seconds while the page is visible; the interval stops while the tab is hidden,
  and `visibilitychange` and window focus read immediately again (`@@D-1550` `@@D-1551`). Each
  answer replaces the whole row, so linked ticket and plan buttons, host, model, metrics and
  activity time follow changes made elsewhere (`agent.session.link`, a title or worker edit) without
  a reload.
- **The row and the feed are folded into one status.** A fresh row is the authority on whether a
  session is active or settled and supplies the bar's fields; the feed's `status` events are the
  authority on transitions inside a run. The derivation in `sessionStatus.ts` settles the orderings
  the two produce — a feed `finished` before the poll sees the settled row shows `done`, a settled
  row outranks a feed still saying `running` (a run that died before reporting its end), and a stale
  active row becomes `stalled` (`@@D-1552`, `@@D-1056`). The composer holds no second status and
  makes no optimistic `running` write: `agent.session.prompt` is followed by a row read, `retry`
  applies the status its answer carries, and `stop` keeps the status it answers.
- **A settled session's watch is restarted, not abandoned.** A watch stops while the session is
  settled, as before (`@@D-1056`), but a row moving from settled to active starts a new epoch and
  reopens `agent.session.watch` with `{sessionId, tail: 500, after: cursor}` (`@@D-1553`). The merge
  de-duplicates by the frame token, so the resumed tail adds only unseen events — a prompt from
  another tab, a retry, a resume or a revive renders below the previous run with no duplicate
  sections.
- **Stick follows the reader's gestures, not a scroll delta.** A collapse, expansion or browser
  anchoring moves `scrollTop` without the reader asking, so only user-driven scroll samples change
  sticking: an upward move past 2px turns it off, landing within 48px of the end turns it on, and
  content that fits is always stuck (`@@D-1554`). The reducer is `transcriptScroll.ts`; the page
  exposes `data-stick="yes|no"` on `.agent-session-view` for assertions and inspection.
- **Content size is observed and re-pins.** Every direct row of `.agent-transcript` is watched with
  a `ResizeObserver` (re-synced from a child-list `MutationObserver`), so growth inside an existing
  section — streaming deltas, late markdown, syntax colour, diagrams, an expanded card — re-pins to
  the bottom in a `requestAnimationFrame` while sticking is on (`@@D-1555`). Layout and the page's
  own `scrollTop` writes never change sticking.
- **Detail scrollers contain their own scroll.** `.agent-code`, `.agent-diff`, `.agent-table` and
  `.agent-diagram` carry `overscroll-behavior: contain`, and the transcript's wheel, touch, key and
  pointer listeners ignore gestures targeting inside them (`@@D-1556`). Reading a long output to its
  end and past it neither moves the transcript nor turns sticking off.

## What a call carries

A tool section keeps `detail`, read from the payloads rather than printed as JSON, because the two
engines name the same work differently:

| Field                 | Comes from                                                          | Shown as                                      |
| --------------------- | ------------------------------------------------------------------- | --------------------------------------------- |
| `command`             | a shell's `arguments.command`                                       | the highlighted command                       |
| `exitCode`, `success` | `shellExecution.exitCode`, `success`                                | a green `✓ 0` or a red exit pill              |
| `output`              | `result.content`, minus the runtime's `<shellId: …>` trailer        | the output block                              |
| `path`                | `arguments.path`, or a result's `fileEdits[0].path`                 | the row's summary, shortened to the workspace |
| `content`             | a write's `file_text`, or a read's `result.content`                 | the file, opened                              |
| `diff`                | `result.detailedContent` when it is a unified diff                  | a coloured diff, and `+n −m` on the row       |
| `oldText`, `newText`  | an edit's `old_str` / `new_str`                                     | the two sides, when no diff came back         |
| `question`, `options` | `askHuman`'s arguments                                              | a card with its choices                       |
| `answer`              | a result's `answerText`, or that answer wrapped in `result.content` | what the person said                          |

A read answers with the file as `content` and a diff-shaped snapshot in `detailedContent`, so a read
is sized by its text and not by that snapshot. A custom tool's object comes back as a stringified
JSON document, which is why the answer is parsed out of the content.

## What a row does not show

A transcript is mostly quick, successful calls, so the page spends its marks only where a reader
needs them.

| Case                              | Drawn as                                                                         |
| --------------------------------- | -------------------------------------------------------------------------------- |
| A command that exited 0           | a bare `✓`, with no pill and no number                                           |
| A command that failed             | a pill with `✗ 1`, because it is the row a reader has to find                    |
| A call under a second             | no time at all                                                                   |
| A call over a second              | seconds (`15.0s`), minutes past the minute (`2m 0s`)                             |
| A call or run over thirty seconds | the same time, marked in the warning colour                                      |
| A folded section                  | no caret until the pointer is over it; the caret stays while the section is open |
| Thinking                          | an icon over italic muted prose, with no title and no surface of its own         |
| A shell with no output            | the command alone, never the runtime's JSON envelope                             |

A lone call is the same card a run holds — the same badges, the same body — with one row inside it.

## Rows and the header

Sections reduce to rows: a run of two or more consecutive tool calls is one row whose header says
`Used 3 tools · bash ×2, edit`, and a lone call stays its own card. A message or a piece of
reasoning between two calls ends the run, so the grouping shows the shape of the turn rather than a
single wall.

The header starts from the projection the row carries and recomputes the cells from the events in
hand, saying which source answered. `turns` counts the opening state of a call, `tools` and
`tool time` come from the result events, and `tokens` and `context` come from the usage the engine
reports on a finished state. A cell the engine never answered shows `—`, which is a different fact
from a run that cost nothing.

## Migrating the view

The design reasoning behind the feed, the boundaries and the trade-offs is in
[agents developing agents](../rationale/agents-developing-agents.md), and the first real run is the
blog post [agents developing agents](/blog/agents-developing-agents).

`sessionMessages.ts` maps rows onto the `user | assistant | reasoning | activity` shape a chat
component such as CopilotKit's `CopilotChatMessageView` takes, with a run of calls as one assistant
message carrying them. It exists so a migration is a dependency swap: pinning the seam before
adopting the component is what tells you whether the shape holds.
