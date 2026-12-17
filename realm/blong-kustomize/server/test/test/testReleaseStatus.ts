import {handler, type IAssert, type IMeta} from '@feasibleone/blong';

import {
    readReleaseStatus,
    type IReleaseStatusErrors,
} from '../../../orchestrator/controller/kustomizeReleaseStatus.ts';

/**
 * server/test/test/testReleaseStatus.ts — the release read-back, without a cluster.
 *
 * A workflow that stops at the announcement is green while the cluster is red, so the read-back is
 * what turns a release into an outcome. The decision is exported for the same reason the gate's is:
 * the order of its refusals and the way it maps an absent member onto a phase are what a reader of
 * a failed deploy depends on, and neither needs a cluster to hold down.
 *
 * Registered as the `test.release.status` group (`integration.watch.test` in `index.ts`).
 */
const refusal = (type: string): Error => Object.assign(new Error(type), {type});

const errors: IReleaseStatusErrors = {
    tokenMissing: () => refusal('kustomize.release.tokenMissing'),
    tokenMismatch: () => refusal('kustomize.release.tokenMismatch'),
    malformed: reason => refusal(`kustomize.release.malformed:${reason}`),
};

const refusalOf = async (call: Promise<unknown>): Promise<string | undefined> => {
    try {
        await call;
        return undefined;
    } catch (error) {
        return (error as {type?: string}).type;
    }
};

const declaration = (
    name: string,
    status: Record<string, unknown> | undefined,
    version = '1.22.1',
    generation = 61,
): Record<string, unknown> => ({
    metadata: {name, namespace: 'blong-suite', generation},
    spec: {version},
    ...(status ? {status} : {}),
});

const find =
    (...items: Array<Record<string, unknown>>) =>
    async (): Promise<{items?: Array<Record<string, unknown>>}> => ({items});

export default handler(({lib: {group}}) => ({
    testReleaseStatus: ({name = 'release status'}: {name?: string} = {}) =>
        group(name)([
            async function aMissingOperatorTokenRefuses(assert: IAssert) {
                assert.equal(
                    await refusalOf(
                        readReleaseStatus(
                            {token: 'given', suite: 'blong-suite'},
                            undefined,
                            find(),
                            'blong-suite',
                            {} as IMeta,
                            errors,
                        ),
                    ),
                    'kustomize.release.tokenMissing',
                    'an operator with no token is closed, not open',
                );
            },

            async function aWrongTokenIsRefusedBeforeTheCluster(assert: IAssert) {
                let asked = false;
                const askedFind = async (): Promise<{items?: Array<Record<string, unknown>>}> => {
                    asked = true;
                    return {items: []};
                };
                assert.equal(
                    await refusalOf(
                        readReleaseStatus(
                            {token: 'wrong', suite: 'blong-suite'},
                            'right',
                            askedFind,
                            'blong-suite',
                            {} as IMeta,
                            errors,
                        ),
                    ),
                    'kustomize.release.tokenMismatch',
                    'a wrong token is the mismatch refusal',
                );
                assert.equal(asked, false, 'and the cluster is not asked anything');
            },

            async function thePhaseIsWhatTheOperatorWrote(assert: IAssert) {
                const report = await readReleaseStatus(
                    {token: 'right', suite: 'blong-suite'},
                    'right',
                    find(
                        declaration('blong-suite', {
                            phase: 'Ready',
                            observedVersion: '1.22.1',
                            observedGeneration: 61,
                            message: '0 created, 0 updated, 21 unchanged',
                            lastResult: {failures: 0},
                            deployments: [{name: 'marine', available: 1}],
                        }),
                    ),
                    'blong-suite',
                    {} as IMeta,
                    errors,
                );
                assert.equal(report.found, true, 'the declaration is found');
                assert.equal(report.phase, 'Ready', 'and its phase is the answer');
                assert.equal(report.observedVersion, '1.22.1', 'with the version it observes');
                assert.equal(report.version, '1.22.1', 'and the version it declares');
                assert.equal(report.generation, 61, 'with the generation a release bumps');
                assert.equal(
                    report.observedGeneration,
                    61,
                    'and the generation its pass read, so a wait can tell the passes apart',
                );
                assert.equal(report.lastResult?.['failures'], 0, 'and the pass counts');
            },

            async function aFailedPassIsAnOutcomeNotAnError(assert: IAssert) {
                const report = await readReleaseStatus(
                    {token: 'right', suite: 'blong-agent'},
                    'right',
                    find(
                        declaration('blong-agent', {
                            phase: 'Failed',
                            message: '3 step(s) failed, first: blong-agent/service_account',
                        }),
                    ),
                    'blong-agent',
                    {} as IMeta,
                    errors,
                );
                assert.equal(report.found, true, 'a failed convergence is found');
                assert.equal(report.phase, 'Failed', 'and is data, not a refusal');
                assert.match(report.message ?? '', /3 step/, 'with the operator’s own sentence');
            },

            async function aDeclarationWithoutAStatusIsProgressing(assert: IAssert) {
                const report = await readReleaseStatus(
                    {token: 'right', suite: 'blong-suite'},
                    'right',
                    find(declaration('blong-suite', undefined)),
                    'blong-suite',
                    {} as IMeta,
                    errors,
                );
                assert.equal(
                    report.phase,
                    'Progressing',
                    'a declaration the operator has not answered yet is still converging',
                );
            },

            async function anAbsentDeclarationIsMissing(assert: IAssert) {
                const report = await readReleaseStatus(
                    {token: 'right', suite: 'blong-suite'},
                    'right',
                    find(declaration('another-suite', {phase: 'Ready'})),
                    'blong-suite',
                    {} as IMeta,
                    errors,
                );
                assert.equal(report.found, false, 'another suite is not this one');
                assert.equal(report.phase, 'Missing', 'and nothing to read is Missing');
            },

            async function theOperatorAnswersWithItsOwnVersions(assert: IAssert) {
                // The operator has no `BlongDeployment`: its own release is its install tree, and a
                // framework batch waits until the replaced process reports the versions it runs.
                const report = await readReleaseStatus(
                    {token: 'right', suite: 'blong-operator'},
                    'right',
                    undefined,
                    undefined,
                    {} as IMeta,
                    errors,
                    {artifactVersion: '0.14.7', frameworkVersion: '1.67.0'},
                );
                assert.equal(report.found, true, 'the operator answers about itself');
                assert.equal(report.phase, 'Ready', 'and a listening server is Ready');
                assert.equal(report.artifactVersion, '0.14.7', 'with its artifact version');
                assert.equal(report.frameworkVersion, '1.67.0', 'and the framework it runs');
                assert.equal(report.version, '0.14.7', 'the version fields carry the same answer');
                assert.equal(
                    report.observedVersion,
                    '0.14.7',
                    'so a poll compares one shape for operator and tenant',
                );
            },

            async function theOperatorsOwnTokenIsStillRequired(assert: IAssert) {
                assert.equal(
                    await refusalOf(
                        readReleaseStatus(
                            {token: 'wrong', suite: 'blong-operator'},
                            'right',
                            undefined,
                            undefined,
                            {} as IMeta,
                            errors,
                            {artifactVersion: '0.14.7', frameworkVersion: '1.67.0'},
                        ),
                    ),
                    'kustomize.release.tokenMismatch',
                    'the operator-self answer is token-gated like the tenant one',
                );
            },

            async function aClusterFailureIsReportedAsMissing(assert: IAssert) {
                const report = await readReleaseStatus(
                    {token: 'right', suite: 'blong-suite'},
                    'right',
                    async () => {
                        throw new Error('Kubernetes Access Forbidden');
                    },
                    'blong-suite',
                    {} as IMeta,
                    errors,
                );
                assert.equal(report.found, false, 'an unreadable cluster finds nothing');
                assert.equal(
                    report.message,
                    'Kubernetes Access Forbidden',
                    'and says why it could not read',
                );
            },
        ]),
}));
