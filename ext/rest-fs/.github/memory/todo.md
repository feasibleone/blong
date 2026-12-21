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

## Done

### T-1260 — Configure rest-fs workspaces with a gateway base URL, token and pod directories

> _2026-12-17 · ext/rest-fs · done · sha256:68c7c933b932_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Point the default/documentation URL at `<suite>/rpc/fs`. The provider lists `/rpc/fs/targets` for
`restfs://<workspace>/` so pods appear as directories, lists the target's roots for
`restfs://<workspace>/<pod>/`, and maps `restfs://<workspace>/<pod>/<root>/<path>` to
`/rpc/fs/<pod>/<operation>/<root>/<path>` (with `root` in the JSON body for rename/copy); remove the
target setting and the target header. Send `Authorization` on every request. Parse JSON errors from
the realm into the matching `vscode.FileSystemError` (401/403 auth, 404 missing pod/file/root, 409
conflict, 422 path, 413 size) instead of mapping every failure to `Unavailable`/`FileNotFound`. Fix
the URI handler to preserve the workspace authority while touching this flow (the gap noted in
`@@T-161`). Add unit tests for URL construction, pod/root-directory listing and status mapping.

- verify: `cd ext/rest-fs && npm run compile`

Rewrote restFsPaths and restFileSystemProvider for /rpc/fs workspace authority, pod/root tree,
configured headers and typed errors; compile and tests pass.

### T-1261 — Stream shell task output and exit status through the target path

> _2026-12-17 · ext/rest-fs · done · sha256:9b349c28b064_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Update `RestShellTaskProvider` to send the workspace token and resolve the selected pod and root
from the task's workspace/target path, posting `{root, command, cwd}` to `/rpc/fs/<pod>/shell`.
Decode the realm's chunked text protocol (including the exit-status frame) rather than assuming HTTP
200 means success, report stderr/output as received and close with the real exit code. Keep LF to
CRLF normalisation. Wire pseudoterminal `close` to an `AbortController` so closing the task kills
the remote command (server-side abort handling covers this in Group 2). Test chunk splitting across
multi-byte characters, non-zero exits, connection errors and abort.

- verify: `cd ext/rest-fs && npm run compile`

Added SSE protocol and shell client modules, task target/abort/exit streaming and tests; compile and
11 tests pass.

### T-1262 — Align rename, copy and delete semantics with the realm

> _2026-12-17 · ext/rest-fs · done · sha256:0046136bfaca_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Make the provider pass and honour `overwrite` for rename/copy, surface conflicts as `FileExists`
rather than overwriting silently, and keep recursive delete semantics explicit. Add extension tests
for both overwrite values and for directory copy/delete; this closes the mismatched overwrite gap in
`@@T-161`.

- verify: `cd ext/rest-fs && npm run compile`

Aligned rename/copy JSON overwrite and recursive delete query with the realm and mapped
conflict/missing/path/size errors; tests pass.

### T-1267 — Update the rest-fs extension instructions for gateway workspaces

> _2026-12-17 · ext/rest-fs · done · sha256:5c9ef747b4c6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Update `ext/rest-fs/README.md` and `QUICKSTART.md`: workspace example with
`baseUrl: https://<suite-host>/rpc/fs`, `Authorization: Bearer <token>`, how to get a token from the
login realm/`blong-dev user`, the pod/root directory tree and targets route, shell prerequisites and
security limits. Remove the obsolete local-only example as the primary path while keeping the
example server instructions for offline use.

- verify: `blong-dev lint --files ext/rest-fs/README.md ext/rest-fs/QUICKSTART.md`

Updated ext/rest-fs README and QUICKSTART for /rpc/fs workspaces, bearer token, pod/root tree, shell
prerequisites and offline example server; tests pass.

### T-1224 — Address the REST FS example server code-scanning alerts

> _2026-12-17 · ext/rest-fs · done · sha256:c9486a78efed_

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

Example server rate-limited with express-rate-limit, logging switched to argument-based format
strings, and the unused shell route removed.

## Retired

- T-339 — done 2026-10-13
