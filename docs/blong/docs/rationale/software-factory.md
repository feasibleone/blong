# Why the factory is included

"Batteries included" describes a framework that ships the parts a product needs: a router, a
database layer, an auth stack, a UI kit. Blong ships those, but shipping them is not what makes the
difference. What makes the difference is that the parts are **enough to build the tool that builds
the product** — so the framework's own development runs on itself, and the loop closes.

A software factory is the unglamorous name for that: plan, implement, test, review, release, and
learn — running in one repository, with an agent doing the middle and a person at both ends. It is
not a metaphor. The pipeline that gates a change to Blong, the cluster a release lands on, the pages
that show a session, and the agent that works a ticket are the same framework's output.

## Full stack means full loop

A framework that stops at the API can host an agent that writes API code, and nothing more: the
agent produces a patch and a person does everything else. Blong's stack reaches past the API — a
[gateway](../concepts/gateway.md), [orchestrators](../concepts/orchestrator.md),
[adapters](../concepts/adapter.md), a [schema layer](../concepts/schema-sync.md), a
[browser realm](../concepts/browser-ui.md) with its own model system, and a
[deployment path](../concepts/kustomize.md) that generates a kustomize tree from the same
declarations. Because all of it is one codebase with one test runner and one report, an agent
working in it can be given the _whole_ loop rather than a slice of it: it can write a handler, run
the suite that covers it, open the pull request, read the report the pipeline publishes, and go back
to the next ticket with that evidence in hand.

That is the difference between a code assistant and a factory. The assistant's output is text; the
factory's output is a **merged, tested, released change** with a record of how it happened.

## The properties that make it work

Four decisions separate this from a demo where an agent edits a file:

- **The transcript is a record, not a client's memory.** Every turn is published before anybody
  reads it, so a run can be watched while it happens, replayed after it happened, and asserted on in
  a test. A change nobody can audit is not a change a factory may ship. See
  [agent session](../concepts/agent-session.md).
- **The agent's reach is declared, not requested.** A deployment offers a runtime the tools it may
  call — asking a person, saying it is finished — and the shell is a switch, not a prompt. Removing
  a tool is what makes "this deployment cannot run commands" true. See
  [the agent engine](../patterns/agent-engine.md).
- **Memory compounds.** Frictions, decisions, todos and answered questions are written into the
  repository and indexed by meaning. The next session starts with what the last one cost, which is
  the only way a loop improves instead of repeating itself. See [memory](../concepts/memory.md) and
  [the memory pattern](../patterns/memory.md).
- **The pipeline is the arbiter.** A model's opinion of its work does not count; the suite, the
  report, the visual gate and the reviewer do. The factory's answer to "is it done" is the same
  answer a person would get. See [the CI report](ci-report.md) and
  [deployment](../patterns/deployment.md).

## What is not factored yet

The factory is provisioned by a person today. A dev host is prepared by a script — podman, k3d,
kubectl, Node, a cluster with the integration back-ends on fixed ports — a runtime is installed on
each dedicated host with a token, and the Hindsight container is started by hand. The loop _runs_ on
that infrastructure; it does not yet _create_ it.

The next step is to factor the factory: the same declarations that generate a suite's kustomize tree
should describe the agent deployment, the memory bank, the runtimes and the per-change environments,
so a loop is created and thrown away by the pipeline it is part of. That is the difference between a
factory that exists and a factory anyone can order — infrastructure as code, running fully in
Kubernetes, with the same intents and the same images.

## Where the person stays

Autonomy is a budget, not a goal, and three places in the loop are deliberately outside it:

- **Initiating.** A plan is approved before an agent works it. What to build is a decision about
  what matters, and a model has no standing to make it.
- **Deciding.** A question the model cannot infer parks the run and reaches a person in chat. The
  answer may take minutes or hours; the session is cold-safe, and the work resumes where it stopped.
- **Reviewing.** A pull request is read and merged by a person. The factory makes that review cheap
  — a report, a diff, a trace of the step that failed, a transcript, a memory entry — but it does
  not remove it.

Everything between those three is the agent's, and the boundary is enforced by the deployment rather
than by the prompt. That is the honest claim: not that the factory runs itself, but that it runs
everything it is allowed to and asks for the rest.
