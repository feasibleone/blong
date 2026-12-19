import {handler, type IAssert} from '@feasibleone/blong';

import {deploymentNamespaceRows} from '../../../deployments.ts';
import {
    instanceGet,
    instanceList,
    instanceRowOf,
    type IBlongDeploymentResource,
} from '../../../instances.ts';

/**
 * server/test/test/testInstance.ts — the Instances page rows and the Deployments namespace
 * navigator, without a cluster.
 *
 * The Instances page lists BlongDeployment declarations (not Kubernetes Deployments); these cases
 * hold down the CR row mapping, the namespace filter and the navigator's namespace list.
 * Registered as the `test.instance` group (`integration.watch.test` in `index.ts`).
 */
const cr: IBlongDeploymentResource = {
    metadata: {
        name: 'blong-suite',
        namespace: 'blong-suite',
        uid: 'uid-suite',
        creationTimestamp: '2026-11-02T19:21:46Z',
    },
    spec: {
        version: '1.24.0',
        profile: 'realm',
        servicesNamespace: 'blong-services',
        suiteVolume: {backend: 'shared'},
    },
    status: {
        phase: 'Ready',
        observedVersion: '1.24.0',
        message: '0 created, 0 updated, 22 unchanged',
        lastResult: {at: '2026-12-19T14:03:16.479Z'},
    },
};

export default handler(({lib: {group}}) => ({
    testInstance: ({name = 'instance'}: {name?: string} = {}) =>
        group(name)([
            async function mapsADeclarationOntoAnInstanceRow(assert: IAssert) {
                const row = instanceRowOf(cr);
                assert.deepEqual(
                    {
                        id: row.instanceId,
                        name: row.instanceName,
                        namespace: row.instanceNamespace,
                        phase: row.instancePhase,
                        version: row.instanceVersion,
                        observed: row.instanceObservedVersion,
                        profile: row.instanceProfile,
                        volume: row.instanceVolumeBackend,
                    },
                    {
                        id: 'uid-suite',
                        name: 'blong-suite',
                        namespace: 'blong-suite',
                        phase: 'Ready',
                        version: '1.24.0',
                        observed: '1.24.0',
                        profile: 'realm',
                        volume: 'shared',
                    },
                    'the CR status and spec are mapped onto the Instances row',
                );
                assert.equal(
                    instanceRowOf({metadata: {name: 'draft'}, spec: {draft: true}}).instancePhase,
                    'Draft',
                    'a draft declaration without status reads as Draft',
                );
                assert.equal(
                    instanceRowOf({metadata: {name: 'new'}}).instancePhase,
                    'Pending',
                    'a declaration with no status and no draft reads as Pending',
                );
            },

            async function listsAndFindsInstances(assert: IAssert) {
                const declarations = {
                    items: [
                        cr,
                        {
                            metadata: {
                                name: 'blong-agent',
                                namespace: 'blong-agent',
                                uid: 'uid-agent',
                            },
                            spec: {version: '0.16.0', profile: 'monolith'},
                            status: {phase: 'Ready'},
                        },
                    ],
                };
                const listCrs = async () => declarations;
                const all = await instanceList({}, listCrs);
                assert.equal(all.length, 2, 'both declarations are listed');
                assert.equal(all[0]?.instanceNamespace, 'blong-agent', 'rows sort by namespace');
                assert.equal(
                    (await instanceList({namespace: 'blong-suite'}, listCrs)).length,
                    1,
                    'the namespace filter narrows the list',
                );
                assert.equal(
                    (await instanceGet({instanceId: 'uid-suite'}, listCrs)).instance?.instanceName,
                    'blong-suite',
                    'a get by UID finds the declaration',
                );
                assert.equal(
                    (
                        await instanceGet(
                            {namespace: 'blong-agent', instanceName: 'blong-agent'},
                            listCrs,
                        )
                    ).instance?.instanceId,
                    'uid-agent',
                    'a get by namespace and name finds the declaration',
                );
                assert.deepEqual(
                    await instanceGet({instanceId: 'missing'}, listCrs),
                    {},
                    'a missing declaration answers empty',
                );
            },

            async function listsOnlyNamespacesWithDeployments(assert: IAssert) {
                const read: string[] = [];
                const rows = await deploymentNamespaceRows('blong-system', {
                    listCrs: async () => ({
                        items: [
                            {
                                metadata: {namespace: 'blong-suite'},
                                spec: {servicesNamespace: 'blong-services'},
                            },
                        ],
                    }),
                    findDeployments: async (params: unknown) => {
                        const {namespace} = params as {namespace: string};
                        read.push(namespace);
                        if (namespace === 'forbidden') throw new Error('forbidden');
                        if (namespace === 'blong-services') return {items: []};
                        return {
                            items: [
                                {
                                    metadata: {
                                        name:
                                            namespace === 'blong-suite'
                                                ? 'marine'
                                                : 'blong-operator',
                                    },
                                },
                            ],
                        };
                    },
                });
                assert.deepEqual(
                    rows.map(row => row.namespaceName),
                    ['blong-suite', 'blong-system'],
                    'only namespaces holding a Deployment become navigator branches',
                );
                assert.ok(
                    read.includes('blong-services') &&
                        !rows.some(row => row.namespaceName === 'blong-services'),
                    'the services namespace was checked and had no Deployment to offer',
                );
            },
        ]),
}));
