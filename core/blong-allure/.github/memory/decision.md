# Decisions — core/blong-allure

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`core/blong-allure`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-1528 — Upgrade parent `allure` to 3.34.1 rather than pin `dompurify`

> _2026-12-26 · core/blong-allure · active · sha256:67f0f129cf2c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/625).

`core/blong-allure`, `core/blong-lib` and `tools/blong-dev` declare `allure ^3.17.0`. Allure 3.34.1
brings `@allurereport/web-commons` 3.34.1 with `dompurify ^3.5.0` and `adm-zip` 0.6.1, clearing the
vulnerable dompurify 3.4.1 copy and adm-zip's 7 advisories at the parent; `mermaid` 12.3.0 already
resolves dompurify 3.5.0 clean. If report generation regresses, the fallback is `dompurify: 3.5.2`
in `globalOverrides` and deferring the allure bump.

## Superseded
