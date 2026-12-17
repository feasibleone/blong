# Todo — ext/rest-fs

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern `ext/rest-fs`;
anything cross-cutting belongs in the repository-root memory.

## Open

### T-161 — The rest-fs extension sends colour it cannot honour

> _2026-09-27 · ext/rest-fs · open · sha256:a2defbe2c56e_

Gaps found while documenting the server half. Rename and copy accept an overwrite field the client
sends and the server never reads, so overwriting an existing target fails instead of replacing it.
The provider's watch() is a no-op, so the mounted tree does not follow changes made on the server.
The URI handler opens restfs:/path and drops the authority, which indexes the workspace map by the
empty string. The extension's own instructions told readers to send HTTP Basic credentials while the
server implements auth false or jwt only, and the quick-start showed a flat restfs.baseUrl where the
code reads the workspace map keyed by name; both documents were corrected while the F4 post was
written, and the three behaviour gaps remain.

### T-1224 — Address the REST FS example server code-scanning alerts

> _2026-12-17 · ext/rest-fs · open · sha256:8a2f8142d936_

The owner asked for `ext/rest-fs` to be handled separately from the code-alerts plan. The reproduced
CodeQL default-suite run on main at b9ed0f40 found 12 alerts in
`ext/rest-fs/example-server/server.js`: 9 `js/missing-rate-limiting` on the Express route handlers
(lines 95-275), 2 `js/tainted-format-string` on the request logging calls (lines 24 and 64), and 1
`js/command-line-injection` on the `spawn(..., {shell: true})` in the `/api/fs/shell` route
(line 256). Handle them in their own plan or issue: add `express-rate-limit` to the example server
so the route handlers are rate-limited, switch the two `console.log` calls to argument-based
formatting, and decide whether the shell route is removed or gated behind an opt-in environment
variable with an inline `codeql[js/command-line-injection]` suppression. Document any shell-route
decision in `ext/rest-fs/example-server/README.md` and `QUICKSTART.md`.

## Retired

- T-339 — done 2026-10-13
