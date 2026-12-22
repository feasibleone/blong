import {test} from 'tap';

import Timeout from './timeout.ts';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

test('startRequest returns false when no timeout is set', async t => {
    const result = Timeout.startRequest({} as never, () => new Error('timeout'), () => undefined);
    t.equal(result, false, 'a call without a timeout is not tracked');
});

test('a tracked request times out through the interval sweep', async t => {
    let fired: Error | undefined;
    const end = Timeout.startRequest(
        {timeout: [0, 0]} as never,
        () => new Error('request expired'),
        error => {
            fired = error;
        },
    );
    t.ok(end, 'a timeout returns an end handle');
    await sleep(650);
    t.equal(fired?.message, 'request expired', 'the sweep calls onTimeout with the error');
});

test('ending a request before the sweep cancels it', async t => {
    let fired: Error | undefined;
    const end = Timeout.startRequest(
        {timeout: [0, 0]} as never,
        () => new Error('should not fire'),
        error => {
            fired = error;
        },
    );
    t.ok(end, 'a timeout returns an end handle');
    if (end) end();
    await sleep(650);
    t.equal(fired, undefined, 'an ended request never times out');
});
