import {test} from 'tap';

import {cronNext, cronParse, cronValidate} from './scheduleCron.ts';

const iso = (date: Date) => date.toISOString();

test('cron parses numeric forms and accepts 7 as Sunday', async t => {
    const parsed = cronParse('*/15 1-5/2 1,15 * 7');
    t.same(parsed.minute.values, [0, 15, 30, 45], 'steps expand to values');
    t.same(parsed.hour.values, [1, 3, 5], 'ranges with steps expand');
    t.same(parsed.dayOfMonth.values, [1, 15], 'comma lists expand');
    t.same(parsed.dayOfWeek.values, [0], 'day-of-week 7 is Sunday');
    t.equal(cronValidate('0 2 * * *'), true);
    t.equal(cronValidate('0 2 * * MON'), false, 'a name is not a number');
});

test('a field name is refused with a message that names the field', async t => {
    t.throws(() => cronParse('0 2 * JAN *'), /month/, 'month names name the month field');
    t.throws(() => cronParse('0 2 * * MON'), /day-of-week/, 'weekday names name the field');
    t.throws(() => cronParse('60 2 * * *'), /minute/, 'an out-of-range minute names the field');
});

test('cronNext walks UTC fields with carry', async t => {
    const after = '2026-01-01T10:07:00.000Z';
    t.equal(iso(cronNext('*/15 * * * *', after)), '2026-01-01T10:15:00.000Z');
    t.equal(iso(cronNext('0 0 * * *', after)), '2026-01-02T00:00:00.000Z');
    t.equal(iso(cronNext('0 0 29 2 *', after)), '2028-02-29T00:00:00.000Z');
});

test('day-of-month and day-of-week follow the OR rule when both are restricted', async t => {
    t.equal(
        iso(cronNext('0 0 13 * 5', '2026-01-01T00:00:00.000Z')),
        '2026-01-02T00:00:00.000Z',
        'Friday the 2nd matches the day-of-week branch',
    );
    t.equal(
        iso(cronNext('0 0 13 * 5', '2026-01-09T00:00:00.000Z')),
        '2026-01-13T00:00:00.000Z',
        'Tuesday the 13th matches the day-of-month branch',
    );
    t.equal(
        iso(cronNext('0 0 * * 7', '2026-01-01T00:00:00.000Z')),
        '2026-01-04T00:00:00.000Z',
        'Sunday by its 7 spelling',
    );
});

test('cronNext evaluates in the job zone', async t => {
    t.equal(
        iso(cronNext('0 9 * * *', '2026-01-01T00:00:00.000Z', 'Europe/Sofia')),
        '2026-01-01T07:00:00.000Z',
        '09:00 in Sofia is 07:00 UTC in winter',
    );
});

test('a spring-forward gap is stepped past', async t => {
    t.equal(
        iso(cronNext('30 2 * * *', '2026-03-08T00:00:00.000Z', 'America/New_York')),
        '2026-03-09T06:30:00.000Z',
        '02:30 does not exist on the changeover day',
    );
});

test('a duplicated wall time fires once, at the earlier instant', async t => {
    const earlier = iso(
        cronNext('30 1 * * *', '2026-11-01T00:00:00.000Z', 'America/New_York'),
    );
    t.equal(earlier, '2026-11-01T05:30:00.000Z', 'the first 01:30 is EDT');
    t.equal(
        iso(cronNext('30 1 * * *', earlier, 'America/New_York')),
        '2026-11-02T06:30:00.000Z',
        'the second 01:30 is not fired again',
    );
});
