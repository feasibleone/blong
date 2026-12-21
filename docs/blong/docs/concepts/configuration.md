# Configuration

Blong's configuration is one object, built by merging several sources in a fixed order and handed to
every component that needs it. A later source overrides an earlier one, and the last word belongs to
the command line.

The order, from the weakest to the strongest: the platform defaults (version, platform, method,
intent list), the framework's own defaults, the realm's or suite's `config` blocks in source, the
parameters a loader was called with, the shared rc file (`~/.blong_devrc` or the repository's), the
suite's own rc file, and — applied on every merge — the command line. A deployment supplies what
source code should not: secrets, endpoints, and the values that only exist in an environment.

## What the levels are for

- **Source** carries defaults and the per-intent blocks a component declares in its layer file,
  which is why a layer is self-contained and a realm's `server.ts` is only for what several layers
  share.
- **An rc file** carries what differs between machines and environments without editing source.
- **The command line** (`--db.connection.password=…`) is re-applied last, so it wins over every file
  and cannot be overridden by a reload.

See the [configuration pattern](../patterns/configuration.md) for the merge chain and the keys of
the framework's own components, and the [layer patterns](../patterns/layer.md) for the component,
group and realm levels a realm author writes.

## Where the configuration came from

A root load writes one record naming what it read: the rc files, in merge order; the environment
variable names it matched; and the command-line keys that carried a value. Names only — never
values, so a secret in an rc file or an environment variable is not copied into a log line.

```text
info  blong config event config.load
  files: ["/repo/.blong_devrc"]
  env: ["BLONG_MASTER_KEY"]
  argv: ["log"]
```

## Validation

A realm, suite, adapter or orchestrator may declare the keys its config block accepts, as a TypeBox
schema:

```typescript
export default adapter(blong => ({
    extends: 'adapter.knex',
    validation: blong.type.Object({
        namespace: blong.type.Union([blong.type.String(), blong.type.Array(blong.type.String())]),
        logLevel: blong.type.Optional(blong.type.String()),
    }),
}));
```

The load checks each module's config block against it and fails at startup with the offending path,
so an override addressed one key too shallow — `--kustomize.outputDir` where the port is
`kustomize.deploy` — is named rather than dropped in silence. A key is allowed when the module
declared it, when it is one of the module's children, when it names a port the module registered,
when the module's own source config names it, when the module's parent declared it in its block for
this module, or when it is one of the keys the load itself merged in — a handler group's own
`config.ts` becomes a key of its realm's block. The last two are why a suite root may configure a
child realm (`commander: {showParentRow: true}`) without the realm repeating the key.

Unknown keys are judged at the platform root as well as in every nested module, so an unmarked
typo for a realm or layer that is not loaded fails the load with its path. The `cli` intent keeps
the one empty exception: there the command line is the command's interface rather than
configuration, and `runCli` parses those flags itself and passes them as handler params, so a flag
that also lands in the config is not an override.

### Optional component keys

A shared rc file at the repository root is read by every package, so it carries keys for components
that a given suite does not load. Write such a key with a trailing `?` to opt it into the suites that
do load the component:

```yaml
# .blong_devrc at the workspace root
agent?:                       # applied only in suites that load the agent realm
    agentDispatch:
        tickMs: 10000
workspace?:                   # optional adapter/orchestrator member of a realm
    root: /tmp/blong-agent-workspace
ticket:                       # unmarked: must be present wherever this file is read
    github:
        baseUrl: https://api.github.com
```

`name?` means "apply this block as `name` only when `name` is present and active in this load;
otherwise ignore it". Presence and activity are structural: a realm is present when it is a child of
the suite (including framework realms it declares), and an adapter or orchestrator member is present
when its file or group exists in the realm's `adapter/` or `orchestrator/` folder; it is active when
the loader will load it for the active intents and its config is not `false`. An active optional key
is merged under any explicit `name` block from another source, with the explicit fields winning; an
absent or inactive one is dropped before validation and never delivered. An unmarked unknown key
for an absent component fails.

Writing `name` and `name?` in the same configuration source — one rc file, one source config block
or one loader parameter — is a validation error naming both keys and the object level, rather than a
precedence rule. The pair from two different sources is legitimate and merges as above.

The remaining limits are deliberate. A module that declares no schema has no way to say which keys
are legitimate, so the schema is used for unknown keys and types only: `required` keys and unknown
keys inside a declared nested object are not enforced yet, because the schemas the repository ships
are still incomplete.

The check runs as the process loads, and again before a reloaded snapshot is installed: the
candidate snapshot goes through the same per-source pair check and optional-key resolution without
mutating the snapshot that is installed, so a reload introducing an optional key for an active
component or an absent one is accepted, while an unmarked unknown key, a type mismatch or a
same-source pair is refused and the previous configuration stays in place. The same check survives
the edit because a module's validator re-reads its block from the candidate snapshot with a getter
threaded down through the load.

## Reloading

The merged configuration is a live object: with the watcher enabled, a change to a watched rc file
re-runs the merge, computes a diff against the previous snapshot, and installs the new one in a
single assignment — no reader can observe a half-merged configuration. What happens next depends on
the component the diff touches: one that implements `configChanged` re-reads the values it cares
about and keeps its connections, while one that does not is stopped and started again.

Two limits are worth knowing before relying on it. Reload reaches the runtime and the components
with a hook, not handler code — a handler's `config` argument is a snapshot taken when its layer was
assembled. And it cannot re-resolve the intent list or override a command-line value; it moves
values within the file layers. The [config hot reload rationale](../rationale/config-hot-reload.md)
has the detail, and the [watch concept](./watch.md) covers the file watching itself.

A log level is the one setting no port owns, so it is applied directly instead: a change to
`log.level` re-points the process logger's threshold, and a component whose own `logLevel` changed
has its logger re-created — neither restarts anything.
