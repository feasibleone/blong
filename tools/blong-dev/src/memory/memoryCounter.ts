/**
 * The shared counter client for memory ids.
 *
 * Allocation moved out of the local tree (`D-1238`, `D-1240`): every id is a
 * range reserved from `core.counter.next`, the generic route in the core realm.
 * The route knows nothing about memory kinds, so the `core.memory.<kind>`
 * convention lives here and nowhere else.
 *
 * The call goes through `blong-dev call`'s seam, exactly like `planTicket.ts`:
 * one `.blong_callrc`, one MLE session, and no second HTTP client. A unit test
 * replaces the seam with `setMemoryCounter`; the default path never falls back
 * to a local number when the route cannot be resolved (`D-1240`).
 */
import {CALL_RC, loadCallRc, matchByKey, resolveServer} from '../callRc.ts';
import {executeCall, messageOf} from '../commands/call.ts';
import {UsageError} from '../utils/usageError.ts';
import type {MemoryKind} from './memoryTypes.ts';

/** The method the client calls; the route is generic and the name rides in the payload. */
export const MEMORY_COUNTER_METHOD = 'core.counter.next';

/** The range a call reserved, inclusive. */
export interface IMemoryCounterRange {
    first: number;
    last: number;
}

/** The injected seam, shaped like `executeCall`: the argument list a call would receive. */
export type MemoryCounterCall = (args: string[]) => Promise<unknown>;

let callOverride: MemoryCounterCall | undefined;

/** Replace the call seam, or clear it with `undefined`. Tests use this; production never does. */
export const setMemoryCounter = (call?: MemoryCounterCall): void => {
    callOverride = call;
};

/** The counter name for one memory kind (`D-1238`). */
export const memoryCounterName = (kind: MemoryKind): string => `core.memory.${kind}`;

const refuseNoRoute = (root: string): never => {
    throw new UsageError(
        `cannot allocate a memory id: ${MEMORY_COUNTER_METHOD} has no route — no ${CALL_RC} found ` +
            `above ${root}. Add a ${CALL_RC} with server.chat and route "core.: chat" whose user ` +
            'holds "Agent CLI" or "Admin".',
    );
};

/**
 * Reserve `count` memory ids of one kind, at or above the caller's local floor.
 *
 * `atLeast` is the caller's `highestId(root, kind)`, so a tree ahead of the
 * shared mark cannot be handed a number it already holds (`D-1239`). A missing
 * route refuses before any write; a call that resolves and fails carries the
 * gateway's message unchanged in the refusal.
 */
export async function allocateMemoryIds(
    root: string,
    kind: MemoryKind,
    options: {count?: number; atLeast?: number} = {},
): Promise<IMemoryCounterRange> {
    const count = options.count ?? 1;
    const atLeast = options.atLeast ?? 0;
    if (!Number.isInteger(count) || count < 1 || count > 1000) {
        throw new UsageError('a memory id range must be between 1 and 1000 values');
    }
    if (!Number.isInteger(atLeast) || atLeast < 0 || atLeast > 10_000_000) {
        throw new UsageError('a memory id floor must be between 0 and 10,000,000');
    }
    const payload = {counterName: memoryCounterName(kind), count, atLeast};
    const args = [MEMORY_COUNTER_METHOD, JSON.stringify(payload)];
    if (!callOverride) {
        const loaded = loadCallRc(root);
        if (!loaded) refuseNoRoute(root);
        if (!matchByKey(loaded!.config.route, MEMORY_COUNTER_METHOD)) {
            throw new UsageError(
                `cannot allocate a memory id: no route for ${MEMORY_COUNTER_METHOD} in ` +
                    `${loaded!.path} — add route "core.: <server>" to a server whose user holds ` +
                    '"Agent CLI" or "Admin".',
            );
        }
        let resolved;
        try {
            resolved = resolveServer(loaded!.config, {method: MEMORY_COUNTER_METHOD});
        } catch (error) {
            throw new UsageError(
                `cannot allocate a memory id: ${MEMORY_COUNTER_METHOD} cannot be resolved from ` +
                    `${loaded!.path} — ${messageOf(error)}. Fix route "core.: <server>" in ` +
                    'the file.',
            );
        }
        if (resolved.alias) args.push('--server', resolved.alias);
        else if (resolved.entry?.url) args.push('--target', resolved.entry.url);
    }
    let answer: unknown;
    try {
        answer = await (callOverride ?? executeCall)(args);
    } catch (error) {
        throw new UsageError(
            `cannot allocate a memory id: ${MEMORY_COUNTER_METHOD} failed — ${messageOf(error)}`,
        );
    }
    const {first, last} = (answer ?? {}) as {first?: unknown; last?: unknown};
    if (
        typeof first !== 'number' ||
        !Number.isInteger(first) ||
        typeof last !== 'number' ||
        !Number.isInteger(last) ||
        last < first
    ) {
        throw new UsageError(
            `cannot allocate a memory id: ${MEMORY_COUNTER_METHOD} answered an unexpected result`,
        );
    }
    return {first, last};
}
