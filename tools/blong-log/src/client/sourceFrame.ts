import type {LogEntry} from '../types.ts';

/**
 * One frame yielded by a host's subscription (`@@D-1558`).
 *
 * A frame with `entries` is merged directly without another `load`; a frame without `entries` is
 * the older nudge shape and still costs one `load`; `reset: true` replaces the page rather than
 * merging a hole (`@@D-1560`).
 */
export interface LogViewerFrame {
    entries?: LogEntry[];
    last?: string;
    size?: number;
    reset?: boolean;
}

/** The most rows the viewer keeps before it drops the oldest half. */
export const VIEWER_MAX_ENTRIES = 10000;
/** How many rows remain after the rolling cap trims the oldest. */
export const VIEWER_KEEP_ENTRIES = 5000;

/** Merge entries by id, sort by id and apply the viewer's rolling cap. */
export function mergeEntries(prev: LogEntry[], incoming: LogEntry[]): LogEntry[] {
    if (incoming.length === 0) return prev;
    const seen = new Set(prev.map(entry => entry.id));
    const added = incoming.filter(entry => !seen.has(entry.id));
    if (added.length === 0) return prev;
    const next = [...prev, ...added];
    next.sort((a, b) => a.id.localeCompare(b.id));
    return next.length > VIEWER_MAX_ENTRIES ? next.slice(-VIEWER_KEEP_ENTRIES) : next;
}

/** Read a yielded subscription value as a frame, or `undefined` when it is a plain nudge. */
export function sourceFrameOf(value: unknown): LogViewerFrame | undefined {
    if (typeof value !== 'object' || value === null) return undefined;
    const frame = value as LogViewerFrame;
    if (Array.isArray(frame.entries) || frame.reset === true) return frame;
    return undefined;
}

/** What the component should do with one yielded subscription value. */
export type SourceFrameAction =
    | {kind: 'load'}
    | {kind: 'reload'}
    | {kind: 'merge'; entries: LogEntry[]; cursor?: string}
    | {kind: 'replace'; entries: LogEntry[]; cursor?: string};

/** Apply one frame to the current entries, naming the action the component must take. */
export function applySourceFrame(prev: LogEntry[], value: unknown): SourceFrameAction {
    const frame = sourceFrameOf(value);
    if (!frame) return {kind: 'load'};
    const entries = Array.isArray(frame.entries) ? frame.entries : undefined;
    if (frame.reset) {
        if (entries === undefined) return {kind: 'reload'};
        const next = mergeEntries([], entries);
        const cursor = frame.last ?? next[next.length - 1]?.id;
        return {kind: 'replace', entries: next, ...(cursor === undefined ? {} : {cursor})};
    }
    if (entries !== undefined) {
        const next = mergeEntries(prev, entries);
        const cursor = frame.last ?? entries[entries.length - 1]?.id;
        return {kind: 'merge', entries: next, ...(cursor === undefined ? {} : {cursor})};
    }
    return {kind: 'load'};
}
