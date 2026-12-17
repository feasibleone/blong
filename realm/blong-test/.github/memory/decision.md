# Decisions — realm/blong-test

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`realm/blong-test`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-578 — Test runs server groups come from suite config

> _2026-10-18 · realm/blong-test · active · sha256:766295aed1c2_

The test runner used to hardcode the access groups, so a scaffolded realm could not start its own
group. The allowlist is now read from testRealm.testRun.serverGroups, and the dispatch imports every
/\.test$/ group so the runner's proxy can resolve it. The template sets its own group in dev,
integration and test-ui, and seeds testRunServer for Admin.

## Superseded
