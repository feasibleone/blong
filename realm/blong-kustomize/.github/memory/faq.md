# FAQ — realm/blong-kustomize

Questions asked of the semantic index, the answer found and the evidence behind it. Entries here
concern `realm/blong-kustomize`; anything cross-cutting belongs in the repository-root memory.

## Open

## Answered

### Q-009 — Validate handler folder structure discovery logging layers activated?

> _2026-12-11 · realm/blong-kustomize · answered · sha256:c5a30eac66c2_

Asked: 2026-12-11 — "validate handler folder structure discovery logging layers activated"

Answer: One gap in three parts; design in https://github.com/feasibleone/blong/issues/485.
Placement: a handler is two folders deep, and a file at a layer root registers under a one-word
name, traced only by the plain-module error line in Watch. Shape: layerProxy awaits a
model/schema/api/validation definition without validating the result. Discovery: layer folders load
regardless of intent, so gating is a port-level fact (@@T-366@core/blong-gogo), and the browser
skips a group its config does not name (@@F-569@realm/blong-access). The plan adds a placement
table, a shape check, a discovery ledger, one discovery.summary per process and kukum audit check;
this records the diagnosis, not landed behaviour.

Evidence: @@F-447 (0.781) @@F-569 (0.705) @@T-265 (0.702) @@F-527 (0.693) @@F-421 (0.686) @@D-439
(0.680) @@D-554 (0.672) @@F-791 (0.652)

Certainty: 0.85

Confirmed: yes — read Watch.ts, load.ts, layerProxy.ts and Registry.ts; ran a probe suite that
registered handler groups under the cli, upgrade and integration intents
