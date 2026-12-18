import {test} from 'tap';

import {
    chooseIdleWorker,
    chatHostTag,
    isWorkerReserved,
    releaseWorker,
    reserveWorker,
} from './workerPool.ts';

test('the least recently used idle worker is selected', t => {
    const chosen = chooseIdleWorker([
        {account: 'nuc', latestAt: 200},
        {account: 'minisforum', latestAt: 100},
        {account: 'spare', latestAt: 100},
    ]);
    t.equal(chosen.selected, true);
    t.equal(chosen.account, 'minisforum', 'the oldest use wins');
    t.end();
});

test('busy, peak, reserved and unreachable workers are skipped', t => {
    const chosen = chooseIdleWorker([
        {account: 'busy', busy: true, latestAt: 1},
        {account: 'peak', peak: true, latestAt: 1},
        {account: 'reserved', reserved: true, latestAt: 1},
        {account: 'down', reachable: false, latestAt: 1},
        {account: 'idle', latestAt: 500},
    ]);
    t.equal(chosen.selected, true);
    t.equal(chosen.account, 'idle', 'only the eligible account is chosen');
    const none = chooseIdleWorker([
        {account: 'busy', busy: true},
        {account: 'peak', peak: true},
    ]);
    t.equal(none.selected, false);
    t.match(String(none.reason), /busy/, 'the reason names the refusal');
    t.match(String(none.reason), /peak/, 'for each candidate');
    t.end();
});

test('a pinned worker is chosen only when it is itself eligible', t => {
    const idle = chooseIdleWorker([{account: 'nuc', latestAt: 100}]);
    t.equal(idle.account, 'nuc');
    const busy = chooseIdleWorker([{account: 'nuc', busy: true}]);
    t.equal(busy.selected, false, 'a hard pin is never substituted');
    t.end();
});

test('a reservation keeps a worker out of the pool until released', t => {
    const account = 'reserved-worker';
    reserveWorker(account);
    t.equal(isWorkerReserved(account), true);
    t.equal(chooseIdleWorker([{account, reserved: isWorkerReserved(account)}]).selected, false);
    reserveWorker(account);
    releaseWorker(account);
    t.equal(
        isWorkerReserved(account),
        true,
        'a second reservation is still held after one release',
    );
    releaseWorker(account);
    t.equal(isWorkerReserved(account), false);
    t.equal(chatHostTag('nuc'), 'chat-host:nuc');
    t.end();
});
