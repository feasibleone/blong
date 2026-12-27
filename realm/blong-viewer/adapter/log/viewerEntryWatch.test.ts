import t from 'tap';

import type {IMeta} from '@feasibleone/blong';
import type {LogEntry} from '@feasibleone/blong-log/types';

import viewerEntryWatch from './viewerEntryWatch.ts';
import {ViewerStore} from './store.ts';

interface IWatch {
    entries?: LogEntry[];
    last?: string;
    size: number;
    reset?: boolean;
}

interface IWatchSource {
    viewerEntryWatch(
        params: {after?: string; details?: boolean},
        $meta: IMeta,
    ): AsyncIterable<IWatch>;
}

function sourceOf(store: ViewerStore): IWatchSource {
    const factory = viewerEntryWatch as unknown as (api: unknown) => IWatchSource;
    return factory({lib: {store: () => store}});
}

async function within<T>(promise: Promise<T>, what: string, timeoutMs = 1000): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`no ${what} within ${timeoutMs}ms`)), timeoutMs);
    });
    try {
        return await Promise.race([promise, timeout]);
    } finally {
        if (timer) clearTimeout(timer);
    }
}

function idleStore(size = 100): ViewerStore {
    return new ViewerStore(size);
}

t.test('viewer.entry.watch carries records by default', async t => {
    const store = idleStore();
    const first = store.add({msg: 'a'});
    const second = store.add({msg: 'b'});
    const controller = new AbortController();
    const iterator = sourceOf(store)
        .viewerEntryWatch({}, {abort: controller.signal})
        [Symbol.asyncIterator]();
    try {
        const frame: IWatch | undefined = (await within(iterator.next(), 'opening frame')).value;
        t.same(
            frame?.entries?.map(entry => entry.id),
            [first.id, second.id],
            'the opening frame carries the recent window',
        );
        t.equal(frame?.last, second.id, 'last is the id of the last carried record');
        t.equal(frame?.size, 2, 'size is the buffer size');
        t.equal(frame?.reset, undefined, 'a current reader is not reset');
    } finally {
        controller.abort();
        await iterator.return?.(undefined);
    }
    t.end();
});

t.test('a burst over 200 arrives completely, in order and under the byte budget', async t => {
    const store = idleStore(2000);
    const baseline = store.add({msg: 'baseline'});
    const controller = new AbortController();
    const iterator = sourceOf(store)
        .viewerEntryWatch({after: baseline.id}, {abort: controller.signal})
        [Symbol.asyncIterator]();

    const burst: LogEntry[] = [];
    for (let index = 0; index < 450; index++) {
        burst.push(store.add({msg: `burst-${index}`, fields: {marker: `burst-${index}`}}));
    }

    const frames: IWatch[] = [];
    const received: string[] = [];
    try {
        let first = true;
        while (received.length < burst.length) {
            const next = await within(iterator.next(), `frame ${frames.length + 1}`);
            t.ok(!next.done, 'the stream is still open');
            if (first) {
                t.ok(
                    next.value.entries !== undefined && next.value.entries.length > 0,
                    'the first frame already carries the backlog',
                );
                first = false;
            }
            const frame: IWatch = next.value;
            frames.push(frame);
            t.ok(
                (frame.entries?.length ?? 0) <= 200,
                'a frame stays within the count budget',
            );
            t.ok(
                new TextEncoder().encode(JSON.stringify(frame)).length <= 64 * 1024,
                'a frame stays below the serialized byte budget',
            );
            received.push(...(frame.entries ?? []).map(entry => entry.id));
        }
        t.equal(received.length, burst.length, 'every record arrives exactly once');
        t.same(
            received,
            burst.map(entry => entry.id),
            'records arrive in strictly ascending id order without skips',
        );
        t.equal(
            frames[frames.length - 1]?.last,
            store.last(),
            'the final cursor equals the buffer last id',
        );
        t.ok(frames.length > 1, 'the burst is split over successive frames');
    } finally {
        controller.abort();
        await iterator.return?.(undefined);
    }
    t.end();
});

t.test('a cursor that left the buffer gets a reset frame; a live cursor does not', async t => {
    const store = idleStore(3);
    const a = store.add({msg: 'a'});
    const b = store.add({msg: 'b'});
    const c = store.add({msg: 'c'});
    const d = store.add({msg: 'd'});
    t.equal(store.oldest(), b.id, 'the oldest retained id is exposed');

    const controller = new AbortController();
    const stale = sourceOf(store)
        .viewerEntryWatch({after: a.id}, {abort: controller.signal})
        [Symbol.asyncIterator]();
    try {
        const frame: IWatch | undefined = (await within(stale.next(), 'reset frame')).value;
        t.equal(frame?.reset, true, 'a wrapped-old cursor is told to reset');
        t.same(
            frame?.entries?.map(entry => entry.id),
            [b.id, c.id, d.id],
            'the reset frame carries the current recent window',
        );
        t.equal(frame?.last, d.id, 'and sets the cursor to the window last id');
    } finally {
        controller.abort();
        await stale.return?.(undefined);
    }

    const live = new AbortController();
    const liveIterator = sourceOf(store)
        .viewerEntryWatch({after: c.id}, {abort: live.signal})
        [Symbol.asyncIterator]();
    try {
        const frame: IWatch | undefined = (await within(liveIterator.next(), 'live frame')).value;
        t.equal(frame?.reset, undefined, 'a live cursor gets no reset');
        t.same(
            frame?.entries?.map(entry => entry.id),
            [d.id],
            'and only the records after it',
        );
    } finally {
        live.abort();
        await liveIterator.return?.(undefined);
    }

    const current = new AbortController();
    const currentIterator = sourceOf(store)
        .viewerEntryWatch({after: d.id}, {abort: current.signal})
        [Symbol.asyncIterator]();
    const pending = currentIterator.next();
    try {
        await within(pending, 'a quiet frame', 150);
        t.fail('a current cursor is told nothing');
    } catch {
        t.pass('a current cursor stays quiet');
    } finally {
        current.abort();
        await currentIterator.return?.(undefined);
    }
    t.end();
});

t.test('details: false stays a cursor-only frame', async t => {
    const store = idleStore();
    const first = store.add({msg: 'a'});
    const controller = new AbortController();
    const iterator = sourceOf(store)
        .viewerEntryWatch({details: false}, {abort: controller.signal})
        [Symbol.asyncIterator]();
    try {
        const opening: IWatch = (await within(iterator.next(), 'opening cursor frame')).value;
        t.same(Object.keys(opening).sort(), ['last', 'size'], 'opening carries only cursor and size');
        t.equal(opening.last, first.id, 'and the cursor is the buffer last id');

        const second = store.add({msg: 'b'});
        const moved: IWatch = (await within(iterator.next(), 'moved cursor frame')).value;
        t.same(Object.keys(moved).sort(), ['last', 'size'], 'a wake stays cursor-only');
        t.equal(moved.last, second.id, 'and the cursor moved to the new record');
    } finally {
        controller.abort();
        await iterator.return?.(undefined);
    }

    const staleStore = idleStore(1);
    const old = staleStore.add({msg: 'old'});
    staleStore.add({msg: 'new'});
    const staleController = new AbortController();
    const stale = sourceOf(staleStore)
        .viewerEntryWatch({after: old.id, details: false}, {abort: staleController.signal})
        [Symbol.asyncIterator]();
    try {
        const frame: IWatch = (await within(stale.next(), 'cursor reset frame')).value;
        t.equal(frame.reset, true, 'a stale cursor-only reader is told to reset');
        t.equal(frame.entries, undefined, 'and no records are added to a cursor-only frame');
    } finally {
        staleController.abort();
        await stale.return?.(undefined);
    }
    t.end();
});

t.test('a record above the stream frame cap does not kill the stream', async t => {
    const store = idleStore(10);
    const before = store.add({msg: 'before'});
    const huge = store.add({msg: 'huge', blob: 'x'.repeat((1 << 20) + 1000)});
    const after = store.add({msg: 'after'});
    const controller = new AbortController();
    const iterator = sourceOf(store)
        .viewerEntryWatch({after: before.id}, {abort: controller.signal})
        [Symbol.asyncIterator]();
    try {
        const reset: IWatch = (await within(iterator.next(), 'reset frame')).value;
        t.equal(reset.reset, true, 'the oversized record is reported by a reset frame');
        t.equal(reset.last, huge.id, 'and the cursor moves past it so the stream continues');
        const resumed: IWatch = (await within(iterator.next(), 'next frame')).value;
        t.same(
            resumed.entries?.map(entry => entry.id),
            [after.id],
            'records after the oversized one still arrive',
        );
        t.equal(resumed.reset, undefined, 'and the stream stays alive');
    } finally {
        controller.abort();
        await iterator.return?.(undefined);
    }
    t.end();
});
