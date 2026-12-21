# Quick Start Guide

## Against a deployed suite (the normal path)

### 1. Enable the fs realm and get a token

In the suite's dev config enable `fs.fsDispatch.enabled` (and `fs.fsDispatch.shell.enabled` if you
need shell tasks), then obtain a suite bearer token from the login realm. In a dev session use
`blong-dev proxy` (it performs the MLE login handshake) or `blong-dev call login.token.create`; for
a local database a login can be created with
`blong-dev user add <userName> --password <secret> --role Admin`. Admin holds `fsRead`, `fsWrite`
and `fsShell`; Manager holds read and write only.

### 2. Configure a workspace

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

`REST FS: Configure API Endpoint` sets the same values from the command palette.

### 3. Open the tree

Run `REST FS: Open Workspace` and pick `ops`; the authority is the workspace name, so
`restfs://ops/` opens:

- `restfs://ops/<pod>/` — each eligible pod from `/rpc/fs/targets`
- `restfs://ops/<pod>/<root>/` — that pod's roots (`suite`, `gogo`)
- `restfs://ops/<pod>/<root>/<path>` — the files below the named root

### 4. Run a shell task (optional)

Enable `fs.shell.enabled` and use an Admin token. Add a task with `"type": "restfs-shell"`,
`"workspace": "ops"`, `"target": "<pod>/<root>"` and the command; output streams into the task
terminal and the task closes with the command's exit status. Closing the task aborts the remote
command. Shell is bounded in time and output and is not sandboxed to the root once started.

## Offline against the example server

For working on the extension without a suite, the example server implements the older `/api/fs`
routes (file operations only — shell tasks need the Blong `RestFs` realm):

```bash
cd example-server
npm install
npm start
```

The server runs on `http://localhost:3000` and creates sample files. Configure a workspace as:

```jsonc
{
    "restfs.workspace": {
        "example": {
            "baseUrl": "http://localhost:3000/api/fs",
            "headers": {"Authorization": "Bearer <token>"},
        },
    },
}
```

Then press `F5` in VS Code to launch the extension and open `restfs://example/`.

## Features

- Pods, roots and files listed as directories; read, write, create, delete, rename and copy
- Conflict, missing-path, permission, path and size errors mapped to editor errors
- Rename/copy honour `overwrite`; delete sends an explicit `recursive` choice
- Shell tasks stream output and exit status and cancel on close
- Syntax highlighting, IntelliSense and other VS Code editor features work on the mounted files.
