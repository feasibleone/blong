# Todo — core/blong-allure

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`core/blong-allure`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-1614 — Upgrade allure to 3.34.1 in the three packages that declare it

> _2026-12-26 · core/blong-allure · open · sha256:cb5f20dd53b3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/625).

Change `allure` from `^3.17.0` to `^3.34.1` in `core/blong-allure/package.json`,
`core/blong-lib/package.json` and `tools/blong-dev/package.json`; all three move together so
`rush check` stays green. Allure 3.34.1 resolves `@allurereport/web-commons` 3.34.1 with
`dompurify ^3.5.0` and `adm-zip` 0.6.1, removing the vulnerable dompurify 3.4.1 copy (15 GHSAs) and
adm-zip's 7 GHSAs; `mermaid` 12.3.0 already resolves dompurify 3.5.0 clean. Its engine requirement
(`node >=22.18.0`) is satisfied by the repository's Node 24. Verify report generation still writes
result files and generates HTML through `allureSessionEnd`'s CLI resolution from
`core/blong-allure`'s dependency. If report generation breaks, stop and take the `dompurify: 3.5.2`
override fallback as a new decision instead of silently reverting.

- verify: `cd core/blong-allure && blong-dev test`
- verify: `cd core/blong-lib && blong-dev test`
- verify: `cd tools/blong-dev && blong-dev test`
