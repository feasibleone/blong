import {type IAssert, handler} from '@feasibleone/blong';

import type {IPlanConfig} from '../../../plan.ts';
import {followUpDelay, startController} from '../../../source/operatorLoop.ts';

/**
 * server/test/test/testControllerLoop.ts — what the operator's loop does while a suite rolls out.
 *
 * A pass that applied a release sees `Progressing`, because the new pods are still starting. Nothing
 * else would look again: the watch triggers on a change to the spec and the timer's pass reads one
 * CR, so the CR said `Progressing` for ever after the rollout had finished and the release waiting
 * on its status timed out on a suite that had converged (`@@F-1055`). The loop arms a follow-up for
 * the CR it left mid-rollout until a pass finds nothing waiting.
 *
 * Registered as the `test.controller.loop` group (`integration.watch.test` in `index.ts`).
 */
export default handler(({lib: {group}}) => ({
    testControllerLoop: ({name = 'controller loop'}: {name?: string} = {}) =>
        group(name)([
            async function aWaitingPassIsLookedAtAgain(assert: IAssert) {
                assert.equal(
                    followUpDelay(0, 60_000),
                    10_000,
                    'the first look is ten seconds after the pass that found the rollout unfinished',
                );
                assert.equal(followUpDelay(10_000, 60_000), 20_000, 'then it doubles');
                assert.equal(
                    followUpDelay(40_000, 60_000),
                    60_000,
                    'up to the interval, which is what the timer costs anyway',
                );
                assert.equal(
                    followUpDelay(0, 500),
                    250,
                    'and the first look is always sooner than the timer, whose next pass would re-arm it',
                );
            },

            async function theLoopLooksAgainUntilTheRolloutSettles(assert: IAssert) {
                const calls: Array<{name?: string; namespace?: string}> = [];
                let waiting = true;
                const controller = startController({
                    config: {
                        controller: {
                            intervalSeconds: 0.05,
                            from: 'cr',
                            apply: true,
                            prune: true,
                            // Off, so the loop is the only thing calling: what the watch does is
                            // its own group's question.
                            watch: false,
                        },
                    } as IPlanConfig,
                    request: async (params: unknown) => {
                        calls.push(params as {name?: string; namespace?: string});
                        return [
                            {
                                ...(waiting ? {waiting: ['marine']} : {}),
                                suite: {name: 'blong-suite', namespace: 'blong-suite'},
                            },
                            {},
                        ];
                    },
                });
                try {
                    assert.equal(
                        await until(() => calls.some(call => call.name === 'blong-suite')),
                        true,
                        'a pass that leaves a Deployment mid-rollout is followed by another about the CR it read',
                    );
                    assert.equal(
                        calls.find(call => call.name === 'blong-suite')?.namespace,
                        'blong-suite',
                        'in the namespace the pass answered for',
                    );
                    waiting = false;
                    await until(() => false, 250);
                    const settled = calls.length;
                    await until(() => false, 250);
                    assert.equal(
                        calls.slice(settled).some(call => call.name === 'blong-suite'),
                        false,
                        'and the follow-ups stop once a pass finds nothing waiting',
                    );
                } finally {
                    controller.stop();
                }
            },
        ]),
}));

/** Wait for a condition, or for the budget to run out. */
const until = async (predicate: () => boolean, ms = 1500): Promise<boolean> => {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
        if (predicate()) return true;
        await new Promise(resolve => setTimeout(resolve, 10));
    }
    return predicate();
};
