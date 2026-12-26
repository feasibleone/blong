# Todo — suite/blong-suite

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`suite/blong-suite`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-633 — The suite database needs its schema, then its admin

> _2026-11-10 · suite/blong-suite · open · sha256:f6b8b16a5238_

blong-suite exists in the dev MySQL with no tables: the suite was once deployed with a MySQL of its
own, which was removed, and it now points at the shared instance while its pods read a database
nothing has created. A proper redeploy should let the migrate and fill jobs create the schema under
the release intent, after which the operator's own account (admin) has to be created there too,
because the release seeds declare roles and capabilities but no users.

### T-1611 — Enable passkey login in the reference suite configuration

> _2026-12-26 · suite/blong-suite · open · sha256:65e6d4eb211e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

In `suite/blong-suite/browser.ts` set `login: {passkey: true}` in the default browser config and in
`suite/blong-suite/server.ts` enable `login.passkey` in the default server config with the
relying-party values derived from the request for local development; document in the passkey pattern
that a deployed portal sets explicit `rpId`, `origins` and `rpName` for its public hostnames.
Confirm the generated k8s tree still renders and no unrelated config key is added.

- verify: `cd suite/blong-suite && blong-dev lint`

## Done

### T-600 — The blong namespace has no process or path in the suite

> _2026-11-02 · suite/blong-suite · done · sha256:a6675fdeeefe_

The `blong` namespace has no process and no ingress path in this suite, so its pages are drawn but
unserved. The browser bundle carries the realm (the Observe menu comes from it), the plan's realms
are `core`, `access`, `marine` and `login`, and the generator writes `/rpc/<deployment>` only for a
deployment named after its namespace; `POST /rpc/blong/flow/find` through the portal host therefore
falls to `/`, reaches the portal's pod and answers `connect ECONNREFUSED 127.0.0.1:9455`. Decide
which way: give the realm a process and a path (`blong: {}` in the `k8s`, `upgrade` and `release`
realm lists, which adds a fifth pod), or drop the Observe pages from this suite's menu. Verify with
the proxy: `blong-dev proxy --port 8097 --target https://marine.feasible.one` then
`POST /blong/flow/find`.

Implemented as D-833: the realm declares itself attached to core, so the plan writes its layers onto
that deployment, labels the pod for the blong namespace, publishes services/blong.yaml and routes
/rpc/blong there; the monolith needs no case of its own. A deployment still has no semantic-log
service to point the adapter at (T-645).

### T-1136 — Set node watch in the suite deployment and regenerate its tree

> _2026-12-13 · suite/blong-suite · done · sha256:ea4df475005b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/511).

The suite's config lives in `server.ts` (its `index.ts` re-exports it), so the edit is there.
Regenerate from `suite/blong-suite` with the same command; the tree gains the flag on every process
Deployment it writes, because the setting is plan-wide.

- verify: `grep -rn -- '--watch' suite/blong-suite/system/kustomize/base/deployments/` and
  `grep -n 'watch: true' suite/blong-suite/system/kustomize/example/blongdeployment.yaml`

suite server config sets node watch; all five process Deployments and example regenerated
with --watch and spec.node.
