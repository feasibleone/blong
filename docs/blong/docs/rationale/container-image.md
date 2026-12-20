# The image, the artifact and the build context

Two things travel to a cluster, and confusing them costs days. The **framework image** carries the
runtime: the loader, the adapters, the realms the framework ships. The **artifact** carries the
suite and the realms it loads, fetched into a volume by the deployer. A handler change therefore
needs a new artifact, an adapter change a new image, and neither shows up until the process that was
running is restarted — the volume keeps serving whatever it already unpacked.

## A deployment is not a publish

`rush deploy` honours each package's `.npmignore` unless the scenario sets
`includeNpmIgnoreFiles: true`, and the option's name reads backwards: the default already _applies_
the ignore files. A publish list answers "what does a consumer of this package need", while a
running suite imports whatever its own modules import — `plan.ts` beside the handler that uses it,
`realm/blong-login/server.ts`, `core/blong/knex.ts`. Those are exactly the files no entry point
names, so the first artifact was one file short per package and nothing failed until a pod imported
the missing module (F-376).

Every deploy config sets the option now — `common/config/rush/deploy.json`, which is the one the
image itself is built under (`rush deploy -p @feasibleone/blong-gogo`), and the scenarios the
artifacts come from. The option is set by the scenario generator rather than hand-maintained, and
`blong-dev artifact check` fails when a scenario loses it.

The other half of the boundary is what a deployed tree carries. The scenarios and checks come from
one policy in `tools/blong-dev` (`src/artifact/artifactPolicy.ts`): every scenario excludes the
common development paths — `.tap`, `.ci-report`, `.playwright`, `.github`, `.rush`, test and story
files — while keeping `includeNpmIgnoreFiles: true` because a package's `.npmignore` is part of what
it means to deploy. `deploy.json` is the framework image scenario and keeps its `dist/` trees; every
other `deploy*.json` excludes browser-only dependencies on the projects that pull them
(`blong-browser`, `blong-realm`, `blong-suite`, `blong-log`) and keeps `dist/**` only on the main
portal. The platform closure — the dependency closure of `@feasibleone/blong-gogo`, including
`@feasibleone/blong` and `@feasibleone/blong-fn` — is excluded from every non-image scenario's
deployed project set and each project's dependency walk; a suite artifact carries only its own
realms, the framework realms it loads and the portal bundle. Each project's `dependenciesToExclude`
lists only packages its own manifest declares, since Rush filters declared direct dependencies only.
At fill time `fill.ts` links `@feasibleone/blong` and `@feasibleone/blong-fn` from the framework root
(`BLONG_FRAMEWORK_ROOT`, default `/opt/blong/common/deploy`), after relativizing the artifact's own
links and keeping the framework links absolute into the image. Those two are the framework packages
realm and suite source (and the carried `core/blong-browser`, `core/blong-server`,
`core/blong-realm` and `tools/blong-log` packages) may import, plus their published subpaths; the
runtime injects the helpers realms used to borrow from `blong-lib`/`blong-mock`/`lukaot` through
`lib`, and a source guard (`tools/blong-dev/src/repo/runtimeImportGuard.test.ts`) fails any other
`@feasibleone/*` import in deployed source. `tools/blong-log` keeps its own copy of the batch wire
format because a suite artifact excludes lukaot, and `pipeline.test.ts` proves the two agree.

`blong-dev artifact sync` writes the `projectSettings` into every `common/config/rush/deploy*.json`
(and `--check` fails when one drifts — it runs in the pre-commit hook, in the `blong-dev` test suite
and as an explicit step in the deploy and kustomize workflows before deploying),
`blong-dev artifact normalize` strips
`devDependencies` from deployed manifests, and `blong-dev artifact check --tree <dir>` audits an
assembled tree for development paths, browser-only packages, stray `dist` trees, missing portal
output and `devDependencies` left in a manifest. The deploy and kustomize workflows run `normalize`
and `check`
before zipping tenant and operator artifacts, so a policy regression fails CI instead of publishing
a larger zip.

The result, measured on 2026-12-20 in the development checkout: after removing test output and
browser-only dependencies, the sport deploy tree went from 1.9 GB to about 93 MB and the agent tree
from 1.6 GB to about 76 MB. Excluding the platform closure and filling with the workspace framework
root leaves the sport artifact at about 66 MB (5,207 files, 11 services) and the agent artifact at
about 65 MB (5,035 files, 12 services), each with the framework packages linked into the framework
root and no platform project; both filled artifacts loaded their server entry and generated their
`k8s` base tree through the framework CLI. The sport portal bundle dropped from 58 MB to 45 MB and
the agent's from 57 MB to 44 MB, with the 10.7 MB `typebox-codegen` chunk and the `Watch` chunk
gone. The framework image's own deploy tree is about 1.3 GB, almost all of it the npm closure the
platform resolves, and it no longer carries `.tap`, `.ci-report`, `.github` or test folders. Browser
bundles are held to the same boundary by the Vite bundle guard: the browser platform no longer
constructs `watch`, and `typebox-codegen`, `Watch` and the server-only stack fail a portal build if
a browser import reaches them.

## `.dockerignore` is not `.gitignore`

Both files list paths to leave out, and they mean different things: git tracks a working tree, while
a build context is what gets sent to the builder. They are also matched by different rules, and that
is what made the first fix miss: podman reads a pattern without a slash against the context root
only, where gitignore reads it at every depth, so leaving out `.vscode-test` left
`ext/rest-fs/.vscode-test` — fifteen downloaded editors, some 15 GB — in the context, with every
package's `node_modules` (9 GB), `.tap` and `coverage` beside it. Only writing the patterns as
`**/…` cured it (F-379). A multi-stage build adds the other half: the builder stage stays behind as
a _dangling_ image, two of them at 26 GB each, on a disk that was 62 GB full before the first
successful run. A prune and the ignores brought it to 9.3 GB. Nothing warns about either half: the
build succeeds, and the space is simply gone.

## One COPY per category, because podman has no `COPY --parents`

The Dockerfile copied the repository with `COPY --parents`, a BuildKit feature that podman's buildah
rejects — and podman is the runtime the k3d runbook prescribes (F-373). The image therefore copies
one folder per package category (`core`, `realm`, `suite`, `demo`, `test`, `tools`, `docs`, `ext`),
and `common` whole, because the lockfile, the Rush configuration and the launcher the install runs
are configuration rather than source.

The copies are split across two layers, and that split is what the shape is for. The manifest layer
is one `COPY` per package `package.json`, generated from `rush.json` by
`node core/blong-gogo/docker/manifests.mjs --write` and gated by the same script's `--check`, so a
package added without regenerating it is a stale block rather than a missing directory at runtime.
Copying whole categories above the install instead puts every source file in front of it, and any
edit anywhere then re-ran the dependency tree _and_ `node-rdkafka`'s native build — ten to fifteen
minutes for a comment. The Dockerfile's own comment records that trap, which is where the split is
argued. The source layer below is the eight categories, so an edit there invalidates that layer and
nothing above it; what it still costs is the context, which carries the sources of categories a
framework image never deploys.

Narrowing it further is a separate decision rather than a bug fix. The deploy trees under
`common/deploy` are what the image actually runs, so copying those plus `rush.json` would be smaller
and more precise — at the price of an image that no longer matches the repository it was built from,
which is a trade the next person to debug a container deserves to know about before making.

## The release promotes a scanned digest

The framework image is built on the release-please pull request from the PR merge tree (the bumped
tree that includes the release's changes from `main`), so its `package.json` files already carry the
release versions. The build pushes a staging tag keyed by the checkout tree (`:tree-<tree>`), scans
that exact digest, and records the tree, digest, version and scan verdict in an `image-release`
metadata artifact. The run summary always names the critical vulnerabilities, or says explicitly
that the scan found none.

On merge, Release compares the released tag commit's tree, the metadata version and the passing scan
verdict; when they agree it retags the same digest to `v<version>` with
`docker buildx imagetools create` and adds version, revision and created annotations. The config
labels on the staging build already name the release version, so the promoted image is traceable to
the manifest it was built from. If the artifact, image or verdict is missing, stale or mismatched,
Release rebuilds, scans and pushes through the original path, and only a passing scan reaches the
release tag. A push that merges a release-please PR whose scan failed is stopped before tags and
releases are created.

## What this means in practice

The two halves have different lifetimes, and that is the whole consequence. A handler change travels
in the artifact, so it needs `rush deploy`, a zip, a publish and a re-prefetch of the volume. An
adapter change travels in the image, so it needs a rebuilt image, imported into every node. A CRD
change travels in neither: the install owns the CRD and a reconcile skips it deliberately
(`apply.ts` carries the reason), so the regenerated tree has to be applied again. Whichever it is,
the process that was running has to be restarted, because the volume keeps serving what it already
unpacked.

Sizes to keep in view, measured beside the tree they describe rather than remembered: the framework
image's deploy tree is about 1.3 GB, almost all of it the platform's npm closure; after the
platform-closure exclusion the sport and agent suite artifacts carry only their own packages and the
browser bundle, and both zip smaller because they no longer carry test output, browser-only
dependencies or platform projects. The policy, the `blong-dev artifact` commands and the workflow
checks are what keep those numbers from drifting while new suites and scenarios are added.

See the [kustomize pattern](../patterns/kustomize.md) for the operational version of the same list —
the layout, the volume and the artifact fields a reader sets — and
[the kustomize rationale](./kustomize.md) for why the deployer fetches the artifact rather than the
application.
