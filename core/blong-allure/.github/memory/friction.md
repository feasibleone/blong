# Frictions — core/blong-allure

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `core/blong-allure`; anything cross-cutting belongs in the repository-root
memory.

## Open

### F-264 — Allure 3 generate takes a search root, not the results directory

> _2026-09-26 · core/blong-allure · open · sha256:8c6dd49770c0_

Allure 3's `generate` does not take the results directory as an argument the way Allure 2 did. It is
handed a _search root_ with `--cwd` and looks for `**/allure-results` underneath it, so the working
directory of the test run is what it wants. Invoking it as `generate <resultsDir> --output <dir>` —
which is what the README here used to imply — exits 1 with a syntax error naming the valid options,
and the failure only shows up as a missing HTML file after a run that otherwise passed.

The call now lives in `allureSessionEnd` and resolves the CLI from this package's own dependency, so
the version that renders is the version the results were written for.

## Resolved
