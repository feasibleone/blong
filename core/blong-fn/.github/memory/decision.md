# Decisions — core/blong-fn

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`core/blong-fn`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-1446 — Dependency-free functions live in @feasibleone/blong-fn

> _2026-12-20 · core/blong-fn · active · sha256:961321a262a6_

`@feasibleone/blong` is the type surface and must stay free of functional code that realms can use
directly. The dependency-free functions move to a new package, `core/blong-fn`, published as
`@feasibleone/blong-fn` and imported by file or folder subpath: `@feasibleone/blong-fn/apiDocs`,
`@feasibleone/blong-fn/copilotSession`, `@feasibleone/blong-fn/secret`, and
`@feasibleone/blong-fn/model` (the `model` folder holds `defaults.ts`, `validation.ts` and
`index.ts`, with `model/defaults` and `model/validation` also exported). Its only runtime dependency
is `typebox`; the shared types (`ICipher` and the model shapes) are consumed through import type
from `@feasibleone/blong` as a workspace dev dependency, erased at runtime. The YAML seal/open
helpers (`sealYaml`, `openYaml`, `sealedPaths`, `sealMarked`, `isSecretKeyPath`) move beside the
`blong-kustomize` CLI in `bin/secretYaml.ts` because they alone need `yaml`; the cipher, envelope
and key helpers stay in `blong-fn/secret` with only `node:crypto`. The model helpers stay injected
through runtime `lib` (the runtime `lib` injection rule survives), `blong-lib` keeps its
compatibility re-exports, and `blong` drops the function subpaths. `blong-gogo` depends on
`blong-fn`, so it joins the platform closure; `fill.ts` links both `@feasibleone/blong` and
`@feasibleone/blong-fn`, and the runtime import guard and artifact tree check allow the pair.
Rejected: leaving the functions in `@feasibleone/blong`, duplicating them per realm, importing model
types from `blong` as a runtime dependency, and making `blong-fn` depend on `yaml`.

## Superseded
