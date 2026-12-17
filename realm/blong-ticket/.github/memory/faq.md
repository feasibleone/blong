# FAQ — realm/blong-ticket

Questions asked of the semantic index, the answer found and the evidence behind it. Entries here
concern `realm/blong-ticket`; anything cross-cutting belongs in the repository-root memory.

## Open

## Answered

### Q-008 — How does an orchestrator replace the generic CRUD method of a table?

> _2026-12-04 · realm/blong-ticket · answered · sha256:270072dbcc21_

Asked: 2026-12-04 — "how does an orchestrator replace the generic CRUD method of a table"

Answer: It is not replaced from the orchestrator layer: the subject orchestrator forwards the
realm's namespace to the db adapter, whose generic table dispatch answers
{subject}.{object}.{predicate} and fails with 'no operation for' the predicate for anything else, so
a handler of that name in orchestrator/ is never reached. The override belongs in adapter/db/ beside
the tables (the shape blong-feedback uses, @@F-893). A realm that really needs its own layer for the
namespace first gives itself a dispatch orchestrator, as realm/blong-agent does with
agent.agentDispatch.

Evidence: @@F-893 (0.763) @@F-585 (0.757) @@F-598 (0.710) @@T-860 (0.698) @@F-654 (0.692) @@T-385
(0.691) @@F-142 (0.691) @@T-626 (0.664)

Certainty: 0.60

Confirmed: yes — moved ticket.sync.push/pull to orchestrator/ in two file-name shapes and both runs
failed on srv.db(knex): no operation for push/pull in ticket.sync.push; restoring them under
adapter/db/ answered again (41/41)
