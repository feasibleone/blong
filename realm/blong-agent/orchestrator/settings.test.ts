/**
 * The staleness arithmetic that decides whether an active row is a live run or a corpse.
 *
 * `lastActivityAt` is the activity clock, and an edit to another column does not move it: a status
 * change that starts work must touch it, because the heartbeat that follows is up to twenty seconds
 * later and a run that starts on a session idle longer than `busyTtlMs` must not look abandoned to
 * the revive pass before its first beat (`@@F-999`).
 */

import {test} from 'tap';

import {sessionIsStale} from '../source/settings.ts';

const busyTtlMs = 300_000;
const now = Date.parse('2026-12-19T15:00:00.000Z');
const ago = (ms: number): string => new Date(now - ms).toISOString();

test('a running row whose last activity is old is stale even if an edit moved updatedAt', t => {
    t.equal(
        sessionIsStale(
            {status: 'running', lastActivityAt: ago(1_000_000), updatedAt: ago(4_000)},
            busyTtlMs,
            now,
        ),
        true,
        'an edit is not activity, so a crashed run cannot be kept alive by one',
    );
    t.end();
});

test('a fresh last activity keeps the run live', t => {
    t.equal(
        sessionIsStale(
            {status: 'running', lastActivityAt: ago(4_000), updatedAt: ago(3_000_000)},
            busyTtlMs,
            now,
        ),
        false,
        'the heartbeat is what makes the row fresh',
    );
    t.end();
});

test('a row that is not active is never stale', t => {
    for (const status of ['done', 'failed', 'suspended', 'stopped'])
        t.equal(
            sessionIsStale({status, lastActivityAt: ago(10_000_000)}, busyTtlMs, now),
            false,
            `${status} has no run to revive`,
        );
    t.end();
});
