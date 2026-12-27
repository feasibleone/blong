import {test} from 'tap';

import type {LogEntry} from '../types.ts';
import {
    applySourceFrame,
    mergeEntries,
    sourceFrameOf,
    VIEWER_KEEP_ENTRIES,
    VIEWER_MAX_ENTRIES,
} from './sourceFrame.ts';

const entry = (id: string, msg = id): LogEntry => ({id, msg});

test('mergeEntries dedupes, sorts and caps', async t => {
    t.test('deduplicates by id and sorts by id', async t => {
        const prev = [entry('02'), entry('01')];
        const next = mergeEntries(prev, [entry('03'), entry('02')]);
        t.same(
            next.map(item => item.id),
            ['01', '02', '03'],
        );
        t.equal(next[0], prev[1], 'existing rows are kept by identity');
    });

    t.test('returns the previous array when nothing was added', async t => {
        const prev = [entry('01')];
        t.equal(mergeEntries(prev, [entry('01')]), prev);
    });

    t.test('applies the rolling cap', async t => {
        const prev = Array.from({length: VIEWER_MAX_ENTRIES}, (_value, index) =>
            entry(String(index).padStart(6, '0')),
        );
        const next = mergeEntries(prev, [entry('999999')]);
        t.equal(next.length, VIEWER_KEEP_ENTRIES, 'the oldest half is dropped above the cap');
        t.equal(next[next.length - 1].id, '999999');
    });

    t.end();
});

test('subscription frames drive rows without unnecessary loads', async t => {
    t.test('a record-carrying frame merges rows without a load', async t => {
        let loads = 0;
        let rows: LogEntry[] = [];
        const action = applySourceFrame(rows, {
            entries: [entry('02'), entry('01')],
            last: '02',
            size: 2,
        });
        if (action.kind === 'load' || action.kind === 'reload') loads += 1;
        if (action.kind === 'merge' || action.kind === 'replace') rows = action.entries;
        t.equal(action.kind, 'merge', 'the frame is merged');
        t.equal(loads, 0, 'no load is spent on the frame');
        t.same(
            rows.map(item => item.id),
            ['01', '02'],
        );
        t.equal(action.kind === 'merge' ? action.cursor : undefined, '02');
    });

    t.test('a nudge frame asks for exactly one load', async t => {
        let loads = 0;
        const action = applySourceFrame([entry('01')], {last: '01', size: 1});
        if (action.kind === 'load' || action.kind === 'reload') loads += 1;
        t.equal(action.kind, 'load', 'a cursor-only frame is a nudge');
        t.equal(loads, 1, 'it costs one load');
    });

    t.test('a reset frame replaces rather than appends', async t => {
        const prev = [entry('01'), entry('02')];
        const action = applySourceFrame(prev, {
            entries: [entry('08'), entry('09')],
            last: '09',
            size: 2,
            reset: true,
        });
        t.equal(action.kind, 'replace', 'the page is replaced');
        t.same(
            action.kind === 'replace' ? action.entries.map(item => item.id) : [],
            ['08', '09'],
            'old rows are not merged with the new window',
        );
        t.equal(action.kind === 'replace' ? action.cursor : undefined, '09');
    });

    t.test('a cursor-only reset clears the cursor and reloads', async t => {
        const action = applySourceFrame([entry('01')], {reset: true, size: 0});
        t.equal(action.kind, 'reload', 'the component clears and reloads');
    });

    t.test('a frame with an empty entries array is not a nudge', async t => {
        t.equal(sourceFrameOf({entries: [], last: '01'})?.entries?.length, 0);
        t.equal(sourceFrameOf({last: '01', size: 1}), undefined);
        const action = applySourceFrame([entry('01')], {entries: [], last: '02'});
        t.equal(action.kind, 'merge', 'an explicit empty entries list does not call load');
        t.equal(action.kind === 'merge' ? action.cursor : undefined, '02');
    });

    t.end();
});
