# blong-agent

A realm that runs one ticket at a time: a worker claims it from a pool, an engine (a model, or a
script) works in the ticket's own workspace, and a human is asked when a decision cannot be
inferred. The session survives the question — the workspace, the transcript and the prompt id are on
disk — so an answer that arrives twenty minutes later, or on another host, still continues the same
work.

## The lifecycle

```text
todo ──claim──► claimed ──run──► running ──┬──► done       (the model stopped, or called `finish`)
                                            ├──► failed     (the step limit, or a refused tool)
                                            └──► suspended  (a question nobody answered)
                                                    │
                                        answer ─────┴──► running  (resume from the checkpoint)
```

- **Claim** takes a free ticket through the task adapter, prepares the workspace and opens a
  session. A ticket that names a workspace of its own is refused and handed back when that workspace
  is not the one this host prepared.
- **Run** drives the loop in the mode the account reports. Every step's calls run through one tool
  boundary, and a checkpoint follows every step.
- **Extra work** on a ticket a person has reviewed is a prompt on its session: the ticket takes the
  lease and moves to `inProgress` before the run, so the board says work is happening and the pool
  cannot offer the ticket to another worker while it does. A finished or failed run hands it back to
  `review` in both cases.
- **Suspend** happens when `askHuman` goes unanswered for `questionTimeoutMs`. The pending
  checkpoint is written _before_ the question, which is what makes the wait cold-safe.
- **Resume** replays the transcript (step mode) or names the engine's own session (native mode),
  folding the answer in as the result of the call that was parked.
- **Recover** asks a person, per suspended session this host left behind, whether to resume it,
  purge its workspace, or leave it.
- **Revive** happens to a session whose row still says it is running while nothing has touched it
  past the busy window — a process that died mid-run. The next tick continues it with a recovery
  prompt, naming the engine session the row kept or finding it on the runtime from its stored
  events, and leaves it failed after a few attempts so a crash loop reaches a person. A follow-up
  prompt takes such a row over the same way.
- **Stop** ends a working or waiting session without calling it a failure. A live run is aborted
  (the engine turn for a native session, the next boundary for a step one), the pending question is
  withdrawn, a pooled ticket goes back to `review`, and the row becomes `stopped`. The transcript
  and the engine session stay, so the next prompt continues the same conversation.
- **Steer** sends a prompt into a working session. A native Copilot session takes it immediately
  into the current turn; a step session appends it before the next model request. The portal's
  composer sends a steer while a run is active and has a Stop button beside it; Slack continues a
  working conversation in the same way, and exposes `/steer <prompt>` and `/stop`.
- **Chat queue** picks an idle worker for a new Slack conversation from the `kind: copilot`
  accounts, preferring the least recently used one. A persona's `engineAccount` is a hard pin, and
  an existing session keeps its worker. A worker runs one session at a time and respects its peak
  window; when every eligible worker is busy or in peak hours the turn waits as a `chat` ticket with
  no mirror (pinned with a `chat-host:<account>` tag when its worker is fixed), and the worker tick
  answers queued chat turns before ordinary tickets.

**A worker is the engine account it runs.** The account alias (`nuc`, `minisforum`) is the identity
a session's `workerId` carries, the value a pool claim filters on and the host a plan names as
`plan-host:<alias>`. The pod that runs this process is not an identity: its name changes with every
rollout, so a claim written under it is one no worker ever matches and a parked session left by it
is never resumed. A worker that names no account has no identity and claims nothing. The account
travels into the session's commands as `BLONG_HOST` — beside `BLONG_CHANNEL_*` — so a plan published
or claimed from that session writes the tag this host looks for; a native engine's command, whose
shell inherits its own host's environment, reads it from the session's channel socket instead.

A checkout that is not a session's — a person at the machine, or CI — has no `BLONG_HOST` and no
socket to ask, so its claims name the machine itself (`os.hostname()`, or `--host`). That is the
host a worker on that machine would have, if one runs there at all; on a host that runs no agent the
claim still records who holds the folder, which is what the local plan file is for.

## Engines

`adapter/engine.ts` is one instance of `adapter.agent`, and a second instance is another file with
its own namespace. Each account names a `kind` (`vercel`, `mastra`, `deepseek`, `copilot`, `sim`)
and a `mode`:

| mode     | who owns the loop | what the realm does                                                                    |
| -------- | ----------------- | -------------------------------------------------------------------------------------- |
| `step`   | the realm         | one model turn, run the calls it asked for, checkpoint, again                          |
| `native` | the engine        | hand over the prompt and the tools, record the events it reports, store its session id |

The `sim` kind replays a script, so the whole loop runs without a key or a network — that is what
the tests use, and what a deployment without a model credential still answers with. A local model
needs no extra package: `ollama` is an intent in `adapter/engine.ts`, and it adds a `qwen` account
of kind `vercel` pointed at an Ollama host's OpenAI-compatible endpoint. `testAgentModel` sends it
one short turn, so the suite proves a real model where one is reachable and says nothing where it is
not.

A `copilot` account drives the Microsoft Copilot SDK — the harness behind the Copilot CLI — against
a runtime server on another host, with BYOK and no GitHub subscription (`@@D-970`, `@@D-973`). The
harness owns the loop and its own file, shell and compaction tools, so this kind is offered only
`askHuman` and `finish`: the two the realm can bridge back to its own tool boundary. A question
parks the session exactly as it does for a step engine, and the answer is resumed as the next turn
of the same runtime session @@D-976.

```bash
CI=1 blong ./index.ts integration ollama
```

### One account, any endpoint

`kind` says who drives the loop; `provider` says what the model answers in, and it is the only thing
a new vendor costs. Most services publish the OpenAI chat-completions shape as their compatible
endpoint, so `openai` — the default — is the whole of OpenAI, Azure, Ollama, vLLM, LM Studio,
OpenRouter, Groq, Together, Mistral, DeepSeek, xAI, Gemini's compatibility base and Anthropic's. The
native ones are `anthropic` and `gateway`, and both ship with the framework — `@ai-sdk/anthropic`
and `@ai-sdk/gateway` beside `ai` — so naming one needs nothing installed. An image that prunes them
fails the one account that names it and nothing else, the rule an engine kind already follows.

The rc file is YAML and is addressed the way every component is — `<realm>.<instance>.<key>` — so an
account is `agent.engine.accounts.<alias>` under the suite root:

```yaml
agent:
    engine:
        accounts:
            # OpenAI itself.
            gpt:
                kind: vercel
                provider: openai
                modelName: gpt-4.1-mini
                apiKeyEnv: AGENT_ENGINE_API_KEY
                reasoningEffort: low
            # A laptop, no key worth naming.
            qwen:
                kind: vercel
                modelName: 'qwen2.5-coder:14b'
                baseUrl: http://localhost:11434/v1
                apiKey: ollama
            # A router in front of many vendors — one key, one URL.
            router:
                kind: vercel
                modelName: anthropic/claude-sonnet-4-5
                baseUrl: https://openrouter.ai/api/v1
                apiKeyEnv: OPENROUTER_KEY
            # Azure: the deployment name is the model, and the shape is still OpenAI's.
            azure:
                kind: vercel
                modelName: gpt-4o
                baseUrl: https://my-resource.openai.azure.com/openai/deployments/gpt-4o
                headers:
                    api-key: …
                    api-version: '2024-10-21'
            # Anthropic natively, which is what thinking budgets and caching want.
            claude:
                kind: vercel
                provider: anthropic
                modelName: claude-sonnet-4-5
                apiKeyEnv: ANTHROPIC_API_KEY
                reasoningEffort: medium
            # The harness: its own runtime, its own model string.
            dsh:
                kind: deepseek
                mode: native
                modelName: deepseek-v4-flash
                apiKeyEnv: AGENT_ENGINE_API_KEY
                dshHome: /home/node/.dsh
            # The Copilot harness on a server of our own. One account per runtime, because a session
            # lives in the runtime that holds it @@D-972, and the workspace is the folder on that
            # server which the agent clones into @@D-978.
            copilot:
                kind: copilot
                runtimeUrl: 10.0.1.10:4321
                runtimeTokenEnv: COPILOT_CONNECTION_TOKEN
                workspaceRoot: /var/lib/blong/workspaces
                # The provider's own model id (`GET /v1/models` answers `deepseek-flash`,
                # `deepseek-v4-pro`; `deepseek-chat` is the retired name DeepSeek still answers), and
                # a baseUrl in the shape `provider` names: `/v1` for the default OpenAI wire,
                # `/anthropic` only together with `provider: anthropic`
                modelName: deepseek-flash
                baseUrl: https://api.deepseek.com/v1
                apiKeyEnv: AGENT_ENGINE_API_KEY
```

**The file name follows the last intent**, which is the one thing about rc files that bites: a bare
`dev` run reads `.blong_devrc`, while `integration ollama` reads the file named after that intent
instead — the stem is the intent, the extension `rc`. An address that seems to have no effect is
usually in the shared file while the run is looking at another one; `BLONG_ENV` names the suffix
directly, and a `--agent.engine.accounts.<alias>.<key>=` argument always wins over both.

A parameter the shortcuts do not cover goes in `parameters`, which is merged into the call last —
`topP`, `seed`, `stopSequences`, `frequencyPenalty`, and `providerOptions` for anything
vendor-specific. It wins over the shortcut it overlaps, so a `reasoning` written here beats
`reasoningEffort`:

```yaml
parameters:
    topP: 0.9
    seed: 7
    providerOptions:
        openai:
            reasoningEffort: high
```

`reasoningEffort` reaches the SDK as its own `reasoning` setting, which translates per provider —
OpenAI-style effort, Anthropic's thinking budget — rather than a flag one vendor understands and the
rest ignore.

## Configuration

| key                                                    | meaning                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------------ |
| `agent.agentDispatch.questionMethod`                   | the method a question is asked through (`chat.prompt.ask`)         |
| `agent.agentDispatch.engineAdapter` / `engineAccount`  | the account a claim opens a session with                           |
| `agent.agentDispatch.tickMs`                           | one pass of the worker                                             |
| `agent.agentDispatch.leaseMs` / `heartbeatMs`          | how long a claim holds, and how often it is renewed                |
| `agent.agentDispatch.questionTimeoutMs`                | how long a question waits before the session suspends              |
| `agent.agentDispatch.shellEnabled`                     | whether a session may run commands, a native engine included       |
| `agent.agentDispatch.maxSteps` / `maxToolCalls`        | the only bound on a runaway loop                                   |
| `agent.agentDispatch.workerStart`                      | whether the port starts the tick itself (a test drives it by hand) |
| `engine.<instance>.accounts`                           | the accounts, their kinds and modes                                |
| `workspace.root`                                       | where a ticket's files live                                        |
| `workspace.shell.enabled`                              | whether `runCommand` may run at all                                |
| `workspace.shell.timeoutMs` / `maxOutputBytes` / `env` | the command's own bound                                            |

## What a deployment must give it

The realm contributes what it can from its own layer files, so a tree generated by
`blong ./index.ts k8s` already carries these; what is left is the tenant's.

| What                                                                                     | Where it is declared                 |
| ---------------------------------------------------------------------------------------- | ------------------------------------ |
| Workspace claim `blong-agent-workspace`, 10 Gi at `/srv/blong-agent`                     | `adapter/workspace.ts`, `k8sVolumes` |
| Harness claim `blong-agent-harness`, 1 Gi at `/home/node/.dsh`                           | `adapter/engine.ts`, `k8sVolumes`    |
| `AGENT_ENGINE_API_KEY` from the Secret `blong-agent-engine`, key `apiKey`                | `adapter/engine.ts`, `k8sEnv`        |
| 500m/1 Gi request, 2/3 Gi limit — a `deepseek` account runs the harness beside the realm | `adapter/engine.ts`, `k8sResources`  |
| The `rpc` and `http` ports on the process Service                                        | the generator, for every deployment  |

- **A writable workspace volume**, a claim rather than an `emptyDir`: a container restart must keep
  the edits a session made, or a resume replays a workspace that lost its work. `workspace.root` in
  the `release` block names the directory the claim is mounted at, so the two cannot drift apart
  unnoticed — an unmounted root is a directory the container writes into and a restart throws away.
- **One process per volume.** The workspace is the thing that cannot move between hosts; the worker
  resumes only a session whose `workerId` is its own engine account, which is what lets a restarted
  pod of the same account recover the work the previous one left parked.
- **A model credential** in a Secret, never in a committed rc file: the Secret above supplies
  `AGENT_ENGINE_API_KEY`, and an account names it with `apiKeyEnv` rather than carrying `apiKey`. A
  deployment that creates the Secret with another name patches the reference, or names the variable
  itself.
- **The harness binary** for a `deepseek` account: the client spawns a `dsh` runtime, so the image
  has to carry it beside `@deepseek-ai/dsh-sdk-client` (`dshBin` on the account points at it). It is
  deliberately not a dependency of this monorepo — its install scripts need an approval the rush
  configuration does not grant — so the image is where the pin belongs.
- **An Ingress, if the API is called from outside the cluster.** No host is in the source: the
  address is the deployment's, so it comes from the rc file of the `k8s` intent, exactly as a
  portal's host does in `blong-sport`.
- **A question channel.** In the cluster that is `blong-chat` and its `chat.prompt.ask`; a
  deployment that points `questionMethod` at nothing will suspend every question after the timeout.
- **The broker this realm publishes telemetry to.** `agent.kafka.connection['metadata.broker.list']`
  in the rc file is not optional in a cluster: the adapter's own default is `localhost:9092`, which
  in a pod is nothing, and every watch the session page opens then logs
  `Kafka client did not become ready` a few seconds apart while the page shows an empty transcript.
  The same block names the topic through `agent.telemetry.kafka`, and the topic itself is declared
  in `meta/kafka/telemetry.yaml`, which the migration Job creates — a tenant that points at a broker
  without reachable rights there gets a failed migration rather than a running deployment.
- **`agent.agentDispatch.workerStart` is on unless the tenant turns it off.** The pool ships empty
  and a test seeds it on demand, so a deployment has nothing for a tick to claim until a ticket is
  added; a tenant that keeps the `workerStart: false` a cut-over once needed never claims a ticket
  at all (`T-831` `T-832`).

### Provisioning a tenant

A deployment is a declaration plus the few things that have to exist before the operator can be
asked to reconcile one. Everything else is the operator's, from the tree this plan produces: the
ServiceAccount its Jobs run under, the role that carries the k8s adapter's verbs, the fill and
migration Jobs, the processes and the Ingresses.

Provisioning is three steps, and the first two are `init` and an editor:

```bash
blong-kustomize init                      # writes system/provision/: namespace, the draft declaration,
                                          #   the RBAC a pass may not write, the rc file and a master key
$EDITOR system/provision/rc/blong_releaserc
blong-kustomize provision                 # seals what is secret, creates the key's Secret, applies all of it
```

`blong-kustomize provision` with no verb is the whole of a tenant's half: every value marked
`# seal` — or held under a name that is a secret by convention — is replaced with `${open('v1.…')}`,
an authenticated envelope that opens with the tenant's key and throws on any other, the
`blong-master-key` Secret is applied from the `.master_key` beside the rc when the namespace has
none (never from an exported key), and the folder is applied in the order its kustomization lists:
namespace, grants, declaration, rc Secret. The verbs (`seal`, `apply`, `verify`, `restore`) exist
for the parts a reader wants on their own.

What the page owes a reader is the _why_ of that shape, because it is the part a command cannot
state:

- **The data goes first, and only once.** The first converge is a migration _beside_ the data rather
  than a fill of it: everything the Slack app needs — the workspace's signing secret, the account
  rows, the channel memory — is in the database the previous deployment wrote.
  `provision restore --dump=FILE` is optional for exactly that reason: a green-field deployment has
  nothing to copy, and a cut-over copies before it declares anything.
- **The operator cannot grant itself, and writes no identity at all.** Neither its own rights in
  this namespace nor the `blong` ServiceAccount and `jobs` Role the pods run under are in the tree:
  `init` writes all of them beside the declaration — from the operator's own rules, and from the
  generator's for the suite — and `provision` applies them before it applies anything that needs
  them `@@D-1045`.
- **The rc file is the tenant's answer, and its secrets are sealed.** `system/provision/` is
  generated and not committed — the folder is derived from a deployment, so a clone would carry a
  stale copy of answers it does not hold — and a value in it is ciphertext once `provision` has run
  @@D-1023.
- **The declaration is a draft until a release names an artifact.** `init` writes it with
  `spec.draft: true`: a CR has to exist before the release that patches it can, and until then the
  artifact it names is a 404, so the operator reports `phase: Draft`, writes no tree, and claims no
  host until a release names the artifact and clears the field @@D-1019.

### Cutting over from the chat deployment

`blong-chat` was the deployment that answered Slack, kept the accounts and served the portal. This
realm takes that place, and the tenant's two addresses do not move with it: the portal stays on
`chat.feasible.one` and the webhook on `chat-hook.feasible.one`, because a DNS record, a certificate
and a Slack app's request URL are what the tenant already has. The CR carries both, copied from the
chat declaration unchanged; the only values that differ are the suite's own names.

The sequence is `provision all --dump=<previous>.sql` — the copy, then the tenant's resources, then
the declaration — followed by the release, and one last step the operator cannot take: the old
declaration is retired once the new portal answers, by deleting it and its Ingresses. One Ingress
per host, so two declarations serving the same host are two claims on one address, and a pass prunes
only what its _own_ declaration stopped naming — a deleted declaration is not a pass, which is why
the Ingresses of the retired one go with it. Its namespace stays: it holds the old pods and the
certificate Secret whose place the new one takes.

From here the two realms are one deployment rather than two: an agent asks through `chat.prompt.ask`
and a person answers in Slack, and the dispatch that answers a question is also what a future Slack
trigger calls to start a task.

### A Copilot runtime server

A `copilot` account does not run a model in the realm's process: it attaches to a runtime server
that owns the harness, the tools and the session store, usually on a machine that exists to do the
work @@D-971. The realm runs in the cluster, the runtime on its own host, and the two differ in one
respect that matters — the ticket's workspace is **on the runtime host**, not in the realm's pod
@@D-978.

What the runtime host needs:

- **A working folder** — `/var/lib/blong/workspaces` in the examples — writable by the runtime's
  user, and existing before the first claim: the runtime refuses a session whose `workingDirectory`
  is not a directory, and nothing on this side can create one on another host. An account names it
  as `workspaceRoot`, the claim records it as the session's workspace and prepares nothing locally,
  and one folder per host is enough because one worker runs on each.
- **GitHub access** — one fine-grained token for the git work and the API work both. The agent
  clones, pulls and pushes with the harness's git, and the harness's bundled skills shell out to the
  `gh` CLI for pull requests, issues, `gh api` and CI status, so a deploy key is not enough: it
  reaches git and nothing else. The token goes into the worker's environment as `GH_TOKEN` —
  GitHub's own guidance for a fine-grained token, rather than `gh auth login --with-token` — and git
  presents it through gh's credential helper, so no second secret is needed. Grant it only the
  repositories this worker serves, with Contents read/write, Pull requests read/write, Issues
  read/write, Checks read and Actions read — plus Workflows read/write only where a ticket may push
  a workflow file — and let it expire: the agent runs as the user that owns the token, so a ticket
  that reads its own environment can read the token too.
- **A trusted working root.** The agent does the clone, the pull and the push itself, so the folder
  it works in must be trusted: `git config --global --add safe.directory <workspaceRoot>`.
- **The runtime itself**, from the release archive of the CLI (`package/prebuilds/<platform>/`
  inside a `github-copilot-<version>-<platform>.tgz`), versioned to match the SDK, or the
  `ghcr.io/github/copilot-cli` image.
- **A persistent state directory** for `COPILOT_HOME`, and a session idle timeout longer than the
  realm's `questionTimeoutMs` by a wide margin: a parked ticket's runtime session must outlive a
  person thinking, or the resume names a session the runtime has reaped.

The token itself is not something `gh` can mint: `gh auth token` only prints the broad OAuth token
the CLI already holds, which reaches every repository its user can write and is a workable stand-in
on a developer host rather than a server credential. A fine-grained token comes from the web, at
`Settings → Developer settings → Personal access tokens → Fine-grained tokens` — an organisation
issues its own, which may need approval — or, where those are unavailable, a classic token with the
`repo` and `workflow` scopes.

**One script provisions all of it**: `realm/blong-agent/copilot-runtime.sh` creates the user, the
workspace and state directories, the git defaults and the trusted working root, installs `gh`,
writes the unit and its environment file (`/etc/blong/copilot-worker.env`, root-only, holding the
connection and GitHub tokens and the master key), proves both credentials against their APIs, and
verifies the worker answers before reporting success. It pins the runtime to the version the SDK
declares — and `gh` to a version of its own — checks both archives against their published
checksums, and keeps each runtime version under `/opt/copilot/releases/` with `/opt/copilot/current`
pointing at the active one, so an upgrade is reversible. Re-running it upgrades, keeps the secrets
the file already holds, and applies a new one when the file carries it.

The re-run is written for upgrades rather than for first installs (`@@D-1164`):

- **The environment file is merged, not rewritten.** The lines the script owns — `HOME`,
  `COPILOT_HOME`, the connection token, the provider key, `GH_TOKEN`, `GIT_TERMINAL_PROMPT` and
  `BLONG_MASTER_KEY` — are updated where they stand, and every other line survives exactly as it was
  written, so a host-specific variable added by hand is still there after an upgrade.
- **`BLONG_MASTER_KEY` is minted once.** A file without one gains 64 random hex characters, which is
  the length AES-256 takes; a file that has one keeps it. Rotating it would stop every value the
  host already sealed from opening. A worker that must read values the realm sealed needs the
  realm's key copied in — the script says so when it mints one.
- **Nothing is reinstalled or restarted without a reason.** A version already unpacked is not
  downloaded again, the unit file is rewritten only when its text changes, and the worker is
  restarted only for one of those — because a restart drops the sessions it is holding.

```bash
# the secrets first, in the file the worker keeps anyway; nothing secret on the command line
sudo install -d -m 750 /etc/blong
sudo install -m 600 /dev/null /etc/blong/copilot-worker.env
sudo -e /etc/blong/copilot-worker.env     # GH_TOKEN=... and COPILOT_PROVIDER_API_KEY=...
sudo bash realm/blong-agent/copilot-runtime.sh 192.168.8.100
```

The script reads `GH_TOKEN` and `COPILOT_PROVIDER_API_KEY` out of that file and merges them back
into it, so a secret seeded there needs no flag, and rotation is an edited line and a re-run. A file
is also the only quiet way to carry one. `sudo GH_TOKEN=... bash ...` does work — Ubuntu's default
`%sudo ALL=(ALL:ALL) ALL` implies the `SETENV` tag, so sudo hands the assignment to the script — but
the assignment sits in sudo's own argument list, which `/proc/<pid>/cmdline` leaves readable to
every user on the host, and sudo waits for the script, so that is the whole install; the line you
typed is in your shell history besides. Neither is where a repository or model token belongs.

The GitHub token is written into that environment file as `GH_TOKEN`, so `git pull`, `git push`,
`gh pr create` and `gh run list` authenticate with it; editing that line and re-running rotates it.
The provider key is different: it is stored for running the CLI by hand, and a realm session carries
its own from the account's `apiKeyEnv`, so a worker without one still serves tickets. Both are
checked before the worker starts: the token against the API, and with `GH_REPO=owner/name` push
rights and CI read on that repository as well; the provider key against the provider's model list,
which costs no tokens. A key given on this run has to work or the script stops; one it finds in the
file only warns, because a realm session carries its own. The server runs headless and is reached
over plain TCP:

```bash
# a token every client must present; a non-loopback bind refuses to start without one
export COPILOT_CONNECTION_TOKEN="$(openssl rand -hex 32)"
export COPILOT_HOME=/var/lib/blong/copilot-state
/opt/copilot/current/package/prebuilds/linux-x64/copilot-runtime --server --host 0.0.0.0 \
    --port 4321 --session-idle-timeout 604800
```

```ini
# /etc/systemd/system/copilot-worker.service — the shape copilot-runtime.sh writes
[Unit]
Description=Copilot runtime for blong-agent
Wants=network-online.target
After=network-online.target
StartLimitIntervalSec=0

[Service]
User=copilot
Group=copilot
WorkingDirectory=/var/lib/blong/workspaces
EnvironmentFile=/etc/blong/copilot-worker.env
ExecStartPre=/usr/bin/test -d /var/lib/blong/workspaces
ExecStart=/opt/copilot/current/package/prebuilds/linux-x64/copilot-runtime --server \
    --host 0.0.0.0 --port 4321 --session-idle-timeout 604800
Restart=always
RestartSec=5
TimeoutStopSec=60
UMask=0077
LimitNOFILE=65536
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full

[Install]
WantedBy=multi-user.target
```

- **Keep the port private.** The connection is plaintext JSON-RPC over TCP and the token is sent
  unencrypted, so the port belongs on a private network with a firewall rule naming the realm's
  source addresses — never on a public interface. `--host 127.0.0.1` and a local runtime is the
  developer setup: the `copilot` intent's `laptop` account names `/tmp/blong-agent/workspaces`, so
  start the runtime in that folder before `integration copilot` claims against it.
- **One account per host.** A session lives in the runtime that holds it, and a resume has to reach
  that runtime, so `srv1` and `srv2` are two accounts rather than a pool inside one.
- **The token as a client-side secret.** The account names `runtimeTokenEnv`, which is the _name_ of
  a variable a deployment fills from its own Secret; an account that carries the value itself says
  `runtimeToken` instead. A token pasted into `runtimeTokenEnv` resolves to nothing — the client
  looks for a variable with that name — and the runtime answers `AUTHENTICATION_FAILED`, which is
  why the client refuses an account with no token on a remote endpoint and names the field rather
  than the value. The model key travels separately, as `apiKeyEnv`.
- **A check before believing it:** `blong-dev call engine.account.check --payload.account=srv1`
  answers `{reachable, kind: 'copilot', mode: 'native', tools}` after a ping, and
  `{reachable: false, error}` when the runtime does not answer — the reason travels with the
  verdict, because a refused token, a missing token and a dead host otherwise read the same. Two
  things about that command: the option is `--payload.account`, because everything else on the line
  is the command's own flags, and the call must name the run it asks. The method is the engine
  adapter's, and `gateway/engine/engine.account.check.ts` is what publishes it — a path nobody
  serves answers `Not Found`, or `gateway.mleUndecoded` when the params arrive encrypted, which
  reads as a cipher problem and is a missing route.

```yaml
# .blong_callrc beside this file — git-ignored, because it carries a password. It is what makes the
# call reach the local run, and `route` is what keeps `engine.*` from falling through to another
# file's server.
server:
    local:
        url: http://localhost:8080
        username: testAdmin
        password: testPassword
route:
    engine.: local
```

```bash
blong-dev call engine.account.check --payload.account=srv1
```

`--target http://localhost:8080` names the same run without a file, but it carries no credentials of
its own: the login then has to come from the file's top-level `username`/`password` or from
`MLE_USERNAME`/`MLE_PASSWORD`.

Without a target or a route the command falls back to the only server the repository's own rc
declares, which is a deployment that has no such method — and its refusal is the same
`gateway.mleUndecoded`.

### The rest of the host

`copilot-runtime.sh` gives the host a runtime; `blong-host.sh` gives the same host what blong itself
needs to run against it. The split is the privilege boundary: only the root phase needs root, and
the script re-executes itself as the dev user for the rest, so one command provisions a host.

| What                                      | Why                                                                                     |
| ----------------------------------------- | --------------------------------------------------------------------------------------- |
| `podman`, `catatonit`, `netavark`         | a rootless engine for the cluster. `catatonit` and `netavark`+`aardvark-dns` are only   |
| `aardvark-dns`, `uidmap`                  | Recommends of podman: without the first every start fails with `lookup init binary`,    |
|                                           | without the second podman falls back to CNI and a k3d agent cannot resolve its server   |
| subordinate ids, lingering, podman socket | rootless mapping, a user manager that outlives a logout, and the socket k3d reaches     |
| `cpuset` delegated to `user@.service`     | rootless k3s refuses to start without it: `failed to find cpuset cgroup (v2)`           |
| `k3d`, `kubectl`                          | the cluster, and the client of the k3s it runs                                          |
| `nvm` + Node 24, `@microsoft/rush`        | the framework and the monorepo                                                          |
| the clone in the workspace root           | a remote account's `workspaceRoot` **is** the session's workspace: the agent clones and |
|                                           | pulls into it (`@@D-978`)                                                               |

```bash
# root phase, then the user phase as the invoking user
sudo BLONG_HOST_USER=copilot BLONG_CLONE=/var/lib/blong/workspaces \
    bash realm/blong-agent/blong-host.sh --hindsight http://192.168.8.100:8888

bash realm/blong-agent/blong-host.sh --check     # the same checks, changing nothing
```

`--hindsight` is what makes the hosts share one memory index: each host runs its own cluster,
because the integration back ends publish fixed host ports, but the semantic index is a derived
cache of a markdown tree every clone carries, so one bank serves all of them. It is written to
`~/.hindsight_rc` (never over a hand-written `hindsight:` block) and, in the root phase, it inserts
an egress allowance for that address **above** the LAN deny `copilot-runtime.sh` installs — ufw
matches in rule order, so an appended rule would never be reached.

Two k3d scripts sit beside it, adopted from a developer host so a new host needs no hand-written
cluster:

```bash
bash realm/blong-agent/k3d-create.sh     # this host's cluster, then the manifests and the gate
bash realm/blong-agent/k3d-up.sh         # after a restart: start the nodes and re-seed
```

Both take the cluster name as the first argument (`dev-cluster` by default), derive the repo from
their own location (or `BLONG_REPO`), and export `DOCKER_HOST` at the podman socket — a host with a
rootful docker installed would otherwise have k3d pick docker and fail on `/var/run/docker.sock`.
`k3d-up.sh` exists because `k3d cluster start` can leave a node in `Created`: its ports never come
up, and the init Jobs that seed MinIO, Redis, Kafka and Vault stay `Complete` while their data is
gone, so it starts the node and re-runs the Jobs.

The lightweight Prometheus deployment is one of the backends in `test/integration/`
(`prometheus-deployment.yaml`), so both scripts apply it with the rest of the integration matrix in
the `blong-integration` namespace: a 1-minute scrape interval, 7-day retention on a 1Gi PVC, and
Kubernetes pod discovery for pods annotated `prometheus.io/scrape="true"`. The host mapping
`9090:30035` publishes it at `http://localhost:9090`. Clusters created before that mapping existed
need `k3d-create.sh --recreate` (or the port mapping added to the cluster). A suite can instead
bring Prometheus with its own `BlongDeployment` by setting `spec.services.prometheus: true`.

Driving a host over ssh needs `bash -lc`, because a non-login shell reads neither `.bashrc` nor
`.profile` and so sees neither `~/.local/bin` nor `DOCKER_HOST`.

## Session export

A **native Copilot** session is recorded by the runtime as JSONL under
`COPILOT_HOME/session-state/<engineSessionId>/events.jsonl` beside `workspace.yaml`. That log holds
reasoning, tool payloads, permissions, hooks and usage telemetry as well as the conversation; the
export renders only the conversation — user and assistant text plus `askHuman` questions and answers
— with a statistics summary, and excludes reasoning and tool traffic (`@@D-1263` `@@D-1264`
`@@D-1265`).

- **Portal** — the Agent sessions browse table selects a row (`selectionMode: 'single'`) and enables
  the `Download markdown` toolbar button (`@@D-1268`). It calls `agent.session.export` with
  `{sessionId}`, which reads the row with `agent.session.get`, requires `engineMode === 'native'`,
  an `engineSessionId` and a `copilot` engine account via `engine.account.check`, reads the events
  through `engine.session.events`, and returns `{filename, content, contentType, sessionId}`. The
  toolbar's generic `download` flag turns that result into a file download (`@@D-1267`). Step-engine
  sessions and non-copilot accounts are refused with `agentSessionExportUnsupported` (400); a
  missing row is `agentSessionNotFound` (404). The capability is granted as `agentSessionExport` in
  `agentManage`, `agentMaintain` and `agentView`.
- **CLI** — `blong-dev session list` and `blong-dev session export <id|prefix|dir|path>` read the
  state directory directly on the host that holds it (`--home`, else `COPILOT_HOME`, else
  `~/.copilot`). The CLI uses the same renderer from `@feasibleone/blong-lib/copilotSession`;
  `export --latest` and `--out <file>` support scripts, while a bare `export` on a terminal offers a
  numbered selection.
- **Runtime read** — `engine.session.events` (`engineSessionEvents` in
  `core/blong-gogo/src/adapter/server/engine/engineSessionEvents.ts`) calls `copilotSessionEvents`
  in `core/blong-gogo/src/agent/agentCopilot.ts`: it reuses an open session or resumes one to
  observe it, reads `getEvents()`, and disconnects only what it opened — never sending a prompt or
  deleting the session.

## Running it

```bash
# the schema
blong ./index.ts upgrade

# a developer's loop
blong ./index.ts dev

# the tests: ticket, session, workspace, recovery and native groups
CI=1 blong ./index.ts integration

# the same, with the Copilot accounts: `srv1`, `srv2`, and a runtime started by hand as `laptop`
# (the account names `AGENT_ENGINE_API_KEY`; a run without it reaches the runtime and fails the model)
AGENT_ENGINE_API_KEY=… CI=1 blong ./index.ts integration copilot

# the isolated plan lifecycle against a scripted BYOK provider and the real runtime
blong-dev test byok.test.ts
```

`agent.http` plays the same calls by hand through `blong-dev proxy`.

## The isolated BYOK lifecycle

`byok.test.ts` runs a plan from draft to review without a real model, Slack workspace, GitHub
repository, Hindsight service or production database. It starts the real `copilot-runtime` against a
scripted OpenAI-completions simulator, drives a plan channel through the chat realm's Slack listener
and simulator as a signed person, and asserts both the lifecycle and what could not have been
reached.

### The runtime binary and the skip

`server/test/copilotRuntime.ts` resolves the runtime binary in order: `COPILOT_RUNTIME_BINARY`, the
harness installed at `/opt/copilot/current/package/prebuilds/<platform>/copilot-runtime`, then the
`@microsoft/copilot-sdk-<platform>` prebuild. When none is installed the tap entry reports an
explicit skip and runs nothing on a developer machine; on CI it fails instead, so a runner that lost
the binary cannot pass silently. The spawned process is bound to `127.0.0.1` on a free port with
`--headless --no-auto-update --no-auto-login`, a temporary `COPILOT_HOME` and `HOME`, and a per-run
`COPILOT_CONNECTION_TOKEN`.

### The stage

`server/test/byokStage.ts` creates a temporary root with a fresh `repo` (a git repository on `main`
with `rush.json`, root memory headers and the repository's skills symlinked), `home` and
`copilot-state` directories, and a unique MySQL database named `blong_agent_byok_<hex>`. Environment
overrides under the trailing `byok` intent point the realm at that database and schema, and the
temporary repo's `.blong_callrc` routes the plan, ticket, chat and agent calls to the test gateway.
Teardown drops the database and removes the root. `verifyStageIsolation` asserts that no config file
is reachable above the temporary repo or home and that no production address appears in the rc.

### The simulator and the scenario

`server/test/byokSim.ts` serves `/v1/chat/completions` (JSON and SSE), `/v1/models` and nothing
else, recording every request and response. `server/test/byokScenario.ts` scripts the turns: ask the
scope question, write `plans/greeting/plan.md` and run `blong-dev plan draft`, ask for approval on
the draft ticket, run `blong-dev plan init --no-claim` and commit the memory entries, claim the plan
on the execution prompt, ask the checkpoint question, read and close the task, write the feature,
run `plan sync` and commit it, then release the plan. Each turn reads the real tool result and throws
a clear error naming the request when the expected tool or output is absent.

To add or change a turn, add a function to `turns` in `createByokScenario`, read what you need from
`request.lastToolResult` and `state`, and return `{toolCalls}` or `{text}`. The scenario is stateful
only through `state`, which the test also reads at the end to assert the phase reached.

### The group and the guarantees

The `byok` intent in `index.ts` wires `test.agent.byok` (`server/test/test/testAgentByok.ts`), the
chat realm with its Slack simulator, and a `byok` engine account whose `workspaceRoot` is the
temporary repo. The test creates the plan channel through the real chat API, posts signed Slack
deliveries as a person, clicks the prompt cards the realm actually posted, and reads the recorded
messages and topics.

It proves that a chat session takes its workspace from its engine account's `workspaceRoot` (the
plan-channel workspace rule), that the draft is an unmirrored `blong-ticket` ticket in `backlog`,
that approval creates the task and decision entries from the test database's counter and commits
them with `plan: greeting #<ticketId>`, and that the same session continues into execution: the
ticket moves `inProgress` with `plan-host:byok` and the account login, then to `review` with the host
tag and assignee cleared, the feature is committed, the runtime's events include real `bash` and
`askHuman` tool executions, and the BYOK requests carry the `byok-sim` model and the `bash`,
`askHuman` and `finish` catalogue. GitHub tokens and CI endpoint variables, the runtime's Hindsight
switch and any production URL are asserted absent — the runtime is started with an allowlisted
environment (OS shell variables only) so nothing the runner exports leaks in — no remote exists in
the temporary repo, and the test database's counters are read directly.
