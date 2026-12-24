# Rationale — realm/blong-ticket

The problem a plan starts from and the design intent behind it, kept after the plan is released.
Entries here concern `realm/blong-ticket`; anything cross-cutting belongs in the repository-root
memory.

## Planned

### R-013 — Ticket board — backlog as a state on a left rail

> _2026-12-21 · realm/blong-ticket · planned · sha256:f2b96698ab08_

**The problem.** `ticketBoardPage.tsx` loads the rail with `ticket.ticket.find({backlog: true})`,
which `adapter/db/ticketTicketFind.ts` implements as `sprintId IS NULL`. A ticket created in the
portal has no sprint, so it lands in the rail regardless of its `stateId`; meanwhile
`boardColumnsOf` filters only `failed` from the workflow states, so `backlog` is drawn as a column
as well. The rail is rendered after the grid and styled with a left border, placing it on the right.
Dropping between the grid and the rail writes `sprintId`, while dropping between columns writes
`stateId`, so the rail is not a state view at all.

**What we are building.** `realm/blong-ticket` keeps the board's arithmetic in
`src/pages/ticketBoard.ts` and its drawing in `src/pages/ticketBoardPage.tsx`. The rail becomes a
list of tickets whose `stateId` is `backlog` (across sprints), the grid draws the other workflow
states, the `backlog` and `failed` states are hidden from columns, the rail is placed first in the
board layout, and all board drags write `stateId` through `boardAllows`. The Playwright spec, unit
tests, fixture, screenshots and the ticket pattern document are updated to match.

Planned in [#589](https://github.com/feasibleone/blong/issues/589).

## Implemented

### R-031 — Working on tickets — implementation plan

> _2026-12-05 · realm/blong-ticket · implemented · sha256:b0842596cf61_

Implemented: 2026-12-12

**The problem.** Three things disagree, and each one makes the next impossible.

**What we are building.** One vocabulary: `stateId` maps to `status.name` through a single table,
`externalState` keeps the open/closed truth it already holds, and the mirror carries the status in
both directions. One board: the lanes are a field the reader picks — the `plan-host:<host>` tag by
default — with a multiselect over the values present. One entry point for work: adding `plan-host:`
to a ticket (in the portal's chips field, or as a label on GitHub) is the assignment, and the host
that owns it claims the ticket when it is free and off-peak, starts a session with the deployment's
prompt, marks the ticket In progress, and records the account's GitHub login as the assignee.
`blong-dev plan claim` builds `plan.md` from the ticket and `release` puts it In review, so the
agent's path through the work is the plan tooling rather than the API.

Planned in [#447](https://github.com/feasibleone/blong/issues/447).
