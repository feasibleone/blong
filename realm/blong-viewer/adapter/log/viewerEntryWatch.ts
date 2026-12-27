import type {IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';
import type {LogEntry} from './store.ts';

/**
 * `viewer.entry.watch` — the records that arrived, and the cursor after them (`@@D-986`).
 *
 * A frame carries the records by default: `{entries, last, size}` (`@@D-986`, `@@D-1557`).
 * `details: false` stays an opt-in cursor-only mode that answers `{last, size}` and no
 * `entries` (`@@D-1561`). A reader whose cursor left the buffer is told with `reset: true`
 * and the current recent window, so it replaces its page rather than merging a hole (`@@D-1560`).
 *
 * A frame never advances its cursor past a record it did not carry (`@@D-1559`). The handler
 * chunks by a conservative count and serialized byte budget below the stream cap, emits the
 * chunks back-to-back while a backlog remains, and sets `last` to the last id it actually sent.
 */
const MAX_FRAME_ENTRIES = 200;
const MAX_FRAME_BYTES = 64 * 1024;
/** Margin below the 1 MiB stream frame cap for the sealed envelope's own bytes. */
const FRAME_HARD_LIMIT = (1 << 20) - 1024;
const INITIAL_WINDOW = 200;

interface IWatchFrame {
    entries?: LogEntry[];
    last?: string;
    size: number;
    reset?: boolean;
}

const encoder = new TextEncoder();
const bytesOf = (value: unknown): number => encoder.encode(JSON.stringify(value)).length;

export default handler(({lib: {store}}) => ({
    async *viewerEntryWatch(
        params: {after?: string; details?: boolean},
        $meta: IMeta,
    ): AsyncIterable<IWatchFrame> {
        const window = store();
        const signal = $meta?.abort;
        const details = params?.details !== false;
        // Where this reader already is, so a frame says only what it has not been told.
        let seen = params?.after;

        let woken = false;
        let wake: (() => void) | undefined;
        const stop = window.onRecord(() => {
            woken = true;
            wake?.();
        });
        // One listener for the whole stream, and one that also releases the wake
        // already waiting (`@@F-798`).
        const leave = (): void => {
            wake?.();
        };
        signal?.addEventListener('abort', leave, {once: true});

        const frameOf = (
            entries: LogEntry[] | undefined,
            last: string | undefined,
            reset: boolean,
        ): IWatchFrame => ({
            ...(details && entries !== undefined ? {entries} : {}),
            ...(last !== undefined ? {last} : {}),
            size: window.size,
            ...(reset ? {reset: true} : {}),
        });

        const cursorFrame = (last: string | undefined, reset: boolean): IWatchFrame => ({
            ...(last !== undefined ? {last} : {}),
            size: window.size,
            ...(reset ? {reset: true} : {}),
        });

        /** Whether `after` no longer names a point the buffer can continue from. */
        const behind = (after: string | undefined): boolean => {
            if (after === undefined) return false;
            const oldest = window.oldest();
            const last = window.last();
            if (last === undefined || oldest === undefined) return true;
            return after < oldest || after > last;
        };

        /** Emit one snapshot as chunks, advancing `seen` only over what each frame carries. */
        function* emitEntries(entries: LogEntry[], resetFirst: boolean): Generator<IWatchFrame, void> {
            if (!details) return;
            if (entries.length === 0) {
                if (resetFirst) {
                    seen = undefined;
                    yield frameOf([], undefined, true);
                }
                return;
            }
            let index = 0;
            let first = resetFirst;
            while (index < entries.length) {
                const chunk: LogEntry[] = [];
                // Includes room for `reset: true` even on later chunks, so the budget is conservative.
                let chunkBytes = bytesOf({
                    entries: [],
                    last: 'x'.repeat(26),
                    size: window.size,
                    reset: true,
                });
                let resetNext = first;
                first = false;
                while (index < entries.length && chunk.length < MAX_FRAME_ENTRIES) {
                    const entry = entries[index];
                    const entryBytes = bytesOf(entry) + (chunk.length === 0 ? 0 : 1);
                    const projected = chunkBytes + entryBytes;
                    if (chunk.length === 0 && projected > FRAME_HARD_LIMIT) {
                        // A single record above the stream cap cannot be sent in one frame:
                        // report a reset after it and continue rather than killing the stream.
                        index += 1;
                        seen = entry.id;
                        yield frameOf([], entry.id, true);
                        resetNext = false;
                        break;
                    }
                    if (chunk.length > 0 && projected > MAX_FRAME_BYTES) break;
                    chunk.push(entry);
                    chunkBytes = projected;
                    index += 1;
                }
                if (chunk.length === 0) continue;
                const last = chunk[chunk.length - 1].id;
                seen = last;
                yield frameOf(chunk, last, resetNext);
            }
        }

        function* resetWindow(): Generator<IWatchFrame, void> {
            if (!details) {
                const last = window.last();
                seen = last;
                yield cursorFrame(last, true);
                return;
            }
            yield* emitEntries(window.recent({limit: INITIAL_WINDOW}), true);
        }

        /** Emit every entry after `seen`, chunked, until none remains. */
        function* drainFrames(): Generator<IWatchFrame, boolean> {
            let emitted = false;
            for (;;) {
                if (seen !== undefined && behind(seen)) {
                    yield* resetWindow();
                    emitted = true;
                    continue;
                }
                const pending = window.entriesAfter(seen);
                if (pending.length === 0) return emitted;
                yield* emitEntries(pending, false);
                emitted = true;
            }
        }

        try {
            if (params?.after === undefined) {
                if (!details) {
                    const last = window.last();
                    if (last !== undefined) {
                        seen = last;
                        yield cursorFrame(last, false);
                    }
                } else {
                    const recent = window.recent({limit: INITIAL_WINDOW});
                    if (recent.length > 0) yield* emitEntries(recent, false);
                }
            } else if (behind(seen)) {
                yield* resetWindow();
            } else if (!details) {
                const last = window.last();
                if (last !== undefined && last !== seen) {
                    seen = last;
                    yield cursorFrame(last, false);
                }
            } else {
                yield* drainFrames();
            }

            while (!signal?.aborted) {
                if (!woken) {
                    await new Promise<void>(resolve => {
                        wake = resolve;
                    });
                    wake = undefined;
                }
                if (signal?.aborted) break;
                woken = false;
                if (!details) {
                    if (behind(seen)) yield* resetWindow();
                    else {
                        const last = window.last();
                        if (last !== undefined && last !== seen) {
                            seen = last;
                            yield cursorFrame(last, false);
                        }
                    }
                    continue;
                }
                if (seen !== undefined && behind(seen)) yield* resetWindow();
                else yield* drainFrames();
            }
        } finally {
            signal?.removeEventListener('abort', leave);
            stop();
        }
    },
}));
