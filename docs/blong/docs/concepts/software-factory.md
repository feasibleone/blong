---
sidebar_position: 4
---

# Software factory

Blong is a framework that closes the loop it is built with: the same repository that defines a
solution also plans, implements, reviews and releases it, with an agent doing the middle of that
work and a person at both ends. The picture below is the whole cycle — not a workflow the framework
describes, but the one its own development runs on.

<ArchifyDiagram slug="software-factory" title="The software factory — one loop, four hosts, two
tokens" height="760px" posterLight={require('./img/diagrams/software-factory-light.png').default}
posterDark={require('./img/diagrams/software-factory-dark.png').default} />

## The loop in five beats

1. **Plan.** A person writes a plan; `blong-dev plan` mirrors it into a GitHub issue and opens the
   chat channel the work will be discussed in. See [plan tracking](../patterns/planning.md).
2. **Work.** The plan's issue appears on the session page, a session is started — from that page or
   from the composer — and the realm hands one ticket to one runtime, which owns the loop. See
   [agent session](agent-session.md) and [the agent engine](../patterns/agent-engine.md).
3. **Ask.** A decision the model cannot infer parks the run in chat, minutes or hours before anyone
   answers. The transcript shows both halves of that wait. See [session](../concepts/sessions.md).
4. **Deliver.** The work leaves as a branch and a pull request; the pipeline answers with an image,
   a report and a diff, and with a trace of the step that failed. See
   [deployment](../patterns/deployment.md) and
   [why the CI report is one document](../rationale/ci-report.md).
5. **Remember.** Every friction, decision and outcome is written into the repository's memory and
   indexed for a search by meaning. See [memory](memory.md) and
   [the memory pattern](../patterns/memory.md).

## What makes it a factory rather than a pipeline

- **It plans itself.** The plan format is a repository convention, the issue is its shared copy, and
  the same file drives the memory tasks an agent works through.
- **It implements itself.** The agent is a Blong realm — its sessions, tools and transcript are
  handlers, adapters and a model page, not a separate product. See
  [agents developing agents](../rationale/agents-developing-agents.md).
- **It tests and releases itself.** The pipelines that gate a change are the ones in this
  repository, and the cluster a release lands on is one the same tooling can generate. See
  [kustomize](kustomize.md).
- **It explains itself.** The docs, the diagram register and the reports site are build outputs of
  the same loop.

The why, the boundaries of autonomy and what is still manual are in
[the factory rationale](../rationale/software-factory.md).

## The picture is bigger than one machine

| Part                         | Where it runs                        | What it is                                                                  |
| ---------------------------- | ------------------------------------ | --------------------------------------------------------------------------- |
| The agent deployment         | k3d dev-cluster, in podman           | `blong-agent` with MySQL and Kafka, one worker and one feed                 |
| The integration suites       | each host's own k3d cluster          | MySQL, Kafka, Keycloak, Vault, MinIO, MongoDB on fixed host ports           |
| The CI cluster               | k3d inside the runner                | created per run, thrown away after the kustomize E2E                        |
| The agent runtimes           | a dedicated host each                | a Copilot runtime reached over its own token, with a workspace of its own   |
| The memory bank              | one Hindsight container, shared      | a derived index of the tree, so any host answers with what the others wrote |
| The local model              | Ollama on a laptop's RTX 4080        | `qwen3.5:9b` behind the same OpenAI-compatible account as any other model   |
| The hosted models            | DeepSeek, one key per account        | `deepseek-flash` for agentic work; thinking mode is the account's business  |
| The pipelines and the record | GitHub                               | Actions, issues, the registry and the pull request that ties them together  |
| The visual gate              | Chromatic, published by the pipeline | the stories a change would visibly break                                    |
| The trace of a failed step   | a published Playwright trace         | what a person opens when a suite or an E2E step went red                    |
| The chat channel             | Slack, one per plan and `#blong-ask` | where a question reaches a person who is not at the keyboard                |
