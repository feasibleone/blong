import {library} from '@feasibleone/blong';

/**
 * `adapter/db/actorBuf.ts` — the two id conversions the db handlers need.
 *
 * `idBuf` turns a ticket id of any of the forms the API uses — a 26-character ULID, a dashed UUID,
 * hex or the base64 a read hands back — into the 16 bytes a `binary(16)` column stores. A
 * transaction's builder is not the adapter's wrapped builder, so the conversion is explicit here
 * rather than assumed of the query (`@@F-892`).
 *
 * `actorBuf` does the same for the caller: the token's `sub` is the crockford rendering of the
 * resource id, and the tests and internal callers pass a dashed UUID, hex or base64 string. An
 * actor that is none of these has no resource row, so the column stays null and the ticket keeps
 * the `external*` identity alone (`@@D-1075`).
 */
function toBuffer(value: unknown, crockfordDecode: (data: string) => Uint8Array): Buffer | null {
    if (value === null || value === undefined) return null;
    if (Buffer.isBuffer(value)) return value;
    if (typeof value === 'object') {
        // A id that crossed a JSON boundary arrives as Buffer's own serialised shape.
        const revived = value as {type?: string; data?: number[]};
        if (revived.type === 'Buffer' && Array.isArray(revived.data)) {
            return Buffer.from(revived.data);
        }
        return null;
    }
    const text = String(value);
    const dashed = text.replaceAll('-', '');
    if (/^[0-9a-f]{32}$/i.test(dashed)) return Buffer.from(dashed, 'hex');
    if (/^[A-Za-z0-9+/]{22}(={2})?$/.test(text) || /^[A-Za-z0-9+/]{24}$/.test(text)) {
        const raw = Buffer.from(text, 'base64');
        if (raw.length === 16) return raw;
    }
    if (text.length === 26) {
        try {
            return Buffer.from(crockfordDecode(text.toUpperCase()));
        } catch {
            // Not crockford — try base64 below.
        }
    }
    try {
        const raw = Buffer.from(text, 'base64');
        return raw.length === 16 ? raw : null;
    } catch {
        return null;
    }
}

export default library(({lib: {crockfordDecode, crockfordEncode}}) => ({
    actorBuf: (actorId: unknown): Buffer | null => toBuffer(actorId, crockfordDecode),
    idBuf: (id: unknown): Buffer => {
        const buf = toBuffer(id, crockfordDecode);
        if (!buf) {
            let shown = '';
            try {
                shown = JSON.stringify(id);
            } catch {
                shown = Object.prototype.toString.call(id);
            }
            throw new Error(`Cannot read ${shown} as a 16-byte id`);
        }
        return buf;
    },
    /**
     * A binary column's value in the form a read hands to a caller.
     *
     * A ULID rather than base64: an id names a directory in the agent's workspace, and base64's `+`,
     * `/` and `=` are not a directory name — `workspaceRootPath` refuses them, so half the tickets
     * would have no workspace at all (`@@D-1078`). Crockford is the same sixteen bytes in the
     * alphabet `idBuf` already reads back.
     */
    idStr: (value: unknown): string | null => {
        if (value === null || value === undefined) return null;
        if (Buffer.isBuffer(value)) return crockfordEncode(value);
        return String(value);
    },
}));
