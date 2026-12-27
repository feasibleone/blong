# Todo — realm/blong-login

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`realm/blong-login`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-074 — `cli` intent plus `blong-login` crashes the suite on load

> _2026-09-12 · realm/blong-login · open · sha256:7bf7a2d0c870_

`realm/blong-login/orchestrator/login/token.ts:27` destructures `gateway` from the layer api and
calls `gateway.config()` during handler creation to get the public signing keys. The `cli` intent
sets `gateway: false`, so the infra item is never built and the load dies with
`TypeError: Cannot read properties of undefined (reading 'config')`. Reproduced with
`node core/blong-gogo/bin/blong.ts cli` in `demo/handler-test-poc`, which is a two-platform suite
that includes login.

The consequence: the claim that `cli` is framework-level, so any realm or suite is drivable from a
terminal, holds only for suites without `blong-login` — blong-access, blong-suite, blong-marine and
handler-test-poc all fail. It does not block Stage 4, because the planned `core/blong-kukum/cli.ts`
is a kukum-realm-only server suite and `blong cli` there exits 0. Two candidate fixes, neither done:
make the `gateway.config()` read lazy in `blong-login`, moving it inside `jwks()`, which is the
better design since the keys are only needed per call; or keep a config-only gateway under `cli`, an
infra item that answers `config()` but never listens. The first is preferable — the second re-opens
the question of which components `cli` switches off.

### T-167 — The login session cleanup params have no test seam

> _2026-09-28 · realm/blong-login · open · sha256:9a62d3e8a63c_

The deleteAfter wiring passes login.expire.deleteAfter into the four access.session.cleanup calls
through a new sessionCleanupParams helper in orchestrator/login/sessionLib.ts, but nothing asserts
the value arrives. The helper is not in the package exports, so a unit test cannot import it, and
observing the effect end to end would need deleteAfter 0 in the test config, which flips the session
flow's revoked-versus-notFound assertions into each other. The wiring was checked by running the
access integration file: the login token create and authorization flow groups pass with deleteAfter
3600 flowing through the handler proxy. A seam worth adding later is a recording wrapper around
access.session.cleanup wired through login.methods.sessionCleanup, which would assert the params
without changing the shipped path.

### T-1601 — Add passkey policy, errors and method bindings to the login realm

> _2026-12-26 · realm/blong-login · open · sha256:7c706d9c7c07_

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

In `realm/blong-login/server.ts` extend the `login` validation with a `passkey` object (`enabled`
boolean, optional `rpId`, `rpName`, `origins` array, numeric `timeout` and `challengeTtl`,
`userVerification` union) and add defaults with `enabled: false`. Add `passkeyGet`, `passkeyFind`,
`passkeyAdd`, `passkeyEdit`, `passkeyChallengeAdd` and `passkeyChallengeConsume` to
`LoginMethodKey`, `LOGIN_METHOD_DEFAULTS` (`access.passkey.get`, `access.passkey.find`,
`access.passkey.add`, `access.passkey.edit`, `access.passkey.challenge.add`,
`access.passkey.challenge.consume`) and `ResolvedLoginMethods` in
`orchestrator/login/sessionLib.ts`. Add typed errors `login.passkeyDisabled` (400),
`login.passkeyChallengeInvalid` (401), `login.passkeyVerificationFailed` (401),
`login.passkeyCounterInvalid` (401) and `login.passkeyAlreadyRegistered` (409) to `error/error.ts`.
Add `@simplewebauthn/server` to `realm/blong-login/package.json` and update the lockfile with
`node common/scripts/install-run-rush.js update`.

- verify: `cd realm/blong-login && blong-dev lint && npm run build`

### T-1602 — Factor shared session issuance out of password login

> _2026-12-26 · realm/blong-login · open · sha256:19b96e409a35_

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

Create `realm/blong-login/orchestrator/login/sessionIssue.ts` as an injected `library` exposing
`issueSession(identity, $meta)` and move the post-credential block of `loginTokenCreate.ts` into it:
the `accessLogin` gate, best-effort `profileGet` language resolution, JWT minting via `token`,
`sessionCreate`, `sessionCleanup`, `auditRecord` and the restore cookie set through
`$meta.httpResponse`. `loginTokenCreate` keeps its two credential checks and calls `issueSession` on
success; the resulting token, session, cookie and audit behaviour must be unchanged. Passkey
verification will call the same helper with `credentialType: 'passkey'`.

- verify: `cd realm/blong-access && blong-dev test` (the `test.login.flow`, `test.session.flow` and
  `test.profile.flow` groups)

### T-1603 — Implement the passkey authentication ceremony endpoints

> _2026-12-26 · realm/blong-login · open · sha256:fe99a39a6f78_

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

Add an injected library `orchestrator/login/passkeyLib.ts` that checks `login.passkey.enabled`,
resolves `rpId` and `origin` from configuration or from `$meta.httpRequest` (using the
`x-forwarded-host` / `x-forwarded-proto` logic in `loginOidcGetConfiguration.ts`), creates and
consumes challenges through the bound methods, and wraps `generateAuthenticationOptions` and
`verifyAuthenticationResponse` from `@simplewebauthn/server`. Add
`orchestrator/login/loginPasskeyGetOptions.ts` with gateway validation
`gateway/login/login.passkey.getOptions.ts` (`auth: 'login'`): issue discoverable options
(`allowCredentials` empty), store a challenge of ceremony `authentication` with the challenge TTL,
and return `{challengeId, options}`. Add `orchestrator/login/loginPasskeyVerify.ts` with
`gateway/login/login.passkey.verify.ts` (`auth: 'login'`), taking `{challengeId, response}`: consume
the authentication challenge, look up the passkey with `methods.passkeyGet`, verify the assertion
against the expected challenge, origin and rpId, require the returned `userHandle` to equal the
base64url user key, refuse a positive sign counter that does not advance (counter 0 is allowed for
synced passkeys), record the new counter and `lastUsedAt` through `methods.passkeyEdit`, resolve
permissions with `methods.permissionList`, and call `issueSession` so the audit records
`credentialType: 'passkey'`. Verification failures throw the generic
`login.passkeyVerificationFailed` error without distinguishing unknown credential from bad
signature.

- verify: `cd realm/blong-login && blong-dev lint`

### T-1604 — Implement the passkey registration ceremony endpoints

> _2026-12-26 · realm/blong-login · open · sha256:c5c137b1530d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

Add `orchestrator/login/loginPasskeyGetRegistrationOptions.ts` with gateway validation
`gateway/login/login.passkey.getRegistrationOptions.ts` (bearer): resolve the actor's profile with
`methods.profileGet`, create a registration challenge bound to the actor's user id, load
`excludeCredentials` from `methods.passkeyFind`, and return options whose `user.id` is the base64url
binary user key, `user.name` is the email or username and `user.displayName` comes from the profile
person when present, with `authenticatorSelection` requesting `residentKey: 'required'` and
`userVerification: 'required'`. Add `orchestrator/login/loginPasskeyAdd.ts` with gateway validation
`gateway/login/login.passkey.add.ts` (bearer), taking `{challengeId, response, name?}`: consume the
registration challenge and require it to belong to the actor, verify with
`verifyRegistrationResponse` requiring user verification, refuse a credential id that already exists
with `login.passkeyAlreadyRegistered`, store the public key, counter, transports, AAGUID and backup
flag through `methods.passkeyAdd`, record an audit entry, and return the created passkey summary.
Default the label to a readable name when `name` is absent.

- verify: `cd realm/blong-login && blong-dev lint`

### T-1678 — Expose login.expire in the configuration editor

> _2026-12-27 · realm/blong-login · open · sha256:103783bb3098_

The login realm's session expiry (`login.expire.*`) is a configuration candidate deferred from the
configuration editor: its reader runs once at layer assembly (`realm/blong-login`'s token
orchestrator), so changing the value in the editor would not apply until a restart. Unblocked by
moving the expiry read into the token handlers so it is read per call, then adding a
`loginConfigModel` part model and naming `login` in the deployment's `browser.config.publicRealms`
if the portal needs it.

## Done

### T-1481 — Use injected secret and blong apiDocs helpers in login, kustomize, and doc realm

> _2026-12-20 · realm/blong-login · done · sha256:b23f083fbe9d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

Move `realm/blong-login/orchestrator/login/refresh.ts` to the injected `cipherPair`/`ICipher`
helpers (from `lib`), change `core/blong-realm/orchestrator/doc/blongDocFind.ts` and
`realm/blong-kustomize/generator.ts`/`plan.ts` to `@feasibleone/blong/apiDocs`, and remove
`blong-lib` runtime imports from those packages. Keep `realm/blong-kustomize/bin/provision.ts`
working through the same blong subpath if it still needs secret helpers; `bin/` remains outside
deployed source.

- verify: `cd realm/blong-login && blong-dev test && blong-dev lint`;
  `cd core/blong-realm && blong-dev test && blong-dev lint`;
  `cd realm/blong-kustomize && blong-dev test && blong-dev lint`

Login refresh uses injected lib.cipherPair/ICipher; blong-realm and kustomize use
@feasibleone/blong/apiDocs; kustomize bin uses blong/node secret helpers; removed blong-lib runtime
deps; lint/tests pass.
