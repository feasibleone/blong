import {test} from 'tap';

import schedulePort from './schedule.ts';

test('the schedule base declares the clock defaults and its own verbs', async t => {
    const definition = (schedulePort as unknown as (api: object) => Record<string, unknown>)({
        remote: {dispatch: () => Promise.resolve({})},
    });
    const activation = (definition.activation as {default: Record<string, unknown>}).default;
    t.equal(activation.refreshMs, 30_000);
    t.equal(activation.leaseMs, 60_000);
    t.equal(activation.heartbeatMs, 20_000);
    t.equal(activation.retryMs, 5_000);
    t.equal(activation.timeZone, 'UTC');
    t.equal(activation.resultMaxBytes, 8192);
    t.equal(activation.start, true, 'the port arms its clock by default');
    t.same(activation.state, {}, 'no state names means memory only');
    t.same(activation.job, {}, 'no jobs of its own');
    t.equal(typeof definition.tick, 'function');
    t.equal(typeof definition.refresh, 'function');
    t.equal(typeof definition.run, 'function');
    t.equal(typeof definition.configChanged, 'function');
});
