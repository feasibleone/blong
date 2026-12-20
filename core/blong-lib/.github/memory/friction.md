# Frictions — core/blong-lib

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `core/blong-lib`; anything cross-cutting belongs in the repository-root memory.

## Open

### F-276 — A test that set the slow margin alone also got the reporting threshold

> _2026-09-26 · core/blong-lib · open · sha256:c4aba3314095_

CI failed `withProgress › warns when a step finishes past the slow margin` with `2 !== 1`, the
second assertion seeing a "still running" line where it expected "took". The test passed
`slowMs: 10` and `intervalMs: 10_000` over a 60ms step, written as if the reporting threshold were
independent of the margin; the implementation defaults `thresholdMs` to `slowMs` on purpose — a step
slow enough to warn about is slow enough to report on while it runs — so the step reported at 10ms
as well as at completion. Fix: the test states `thresholdMs: 10_000`, out of the step's reach, to
isolate the completion line, and a new test pins the default so the pairing is asserted rather than
assumed. Lesson: when a unit test sets one of a pair of defaults, it must state the other, or a
later pairing silently re-interprets the test.

### F-895 — crockfordEncode reversed its caller's Buffer in place

> _2026-12-03 · core/blong-lib · open · sha256:6fb95f38a61b_

`crockfordEncode` used `input.slice().reverse()`. On a `Uint8Array` that copies, but `Buffer#slice`
is a view over the same memory, so encoding a `Buffer` reversed the caller's bytes in place. The
first call returned the right string and left the buffer backwards; the next encode of that id
returned a different string, and an id read back from the database no longer matched the one that
was written. It cost a debugging cycle in `realm/blong-ticket` where every add-then-read test failed
with "Ticket ... does not exist".

The fix is `Uint8Array.from(input).reverse()`, which copies first. The knock-on is worth knowing:
`realm/blong-access/adapter/db/accessSessionCreate.ts` reversed the 16 bytes of a user key before
insert, compensating for the mutation — the credential check encoded the user row's buffer and then
read the same, already reversed, buffer for `userKey`. With the encoder fixed that workaround stored
every session under a byte-reversed user id and the foreign key failed. Remove such a reversal when
the reason for it is this bug.

Lesson: a helper typed `Uint8Array` may still receive a `Buffer`, and `slice` is not the same
operation on the two.

### F-917 — A named node-builtin import in a shared module kills the browser at load

> _2026-12-04 · core/blong-lib · open · sha256:d5fd1e791eb1_

A Playwright run in `core/blong-kopi` failed every test with a pageerror reading
`Module "node:crypto" has been externalized for browser compatibility`, naming `createCipheriv` as
the access, and the Vite server put the frame at `core/blong-lib/secret.ts:1:54` — module
evaluation, not a call site. The module had become reachable from the browser because `blong-config`
now imports `secretRenderContext` from it (to resolve the `open()` envelope in an rc file);
`blong-config` sits in the browser graph through `ConfigRuntime`, which `AdapterBase` and
`layerProxy` import, even though the browser's own `loadConfig` never calls it.

The lesson is about the _shape_ of the import, not the dependency. Vite replaces a node builtin with
a proxy whose property getters throw, and a **named** import is a destructuring read of that proxy —
it runs when the module is evaluated, so the browser dies before any function is called.
`import * as nodeCrypto from 'node:crypto'` binds the namespace and touches nothing until a function
reads a member, which in a browser is never; that is also why the old CJS `ut-function.cbc`
(`const crypto = require('crypto')` at its top) could sit in the browser bundle for years without a
symptom. Any module the browser can reach and the server must also have — `blong-config`, a shared
helper — needs the namespace form.

Two things came out of it: `core/blong-browser/src/browserBundle.test.ts` reported the pair as
`crypto <- core/blong-lib/secret.ts` and its allow-list now names `secret.ts` with the reason, where
before it named `ut-function.cbc`; and the test's message identifies the module but not the shape of
the import — the frame in the Vite log (`secret.ts:1:54`) is what did.

### F-1007 — blong-lib compatibility re-export closed a blong-dev workspace cycle

> _2026-12-20 · core/blong-lib · open · sha256:a531cbdef96a_

Setting `core/blong-lib` to depend on `@feasibleone/blong` for the compatibility re-exports closed a
workspace cycle through `blong-dev`: `blong -> lukaot -> blong-dev -> blong-lib -> blong`. The cycle
is broken by removing the `@feasibleone/blong-dev` devDependency from `core/blong` and `core/lukaot`
and invoking the workspace CLI script (`node ../../tools/blong-dev/bin/blong-dev.ts`) in their
`ci-lint`/`ci-test`/`test` scripts, so `blong-lib` can keep a proper package dependency on `blong`.

## Resolved

### F-857 — A cipher that answers an empty string for the wrong input

> _2026-11-26 · core/blong-lib · resolved · sha256:cd7c6142d7e9_

Writing the first sealed value cost an afternoon of confused empty strings. `cbc.decrypt` takes a
hex ciphertext and answers `''` for anything it cannot parse — base64, a misplaced quote, a value
decrypted twice — so the failure looks like an empty password rather than an error, and the template
renderer that calls it reports nothing either: `${decrypt('…')}` resolves to `''` and the component
starts with a blank credential. Two shapes of the same mistake were made here before it was
understood: a 32-character key, which is the _block_ size and throws `Invalid key length` on the
first encrypt, and a base64 blob, which silently decrypts to nothing. `secretDecrypt` now refuses a
value that is not hex, and it refuses a plaintext handed to it a second time — which is how `open`
returning the plaintext and a caller decrypting it again is caught. The lesson is that a cipher with
a silent failure mode needs a wrapper that validates its input shape, not a comment saying what the
shape is.

secretDecrypt refuses non-hex and a double decrypt; the tooling emits hex only and the docs state
the two shapes
