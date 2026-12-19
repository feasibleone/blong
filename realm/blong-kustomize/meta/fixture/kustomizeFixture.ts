import {handler} from '@feasibleone/blong';

/**
 * meta/fixture/kustomizeFixture.ts — sample rows for Storybook and the browser mock, read by name as
 * a plain `handler()`; keep the Deployment row keyed 101 and the Instance row keyed 201 for the
 * Open stories.
 */
export default handler(
    () =>
        async function kustomizeFixture() {
            return {
                'kustomize.deployment': [
                    {
                        deploymentId: 101,
                        deploymentName: 'Sample Deployment One (fixture)',
                        deploymentNamespace: 'sample-namespace',
                        // The navigator's master map sends the handler's `namespace` param; the
                        // mock find filters the fixture row by that param, so the row carries it
                        // beside the displayed `deploymentNamespace`.
                        namespace: 'sample-namespace',
                        deploymentStatus: 'ready',
                        createdAt: '2026-10-04T09:12:00Z',
                    },
                    {
                        deploymentId: 102,
                        deploymentName: 'Sample Deployment Two (fixture)',
                        deploymentNamespace: 'sample-namespace',
                        namespace: 'sample-namespace',
                        deploymentStatus: 'pending',
                        createdAt: '2026-10-04T09:15:00Z',
                    },
                ],
                'kustomize.namespace': [{namespaceName: 'sample-namespace'}],
                'kustomize.instance': [
                    {
                        instanceId: 201,
                        instanceName: 'sample-instance',
                        instanceNamespace: 'sample-namespace',
                        instancePhase: 'Ready',
                        instanceVersion: '1.2.3',
                        instanceObservedVersion: '1.2.3',
                        instanceProfile: 'realm',
                        instanceVolumeBackend: 'shared',
                        instanceServicesNamespace: 'sample-services',
                        instanceMessage: '0 created, 0 updated, 8 unchanged',
                        instanceLastResultAt: '2026-10-04T09:12:30Z',
                        createdAt: '2026-10-04T09:10:00Z',
                    },
                    {
                        instanceId: 202,
                        instanceName: 'sample-draft',
                        instanceNamespace: 'sample-other',
                        instancePhase: 'Draft',
                        instanceVersion: '1.2.4',
                        instanceProfile: 'monolith',
                        instanceVolumeBackend: 'nodeLocal',
                        createdAt: '2026-10-04T09:20:00Z',
                    },
                ],
            };
        },
);
