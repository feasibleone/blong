# Frictions — realm/blong-analytics

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `realm/blong-analytics`; anything cross-cutting belongs in the repository-root
memory.

## Open

### F-1065 — A model test under meta/model is bundled by the realm browser glob

> _2026-12-27 · realm/blong-analytics · open · sha256:924799ca5855_

A tap test placed in `realm/blong-analytics/meta/model/` was matched by the realm's `browser.ts`
glob `./meta/model/**/*.ts`, so Vite bundled the test file into the portal and `blong-bundle-guard`
rejected `tap` as node-only tooling in Build run 52104687339. Model tests belong under `src/` (as
`analytics.test.ts` already was) or the browser glob needs a negative test pattern; moving
`analyticsConfigModel.test.ts` to `src/` removes it from the bundle.
