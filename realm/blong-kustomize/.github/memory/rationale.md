# Rationale — realm/blong-kustomize

The problem a plan starts from and the design intent behind it, kept after the plan is released.
Entries here concern `realm/blong-kustomize`; anything cross-cutting belongs in the repository-root
memory.

## Planned

### R-009 — Blong boundary — realms import only the public runtime API

> _2026-12-20 · realm/blong-kustomize · planned · sha256:739e3113a958_

**The problem.** The artifact policy from `#567` keeps development output and browser-only
dependencies out of a deploy tree, and the browser bundle guard keeps server-only modules out of
portal builds. It deliberately stopped short of the platform closure: the current policy lets every
platform package travel in every suite artifact, and `linkFramework` was removed before it could
make that closure image-provided. Realm and suite code therefore imports `@feasibleone/lukaot`,
`@feasibleone/blong-lib`, `@feasibleone/blong-mock`, `@feasibleone/blong-chain`,
`@feasibleone/blong-template`, `@feasibleone/blong-mle`, and the `blong-gogo` CLI entry directly.
Those are runtime internals or build inputs, not the realm API, so they stay in the artifact walk
and let accidental dependencies pass tests while only failing at a missing module in deployment.

**What we are building.** A public boundary where `@feasibleone/blong` is the single framework
package an artifact resolves. It gains the vocabulary declaration helpers, server-only log helpers,
and the small pure helpers currently borrowed from `blong-lib`; the runtime injects the remaining
helpers through `lib` (including `sqlDateTime`, `cipherPair`, and the three model helpers from
`blong-mock`). Realm and suite packages import only `@feasibleone/blong`; a source guard enforces
it. The deploy policy excludes the platform closure from suite artifacts and `fill.ts` links only
`@feasibleone/blong` from the framework image. Browser-only framework packages remain build inputs
and are excluded from server artifacts.

Planned in [#577](https://github.com/feasibleone/blong/issues/577).

### R-016 — Suite artifacts carry only what they run — platform packages and dev files out of the zip

> _2026-12-20 · realm/blong-kustomize · planned · sha256:52f7157e063a_

**The problem.** `rush deploy --scenario sport` produces a 769 MB tree and the `agent` scenario 761
MB. The largest categories are dev/test output (`296 MB` sport, `248 MB` agent: `.tap`,
`.ci-report`, `.playwright`, `.github/memory`, `test/`, stories, `rush-logs`), the full npm closure
(`292 MB` / `274 MB`, dominated by `mermaid` 123 MB and `primereact` 62 MB plus React and diagram
libraries), and `dist/` trees for packages whose bundles are not served (`kustomize` 56 MB in both
artifacts, `chat` 57 MB in `agent`). Six projects the image already carries (`blong`, `blong-chain`,
`blong-lib`, `blong-mock`, `blong-template`, `lukaot`) are copied again with their npm trees, and
the image itself carries 1 GB of `.tap` output from the same unfiltered copy. The published
`sport.zip` grew from 46.8 MB on Oct 28 to 81.2 MB on Nov 30 as realms were added. The Vite builds
for both portals emit a 10.7 MB `typebox-codegen` chunk and a `Watch` chunk because `load.ts` places
`watch` in the shared platform map and `Watch.ts`'s `const codeGen` specifier is folded by the
bundler despite `@vite-ignore`.

**What we are building.** One artifact policy in `tools/blong-dev` derives each deploy scenario's
`projectSettings`: every local project excludes the platform packages (the image's deploy closure),
the shared dev/test path globs, and the browser-only dependency names; only the scenario's main
portal keeps `dist/`, with `blong-kustomize` keeping it for the operator scenario. `fill.ts` links
the image's platform packages into the artifact root `node_modules` so the artifact resolves them
from `/opt/blong/common/deploy` instead of carrying copies. Deployed manifests drop
`devDependencies`, and an audit command fails a tree that leaks anything. The browser loader stops
shipping `Watch`, and `defineBlongViteConfig` gains a build-time inventory guard that fails on
server-only or test modules.

Planned in [#567](https://github.com/feasibleone/blong/issues/567).

### R-032 — Node watch for deployed processes — spec.node.watch in BlongDeployment

> _2026-12-13 · realm/blong-kustomize · planned · sha256:ba79dc238640_

**The problem.** Every deployed suite process runs the image's `ENTRYPOINT`,
`node /opt/blong/common/deploy/core/blong-gogo/bin/blong.ts`, with `args` carrying the suite entry,
the intents and the profile flags (`suiteArgs`, `realm/blong-kustomize/generator.ts`). Nothing in
the declaration can put `--watch` on that node process. `NODE_OPTIONS=--watch` is not a substitute:
on the image's Node 24.22 the option is accepted but the entry never runs (probed with a file that
only writes a line — it never did). A hand-edited manifest is reverted by the next operator pass
because the tree is regenerated from the CR each time.

**What we are building.** One `node` settings object, in the three places the deployment model
already keeps parallel fields: `kustomize.deploy.node` in the realm/suite config, `spec.node` in the
`BlongDeployment` (and its CRD), and `node` in `IPlanOptions`/`IDeploymentPlan`. It carries one
property today, `watch`, and is an object rather than a bare boolean so `--watch-path`, a memory
ceiling or another node flag lands beside it without a second top-level field. The generator writes
`command: ['node', '--watch', FRAMEWORK_BIN]` on the `blong` container of every suite Deployment and
on the operator's own container when `node.watch` is true; the CR and the example leave `node` out
when it is not configured, so `undefined` keeps its ordinary "nothing was declared" meaning and the
behaviour defaults to false. The four deployments in `.github/deployments.json` set
`node: {watch: true}`.

Planned in [#511](https://github.com/feasibleone/blong/issues/511).

## Implemented
