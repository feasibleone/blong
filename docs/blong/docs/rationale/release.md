# Release

## The problem

Blong is consumed in two very different ways. A deployment runs the framework as a container image
whose entry point is the `blong` CLI, and a realm that reuses a package — `blong-chain`, `lukaot`,
`blong-openapi` — installs it from npm. The repository, meanwhile, is a Rush monorepo, so a change
to one package can be a change to several, and the version printed by a running service has to be
traceable back to a commit.

A manual release ritual does not survive that: someone must remember which packages changed, decide
each version, write the changelog, publish in the right order, build the image and tell the
deployment repository that a new image exists. Every one of those steps is a chance to publish a
package that depends on a version nobody released yet — and the failure is discovered by a consumer,
not by the pipeline.

## The approach

**The release is a consequence of a merge, not a separate act.** The last commit that prepared the
pipeline is titled `fix: prepare for publishing`, and the model it introduced has held since: a
workflow on every push to `main` asks release-please to maintain a release pull request. That pull
request carries the version bumps and the changelogs; merging it is the moment a release exists.
There is no separate "do the release" button, and nothing is published by a step whose only
justification is that someone ran it.

**Versions are per package, derived from the change itself.** A manifest lists every package in the
monorepo — 32 of them, each with its current version — and the bump comes from the
conventional-commit type in the merged title. A feature in one realm releases that realm; the others
keep their versions. The alternative, one version for the whole repository, would force every
consumer of a small package to take a release note for a realm it does not use.

**Publishing is opt-in per package.** A package is published when it declares a `ci-publish` script,
and skipped when it does not — so a package can live in the monorepo without entering the registry,
and a package that should stop being published says so by renaming the script rather than by editing
the pipeline. The same shape governs the image: the workflow discovers the Dockerfiles that exist
and builds them, producing a single `v<version>` tag from the manifest, which makes an image tag
immutable and a deployment reproducible.

**The release is not the only consumer of the pipeline, and it reuses the gate.** A pull request and
a push to `main` call reusable workflows from a shared `actions` repository rather than
reimplementing the steps here. The consequence to accept is that the pipeline's logic — what a
"green" run means, how the image is scanned, how the CD repository is notified — is maintained in
one place for several repositories, and the version this repository pins is a moving branch rather
than a commit.

**Supply chain is part of the release, not an afterthought.** The npm publish runs with provenance
attestation and public access, which is why the release job asks for an OIDC token; the image is
scanned and fails the build on a critical vulnerability before it is pushed; and only then does the
pipeline dispatch to the repository that deploys it.

**The pull request produces the evidence; the release consumes it.** A release-please pull request
is bookkeeping where it is authored, but release-please rebases it onto `main`, so its tree includes
the other changes in the release; a stale PR can even carry changes from a newer `main` than the
commit it was written against. The full Build therefore runs on release-please PRs by default. The
only fast path is a verified reuse: when the diff is metadata-only (package versions, changelogs,
the manifest and merged metrics bookkeeping), the release commit sits directly on its base, and a
completed full Build is found whose `ci-meta` records the same tree for that base commit, the summary
points to that previous Build run and a release gate builds only the packages declaring `ci-publish`
or `ci-chromatic` plus the framework image from the bumped merge tree. Everything else runs the full
Build.

The framework image is built and scanned on pull requests — always on release-please PRs and on
source PRs that touch the Dockerfile, Rush configuration, `blong-gogo` or a package in its deploy
closure. The scan uses structured JSON output and always appends its result to the run summary: the
critical rows when a critical vulnerability is found, or an explicit clean line when none is. A
critical finding fails the Build before any release tag exists.

The Release workflow anchors its work to the released tag commit, not to `main` HEAD, and looks up
the merged release-please PR's Build run for that tree. When the tree, version and `scan=pass`
verdict agree, it downloads the Build `build` artifact instead of running `rush rebuild` and
promotes the scanned image digest to `ghcr.io/feasibleone/blong-gogo:v<version>` with
`docker buildx imagetools create`, adding version, revision and created annotations. A push that
merges a release-please PR whose image scan failed stops before release-please creates tags or
releases. When the evidence is missing, mismatched, expired or failed, Release falls back to the
previous build-and-scan path and pushes only a passing image; the repair path remains the last
resort.

**The operator follows the framework.** A batch that changes `blong-gogo` upgrades the operator as
well as the tenants: the operator entry in `.github/deployments.json` follows `blong-gogo`, the
operator artifact is rebuilt from the batch tag, and the self-update carries the new framework image
and version even when the operator's own package version did not move. The operator reports its
own artifact and framework versions on the token-gated release status route; tenant deployments wait
for that answer before they converge, so a tenant is never reconciled by an operator running an
older framework.

## Version-bearing outputs

Every output that carries package versions is checked against the same released tag manifest:

- **`package.json` inside the framework image:** the image is built from the release-please PR tree,
  so every version matches `.release-please-manifest.json` at the released tag.
- **npm tarballs:** `publish-package` publishes from the release Build's `build` artifact unpacked
  at the tag commit, so each tarball's version equals the manifest entry for its package.
- **The `build` artifact's dist trees:** uploaded once by the Build run and reused by Release and
  Deploy only after its recorded tree equals the tag commit tree.
- **Deploy scenario zips:** built from the tag checkout plus the reused dist trees, so the artifact
  carries the released versions.
- **OCI labels and annotations:** the staging build carries the release version label from the
  release PR manifest; promotion adds version, revision and created annotations to the manifest.
- **The post-release metrics commit:** bookkeeping on top of the released tree; it never changes a
  version and reuse compares against the tag commit, not HEAD.

## Trade-offs

- **No prerelease channel.** Every published version is a stable one; there is no `-next` or `-rc`
  line to try a change with a consumer before releasing it. The release pull request is the only
  preview, and it is a diff, not an installable version.
- **A tag never triggers a release.** The version tag is created by the release itself, so the
  pipeline cannot be driven by tagging a commit — a deliberate choice, since a tag is easy to move.
- **Independent versions in a repository that asks for consistency.** Rush is configured to prefer
  consistent versions, and this pipeline lives with the opposite: 32 packages whose versions differ
  because they drifted apart honestly. The cost is that a dependency upgrade can require a bump in
  more than one package in the same release.
- **Nothing publishes while the release pull request is open.** A fix that must ship immediately
  still waits for a merge and a release run, and that latency is the price of having a human in the
  loop.

The pipeline's behaviour is defined by the workflows in `.github/workflows/` and the release-please
manifest at the repository root; the priorities that make it a merge-gated flow rather than a manual
ritual are the ones described in [goals](./goals.md).
