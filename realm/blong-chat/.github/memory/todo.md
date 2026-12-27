# Todo — realm/blong-chat

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`realm/blong-chat`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-628 — Served integration run of blong-chat dies on a model dispatch

> _2026-11-10 · realm/blong-chat · open · sha256:1d46322198da_

`blong ./index.ts integration` in `realm/blong-chat` crashes about 400ms after its ports are ready:
`chat.account.model` and `chat.workspace.model` are dispatched to `srv.db`, whose knex adapter has
no `model` operation, and the unhandled rejection kills the process. The models live in
`meta/model/`, and the dispatch matches `srv.subject`'s `imports: [/\.model$/]` with
`destination: 'db'`. Nobody knows yet who originates the call; the tap suite does not exercise it
and the release deployment works. Fixing it is what makes a local served run usable for a manual
call test.

### T-636 — Persist a parked question and let the client long-poll it

> _2026-11-11 · realm/blong-chat · open · sha256:2e521b94ce73_

Make a long wait survive a restart by lightweight persistence and a client that long-polls, with a
resume token as the contract between attempts. The shape agreed: chat.prompt.ask stores the parked
prompt (id, platform, account, conversationId, the prompt itself and an expiry) instead of keeping
it only in the process, and answers the caller with either the answer or a token naming the question
when the wait has not ended — so a caller whose connection died can ask again with that token rather
than re-posting the question. chat.in.answer.receive settles from the row when no process holds the
promise, which is the consumer path it already forwards to (D-702), and a second attempt must not
post a second message. Until this is built, a restart loses the question and the caller re-asks
(D-822).

### T-729 — An answer that names nothing must not settle an ask

> _2026-11-18 · realm/blong-chat · open · sha256:9a6077bfedfe_

An answer that names no value, no values and no text settles the ask and the caller receives an
object with only a prompt id and a sender — which is indistinguishable from a decision the caller
cannot read. It happened live on a `choice` card whose submit carried nothing: the ask resolved, the
CLI printed `{promptId, sender}`, and the only safe reading was that the selection had been lost.

The pick fallback in `chat.in.answer.receive` covers one half of this: a submit that arrives without
a selection is answered with what the controls were holding, when the toggles reached
`chat.in.promptPick` first. When nothing was picked at all there is nothing to fall back to, and the
question should stay waiting rather than settle empty — the ask has a timeout, and an empty
settlement takes the question away from the person who was about to answer it.

What to change: refuse to settle an ask with an answer that names nothing and holds no pick. Answer
the platform (it has already been answered for), leave the entry parked, and let the timeout close
it, so a mis-click costs a person a second attempt instead of costing the caller a decision. The
same reading must be applied to the gateway's flat answer route, which reaches the same handler.

Worth checking at the same time: what a `confirm` and a `multiChoice` card submit when nothing is
selected, and whether Slack sends the selection with the submit when the control is a single radio.

### T-959 — Prove chat.prompt.close through the gateway

> _2026-12-09 · realm/blong-chat · open · sha256:31b18fed1ca4_

chat.prompt.close has an orchestrator and a gateway route and is granted to chatManage, but no test
drives it through the wire. The pieces worth one are: a question that is still waiting closes and
its parked ask rejects with chat.promptClosed; a question already answered answers closed false
instead of failing; and the card is edited with the message id the send named, which is why the
parked entry remembers it. The realm's own suite runs against the platform sim, so the case is a
small server group that asks, closes and reads what the port recorded.

### T-1115 — Reinstall the Slack app with the four read scopes and store the new bot token

> _2026-12-13 · realm/blong-chat · open · sha256:dc46fe672e22_

The code now asks for `channels:read`, `groups:read`, `im:read` and `mpim:read` in the Slack
manifest, but the deployed `blong-bot` was installed before that and its token lacks them. Add the
scopes to the app (or re-run the account provisioning that writes the manifest), **reinstall** the
app because an old install keeps its token's scopes, and store the new bot token in
`chat_account.botToken`.

Verify with `conversations.info` for a conversation whose `chat_channel.conversationTitle` is null —
seven persona channels at the time of writing, all with `bindingKind: persona`. The next message in
a conversation then patches the title and renames its session; `blong-dev log` shows nothing under
`chatChannelNameUnavailable` once the scope is right.

## Done

### T-494 — Register the blong-chat package in rush.json

> _2026-10-29 · realm/blong-chat · done · sha256:c54b3737639f_

Add the package beside the other realms in rush.json and run rush update. It depends on
@feasibleone/blong and @feasibleone/blong-gogo only, so the loader pulls in no framework realm that
would want a database.

Added to rush.json after the other realms and rush update completed.

### T-495 — Write the standalone chat entry point and test loader

> _2026-10-29 · realm/blong-chat · done · sha256:02c25a9b9182_

index.ts follows test/blong-sim-api: server() with the chat realm as its only child, rpcServer and
gateway on port 0 under integration, and no srv or login child. index.test.ts loads it with the
integration intent so blong-dev test has an entry point.

index.ts names the chat child and the gateway on 8080, integration switches rpcServer and gateway to
port 0; index.test.ts loads the server platform only and asserts the dispatch port is registered.

### T-496 — Define the chat error layer

> _2026-10-29 · realm/blong-chat · done · sha256:5c7f793bbcf4_

error/error.ts declares chatAccountNotFound, chatPlatformUnsupported, chatSignatureInvalid,
chatPayloadInvalid, chatPromptTimeout, chatPromptNothingPending, chatPromptClosed and chatSendFailed
with their HTTP status codes. A receiver answering 401 to a bad signature and an ask that expires
both depend on them @@D-678.

Eight errors with HTTP codes in error/error.ts, including the capability and timeout cases the
prompt work needs.

### T-497 — Add the chat dispatch orchestrator

> _2026-10-29 · realm/blong-chat · done · sha256:1c9e70a68d35_

orchestrator/chatDispatch.ts declares extends orchestrator.dispatch with namespace chat and imports
matching the .in, .out and .prompt groups, so the platform stays a parameter of the methods rather
than of the ports @@D-679.

chatDispatch.ts declares namespace chat with the in/out/prompt imports; the boot log shows
chat.chatDispatch starting and serving.

### T-498 — Verify the bare chat realm loads and runs

> _2026-10-29 · realm/blong-chat · done · sha256:394a4b2ee45d_

Run blong-dev lint on the realm, start blong ./realm/blong-chat/index.ts, and compare kukum tree
find --target=realm/blong-chat with the intended tree. This is the gate before any protocol work
starts.

node --run ci-lint reports tsc, cspell and eslint clean for the package; blong index.ts integration
boots and shuts down on SIGTERM; blong-dev test passes the smoke assertion.

### T-508 — Instance the platform ports in blong-chat

> _2026-10-29 · realm/blong-chat · done · sha256:a74d266dbb42_

adapter/slack.ts and adapter/viber.ts are thin instances: extends, defaults for path, ports 8095 and
8096, mode, response, an empty accounts map, destination chat.in.message.receive, and the k8s block
carrying k8sPorts and k8sIngresses. Credentials stay in the rc file @@D-679.

Both instances extend the ports with credentials-only defaults and declare k8sPorts plus
k8sIngresses; the boot log shows chat.slack and chat.viber starting and stopping cleanly. The shared
k8s contribution types now live in core/blong/types.ts because an adapter cannot import the deployer
to declare them.

### T-509 — Implement the chat orchestration and prompt store

> _2026-10-29 · realm/blong-chat · done · sha256:6c1959ef0a71_

Add chat.in.message.receive, chat.in.answer.receive, chat.out.message.send, chat.prompt.ask and
chat.prompt.find, with library functions for the account lookup, the pending prompt store and the
forward seams. The ask parks a promise, sends the controls and resolves on the answer or expires
with chatPromptTimeout @@D-678.

chat.in.receive routes to messageReceive, answerReceive or out.promptForm; prompt.ask parks a
promise with a timeout and a store behind three library functions; prompt.find lists what is
waiting. Verified live: chat.prompt.find answered {prompts: []} through the gateway and
chat.out.messageSend reached its handler and refused the missing Viber account with
viber.accountMissing.

### T-510 — Declare the chat gateway validations

> _2026-10-29 · realm/blong-chat · done · sha256:4a81b9e02b45_

gateway/chat/ declares chat.message.send, chat.prompt.ask and chat.in.answer.receive with auth false
and explicit TypeBox params and results, so a local tool calls them with plain JSON-RPC and a
deployment protects the address instead @@D-682.

Four public validations with auth false: out.messageSend, prompt.ask, prompt.find and
in.answerReceive. Verified over HTTP against a dev run: prompt.find answered without a token, and
the methods whose names end in a word group (messageSend) were the ones whose route needed renaming
after the 401 proved the old dotted name was never registered.

### T-516 — Add Slack and Viber simulators in the sim layer

> _2026-10-29 · realm/blong-chat · done · sha256:bbf53f534eb5_

sim/slackSim.ts and sim/viberSim.ts are adapter.webhook ports with listen true on fixed test ports,
answering the platform paths and exposing what they received for assertions. They run the same
receiver the adapters do, which is the point @@D-681.

Completed with the chat realm's test layer: 21 steps green, simulators answering the platform APIs,
and the local-play files in the realm folder.

### T-517 — Point the realm at the simulators under integration

> _2026-10-29 · realm/blong-chat · done · sha256:8043452192fa_

The integration activation of both adapters sets url to the simulator address, and
config.integration.watch.test lists every chat test group so a group is not silently skipped by the
tap runner.

Completed with the chat realm's test layer: 21 steps green, simulators answering the platform APIs,
and the local-play files in the realm folder.

### T-518 — Write the chat tap groups

> _2026-10-29 · realm/blong-chat · done · sha256:a9d6387419aa_

Cover a signed event reaching chat.in.message.receive, a bad signature answered 401,
chat.message.send producing the descriptor the sim asserts, chat.prompt.ask resolved by a simulated
block_actions, the timeout path, Viber multi-choice refused, an unknown account refused and a
repeated delivery dropped.

Completed with the chat realm's test layer: 21 steps green, simulators answering the platform APIs,
and the local-play files in the realm folder.

### T-519 — Write the dev rc example and the manual http collection

> _2026-10-29 · realm/blong-chat · done · sha256:37d156dbd99c_

A committed .blong_devrc.example shows the chat block with accounts and no host or port, and a .http
collection calls the three public methods against a locally run realm, including the ngrok loop from
the README.

Completed with the chat realm's test layer: 21 steps green, simulators answering the platform APIs,
and the local-play files in the realm folder.

### T-520 — Write the blong-chat README with real setup steps

> _2026-10-29 · realm/blong-chat · done · sha256:4bc73e924c46_

Cover creating the Slack app with the bot scopes, the Interactivity and Event request URLs on the
chat path, the signing secret and bot token in the rc file, creating the Viber bot and its auth
token, running blong in the folder, ngrok and the restart that follows a new hostname, and the
ports, paths and separate deployment host.

Documented in the realm README, the webhook pattern page and the three skills; frictions and
decisions recorded and the reference gates are clean.

### T-522 — Close the tasks and check the memory

> _2026-10-29 · realm/blong-chat · done · sha256:2b33316013e8_

Close each task as it lands, record the frictions of the effort, and finish with blong-dev memory
check and refs --dangling so the realm's record is as green as its tests.

Documented in the realm README, the webhook pattern page and the three skills; frictions and
decisions recorded and the reference gates are clean.

### T-523 — Optional blog post on the bidirectional webhook port

> _2026-10-29 · realm/blong-chat · done · sha256:dc3c1c8a86b4_

Once the ports are proven against real Slack and Viber, write the blog article the repository keeps
for a framework capability of this size, and only then decide whether it belongs in the series.

The article is docs/blong/blog/2026-11-10-one-path-two-protocols/index.md, written from the Slack
deployment alone, with a chat tag declared in tags.yml

### T-525 — Cover the residual config-fallback branches in blong-chat

> _2026-10-29 · realm/blong-chat · done · sha256:7760c542fda2_

The chat realm's tap run reaches 100% of statements, functions and lines and 95.55% of branches.
What is left are the fallbacks a configured deployment never takes: the '??' defaults in pending.ts
pendingKey and pendingForConversation (an inbound with no account), the 'triggerId ?? ' in
chatOutPromptForm, the sendFailure guard in chatPromptAsk when the parked entry was already taken,
one branch of the text check in chatInReceive, and variant of asInbound in chatInAnswerReceive.
Cover them with a step that drives the missing shape, or delete a fallback that cannot be reached,
rather than lowering the threshold.

Two store groups added (testChatStore for the conversation memory and the account store), unit tests
for the account converters and the mask helpers, the workspace save and the storybook fixture
covered: statements 99.79 percent, functions 100, branches 90.09. Left: defensive branches in the
credential loaders and the port-level code paths a listener-only run cannot reach

### T-527 — Per-account chat addressing, tunnel manifest and question shapes

> _2026-10-30 · realm/blong-chat · done · sha256:e83f37dde64e_

Done in this round: per-account `url`/`ngrokUrl`/`configToken` on `IChatAccount`,
`chatAccountBase`/`chatPublicUrl` shared by both ports, every Slack and Viber descriptor carrying
its account's base, `chat.chatDispatch.forward` as a map with a `*` fallback (the old string shape
still read as `*`), the gateway accepting positional params, radio buttons plus a free-text box in
the Slack modal when a placeholder is given, `CHAT_TEST_PORT` moving every test address at once, and
the docs (README, chat.http, blong_devrc.example) showing the three question shapes and the tunnel
setup. The tunnel is discovered rather than configured: `ngrokPublicUrl` picks the tunnel whose
`config.addr` names the listener's port from the agent's `api/tunnels`, and
`ngrokUrl`/`ngrokAgentUrl` are overrides.

### T-528 — Replace the controls once the question is answered

> _2026-10-30 · realm/blong-chat · done · sha256:7f787e157b44_

The answer is now echoed as a follow-up message (`@@D-690`), so the record exists, but the question
message itself is still left as it was: the choice buttons or the "answer" form button stay in the
channel, and the controls still invite a click that can no longer do anything. The remaining work is
to replace them once `chat.prompt.answer` resolves — `chat.update` for the Slack message, or the
payload's `response_url` with `replace_original`, and an edit or a replacement message for Viber's
keyboard — which needs the receiver to map `response_url` and the message `ts` onto `IChatInbound`
and the outbound port to accept them. That widening is why it is still open: the echo needed none of
it.

The question message is now rewritten once it is answered — options kept and marked, controls gone
(`@@D-692`).

### T-529 — Scaffold the blong-chat realm and slim it to server only

> _2026-10-29 · realm/blong-chat · done · sha256:93d651dff935_

Run kukum realm add --subject=chat --target=realm/blong-chat, then remove the entity tables, models,
fixtures, Storybook and browser entries the template brings; keep server.ts, index.ts, tsconfig, the
eslint config and the memory folder holding the decisions. The realm has no database, so nothing it
writes is stored @@D-677.

Scaffolded with kukum realm add, then removed the meta, src, browser, test, Storybook, Playwright
and subject groups; the realm is now server.ts, index.ts, index.test.ts, error, orchestrator and the
package files.

### T-566 — Forward an unmatched chat answer to its consumer

> _2026-10-31 · realm/blong-chat · done · sha256:223d6da70127_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`orchestrator/in/chatInAnswerReceive.ts`: an answer nobody is waiting for honours
`chat.chatDispatch.forward` for its account (`*` fallback) instead of being dropped, still
acknowledging the platform, and still logging when no consumer is configured (`@@D-702`).

### T-567 — Test the chat answer seam

> _2026-10-31 · realm/blong-chat · done · sha256:49794646792d_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

An unmatched answer reaches the configured consumer; with no consumer it is acknowledged and logged
exactly as before.

### T-568 — Verify blong-chat after the seam

> _2026-10-31 · realm/blong-chat · done · sha256:82d766ff0eb7_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`blong-dev test` in `realm/blong-chat` (its 40+ steps stay green), `blong-dev lint --files`.

### T-624 — Let a CR name a contributed webhook host

> _2026-11-10 · realm/blong-chat · done · sha256:c75ddfbfa62d_

The portal host travels in the CR and in the k8s rc file, but a contributed adapter ingress has no
field there, so the chat webhook host is written in the suite's own config instead. A later
framework pass should add an ingress map to IBlongDeploymentSpec so a tenant owns every address, and
the chat suite then drops the host from index.ts. See the decision that records why the two hosts
are separate.

The CRD carries spec.ingresses (a map keyed by the contribution alias) and the CR the tree writes
carries the addresses it planned with; a local run reads the same field from .blong_k8src. Overrides
merge over the contribution (annotations by key), the example writes PLACEHOLDER, and the operator's
pass now keeps the webhook ingress it used to drop

### T-625 — The workspace and account lists answer their credentials

> _2026-11-10 · realm/blong-chat · done · sha256:255b3b340ca2_

The chat workspace list answers the configuration token pair, and the browse page draws whatever the
query returns, so a reader of the page - and anyone holding the chatView capability - sees a live
Slack configuration token in a table. The page has to edit them, so the fix is a projection rather
than a removal: the list should answer a masked placeholder for the two token fields and the get
should keep answering the real values, with add and edit treating the placeholder as leave as it is.
The account table has the same shape for botToken and signingSecret. Decide the placeholder once -
ideally one the framework offers, because every table of credentials has this question - and keep it
out of the update path, since a masked value written back would overwrite the secret it stood for.

chat.account.find and chat.workspace.find mask the credential columns with CREDENTIAL_MASK, get
keeps the values, and the edit handlers drop a mask sent back; timestamps nullable and stamped by
the add/edit handlers

### T-626 — The model pages carry two routes to the same tables

> _2026-11-10 · realm/blong-chat · done · sha256:4c91dbcfec2d_

The two model pages reach their tables through handlers of this realm rather than through the shared
subject orchestrator, because that route answered nothing in a deployed process: the realm's own
dispatch namespace claims chat and the generic chat.account.find resolved to no function, which the
gateway reported as an undefined result. What is in place now works and is what a deployment runs,
but it is one route too many: the realm keeps ten handlers under orchestrator/account that call
chatAccountService, a handler that writes the knex query out by hand, beside the shared subject
orchestrator that already knows how to do exactly this from the table schema. The next pass should
find why the generic route does not answer for this realm in a release process - the dispatch
namespace it declares, the imports pattern, and the layer activation of srv.subject in a suite whose
realm also owns chat, with F-491 as the starting map - and then delete the duplication in favour of
the subject port. Until then a schema change to the two tables has to be mirrored in
chatAccountService, which is the cost of the workaround and the reason to revisit it.

Solved by destination: db on chatDispatch: a method the port does not hold is forwarded to the
shared adapter. The ten hand-written routes, chatAccountService and the gateway validations were
deleted; chatAccountFind/Edit and chatWorkspaceFind/Edit remain and only mask or stamp

### T-629 — Close the other three public chat routes

> _2026-11-10 · realm/blong-chat · done · sha256:324f59741056_

`chat.in.answerReceive`, `chat.out.messageSend` and `chat.prompt.find` are still served
`auth: false`, for the same early-stage reason that made `chat.prompt.ask` public. Each needs the
same treatment: drop the flag, then grant the dotted method through
`meta/db/accessAuthorizationMerge.yaml` — `chat.prompt.find` to a reading capability and
`chat.out.messageSend` plus the answer path to `chatManage`. Check `chat.http`, which calls all
three without a token, and the simulators, whose replies travel on the platform webhook rather than
the gateway. A test that needs the routes without provisioning the access schema should use
`blong-access-mock`.

All three routes require auth; chat.prompt.find in chatView and chatManage, chat.out.messageSend and
chat.in.answerReceive in chatManage; verified 401 without a token and authorized calls with
testAdmin on the cluster.

### T-634 — Prove plan channel creation against the real workspace

> _2026-11-11 · realm/blong-chat · done · sha256:84ebf731d62c_

The chat realm can open a plan's channel, but the live workspace has not proved it: the installed
`blong-bot` app has `chat:write`, `files:read`, `channels:history` and `im:history`, and
`conversations.create` needs `channels:manage` and `groups:write` as well. Slack answered
`fatal_error` for both a private and a public create, which is why the cause had to be read from the
app manifest rather than from the error.

Done: the two scopes are on the app and the bot token works. The channel `plan-workflow`
(`C0CGV5Y70LS`) was opened through `chat.channel.create` — private, purpose and topic set, the owner
invited — and, after rebuilding the framework image and republishing the chat artifact, a probe ran
through the deployed gateway at `/rpc/chat/channel/create` and was archived. Issue #250 mirrors the
plan and the front matter records the channel.

The question loop was proved in the same channel: `chat.prompt.ask` posted a confirm question, the
answer was clicked in Slack, and the call returned the answer with its sender — the value plus the
Slack user id and name of who gave it.

`conversations.create` also answers `name_taken` for a channel that already exists; the caller is
the one that stores the id, so a second approval run must skip the create rather than lean on a
search.

### T-635 — Grant the Slack app groups:history for private-channel replies

> _2026-11-11 · realm/blong-chat · done · sha256:17e65545fba7_

The Slack app needs the groups:history scope, and a message.groups event subscription beside the one
it already has, before a typed reply can answer a question asked in a private channel — which is
what a plan channel is. The live pass proved the rest of the path works: an inline free-text
question in a public channel was answered by a reply. Grant the scope in the app's settings,
reinstall it (the bot token changes and has to be written into chat_account.botToken), then ask a
text question with presentation inline in a private channel and confirm chat.prompt.ask resolves
from a reply. Until then a free-text question must be the card, which the planning instructions
already require.

groups:history granted on the app and the port now subscribes message.groups; a reply in a private
plan channel answered an inline question live.

### T-980 — Give the chat and feedback tables the prefixed pair beside their legacy timestamps

> _2026-12-10 · realm/blong-chat · done · sha256:c64a2b94edcb_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`chat_workspace`, `chat_account` and `chat_channel` (`realm/blong-chat/meta/type/schema.ts`) and
`feedback_item` (`realm/blong-feedback/meta/type/schema.ts`) already declare `createdAt` (and all
but `feedback_item` also `updatedAt`); add `...type.audit('<object>')` and switch their db handlers
to the shared stamp helper, which keeps the legacy columns filled until they are dropped.

- verify: `cd realm/blong-chat && node --run ci-test`

Chat and feedback tables declare type.audit and their custom handlers stamp audit values through the
context helper.

### T-1034 — Renumber the chat tables into the bands

> _2026-12-12 · realm/blong-chat · done · sha256:3c59a20e541c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

`meta/db/db.ts`: `workspace` 350, `account` 350 and `channel` 350 — no table carries a foreign key
(the workspace and account columns are aliases, not references), so the number repeats three times.
Replace the paragraph about being above the framework's numbers.

- verify: `grep -nE "': [0-9]+|order: [0-9]+" realm/blong-chat/meta/db/db.ts` shows 350 three times;
  `blong-dev lint --files meta/db/db.ts` from realm/blong-chat

All three chat tables 350, no foreign keys declared.

### T-1150 — Add report and dropdown actions to the chat capability seed

> _2026-12-14 · realm/blong-chat · done · sha256:26852d403461_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

Add `${subject}.${object}.report` for `chat.account` and `chat.workspace` beside their `find` grants
and add `chat.dropdown.list` to `chatView`/`chatManage` in
`realm/blong-chat/meta/db/accessAuthorizationMerge.yaml`. Replace the chat-local `gateway/chat/*.ts`
loop in `realm/blong-chat/orchestrator/authorizationSeed.test.ts` with a pointer to the shared gate,
keeping the viewer-specific `chat.account.identity` assertion.

- verify: `node core/blong-kukum/bin/kukum.ts gateway check --target=realm/blong-chat`
- verify: `cd realm/blong-chat && node --run ci-test`

Added report actions and chat.dropdown.list to chatView/chatManage, and replaced the chat-local
gateway loop with the shared coverage gate pointer.

### T-1349 — Extend the Slack simulator with a scripted person for plan channels

> _2026-12-19 · realm/blong-chat · done · sha256:3a92dbbd784f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

In `realm/blong-chat/sim/slackSim/slackSimServer.ts`, make `conversations.create` assign a distinct
deterministic channel id per name (remembering the name for `conversations.info`), and give
`auth.test` a stable `team_id`/workspace url. In `realm/blong-chat/testSupport.ts`, add helpers to
post a signed person message event, find a posted prompt card in the slackSim records and extract
its action id/value, post a signed `block_actions` payload built from it, and wait for/read recorded
outbound messages and topic calls. Add unit assertions for the channel-id and signed interaction
helpers. Keep existing chat groups green.

- verify: `cd realm/blong-chat && blong-dev test`

slackSim assigns a distinct deterministic channel id per name and remembers it for
conversations.info, auth.test answers a stable team id/url, and testSupport exposes signed
person-message and block_actions helpers, prompt-card extraction and outbound/topic readers; chat
suite green.

### T-1516 — Type chat gateway payloads from the chat contract

> _2026-12-21 · realm/blong-chat · done · sha256:ab97f4904173_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Replace the three `type.Unknown()` sites in `realm/blong-chat/gateway/chat/chat.out.messageSend.ts`
and `chat.prompt.find.ts` with schemas built from `IChatPrompt`, `IChatPromptOption` and
`IChatAttachment` in `@feasibleone/blong`, and type the prompt list result from the stored prompt
entry. Keep the result open where platform responses add keys, and test the route payloads.

- verify: `node --run ci-test` in `realm/blong-chat`

Typed chat.out.messageSend and chat.prompt.find from the chat prompt/attachment contract with open
results where platforms add fields; 9 tap tests and lint pass.

### T-1640 — Add chat.channel.purpose to set a channel's Slack title

> _2026-12-26 · realm/blong-chat · done · sha256:f9fffb789a1f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

Mirror `chat.channel.topic`: add `realm/blong-chat/orchestrator/channel/chatChannelPurpose.ts`
calling the existing `slackChannelPurpose` port method, refusing non-Slack with
`chat.platformUnsupported` and `ok: false` with a new `chat.channelPurposeFailed` error in
`realm/blong-chat/error/error.ts`; add the validated authenticated gateway file
`gateway/chat/chat.channel.purpose.ts` (params `platform`, optional `account`, `conversationId`,
`purpose` at most 250 chars; result echoes `conversationId` and `purpose`); add
`chat.channel.purpose` to `chatManage` in `realm/blong-chat/meta/db/accessAuthorizationMerge.yaml`.
Extend `server/test/test/testChatChannel.ts` to assert the simulator records
`conversations.setPurpose` with the title and that Viber is refused.

- verify: `cd realm/blong-chat && blong-dev test "server/test/test/testChatChannel.ts"`

Implemented and verified during plan execution.

## Retired

- T-623 — retired 2026-11-10 — Viber cannot be exercised without a paid account, so the port stays
  configured but unproven
