# blong-chat

Slack and Viber as a Blong realm: a message arrives at a webhook path, an answer comes back to the
call that asked for one, and a question can be a button, a checkbox list or a typed reply.

The point of it is `chat.prompt.ask` — a call that sends its controls and returns the answer, the
way an editor's question tool does, but for a person on a phone. That is what makes a chat interface
usable as an alternative to `vscode/askQuestions`: nothing at the caller's side has to poll.

```text
gateway  /rpc/chat/out/messageSend ─┐
                                    ├─▶ chat.out ─▶ slack | viber port ─▶ platform API
gateway  /rpc/chat/prompt/ask ──────┤                 ▲
                                    └─▶ chat.prompt  │
webhook  /chat/slack/{appId}/{clientId} ─▶ chat.in ──┘  (answer settles the ask)
webhook  /chat/viber/{appId}/{clientId} ─▶ chat.in
```

## The four methods

| Method                  | What it is for                                               |
| ----------------------- | ------------------------------------------------------------ |
| `chat.out.messageSend`  | Post text or a prompt to a conversation.                     |
| `chat.prompt.ask`       | Post a question and return the answer, or fail on a timeout. |
| `chat.prompt.find`      | What is waiting, for a caller that wants to see the state.   |
| `chat.in.answerReceive` | Answer from a program instead of a person.                   |

`chat.prompt.ask` takes `platform`, `account`, `conversationId`, `text`, `kind` and, per kind,
`options` or `placeholder`. The answer comes back as `{promptId, value}`, `{promptId, values}`,
`{promptId, text}` — or a mixture, because a person may pick and type the same answer.

The shapes an editor's question tool offers map onto them directly, and the default is to ask them
**in the conversation**: the options sit in the message with a submit under them, so a person never
leaves the channel to answer.

| What the caller wants          | `kind`        | Inline (`presentation: 'inline'`)                           |
| ------------------------------ | ------------- | ----------------------------------------------------------- |
| One of several (radio buttons) | `choice`      | Radio buttons and a submit; Viber keyboard buttons          |
| Several of many (check boxes)  | `multiChoice` | Checkboxes and a submit                                     |
| A free-text answer             | `text`        | "Reply here with your answer"; the next reply in the thread |
| Yes or no                      | `confirm`     | Two buttons                                                 |

Slack has no text field in a message, so a question that also accepts something typed says so —
`or reply here: v1.2.0-rc.1` — and a pending question claims the next reply in that conversation.
The same is true on Viber, where a keyboard cannot hold an input at all but a typed reply is
natural.

`presentation: 'form'` asks for the platform's own dialog instead, which is the only place Slack
puts a text box beside the options:

| What the caller wants             | `kind`                        | With `presentation: 'form'`                                        |
| --------------------------------- | ----------------------------- | ------------------------------------------------------------------ |
| One of several, or type something | `choice` + `placeholder`      | A modal with a radio group **and** a text box — either one answers |
| Several, or type something        | `multiChoice` + `placeholder` | The same modal with a text box beside the checkboxes               |
| A free-text answer                | `text`                        | A modal with one text box                                          |

`placeholder` is still the whole trick: it is the caller saying "or type something else", which is
what makes a question a superset of a multiple-choice list. Ask for a form when the question needs
the pair in one place; ask inline (the default) when the answer belongs in the conversation.

The default is the **card** — a container in the message holding the controls and a submit. It has
one limit worth designing around: the platform shortens a card's title, so a question that needs
more than a sentence puts its reasoning in `detail`:

```json
{
    "kind": "choice",
    "text": "Which store should the next three runs write to?",
    "detail": "The blob store is a configuration value now, so every run has to say which one it writes to. The local store keeps bytes on disk; the s3 store needs credentials.",
    "options": [
        {"value": "local", "label": "The local store"},
        {"value": "s3", "label": "The s3 store"}
    ]
}
```

`detail` is posted as a message of its own, _before_ the card, and `text` stays the short question
the controls sit under (`@@D-864`). Without it, a long `text` arrives cut at 150 characters with an
ellipsis where the reasoning was — the question is then answerable but unreadable.

An answered question is rewritten into its own message: the options stay, the ones that were picked
are marked — `✅ Unit tests`, `✅ Lint`, `• Integration` — every control goes, because a control
that no longer answers anything is a trap (`@@D-692`), and the line under them says **who**
answered: `🗨️ @someone answered` (`@@D-693`). A Slack mention renders as that person's avatar and
name, so the message reads as a conversation rather than as a form result; something typed is still
named, because no mark can carry it. It is written **before** the ask returns, so a caller holding
an answer already knows the channel shows it. On Viber, where a message has no blocks to mark and no
mentions to render, the same edit writes `— Someone answered: …` and drops the keyboard. When the
platform did not report which message it posted, or the edit is refused, the answer is posted as a
separate message instead — and either way a failed edit is a warning that never costs the answer
(`@@D-690`). `echoAnswer: false` on one question leaves the message as it was; the setting is per
question, because a survey and an approval question are often asked in the same conversation.

```bash
curl -s -X POST http://localhost:8080/rpc/chat/prompt/ask -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","method":"chat.prompt.ask","params":{"platform":"slack",
       "account":"demo","conversationId":"D1","text":"Which checks should run?",
       "kind":"multiChoice","placeholder":"Anything else to run",
       "options":[{"value":"unit","label":"Unit tests"},{"value":"lint","label":"Lint"}],
       "echoAnswer":false,"timeoutMs":120000},"id":1}'
```

Add `"presentation":"form"` to that call and the same question arrives as one button that opens a
modal with the checkboxes and a text box in it.

`params` is the object the method's schema declares. Positional params — `"params": [{…}]` — belong
to the internal RPC server on 8091, where a handler's arguments are a list with `$meta` last; the
public gateway hands one params value to one handler.

A question that nobody answers fails as `chat.promptTimeout` — the alternative is a request that
holds a connection until the process restarts. A control the platform cannot render is refused with
`chat.platformUnsupported` instead of being silently degraded into a different question: Viber has
keyboards, not forms, so a `multiChoice` there is an error and not an approximation.

A form is a modal, and a modal is opened for one person and dismissed by the answer they submit. The
port answers every interaction with the JSON Slack's own client reads — an empty object for a click,
`{"response_action": "clear"}` for a submission — because Slack keeps a submitted view on screen,
under a "We had some trouble connecting" line, when the 200 carries any other body (`@@F-645`). The
Events API delivery on the same path still gets `EVENT_RECEIVED`; which one a request is comes from
its body, not from its address.

## Create the Slack app

1. <https://api.slack.com/apps> → **Create New App → From scratch**, pick the workspace.
2. **OAuth & Permissions → Scopes → Bot Token Scopes**: `chat:write` to post, `files:read` to read
   what a person attaches, `channels:history` and `im:history` for the messages it listens to, and
   `groups:history` for a private channel — a plan's channel is private, and without that scope its
   messages are not delivered at all (`@@D-820`). `channels:read`, `groups:read`, `im:read` and
   `mpim:read` are what `conversations.info` needs to name a conversation the realm did not create:
   a Slack message carries only the channel id, so without them a manually created channel stays
   titled `#<id>` and `plan init` cannot take the plan's name from it (`@@D-1196`). A realm that
   opens channels of its own — a plan's channel is the worked example — also needs `channels:manage`
   (public) and `groups:write` (private), because `conversations.create` and `conversations.invite`
   answer `fatal_error` without them. Adding a scope to an app that is already installed changes
   nothing until the app is **reinstalled**; the bot token an old install handed out keeps the old
   scopes.
3. **Install to Workspace**, then copy the **Bot User OAuth Token** (`xoxb-…`) and, from **Basic
   Information → App Credentials**, the **Signing Secret**. The **App ID** and **Client ID** on the
   same page are the two segments of the webhook path.
4. **Event Subscriptions → Enable Events**, Request URL
   `https://<host>/chat/slack/<appId>/<clientId>`, and subscribe to the bot events
   **`message.channels`**, **`message.groups`** and **`message.im`** — a message in a private
   channel is a different event from one in a public channel, and a typed answer to a question asked
   in a plan's channel is the private case (`@@D-821`). Slack sends a `url_verification` challenge
   when the URL is saved; the realm answers it from the server hook, so the URL is accepted as soon
   as the process is up and the signing secret matches. With a configuration token below, the port
   writes this list and the two URLs itself on every start.
5. **Interactivity & Shortcuts → Interactivity → Request URL**: the same URL. Buttons and modal
   submissions arrive there as `payload=<json>`, and sharing one path is why the path has no verb in
   it — the body says what it is.
6. Put the values in the realm's `.blong_devrc` (see `blong_devrc.example` in this folder). Adding
   the workspace's configuration-token pair lets the port rewrite steps 4 and 5 by itself on every
   start, and it finds the address without being told:

```yaml
chat:
    slack:
        # A Slack configuration token authorizes app management in a *workspace*, so one pair serves
        # every bot account of it and is renewed once per workspace.
        workspaces:
            feasible:
                configToken: xoxe.xoxp-1-your-app-configuration-token
                configRefreshToken: xoxe-1-your-refresh-token
                configTokenExpiresAt: 1794355866
        accounts:
            demo:
                appId: A1
                clientId: T1
                botToken: xoxb-your-bot-token
                signingSecret: your-signing-secret
                workspace: feasible
```

## The tunnel configures itself

An ngrok hostname is the thing that changes most often in a local chat setup, and the two addresses
Slack posts to are app settings. So the port works both out on every start, without being told
either:

1. **Ask the agent.** `ngrok` runs a status API (`http://127.0.0.1:4040/api/tunnels`) that lists the
   tunnels it is forwarding and the local address each one points at. The port takes the tunnel
   whose `config.addr` names _its own_ listening port — 8095 for Slack, 8096 for Viber — preferring
   `https`. A machine running two tunnels therefore publishes both listeners correctly, and a tunnel
   for another port is ignored.
2. **Rewrite the app.** For every account whose workspace carries a configuration token, it probes
   the tunnel, exports the manifest with `apps.manifest.export`, writes the request URL into
   `settings.interactivity.request_url` and `settings.event_subscriptions.request_url`, and sends it
   back with `apps.manifest.update`. The URL is the port's own path with that account's ids —
   `https://<host>/chat/slack/<appId>/<clientId>` — one address for Events and Interactivity.
3. **Register the bot.** Viber needs no manifest: the port appends its path to the same discovered
   address and calls `set_webhook`.

A configuration token pair comes from **Your Apps → App Config Tokens**: the access token is
`xoxe.xoxp-1-…` and its refresh token `xoxe-1-…`, and the rotation answers both again. It is the
only thing the manifest step needs from you. Everything else is a warning and never a throw: a
process started before the app exists, or before the tunnel is up, still serves what it can, and the
next restart retries. The event subscriptions themselves are left exactly as they are — this
re-points the app, it does not decide what it listens to.

Naming an address is still possible, for an agent on another port or a fixed hostname:
`chat.slack.ngrokAgentUrl` (default `http://127.0.0.1:4040/api/tunnels`) or, per account, `ngrokUrl`
/ `publicUrl`. An account that names its own `url` — a simulator, a proxy — is never repointed.

## One port, several accounts

An account is not only a token. It carries where its calls go and where its messages are delivered
to:

| Setting      | What it decides                                                                               |
| ------------ | --------------------------------------------------------------------------------------------- |
| `url`        | The API base this account posts to. Unset means the port's own (`https://slack.com/api/`).    |
| `workspace`  | The workspace whose configuration token maintains this account's app; see below.              |
| `ngrokUrl`   | Optional public base, for an agent elsewhere or a fixed hostname; default is discovered.      |
| `publicUrl`  | Optional fixed public base, for a deployment behind an Ingress; wins over the discovered one. |
| `webhookUrl` | Viber's registration address outright, when the tunnel is not how it is reached.              |

### The configuration token belongs to the workspace

A Slack app configuration token authorizes app management in a workspace, not for one bot, so the
pair is stored **once per workspace** and every account of it shares it:

- `chat.slack.workspaces.<alias>` carries the pair in a rc file; the `chat_workspace` table carries
  it in a deployment, and the accounts page and the workspaces page manage both.
- The port reads the pair resolved onto each account, renews it **once per workspace** — a second
  account renewing in the same pass would send a refresh token the first one had already spent — and
  writes the replacement back to the workspace row.
- A pair with nowhere to store its replacement is left alone, because rotating it would invalidate
  the token the next start reads.
- When no account names a workspace and the configuration names exactly one, that one serves them
  all — the ordinary local case of one bot and one pair in the rc file.

An app that a workspace's token may create is created from a bare manifest and re-pointed as soon as
Slack answers the ids the request URL carries; the signing secret it is born with is stored beside
them, so a new app needs no dashboard visit beyond installing it.

`chat.slack.ngrokAgentUrl` / `chat.viber.ngrokAgentUrl` name the agent's status API when it is not
on the default port (a second `ngrok` process uses 4041).

That is what lets one process serve a real workspace and a simulator at once: the test accounts
point `url` at `http://127.0.0.1:18085/api/`, the real one at Slack, and nothing else changes. It is
also why the listener's port is the same in both cases — the port is one adapter, and the account
decides where the conversation happens.

Who receives a message is per account too:

```yaml
chat:
    chatDispatch:
        forward:
            demo: myRealm.myHandler.receive
            '*': chat.in.message.ignore
```

## Deployment

`realm/blong-chat` is also a **suite entry**: `index.ts` is the deployable process, and its
`default` block carries the `kustomize.deploy` settings, the portal and the database. It is deployed
the same way any other suite is — a plan, a generated kustomize tree, an artifact and the operator.

- **Artifact** — `chat.zip`, from `rush deploy --scenario chat`
  (`common/config/rush/deploy-chat.json`).
- **Entry in the artifact** — `/opt/deploy/suite/realm/blong-chat/index.ts`.
- **Browser bundle** — `/opt/deploy/suite/realm/blong-chat/dist` (`npm run build` → `vite build`).
- **Namespace and suite** — `blong-chat`, profile `monolith` (one process).
- **Portal** — the host named by `kustomize.deploy.portal.web.host` in `.blong_k8src` (and by the
  CR), certificate `chat-tls`.
- **Webhooks** — the host carrying `/chat/slack` and `/chat/viber`. Two hosts rather than one
  because the tree refuses a webhook path on a portal's host: ingress annotations belong to the
  host, so the webhook would inherit the portal's authentication. The realm contributes only the
  paths and the ports; the **address is the deployment's** — `kustomize.deploy.ingresses.chatSlack`
  in `.blong_k8src` for a local run, `spec.ingresses.chatSlack` in the CR for a release, and the
  generated example writes `PLACEHOLDER` where it goes. The contribution carries the issuer
  (`cert-manager.io/cluster-issuer`), because an Ingress with a TLS secret nothing signs answers no
  handshake at all — the certificate `chat-hook-tls` is issued only because the issuer is named
  beside the secret.
- **Database** — the dev cluster's MySQL, through the `db` ExternalName alias, schema `blong-chat`.
- **Release trigger** — `https://<operator host>/rpc/kustomize/release/approve`.

A cycle run ships two things from two places: the suite files come from the artifact volume
(`/opt/deploy/suite`), while the runtime that reads them is baked into the framework image
(`/opt/blong`). A change in `core/blong-gogo` — the ports themselves are there — therefore needs
`BUILD_IMAGE=1`; a `BUILD_IMAGE=0` run reports `done` and keeps running the previous runtime.

The accounts and their workspaces are managed on the portal's two pages, which is why the realm now
keeps state: `add` in the portal plus a workspace's configuration pair is all a new bot needs, and
the port creates its app and points it at the webhook host on the next maintenance pass.

Two things about those pages are worth knowing before changing them. The CRUD is the **shared
subject port's**, not this realm's: the dispatch port names `db` as its destination, so a model
method it does not hold is forwarded to the adapter that writes the table from the schema — the
realm overrides only `find` (which masks the credentials a list would otherwise print), `add` (which
stamps the identity and the timestamps a form does not send) and `edit` (which drops a mask sent
back, rather than writing dots over a working token). Nothing else about a row reaches this realm,
so a column added to the schema appears on the page without a handler beside it.

## Create the Viber bot

1. Create a bot in the [Viber Admin Panel](https://partners.viber.com/) and copy its
   **Authentication Token**.
2. The **App ID** is in the bot's public URL (`viber://pa?chatURI=<uri>` uses the URI; the pair the
   path is built from is the id the panel shows and the client id of the bot account).
3. Nothing to enter by hand: the port asks the ngrok agent which tunnel forwards its own port,
   appends its path to it and registers the result with `set_webhook` on every start — so a changed
   hostname is a restart rather than a dashboard visit.

```yaml
chat:
    viber:
        accounts:
            demo:
                appId: pa1
                clientId: C1
                authToken: your-viber-auth-token
```

## Run it locally

Slack and Viber both have to reach the listener from the internet, so a laptop needs a tunnel:

```bash
cp blong_devrc.example .blong_devrc    # then fill in the tokens
ngrok http 8095 --domain=<slack-subdomain>.ngrok.app
ngrok http 8096 --domain=<viber-subdomain>.ngrok.app
blong ./index.ts
```

The realm listens on **8095** for Slack and **8096** for Viber, and answers the gateway on **8080**.
A new ngrok hostname is a restart: the port re-points the Slack app and re-registers the Viber
webhook by itself (see above).

`.blong_devrc` and `chat.http` in this folder are the manual-play pair: the rc file configures the
accounts and the http file has one request per method, including the challenge and a signed message,
with a note on where the signature comes from.

## What a deployment looks like

The realm owns no page, so a deployment publishes no portal. Its addresses are the webhook paths,
and `adapter/slack.ts` and `adapter/viber.ts` declare them as a port and an ingress in
`activation.default`:

```ts
k8sPorts: {chatSlack: {port: 8095}},
k8sIngresses: {chatSlack: {path: '/chat/slack', servicePort: 8095}},
```

`@feasibleone/blong-kustomize` turns that into an Ingress on the deployment's own host and a Service
that carries the port, so the address a platform posts to is a DNS record and a certificate on the
deployment, not a number in this source tree. The host is named in the rc file used for the `k8s`
intent (`chat.slack.k8sIngresses.chatSlack.host`, and the Viber entry beside it).

## Who receives a message

The realm is a bridge and has no business logic, so a message from a person goes to the method the
account's `chat.chatDispatch.forward` entry names. An account nobody maps falls to `*`, which the
port's activation sets to `chat.in.message.ignore` — it logs the drop and acknowledges the platform,
so a standalone deployment answers Slack and shows an operator what arrived.

A typed reply is different from a message: while a question is pending in that conversation, the
reply answers it and never reaches the consumer, because a free-text answer carries no prompt id for
the platform to send back.

## Tests

`server/test/test/testChatInbound.ts` and `testChatOutbound.ts` run against two simulator ports
(`sim/slackSim.ts`, `sim/viberSim.ts`) instead of the real APIs, and post signed bodies to the
listener the realm opened. `blong-dev test` in this folder runs them:

```bash
cd realm/blong-chat && blong-dev test
```

The suite wants the same ports a running `blong` process holds — the listener, the gateway and the
two simulators — so `CHAT_TEST_PORT=28095` moves the whole set (listener, simulators and the test
accounts that call them) out of the way:

```bash
CHAT_TEST_PORT=28095 blong-dev test
```
