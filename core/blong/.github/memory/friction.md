# Frictions — core/blong

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `core/blong`; anything cross-cutting belongs in the repository-root memory.

## Open

### F-168 — IPivotConfig declared type contradicted the implementation

> _2026-09-16 · core/blong · open · sha256:a65562f6ec01_

The public IPivotConfig declared join as a descriptor triple and required it, while TableWidget
treats join as an optional map of pivot key to data key (`Record<pivotKey, dataKey>`, e.g.
`{value: entityId, label: entityName}`) and never reads the descriptor fields. Fixed the type to
match; no consumer broke because realm models pass widget.pivot through the loose IWidgetOverride. A
new `defaults?: Record<string, unknown>` was added so a pivot slot with no stored data can seed
non-join fields (a tri-state cell that must start as inherit - unedited pivot slots are never
submitted).

### F-648 — The contract package cannot re-export a value beside its types

> _2026-10-30 · core/blong · open · sha256:7dd7698b6d16_

Putting two small runtime helpers in the chat contract looked like the tidy home for them — one
formatter of an answer's words and one reader of the id a send reply names, shared by the realm and
both ports. It cannot work: `core/blong` is the one package that _emits_ (`heft build` → `dist`,
`module: NodeNext`) and its tsconfig has no `allowImportingTsExtensions` because that option
requires `noEmit`, so a value re-export through `'./chat.ts'` fails TS5097 while the type-only
`export type * from './chat.ts'` beside it is fine, the specifier never reaching emit. The runtime
needs exactly the opposite: the package's `./types` export maps to the source `types.ts`, and Node's
type stripping resolves a `.ts` specifier but not a `.js` one, so the two requirements cannot both
be met by an import. The commit hook caught it as the last step of a finished change; the fix was to
move both helpers back to the realm and carry the rendered answer to the ports as a field
(`answerText`) instead of a function. The lesson is that this package's shared surface is types
only, and that a helper belongs where it is _used_ — one caller can compute a string, while a port
that had to derive it would carry a formatter for a contract it only displays.

## Resolved

### F-746 — A declared entry point shipped nothing, and the package tests passed

> _2026-11-15 · core/blong · resolved · sha256:1e244b8a97e7_

The blob plan added `core/blong/blob.ts` and declared `./blob` in the package's exports, and every
test the plan listed passed — the realm's tap run, the browser suite, Playwright. The defect was
still there: `.npmignore` whitelists files one by one (`*` ignores everything, then `!types.ts`), so
the tarball carried the export's `default` (`dist/blob.js`, once the package was rebuilt) and not
the `types`/`blong-dev` target (`blob.ts`), which is the file every consumer in this monorepo
resolves. Nothing in the package can see it, because a workspace resolution goes to the source and a
release goes to the tarball. The check that does see it is
`tools/blong-dev/src/publish/publishGuard.test.ts`, which packs each publishing package with
`npm pack` — and it lives in another package's suite, so the package's own `verify:` command never
runs it. Two lessons: a task that declares a new entry point owes an ignore-file line and the
guard's run, and a task's `verify:` should name the gate that can actually fail, not the nearest
passing one.

Fixed: core/blong/.npmignore ships blob.ts and the package was rebuilt; publishGuard is 16/16.
