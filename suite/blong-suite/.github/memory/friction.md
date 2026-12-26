# Frictions — suite/blong-suite

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `suite/blong-suite`; anything cross-cutting belongs in the repository-root
memory.

## Open

### F-1054 — Browser compatibility check reports the suite's pre-existing favicon 404

> _2026-12-25 · suite/blong-suite · open · sha256:e616f6f93a62_

The browser-compat-check run against the live suite gateway reports only one error: GET
/s/favicon.ico 404, because suite/blong-suite/index.html links /favicon.ico while public/ contains
only manta.png. This predates the dependency upgrades; no ky or uuid runtime errors were observed.
Left untouched as unrelated to the plan.

## Resolved

### F-792 — The cycle's own cleanup makes the next cycle red

> _2026-11-21 · suite/blong-suite · resolved · sha256:fd1c11c56717_

The developer's cycle (`suite/blong-suite/deploy.sh`) ends with `DROP_SERVICES=1`, which deletes
every workload, claim and Service labelled `part-of=blong-suite` in `blong-services` — including
`mysql`, the service the same script switches off (`SERVICE_OFF=mysql`) for the run it just made.
The next cycle is then red on the runbook's own assertion, which is the _opposite_ of the drop: a
switched-off service's workload is the tenant's to retire, so the runbook fails when
`deployment/mysql` is gone ("mysql was switched off and deployment/mysql is gone with it", D-461).

So a cycle that ends with the drop makes the following run fail before any of its own work is
judged, and the two settings have to be read together to see it: `DROP_SERVICES=0` keeps the state
the next run's switch-off assertion expects, and a run that did drop it needs one `SERVICE_ON=mysql`
run — with `ARTIFACT_URL` set, because `suite deploy` alone has no machine half to publish one — to
put it back. Worth fixing where the two are declared: the drop belongs _after_ the runbook's
judgement of the next run's service, not before it, or the assertion should accept a namespace that
was emptied deliberately.

Fixed where the two settings are declared: deploy.sh no longer conflates the declaration with the
tenant's objects. STOP_NAMING=1 patches the CR so a pass stops asking for the service (the half the
deployment owns), and DROP_WORKLOADS=0 keeps the workload, claim and Service the next cycle asserts
are there (D-461) — so the checked-in cycle is re-runnable. A run that does ask for the drop is told
its next cycle needs SERVICE_OFF unset, and the old DROP_SERVICES=1 is honoured as both halves
rather than silently ignored. Script syntax checked; the cycle itself was not re-run here.
