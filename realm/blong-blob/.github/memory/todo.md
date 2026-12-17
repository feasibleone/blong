# Todo — realm/blong-blob

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`realm/blong-blob`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-690 — Decide whether blong-blob keeps a Playwright leg, and give it a spec if it does

> _2026-11-15 · realm/blong-blob · open · sha256:de0c2ec73a82_

The package declares playwright.config.ts and a playwright script but has no test folder and no
.play.ts file, so ci-test's playwright step failed with No tests found and the run published no
browser leg for the package. ci-test is now blong-dev test, which is what every package without
specs uses, and the config and script are still there for whoever writes the first spec. Either
write one — the served path under /a, its cookie scoping and the 413 refusal are worth an end-to-end
check, and the refusal has no browser-side coverage at all — or delete both files so the package
does not promise a leg it does not have. Do not put the playwright step back into ci-test before the
spec exists: an empty run fails the operation and the report calls it a leg-gap (@@F-750).

## Done

### T-687 — A dev/ store directory shadows the dev intent

> _2026-11-14 · realm/blong-blob · done · sha256:28ba2590ab27_

A realm whose blob store lives in `dev/blob` (`realm/blong-party/index.ts`,
`realm/blong-sport/index.ts`) grows a `dev/` directory in the package root, and the CLI reads a
positional argument that names an existing folder as a module: `npx blong dev` in that package fails
with `ERR_UNSUPPORTED_DIR_IMPORT url: file:///…/realm/blong-party/dev` instead of starting the dev
intent. `blong-dev playwright` is unaffected because it runs
`node --run blong -- microservice integration dev playwright`, whose first positional is not `dev`.
Fix by moving the store out of the package (the repository's `.gitignore`d `dev/` was a convenience,
not a requirement) or by teaching the loader that an intent name wins over a folder of the same
name.

Fixed by D-858: a target must be spelled as a path (a separator is the discriminator), so a dev/
store directory can no longer shadow the dev intent; blong dev now starts the dev intent in
realm/blong-party, pinned by core/blong-gogo/src/cliTarget.test.ts.

## Retired

- T-688 — retired 2026-11-15 — the id is held by the root todo; re-added under the id the tool
  assigns
