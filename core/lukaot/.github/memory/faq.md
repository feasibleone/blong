# FAQ — core/lukaot

Questions asked of the semantic index, the answer found and the evidence behind it. Entries here
concern `core/lukaot`; anything cross-cutting belongs in the repository-root memory.

## Open

## Answered

### Q-013 — Bytes metric m aggregate d-1204?

> _2026-12-16 · core/lukaot · answered · sha256:47b92e77e2e4_

Asked: 2026-12-16 — "bytes metric m aggregate d-1204"

Answer: The bytes metric follows the aggregate rule in @@D-1204 and the base hook described by
@@T-1069: the adapter facade binds bytes to m="*" beside the direction o, so both directions are
counted under the aggregate as well as the short fixed name from @@D-1199.

Evidence: @@T-1069 (0.728) @@D-1204 (0.703) @@D-1199 (0.689) @@T-1068 (0.656) @@D-1202 (0.650)
@@D-1205 (0.648) @@D-1200 (0.643) @@D-1207 (0.638)

Certainty: 0.85

Confirmed: yes — AdapterBase.bytesSent/bytesReceived use the bytes facade bound to m=* and
AdapterBase.test.ts plus tcp.metrics.test.ts assert both directions.
