# Configuration

Blong comes with a flexible configuration mechanism, which allows the configuration to be specified
in multiple places, such as:

- the source code of each [realm](./realm)
- configuration files
- environment variables
- command line parameters

The configuration coming from these places is merged to get the effective one. The order is fixed,
and a later source overrides an earlier one:

```mermaid
flowchart TD
    A["the platform defaults —<br/>version, platform, method, intent list"] --> B["the built-in default configuration"]
    B --> C["the realm's or suite's own config<br/>in server.ts / browser.ts"]
    C --> D["the params passed to the loader"]
    D --> E["the shared rc file —<br/>for example .blong_devrc"]
    E --> F["the suite rc file —<br/>for example .blong_blong_access_devrc"]
    F --> G["merge — a later source wins"]
    G --> H{"is a master key or<br/>a render context set?"}
    H -- "no" --> I["the effective configuration"]
    H -- "yes" --> J["the template renderer —<br/>templates resolved, master key decrypted"]
    J --> I
```

The last step is the template renderer: every string in the merged configuration is rendered as a
JavaScript template literal, so a configuration value can refer to another — `${host}`,
`${db.connection.port}` — and the master key's secrets are decrypted there. That renderer comes in a
trusted and a safe mode; see the [template pattern](./template.md).

One consequence of the ordering is worth stating on its own: an **empty value is a value**. A
tenant's rc file merges over the suite's configuration, so `user: ""` there replaces whatever
default the suite declared with nothing, while a line that is simply absent leaves the default
alone. A file that provisions a tenant therefore writes the keys it knows and leaves the rest
commented out — a comment is an absence, and an empty string is an answer.

Environment variables are not a general merge layer in that chain: `BLONG_PLATFORM`, `BLONG_METHOD`
and `BLONG_ENV` select the platform, the method and the intent list, and `BLONG_MASTER_KEY` switches
on the template render. A component that needs a secret reads its own key instead — the gateway's
pair is resolved once at load (`gateway.sign`/`gateway.encrypt`, from an rc file, an `{env}`, or a
`{generate}`), handed to both the gateway and the rpc client that verifies with it, and generated
with a warning only when nothing configured one.

## The master key

The master key is what a configuration keeps its secrets with, and it is the reason an rc file may
be read by anyone. It is 32 random bytes written as 64 hex characters — the length `aes-256` takes —
and it lives in exactly two places: the Secret a tenant keeps for it (`blong-master-key`, in the
tenant's namespace) and the `.master_key` file beside the tenant's rc. The environment of the
loading process is filled from the Secret; the file is what provisioning seals with, and it is the
only source provisioning reads — a shell that exports another tenant's key is a shell whose
`provision` would otherwise seal the wrong file with it.

A value that is a secret is written as a template, not as text:

```yaml
srv:
    db:
        knex:
            connection:
                password: ${open('v1.ab12cd34.…')}
```

The renderer that runs after the merge has the cipher functions in scope, so `open` resolves the
value at load and the component receives the plaintext. Before that point the file holds ciphertext,
which is what makes `cat` of an rc file, `kubectl get secret -o yaml`, or a coding agent reading a
repository safe: what is there cannot be used.

**Two forms are read, one is written.** `${open('…')}` is an authenticated envelope: AES-256-GCM,
with the fingerprint of the key that sealed it in the clear. Opening it with another key throws and
names both fingerprints, and a value that was changed after sealing fails its authentication tag
instead of opening. The earlier form, `${decrypt('<hex>')}`, is an unauthenticated CBC ciphertext
and is still opened, because files in the field hold it — but nothing seals in it any more. A wrong
key on an old value produces bytes rather than an error, which is why the new form exists. Both are
implemented in `core/blong-fn/secret.ts`, with no cipher package behind them. The CBC pair
reproduces `ut-function.cbc`'s layout byte for byte — a random 16-byte prefix, space padding to a
block boundary, and a reader that discards the block the IV touches — so a value sealed before that
package was dropped still opens. Four details are worth stating because each of them costs an
afternoon:

- **The ciphertext is hex.** `cbc.decrypt` answers an empty string for a base64 blob rather than
  failing, so a base64 value yields a configuration that starts and holds an empty password. The
  tooling refuses anything that is not hex for that reason.
- **The key is 64 hex characters, not 32.** A 32-character key is the size of the _plaintext_ block,
  not of the key, and it throws `Invalid key length` on the first encrypt.
- **The renderer trims.** A secret with a leading or trailing space comes back without it.
- **A missing key is a deployment fault, not a fallback.** A workload reads `BLONG_MASTER_KEY` from
  its namespace's Secret as a _required_ variable: without it a sealed value stays the literal
  template text, and the component would hold a credential that cannot work while saying nothing
  about why.

The tooling that keeps a file in this shape is `blong-kustomize`, which runs from a checkout or from
`npx @feasibleone/blong-kustomize`:

```bash
blong-kustomize secret key --new                      # mint a key, to pipe into a Secret
blong-kustomize secret seal --file rc --paths=a.b.c   # plaintext -> ${open('v1.…')}, in place
blong-kustomize secret list --file rc                 # which paths are sealed, without opening one
blong-kustomize secret open --file rc                 # the plaintext, for a reader who holds the key
blong-kustomize secret value --random=32              # a fresh random secret, sealed
```

The `secret` verbs report which key they used — the folder's `.master_key`, else `BLONG_MASTER_KEY`
— and its fingerprint, never the key. `secret seal` leaves a value that is already sealed alone, and
refuses to seal a template it did not write, because sealing an expression inside another hands the
renderer template text where a password belongs.

`provision` is what puts the key in the cluster: the folder's own `secretGenerator` applies
`blong-master-key` from the `.master_key` beside the rc, and the pass refuses to apply when the
namespace already holds a different key — naming both fingerprints — because rotating a key makes
every ciphertext that used it unreadable, which is a decision for whoever holds the data.

## Intents and use cases

The configuration is usually split into several parts, which are activated based on the intent.
There are some established names for the intents:

- `default`: the base configuration, active for all cases
- `dev`: development features — hot reload, the introspection endpoints, error detail in RPC replies
- `release`: the block every deployed stage shares (uat, staging, production)
- `microservice`: run a realm on its own — its adapters, orchestrators and listeners
- `integration`: the extra layers and behaviour a test needs
- `upgrade`: active during database creation
- `k8s`: write a deployment tree instead of serving
- `cli`: run a command in-process and exit

## Source code configuration

The configuration coming from the source code has the purpose to define some defaults for the
appropriate use cases and environments.

### Adapter

To configure the adapter, use one of the possible configuration places:

In the same realm where the adapter is defined, define defaults and per environment configuration

```js
// realmname/server.ts
import {realm} from '@feasibleone/blong';

export default realm(blong => ({
    config: {
        default: {
            adaptername: {
                // base configuration
                // usually namespace and imports are specified here
            },
        },
        dev: {
            adaptername: {
                // dev env overrides
            },
        },
    },
}));
```

In the global configuration, override the defaults using:

```yaml
realmname:
    adaptername:
        # global overrides
```

### Orchestrator

Orchestrators are configured the same way as adapters

### Internal components

The internal components of the framework can also be configured using the following:

```yaml
log: # global logging config
    logLevel: info # see pino config
    transport: # see pino config
watch:
    logLevel: info # log level for the watch component
adapter:
    logLevel: info # default log level for all adapters
gateway: # configuration of the API gateway
    logLevel: info # log level
    debug: true # turn on debugging details in responses
    host: 0.0.0.0 # listen address
    port: 8080 # listen port
    sign: # MLE signing key
    encrypt: # MLE encryption key
    jwt: # OpenId configuration
        audience: # JWT Audience
rpcServer: # configuration for the internal RPC calls
    logLevel: info # log level
    host: 0.0.0.0 # listen address
    port: 8091 # listen port
    probe: # liveness and readiness endpoints on the rpc port (see the probes pattern)
        enabled: true # false registers neither /healthz nor /readyz
        readiness:
            metrics: # omit for {request_in_flight: {max: 100}}; {} disables checks
                request_in_flight: {max: 100}
```

See the [probes pattern](./probes.md) for the probe contract and defaults.

## Validation

Declare the keys a component accepts, and the load checks the merged config against them — an
unknown key or a type mismatch fails startup with the offending path named:

```typescript
// realm/adapter/db.ts
export default adapter(blong => ({
    extends: 'adapter.knex',
    validation: blong.type.Object({
        namespace: blong.type.Union([blong.type.String(), blong.type.Array(blong.type.String())]),
        logLevel: blong.type.Optional(blong.type.String()),
    }),
    activation: {default: {namespace: 'db/$subject'}},
}));
```

The check is composed from the module's structure as well as the schema, so a child key, a
registered port's name, a layer member's name, a key the module's own source names, a key its parent
declared for it and a handler group's config key are legitimate without being declared. Unknown keys
are judged at the platform root too; the `cli` intent is the one exception.

In a multi-package checkout a workspace-root `.blong_devrc` is read by every package, so a key for
a realm, adapter or orchestrator that only some packages load needs a trailing `?`. It is applied
when that component is present and active in the load and ignored otherwise:

```yaml
# .blong_devrc at the workspace root
agent?: # only in suites that load the agent realm
    agentDispatch:
        tickMs: 10000
workspace?: # only in realms with this adapter member
    root: /tmp/blong-agent-workspace
ticket: # present in every package that reads this file
    github:
        baseUrl: https://api.github.com
```

A key without `?` must be valid wherever the file is read. Writing both `name` and `name?` in one
source is an error; across two sources the explicit key wins field by field. See the
[configuration concept](../concepts/configuration.md#validation) for the semantics and the remaining
limits.

## Where the configuration came from

A root load writes one `config.load` record naming the rc files, the environment variable names and
the command-line keys it read — names only, never values.

## Browser configuration

A browser portal reads a realm-keyed configuration document from the server through the public
`browser.config.get` method. The same shape is used at build time, in the suite's
`index.browser.ts`, and in a deployment's rc file; the browser merges the served document over the
build-time one once at startup (`@@D-1217`), so a changed title, brand, theme, language list or
home page takes effect without rebuilding the bundle.

Write the deployment's block under `browser.config`, keyed by the realm names the browser suite
uses (`ui` for `blong-browser`, `analytics` for `blong-analytics`):

```yaml
browser:
    config:
        ui:
            portal:
                portal:
                    title: National Olympic Information Platform
                    brand:
                        logoUrl: /s/sport-logo-mark.svg
                        orgTitle: Bulgarian Olympic Committee
        analytics:
            measurementId: G-XXXXXXXXXX
```

The method is public and therefore carries no secret (`@@D-1216`): the block it answers is
world-readable by construction. The three layers merge build-time configuration < rc file < database
(`@@D-1215`). The database half is reached by the method name in `browser.config.databaseSource`;
the realm-filtered read `core.config.public` serves it and `browser.config.publicRealms` is the
allowlist of store realms it may answer (`@@D-1564`). Both keys must be set for the store layer to
be consulted; leaving either empty (the default) serves the rc and build-time layers only, and a
realm absent from the allowlist is never returned even when the store holds it.

```ts
// realm/blong-sport/index.ts — config.default
browser: {
    config: {
        databaseSource: 'core.config.public',
        publicRealms: ['ui', 'analytics'],
    },
},
```

A stored value overrides the rc and build-time layers; clearing the field removes the stored
property, so the rc value (then the build-time value) returns (`@@D-1568`). A saved change applies
when the portal next loads — the browser merges the served document once at startup. The portal
settings read from the merged document are `title`, `menuTitle`, `brand`, `theme`, `languages` and
`home`; the menu itself stays composed from the realms' `portalConfigGet` answers.

The worked examples are
[`uiConfigModel.ts`](https://github.com/feasibleone/blong/blob/main/core/blong-browser/meta/model/uiConfigModel.ts)
for the portal slice and
[`analyticsConfigModel.ts`](https://github.com/feasibleone/blong/blob/main/realm/blong-analytics/meta/model/analyticsConfigModel.ts)
for the analytics account; see
[`realm/blong-analytics`](https://github.com/feasibleone/blong/blob/main/realm/blong-analytics/README.md)
for the tag itself.

## Stored realm configuration

Startup configuration stays in the rc file; runtime, **non-secret** configuration lives in the
database in `realm/blong-core`:

| Table                 | Holds                                                                    |
| --------------------- | ------------------------------------------------------------------------ |
| `core_config`         | One row per realm: `realmName` (unique), `configVersion`, editor stamp   |
| `core_configProperty` | One row per leaf property: `configId`, dotted `propertyPath`, JSON value |

A property is read by realm and path through the join of the two tables:

```sql
SELECT p.propertyValue
  FROM core_config c
  JOIN core_configProperty p ON p.configId = c.configId
 WHERE c.realmName = 'sport' AND p.propertyPath = 'competition.defaultRoundCount'
```

The public API is two gateway methods guarded by the `configManage` capability: `core.config.get {}`
returns the realm-keyed document and `core.config.edit` persists it (one transaction per write,
bumping each named realm's version). A property cleared in the editor (a `null` leaf) is omitted
from the stored document, so the lower browser layer wins. `core.config.read {realmName, path?}` is
the private in-process read of one realm; `core.config.public {realms}` is the private
realm-filtered read the browser configuration channel calls — neither has validation, so no gateway
route is published (`@@D-1227`). `core.config.public` answers only the named realm slices; a
missing, empty or non-list `realms` answers `{}` and a realm not named is never returned
(`@@D-1564`). `coreConfigModel` assembles the realms' config models into one left-tabbed page
(`core.config.open`).

Only non-secret configuration belongs in the store: a credential, private key or token stays in the
rc file or the vault.

### What belongs in the editor

A candidate is exposed in the editor when three things hold (`@@D-1567`): it is **non-secret**
(`@@D-1231`), a runtime consumer **reads it** — not only a test or a docs sample — and changing it is
**safe without a restart** (nothing captured it at layer assembly). The current inventory:

| Candidate | Consumer today | Decision |
| --- | --- | --- |
| `analytics.measurementId` | `measurementIdOf` / `AnalyticsMount` | expose now |
| `ui.portal.portal.title`, `menuTitle`, `brand.*`, `theme` | `App.tsx` settings read | expose now |
| `ui.portal.portal.languages`, `home` | `App.tsx`, structured; no widget | defer (`T-1680@core/blong-browser`) |
| `ui.portal.portal.feedback.*` | `useFeedbackConfig`, not merged from the browser document | defer (`T-1679@core/blong-browser`) |
| `login.expire.*` | `blong-login` library, read once at layer assembly | defer (`T-1678@realm/blong-login`) |
| `access.db.password.*`, `fs.*`, `blob.*`, `kustomize.*`, gateway, ports | credentials or deployment/infrastructure | stay in rc |

### Adding a realm's configuration to the editor

A realm contributes a model, not a table: add `meta/model/<realm>ConfigModel.ts` with
`subject: '<realm>'`, `object: 'config'` and `pages: 'none'`. Its schema is rooted at the realm name
and its card fields use that root, because the document stores a realm's settings under its
`realmName` (`@@D-1228`). The configuration editor (`core.config`) auto-discovers every loaded
`object: 'config'`, `pages: 'none'` model, merges its schema and cards under that realm key, and
appends a left tab per realm to its own tab layout — so `core.config` names no realm and two realms
can both declare a field with the same name (`@@D-1273`). A model can also reuse another loaded
model's card directly in a layout entry by writing the qualified name
`<subject>.<object>.<card>` (for example in `editThumbIndex.items.widgets`); the aggregator imports
the card and merges its schema.

The worked examples are
[`analyticsConfigModel.ts`](../../../../realm/blong-analytics/meta/model/analyticsConfigModel.ts)
(one field with the GA4 pattern shared with its runtime reader) and
[`uiConfigModel.ts`](../../../../core/blong-browser/meta/model/uiConfigModel.ts) (portal identity,
branding and theme under the `ui.portal.portal` paths the shell reads); the editor model is
[`coreConfigModel.ts`](../../../../realm/blong-core/meta/model/coreConfigModel.ts). A realm whose
stored slice the portal should read also has to be named in the deployment's
`browser.config.publicRealms`; a browser-only realm such as `analytics` contributes the model
without a server half (`@@D-1566`).
