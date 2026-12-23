/**
 * The worker clock, and the failure that took a process down (`@@F-934`).
 *
 * A rejection escaping a `setInterval` callback is an unhandled rejection and Node ends the process
 * for it; the deployed worker claimed a ticket, asked a question the chat platform refused, and the
 * exception travelled out of `agent.worker.tick` and out of the process with it. The clock therefore
 * catches every pass and reports the first failure once — while staying armed, because a worker that
 * stops after one bad pass is an idle host nobody notices.
 */

import {test} from 'tap';

import {startWorkerClock} from '../source/workerClock.ts';

/** Let the timer's queued callbacks run, without waiting for the interval itself. */
const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 5));

test('a pass that rejects is reported once and does not escape', async t => {
    const warnings: Array<{message: string; error: string}> = [];
    let passes = 0;
    const clock = startWorkerClock({
        tick: async () => {
            passes += 1;
            throw new Error('the question could not be asked');
        },
        tickMs: 1,
        warn: entry => warnings.push(entry),
    });
    await settle();
    clock.stop();
    t.ok(passes > 0, 'the clock ran at least one pass');
    t.equal(warnings.length, 1, 'and the failure is reported exactly once');
    t.match(warnings[0]?.message ?? '', /not claiming/, 'naming what stopped working');
    t.match(warnings[0]?.error ?? '', /could not be asked/, 'with the reason it failed');
});

test('a rejected pass does not stop the next one', async t => {
    let passes = 0;
    const clock = startWorkerClock({
        tick: async () => {
            passes += 1;
            if (passes === 1) throw new Error('the first pass failed');
        },
        tickMs: 1,
    });
    await clock.pass();
    await clock.pass();
    clock.stop();
    t.equal(passes, 2, 'the guard the first pass held is released for the second');
});

test('a slow pass delays the next rather than running two at once', async t => {
    let running = 0;
    let most = 0;
    let passes = 0;
    const clock = startWorkerClock({
        tick: async () => {
            passes += 1;
            running += 1;
            most = Math.max(most, running);
            await new Promise(resolve => setTimeout(resolve, 20));
            running -= 1;
        },
        tickMs: 1,
    });
    await settle();
    clock.stop();
    t.equal(most, 1, 'one pass at a time on one host');
    t.ok(passes >= 1, 'and the first pass did run');
});

test('stopping the clock ends the passes', async t => {
    let passes = 0;
    const clock = startWorkerClock({tick: async () => void (passes += 1), tickMs: 1});
    await settle();
    clock.stop();
    const seen = passes;
    await settle();
    t.equal(passes, seen, 'nothing runs after stop');
});
