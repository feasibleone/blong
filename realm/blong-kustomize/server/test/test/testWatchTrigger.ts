import {type IAssert, handler} from '@feasibleone/blong';

import {
    listedNeedsPass,
    watchFollowUp,
} from '../../../orchestrator/controller/kustomizeWatchRun.ts';

/**
 * server/test/test/testWatchTrigger.ts — what a watch listing is allowed to trigger.
 *
 * The operator's watch renews every thirty seconds and re-lists the declarations on each
 * renewal. Acting on the whole list every time is a full reconcile pass per suite per renewal —
 * seven a minute for a cluster nobody touched — and it is what kept the operator's status route
 * from answering during the 1.74.0 deploy (`@@F-1048` `@@D-1502`). The decision is exported for
 * the reason the scope's is: it needs no cluster to hold down.
 *
 * Registered as the `test.watch.trigger` group (`integration.watch.test` in `index.ts`).
 */
export default handler(({lib: {group}}) => ({
    testWatchTrigger: ({name = 'watch trigger'}: {name?: string} = {}) =>
        group(name)([
            async function aNewDeclarationIsReconciled(assert: IAssert) {
                assert.equal(
                    listedNeedsPass(undefined, 92),
                    true,
                    'a listing carries a CR the watch has not reconciled yet',
                );
                assert.equal(
                    listedNeedsPass(undefined, undefined),
                    true,
                    'and one with no generation to compare is not skipped for lacking it',
                );
            },

            async function anUnchangedRenewalTriggersNothing(assert: IAssert) {
                assert.equal(
                    listedNeedsPass(92, 92),
                    false,
                    'the same generation on a renewal is a suite nobody touched',
                );
                assert.equal(
                    listedNeedsPass(92, 93),
                    true,
                    'a generation the loop has not seen is a change made across the renewal',
                );
                assert.equal(
                    listedNeedsPass(92, undefined),
                    true,
                    'and a listing that lost the generation is nothing to compare, so it runs',
                );
            },

            async function aFailedPassIsRetriedByTheListing(assert: IAssert) {
                assert.equal(
                    listedNeedsPass(92, 92, true),
                    true,
                    'a CR whose last pass failed is tried again without a spec change',
                );
                assert.equal(
                    listedNeedsPass(92, 92, false),
                    false,
                    'while one that succeeded waits for the next change',
                );
            },

            async function anUnfinishedRolloutArmsTheWatchFollowUp(assert: IAssert) {
                assert.equal(
                    watchFollowUp(['blong-sport'], 0, 60_000),
                    10_000,
                    'a pass the watch ran that left a rollout unfinished looks again in ten seconds',
                );
                assert.equal(
                    watchFollowUp(['blong-sport'], 10_000, 60_000),
                    20_000,
                    'and its next wait doubles, up to the loop interval',
                );
                assert.equal(
                    watchFollowUp(['blong-sport'], 40_000, 60_000),
                    60_000,
                    'so a suite that cannot converge costs one pass a minute at most',
                );
                assert.equal(
                    watchFollowUp([], 10_000, 60_000),
                    undefined,
                    'a pass that reports nothing waiting arms nothing',
                );
                assert.equal(
                    watchFollowUp(undefined, 10_000, 60_000),
                    undefined,
                    'and one with no waiting list at all is read as settled',
                );
            },
        ]),
}));
