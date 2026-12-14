/**
 * Unit tests for the shared memory counter client (`memoryCounter.ts`).
 *
 * The client is the one place that knows the `core.memory.<kind>` convention,
 * and the injected seam is how the rest of the suite runs without a gateway.
 */
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {test} from 'tap';

import {allocateMemoryIds, setMemoryCounter} from './memoryCounter.ts';

test('a fake counter receives the memory name and payload', async t => {
    const calls: string[][] = [];
    setMemoryCounter(async args => {
        calls.push(args);
        return {first: 11, last: 12};
    });
    t.teardown(() => setMemoryCounter());

    const range = await allocateMemoryIds('/unused', 'friction', {count: 2, atLeast: 10});
    t.same(range, {first: 11, last: 12}, 'the range is passed through');
    t.equal(calls.length, 1, 'one call');
    t.equal(calls[0]?.[0], 'core.counter.next', 'the generic route is called');
    const payload = JSON.parse(calls[0]?.[1] ?? '{}') as Record<string, unknown>;
    t.equal(payload.counterName, 'core.memory.friction', 'the counter name is per kind');
    t.equal(payload.count, 2, 'the count is sent');
    t.equal(payload.atLeast, 10, 'the floor is sent');
});

test('a missing .blong_callrc is a refusal naming the route and the search', async t => {
    setMemoryCounter();
    const dir = mkdtempSync(join(tmpdir(), 'blong-dev-counter-'));
    t.teardown(() => rmSync(dir, {recursive: true, force: true}));

    let message = '';
    try {
        await allocateMemoryIds(dir, 'todo', {count: 1});
    } catch (error) {
        message = (error as Error).message;
    }
    t.match(message, /core\.counter\.next/, 'the refusal names the route');
    t.match(message, /\.blong_callrc/, 'and the file it looked for');
});

test('a file with no core route refuses and names the route it needs', async t => {
    setMemoryCounter();
    const dir = mkdtempSync(join(tmpdir(), 'blong-dev-counter-'));
    t.teardown(() => rmSync(dir, {recursive: true, force: true}));
    writeFileSync(
        join(dir, '.blong_callrc'),
        "server:\n  one: {url: 'http://one'}\n  two: {url: 'http://two'}\n",
    );

    let message = '';
    try {
        await allocateMemoryIds(dir, 'todo', {count: 1});
    } catch (error) {
        message = (error as Error).message;
    }
    t.match(message, /core\.counter\.next/, 'the refusal names the route');
    t.match(message, /\.blong_callrc/, 'and the file that failed to answer');
    t.match(message, /no route/, 'with the reason it named');
});

test('a gateway failure keeps the message it carried', async t => {
    setMemoryCounter(async () => {
        throw new Error('Authorization denied: method "core.counter.next" not allowed');
    });
    t.teardown(() => setMemoryCounter());

    await t.rejects(
        allocateMemoryIds('/unused', 'decision', {count: 1}),
        /Authorization denied: method "core\.counter\.next" not allowed/,
        'the gateway sentence survives the client',
    );
});
