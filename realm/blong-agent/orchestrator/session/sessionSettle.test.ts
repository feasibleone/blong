/**
 * The wait that keeps a session to one run.
 *
 * A message that follows a question closes the question first, and the run it was holding parks a
 * moment later — so the message's own run has to wait for the row to say the session is free. The
 * other half is the row a dead process left behind: it says `running` and nobody is behind it, and a
 * wait that trusted it would refuse work for ever (`@@T-1095`).
 */

import type {IMeta} from '@feasibleone/blong';
import {test} from 'tap';

import {sessionSettle} from './sessionSettle.ts';

const $meta = {} as IMeta;

/** A clock the test drives, so a wait is asserted rather than slept through. */
const quick = {pauseMs: 1, pause: async () => undefined};

test('a session nobody is running is free at once', async t => {
    const settled = await sessionSettle(
        async () => ({status: 'suspended'}),
        's-1',
        {freshMs: 300_000, waitMs: 1_000, ...quick},
        $meta,
    );
    t.equal(settled, true, 'a parked session is not a run');
});

test('a live run is waited for, and the wait runs out', async t => {
    let reads = 0;
    const settled = await sessionSettle(
        async () => {
            reads += 1;
            return {status: 'running', updatedAt: new Date().toISOString()};
        },
        's-1',
        {freshMs: 300_000, waitMs: 0, ...quick},
        $meta,
    );
    t.equal(settled, false, 'a fresh running row is a run in flight, and the caller is refused');
    t.ok(reads > 0, 'the row was read before the wait expired');
});

test('a row left behind by a dead process does not hold the session', async t => {
    const settled = await sessionSettle(
        async () => ({status: 'running', updatedAt: new Date(Date.now() - 1_000_000).toISOString()}),
        's-1',
        {freshMs: 300_000, waitMs: 1_000, ...quick},
        $meta,
    );
    t.equal(settled, true, 'stale work is not live work');
});

test('the wait ends as soon as the run lets go', async t => {
    let reads = 0;
    const settled = await sessionSettle(
        async () => {
            reads += 1;
            return reads < 3
                ? {status: 'running', updatedAt: new Date().toISOString()}
                : {status: 'suspended'};
        },
        's-1',
        {freshMs: 300_000, waitMs: 5_000, ...quick},
        $meta,
    );
    t.equal(settled, true, 'the third read found the row free');
    t.equal(reads, 3, 'and the wait stopped there instead of running to its deadline');
});
