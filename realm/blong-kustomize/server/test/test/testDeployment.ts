import {handler, type IAssert} from '@feasibleone/blong';

import {deploymentGet} from '../../../orchestrator/deployment/kustomizeDeploymentGet.ts';

/**
 * server/test/test/testDeployment.ts — opening one deployment from the Deployments page.
 *
 * The page's row action sends the cluster object UID (`deploymentId`) to `kustomize.deployment.get`
 * and renders the returned `deployment` read-only. The scan across managed namespaces, the UID
 * match and the refusals are held down here without a cluster, so the Open page cannot regress into
 * a missing-method or wrong-shape error. Registered as the `test.deployment` group
 * (`integration.watch.test` in `index.ts`).
 */
export default handler(({lib: {group}}) => ({
    testDeployment: ({name = 'deployment'}: {name?: string} = {}) =>
        group(name)([
            async function opensADeploymentByItsUid(assert: IAssert) {
                const listed: string[] = [];
                const answer = await deploymentGet({deploymentId: 'uid-assets'}, 'blong-system', {
                    listCrs: async () => ({
                        items: [
                            {
                                metadata: {namespace: 'blong-agent'},
                                spec: {servicesNamespace: 'blong-agent-services'},
                            },
                        ],
                    }),
                    findDeployments: async (params: unknown) => {
                        const {namespace} = params as {namespace: string};
                        listed.push(namespace);
                        if (namespace !== 'blong-agent') return {items: []};
                        return {
                            items: [
                                {
                                    metadata: {
                                        name: 'other',
                                        namespace,
                                        uid: 'uid-other',
                                        creationTimestamp: '2026-11-01T00:00:00Z',
                                    },
                                    status: {availableReplicas: 1},
                                },
                                {
                                    metadata: {
                                        name: 'assets',
                                        namespace,
                                        uid: 'uid-assets',
                                        creationTimestamp: '2026-11-02T00:00:00Z',
                                    },
                                    status: {availableReplicas: 1},
                                },
                            ],
                        };
                    },
                });
                assert.deepEqual(
                    answer,
                    {
                        deployment: {
                            deploymentId: 'uid-assets',
                            deploymentName: 'assets',
                            deploymentNamespace: 'blong-agent',
                            deploymentStatus: 'ready',
                            createdAt: '2026-11-02T00:00:00Z',
                        },
                    },
                    'the matching UID is returned in the row shape the model expects',
                );
                assert.ok(
                    listed.includes('blong-system') && listed.includes('blong-agent'),
                    'the scan covers the configured namespace and the CR credential namespace',
                );
            },

            async function readsANamedDeploymentInOneNamespace(assert: IAssert) {
                const listed: string[] = [];
                const answer = await deploymentGet(
                    {namespace: 'blong-suite', deploymentName: 'marine'},
                    'blong-system',
                    {
                        findDeployments: async (params: unknown) => {
                            listed.push((params as {namespace: string}).namespace);
                            return {
                                items: [
                                    {
                                        metadata: {
                                            name: 'marine',
                                            namespace: 'blong-suite',
                                            uid: 'uid-marine',
                                        },
                                        status: {},
                                    },
                                ],
                            };
                        },
                    },
                );
                assert.deepEqual(listed, ['blong-suite'], 'only the named namespace is read');
                assert.equal(answer.deployment?.deploymentName, 'marine', 'and the row is found');
                assert.equal(
                    answer.deployment?.deploymentStatus,
                    'pending',
                    'no available replica reads as pending',
                );
            },

            async function unreadableOrMissingDeploymentsAnswerEmpty(assert: IAssert) {
                const answer = await deploymentGet({deploymentId: 'missing'}, undefined, {
                    findDeployments: async (params: unknown) => {
                        const {namespace} = params as {namespace: string};
                        if (namespace === 'forbidden') throw new Error('forbidden');
                        return {items: []};
                    },
                    listCrs: async () => ({
                        items: [
                            {metadata: {namespace: 'forbidden'}},
                            {metadata: {namespace: 'blong-suite'}},
                        ],
                    }),
                });
                assert.deepEqual(
                    answer,
                    {},
                    'a missing deployment or unreadable namespace yields no row',
                );
                const withoutKey = await deploymentGet(
                    {namespace: 'forbidden', deploymentId: 'missing'},
                    undefined,
                    {
                        findDeployments: async () => {
                            throw new Error('forbidden');
                        },
                    },
                ).then(
                    () => 'resolved',
                    (error: unknown) => String((error as Error).message),
                );
                assert.equal(
                    withoutKey,
                    'forbidden',
                    'an explicitly named namespace still surfaces its refusal',
                );
                assert.deepEqual(
                    await deploymentGet({}, undefined, {
                        findDeployments: async () => ({items: []}),
                    }),
                    {},
                    'no key means no read',
                );
            },
        ]),
}));
