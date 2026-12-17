# Todo — test/blong-int-kustomize

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`test/blong-int-kustomize`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-319 — The runbook should not wait for an answer when it has no terminal

> _2026-10-11 · test/blong-int-kustomize · open · sha256:ea2910d015af_

cycle run with no --cluster asks whether to create one and waits for a y/N. Piped into a log or run
under CI with no TTY that looks like a hang: no output, no children, an idle event loop, and nothing
says a question was asked. The machine half should either refuse with a sentence naming --cluster,
or read the default from the environment the way it reads other settings, so a headless run either
works or fails visibly.

## Done

### T-443 — Run the local deploy cycle against the operator

> _2026-10-27 · test/blong-int-kustomize · done · sha256:74b258e1f9a4_

Make the k3d runbook accept a suite scenario and artifact name, then run the local cycle from
realm/blong-sport with SUITE_ENTRY=./index.ts. Fix what the run finds, commit the generated
system/kustomize/base, and verify the CR is Ready, the migration Job is Complete, the portal answers
and the login round trip works.

Done: the runbook takes SUITE_SCENARIO and ARTIFACT_NAME, the option test runs, and the local sport
deployment is Ready from the published artifacts. The runs found and fixed the CRD's undeclared
portal TLS/annotations, the missing database, party/sport test seeds forced into upgrade, and the
runbook waiting on the oldest failed migration Job. The suite deploy returns done:true;
system/kustomize/base is generated and local/ is ignored.
