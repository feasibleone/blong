/**
 * The batch wire format the lukaot UDP sink writes and the log viewer reads.
 *
 * Defined in `core/lukaot/src/packets.ts` (`@@D-930`), and repeated here because a suite artifact
 * excludes lukaot (a platform package) and links only the public `@feasibleone/blong` and
 * `@feasibleone/blong-fn` packages (`@@D-1447`). `pipeline.test.ts` sends through lukaot's writer to
 * this viewer's receiver, so the two copies cannot drift silently.
 */

import {randomBytes} from 'node:crypto';
import type {Socket} from 'node:dgram';

/** Where a batch is sent, and how large one packet may be. */
export interface IBatchTarget {
    host: string;
    port: number;
    /** Largest packet to send, header included. */
    maxPacketSize: number;
}

/** 8 bytes of batch id, then `index` and `total` as big-endian uint16. */
export const HEADER_SIZE = 12;

function createPacketHeader(batchId: Buffer, index: number, total: number): Buffer {
    const header = Buffer.alloc(HEADER_SIZE);
    batchId.copy(header, 0);
    header.writeUInt16BE(index, 8);
    header.writeUInt16BE(total, 10);
    return header;
}

function splitPayload(payload: Buffer, maxPayloadSize: number): Buffer[] {
    const chunks: Buffer[] = [];
    for (let offset = 0; offset < payload.length; offset += maxPayloadSize)
        chunks.push(payload.subarray(offset, Math.min(offset + maxPayloadSize, payload.length)));
    return chunks;
}

/** Send one batch, splitting it when it does not fit a packet. */
export function sendBatch(socket: Socket, lines: readonly string[], target: IBatchTarget): void {
    if (lines.length === 0) return;
    const batchId = randomBytes(8);
    const payload = Buffer.from(JSON.stringify(lines));
    const chunks = splitPayload(payload, Math.max(target.maxPacketSize - HEADER_SIZE, 1));
    for (let index = 0; index < chunks.length; index += 1) {
        const packet = Buffer.concat([
            createPacketHeader(batchId, index, chunks.length),
            chunks[index]!,
        ]);
        socket.send(packet, 0, packet.length, target.port, target.host);
    }
}
