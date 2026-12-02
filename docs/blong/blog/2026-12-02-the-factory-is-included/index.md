---
slug: the-factory-is-included
title: 'Factory included: a full stack is a full loop'
authors: [kalinkrustev]
tags: [blong, design, tooling, ci]
---

"Batteries included" was the 2000s promise: the framework ships the parts you would otherwise
assemble. Blong ships those parts, and then something a framework rarely gets to ship — the factory.
The repository that defines the framework also plans its own work, hands it to an agent, tests it,
publishes the evidence, and remembers what it cost. This post is about that claim, the picture that
makes it honest, and the part of it that is still a person running scripts to provision the factory.

<!-- truncate -->

## The pun is the point

A factory-included product does not just have all the pieces in the box; it can build the thing that
builds the product. That is what a full stack means here. A framework that stops at the API can host
an agent that writes API code and stops there: the agent produces a patch and a person does
everything after it. Blong's stack reaches past the API — gateway, orchestrators, adapters, a schema
layer, a browser realm with its own model system, and a deployment path that generates a kustomize
tree from the same declarations — so an agent working in it can be given the _whole_ loop.

It writes a handler, runs the suite that covers it, opens the pull request, reads the report the
pipeline publishes, and carries that evidence into the next ticket. The output is not text. The
output is a merged, tested, released change with a record of how it happened.

<ArchifyDiagram slug="software-factory" title="The software factory — one loop, four hosts, two
tokens" height="760px" posterLight={require('./img/diagrams/software-factory-light.png').default}
posterDark={require('./img/diagrams/software-factory-dark.png').default} />

The map opens: click a node to focus its neighbourhood, or use the views to follow one route at a
time. The same drawing, with the prose that names every part, is on
[the software factory page](/docs/concepts/software-factory), and the reasoning behind it is in
[the rationale](/docs/rationale/software-factory).

## Four properties, not one demo

What separates this from "an agent edited a file on my laptop" is not the model. It is four
decisions the framework already had to make for its own reasons:

- **The transcript is a record.** Every turn is published before anybody reads it, so a run can be
  watched while it happens, replayed after, and asserted on in a test. A change nobody can audit is
  not a change a factory may ship.
- **Reach is declared.** A deployment offers the runtime the tools it may call — asking a person,
  saying it is finished — and the shell is a switch. Removing a tool is what makes "this deployment
  cannot run commands" true, rather than a hopeful prompt.
- **Memory compounds.** Frictions, decisions and answered questions are written into the repository
  and indexed by meaning. The next session starts with what the last one cost.
- **The pipeline is the arbiter.** A model's opinion of its work does not count. The suite, the
  report, the visual gate and the reviewer do — and they answer the same way for a person.

None of that is agent-specific. It is what a framework needs anyway to be observable, testable and
deployable; the factory is what happens when those properties are turned on the development of the
framework itself.

## The factory is not factored yet

Honesty is part of the pitch. Today the factory is provisioned by hand: a script prepares a dev host
— podman, k3d, kubectl, Node, a cluster with the integration back-ends on fixed ports — a runtime is
installed on each dedicated host with its own token, and the memory bank is a container started by a
person. The loop _runs_ on that infrastructure; it does not yet _create_ it.

The next step is to factor the factory: the same declarations that generate a suite's kustomize tree
should describe the agent deployment, the memory bank, the runtimes and the per-change environments,
so a loop is created and thrown away by the pipeline it is part of. Infrastructure as code, running
fully in Kubernetes, with the same intents and the same images. Until then the picture has a corner
labelled "manual", and pretending otherwise would be the kind of claim the rest of this repository
works hard to avoid.

## The person is still in the loop

Autonomy is a budget, not a goal. Three places are deliberately outside it:

- **Initiating** — a plan is approved before an agent works it. What to build is a decision about
  what matters.
- **Deciding** — a question the model cannot infer parks the run and reaches a person in chat. The
  answer may take hours; the session is cold-safe and resumes where it stopped.
- **Reviewing** — a pull request is read and merged by a person, with the report, the diff, the
  trace of the step that failed, the transcript and the memory entry beside it.

Everything between those three is the agent's, and the boundary is enforced by the deployment, not
by the prompt. That is the claim worth making: not that the factory runs itself, but that it runs
everything it is allowed to, and asks for the rest.
