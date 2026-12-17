# Frictions — core/blong-mle

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `core/blong-mle`; anything cross-cutting belongs in the repository-root memory.

## Open

### F-787 — A base64url salt met a plain atob

> _2026-11-21 · core/blong-mle · open · sha256:9368b7d00380_

The sealed stream's salt travels in `x-blong-stream-salt` as base64url (a header value must survive
a URL and a header parser), and the reader decoded it with plain `atob`, which rejects `-` and `_`.
The browser failed with an `InvalidCharacterError` from `atob` ("the string to be decoded is not
correctly encoded"), reported by the page as "the subscription failed".

`fromBase64` now accepts both alphabets — plain base64 never contains either character, so nothing
is ambiguous — because the asymmetry was between two encoders written at different times for
different reasons, which is the shape most encoding bugs take.

## Resolved

### F-720 — A packet-shaped rejection hid a typed error from the caller

> _2026-11-11 · core/blong-mle · resolved · sha256:2bb355d63976_

An over-ceiling ask was refused correctly, but blong-dev call printed the raw MLE envelope instead
of the reason, and the reply said 500 where the realm declared 400. The client was innocent: the
envelope decrypted fine and contained an empty object. A temporary probe at the gateway's catch
showed the caught value was an Array with keys `[0, method]` — the dispatch error packet
`[error, $meta]` rethrown whole — so type and statusCode were undefined on what the gateway read,
the reply took the 500 default, and \_formatError built {} because none of the fields it copies
exist on an array. One path rethrows the packet this way and it is not yet known which. The gateway
now unwraps a packet before reading it (gatewayCaught.ts, with a test), and the same call answers
the typed message at 400. Worth finishing: find the path that rethrows the packet, so the guard is a
belt rather than the only fix, and note that busGateway re-raises a decrypted error with
Object.assign(new Error(), payload), which loses fields the same way when the payload is a packet.

the gateway unwraps the dispatch packet before formatting the error; a packet-shaped rejection no
longer loses type and statusCode
