# Rationale — realm/blong-access

The problem a plan starts from and the design intent behind it, kept after the plan is released.
Entries here concern `realm/blong-access`; anything cross-cutting belongs in the repository-root
memory.

## Planned

### R-039 — Login with a passkey — WebAuthn sign-in and enrollment

> _2026-12-26 · realm/blong-access · planned · sha256:124bef9e585e_

**The problem.** `login.token.create` authenticates a user only through `access.credential.check`
(PBKDF2 password) or `access.credential.checkClient` (client secret), and `login.token.exchange`
through a Google identity. `Login.tsx` renders a password form and an optional Google button only.
Nothing in the repository implements WebAuthn: there are no passkey records, no challenge stores, no
ceremony endpoints and no browser credential calls. The existing `access_credential` table cannot
carry a passkey as-is because `accessCredentialAdd` stores one active hashed-secret row per
`(user, credentialType)` and rotates older rows, while a user may hold several passkeys, each
identified by a unique WebAuthn credential id and public key rather than a secret hash.

**What we are building.** `realm/blong-access` gains two schema tables (`access_passkey` and
`access_passkey_challenge`), adapter handlers for passkey records and single-use challenges, and
self-service list/rename/remove endpoints. `realm/blong-login` gains the WebAuthn policy
configuration, injected libraries for relying-party resolution and session issuance, and four
ceremony endpoints (`login.passkey.getOptions`, `login.passkey.verify`,
`login.passkey.getRegistrationOptions`, `login.passkey.add`); the existing password path keeps its
behaviour by delegating to the shared session issuance. `core/blong-browser` gains WebAuthn browser
helpers, the passkey auth orchestrators, the sign-in button on the login screen and the app-config
wiring; `realm/blong-access` exposes enrollment and management on its profile page.
`core/blong-gogo` adds the two public ceremony routes to the browser MLE codec, and the reference
suite enables the feature.

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

## Implemented
