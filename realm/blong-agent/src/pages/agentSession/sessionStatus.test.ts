import t from 'tap';

import {
    feedStatusOf,
    initialSessionStatus,
    sessionStatusOf,
    STALE_RUN_MS,
    type ISessionStatusState,
} from './sessionStatus.ts';

/**
 * The status derivation's rules, pinned against the orderings the row and the feed produce
 * (`@@D-1552`).
 */

const at = (status: string, minutesAgo = 0): {status: string; lastActivityAt: string} => ({
    status,
    lastActivityAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
});

const fold = (
    steps: Array<Parameters<typeof sessionStatusOf>[1] | {feedStatus: string}>,
): {status?: string; epochs: number[]} => {
    let state: ISessionStatusState = initialSessionStatus;
    const epochs: number[] = [];
    let status: string | undefined;
    for (const step of steps) {
        const result = sessionStatusOf(state, step);
        state = result.state;
        status = result.status;
        if (result.newEpoch) epochs.push(state.epoch);
    }
    return {status, epochs};
};

t.test('a feed finished before the row settles still shows done', async t => {
    const result = sessionStatusOf(initialSessionStatus, {
        row: at('running'),
        feedStatus: 'done',
    });
    t.equal(result.status, 'done', "the feed's settled status wins over the active row");
    t.equal(result.newEpoch, false);
});

t.test("the feed's last word running cannot revive a failed row", async t => {
    const result = sessionStatusOf(initialSessionStatus, {
        row: at('failed'),
        feedStatus: 'running',
    });
    t.equal(result.status, 'failed', 'the settled row wins');
});

t.test('a settled row turning active begins a new epoch and ignores the old feed', async t => {
    let state = initialSessionStatus;
    const settled = sessionStatusOf(state, {row: at('done'), feedStatus: 'done'});
    t.equal(settled.status, 'done');
    state = settled.state;
    const revived = sessionStatusOf(state, {row: at('running'), feedStatus: 'done'});
    t.equal(revived.status, 'running', 'the previous run finished status is ignored');
    t.equal(revived.newEpoch, true, 'and the watch has a new active epoch to key on');
    t.equal(revived.state.epoch, 1);
});

t.test('a row moving running to done shows done', async t => {
    const fresh = sessionStatusOf(initialSessionStatus, {row: at('running')});
    const done = sessionStatusOf(fresh.state, {row: at('done')});
    t.equal(done.status, 'done');
    t.equal(done.newEpoch, false);
});

t.test('a repeated unchanged row status changes nothing', async t => {
    const first = sessionStatusOf(initialSessionStatus, {row: at('running')});
    const second = sessionStatusOf(first.state, {row: at('running')});
    t.equal(second.status, 'running');
    t.equal(second.newEpoch, false);
    t.equal(second.state.epoch, 0);
});

t.test('an active row stale past the window is stalled', async t => {
    const old = Date.now() - STALE_RUN_MS - 1_000;
    const row = {status: 'running', lastActivityAt: new Date(old).toISOString()};
    const result = sessionStatusOf(initialSessionStatus, {row});
    t.equal(result.status, 'stalled');
});

t.test('a settled row with an old timestamp is not stalled', async t => {
    const old = Date.now() - STALE_RUN_MS - 1_000;
    const row = {status: 'done', lastActivityAt: new Date(old).toISOString()};
    const result = sessionStatusOf(initialSessionStatus, {row});
    t.equal(result.status, 'done');
});

t.test('no row and no feed status is undefined', async t => {
    const result = sessionStatusOf(initialSessionStatus, {});
    t.equal(result.status, undefined);
});

t.test('the feed maps finished to done and keeps the latest event', async t => {
    const status = feedStatusOf([
        {kind: 'status', payload: {state: 'running'}},
        {kind: 'status', payload: {state: 'finished'}},
    ]);
    t.equal(status, 'done');
});

t.test('folding a run end and a revival records one new epoch', async t => {
    const folded = fold([
        {row: at('running')},
        {row: at('done')},
        {row: at('running'), feedStatus: 'done'},
    ]);
    t.equal(folded.status, 'running');
    t.same(folded.epochs, [1], 'only the settled-to-active move begins an epoch');
});
