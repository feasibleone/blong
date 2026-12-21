# REST Filesystem VS Code Extension

A VS Code extension that implements the `restfs` filesystem over the blong-fs realm's gateway
routes. Browse and edit a watched deployment's pods and named roots (`suite`, `gogo`), and run
commands whose output streams into the terminal.

## Configuration

Configure a workspace in VS Code settings: the key is the workspace name and becomes the URI
authority (`restfs://<workspace>/...`). `baseUrl` points at the suite gateway's `/rpc/fs`, and
`headers` carries the suite bearer token on every request:

```jsonc
// settings.json
{
    "restfs.workspace": {
        "ops": {
            "baseUrl": "https://<suite-host>/rpc/fs",
            "headers": {"Authorization": "Bearer <token>"},
        },
    },
}
```

There is no target setting or target header: the target pod and root are path segments
(`restfs://ops/<pod>/<root>/...`).

### Getting a token

Tokens come from the login realm (`login.token.create`) or the dev CLI's session helper. With a
running suite, use `blong-dev proxy` (or `blong-dev call login.token.create ...`) to perform the MLE
handshake and copy the returned `access_token`. For a local dev database,
`blong-dev user add <userName> --password <secret> --role Admin` creates a login and prints whether
it reaches `accessLogin`; `blong-dev user` does not mint a token itself. The caller needs `fsRead`
to browse, `fsWrite` to edit, and `fsShell` (Admin) to run shell tasks; `Manager` has read and write
but not shell.

Or use the command palette:

- `REST FS: Add Workspace` — creates a workspace entry with `http://localhost:8080/rpc/fs`
- `REST FS: Configure API Endpoint` — sets the gateway base URL and bearer token
- `REST FS: Open Workspace` — opens `restfs://<workspace>/`

## Directory tree and routes

- `restfs://<workspace>/` — `GET /rpc/fs/targets`; each eligible pod appears as a directory
- `restfs://<workspace>/<pod>/` — `GET /rpc/fs/<pod>/roots`; each root alias appears as a directory
- `restfs://<workspace>/<pod>/<root>/<path>` — `/rpc/fs/<pod>/<operation>/<root>/<path>`

The provider sends the workspace headers on every request and maps responses to editor errors:
401/403 to `NoPermissions`, 404 to `FileNotFound`, 409 to `FileExists`, 422 to `FileNotADirectory`,
and 413/transport failures to `Unavailable`.

- `stat` / `readdir` / `read` / `write` use `GET stat`, `GET readdir`, `GET read`, `POST write` (raw
  `application/octet-stream` body).
- `rename` posts `{root, oldPath, newPath, overwrite}` to `/rpc/fs/<pod>/rename`; `copy` posts
  `{root, source, destination, overwrite}` to `/rpc/fs/<pod>/copy`. A conflict answers 409 and is
  surfaced as `FileExists` instead of overwriting silently unless `overwrite` is true.
- `delete` sends `DELETE /rpc/fs/<pod>/delete/<root>/<path>?recursive=true|false`.

## Shell tasks

The extension contributes the `restfs-shell` task type. A task names the workspace, a target
`<pod>/<root>`, and the command; it posts `{root, command, cwd?}` to `/rpc/fs/<pod>/shell` with the
workspace token and decodes the server's streamed text frames, including the exit-status frame, so
the task closes with the real exit code. Closing the task aborts the request, which makes the server
kill the remote process group. LF is normalised to CRLF for the terminal.

```jsonc
// .vscode/tasks.json
{
    "version": "2.0.0",
    "tasks": [
        {
            "label": "run suite tests",
            "type": "restfs-shell",
            "workspace": "ops",
            "target": "pod-a/suite",
            "command": "node --run ci-test",
        },
    ],
}
```

Prerequisites and limits: `fs.shell.enabled` must be true in the suite's `fs.fsDispatch` block and
the token must hold `fsShell` (Admin). Commands are bounded by `timeoutMs` and `maxOutputBytes`; a
shell process is not sandboxed to the named root once started, so enabling shell on a shared
deployment is a deliberate decision.

## Following log and memory references

The extension is also what makes the references a Blong process prints navigable, in the terminal
and in the editor:

- **`lukaot://r|t|p/<id>`** — a record, a shape or a payload, read out of the same `cacache` store
  the `pino-cacache` transport writes (`restfs.blongLogCachePath`, default `~/.blong/log-cache`).
- **`lukaot://x/<trace>`** — every record the store still holds under that trace; a listing.
- **`p=<id>`** — the record that caused this one.
- **`@@F-014`, `@@doc:patterns/memory`, `@@skill:blong-realm#layers`** — a memory entry, a docs page
  or a skill section.

Which member of a reference group appears, and how to walk one during an investigation, is
[a line's references](../../docs/blong/docs/patterns/references.md).

## Offline development

`example-server/` is a standalone local Node.js REST filesystem server implementing the older
`/api/fs` routes; it is useful for working on the extension offline without a suite. Point a
workspace at `http://localhost:3000/api/fs` to use it. It is not the deployed blong-fs realm.

```bash
cd example-server
npm install
npm start
```

## Build and test

```bash
npm run compile   # type-check + lint + esbuild
npm test          # pure path/protocol/shell-client tests
```

## License

MIT
