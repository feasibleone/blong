import t from 'tap';

import {inPeakWindow} from '../source/peakWindow.ts';

/**
 * The peak-window arithmetic (`@@D-1110`).
 *
 * A window is read in the account's timezone, is half-open, may wrap midnight and may name the days
 * it applies to. Each of those is a way a deployment can write the calendar it pays by, and a wrong
 * reading is a host that works at double price or idles all day — so all four are pinned here rather
 * than through a tick, which would need a clock nobody can move.
 */

const deepseek = {
    windows: [
        {from: '01:00', to: '04:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']},
        {from: '06:00', to: '10:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']},
    ],
    timezone: 'UTC',
};

/** An instant in UTC, named by what a reader would call it. */
const at = (iso: string): Date => new Date(`${iso}Z`);

t.test('an account with no windows is always off-peak', async t => {
    t.equal(inPeakWindow(undefined, at('2026-12-05T02:00:00')), false, 'no account, no windows');
    t.equal(inPeakWindow({windows: []}, at('2026-12-05T02:00:00')), false, 'an empty list');
    t.end();
});

t.test('a window is half-open and read in its own timezone', async t => {
    // 2026-12-04 is a Friday.
    t.equal(inPeakWindow(deepseek, at('2026-12-04T01:00:00')), true, 'the from edge counts');
    t.equal(inPeakWindow(deepseek, at('2026-12-04T02:30:00')), true, 'inside');
    t.equal(inPeakWindow(deepseek, at('2026-12-04T04:00:00')), false, 'the to edge does not');
    t.equal(inPeakWindow(deepseek, at('2026-12-04T05:00:00')), false, 'between the two windows');
    t.equal(inPeakWindow(deepseek, at('2026-12-04T06:00:00')), true, 'the second window');
    t.equal(inPeakWindow(deepseek, at('2026-12-04T10:00:00')), false, 'and its far edge');
    t.end();
});

t.test('the day list narrows a window to its weekdays', async t => {
    // 2026-12-05 is a Saturday and 2026-12-06 a Sunday.
    t.equal(inPeakWindow(deepseek, at('2026-12-05T02:00:00')), false, 'a Saturday is off-peak');
    t.equal(inPeakWindow(deepseek, at('2026-12-06T07:00:00')), false, 'and so is a Sunday');
    t.equal(inPeakWindow(deepseek, at('2026-12-07T07:00:00')), true, 'while the Monday counts');
    t.end();
});

t.test('a window may wrap midnight, and a bad time is ignored', async t => {
    const nightly = {windows: [{from: '22:00', to: '02:00'}]};
    t.equal(inPeakWindow(nightly, at('2026-12-04T23:00:00')), true, 'before midnight');
    t.equal(inPeakWindow(nightly, at('2026-12-04T01:00:00')), true, 'after it');
    t.equal(inPeakWindow(nightly, at('2026-12-04T12:00:00')), false, 'and not at noon');
    t.equal(
        inPeakWindow({windows: [{from: '25:00', to: '02:00'}]}, at('2026-12-04T01:00:00')),
        false,
        'a window nobody can read is not a window at all',
    );
    t.end();
});

t.test('the timezone is the one the account names, not the machine time', async t => {
    const local = {windows: [{from: '01:00', to: '04:00'}], timezone: 'Europe/Sofia'};
    // Sofia is UTC+2 in December, so 23:30 UTC is 01:30 there and 11:00 UTC is 13:00.
    t.equal(inPeakWindow(local, at('2026-12-04T23:30:00')), true, 'read in the account timezone');
    t.equal(inPeakWindow(local, at('2026-12-04T11:00:00')), false, 'and not in UTC');
    t.end();
});
