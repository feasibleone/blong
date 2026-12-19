import {model} from '@feasibleone/blong';

/**
 * meta/model/kustomizeInstanceModel.ts — the Instances page: the `BlongDeployment` declarations
 * this operator serves, read through `kustomize.instance.find`. An instance is what a reconcile
 * pass converges; the Kubernetes Deployments it produces are the separate Deployments page.
 */
export default model(
    () =>
        async function kustomizeInstanceModel() {
            return {
                subject: 'kustomize',
                object: 'instance',
                objectTitle: 'Instance',
                public: true,
                nameField: 'instance.instanceName',

                schema: {
                    properties: {
                        instance: {
                            properties: {
                                // instanceId and createdAt come from the CR row (the object UID and
                                // its creation timestamp); the server schema describes them, so they
                                // stay undeclared here.
                                instanceName: {
                                    title: 'Name',
                                    filter: true,
                                    sort: true,
                                    readOnly: true,
                                },
                                instanceNamespace: {
                                    title: 'Namespace',
                                    filter: true,
                                    sort: true,
                                    readOnly: true,
                                },
                                instancePhase: {
                                    title: 'Phase',
                                    filter: true,
                                    sort: true,
                                    readOnly: true,
                                    widget: {
                                        options: [
                                            {value: 'Pending', label: 'Pending'},
                                            {value: 'Progressing', label: 'Progressing'},
                                            {value: 'Ready', label: 'Ready'},
                                            {value: 'Failed', label: 'Failed'},
                                            {value: 'Draft', label: 'Draft'},
                                        ],
                                    },
                                },
                                instanceVersion: {
                                    title: 'Version',
                                    filter: true,
                                    sort: true,
                                    readOnly: true,
                                },
                                instanceObservedVersion: {title: 'Observed', readOnly: true},
                                instanceProfile: {title: 'Profile', readOnly: true},
                                instanceVolumeBackend: {title: 'Volume', readOnly: true},
                                instanceServicesNamespace: {
                                    title: 'Services namespace',
                                    readOnly: true,
                                },
                                instanceMessage: {title: 'Message', readOnly: true},
                                instanceLastResultAt: {title: 'Last result', readOnly: true},
                                createdAt: {title: 'Created', readOnly: true},
                            },
                            widget: {
                                columns: [
                                    'instanceName',
                                    'instanceNamespace',
                                    'instancePhase',
                                    'instanceVersion',
                                    'instanceProfile',
                                ],
                            },
                        },
                    },
                },

                cards: {
                    browse: {
                        label: 'Instances',
                        widgets: ['instance'],
                    },
                    edit: {
                        label: 'Instance Details',
                        widgets: [
                            'instance.instanceName',
                            'instance.instanceNamespace',
                            'instance.instancePhase',
                            'instance.instanceVersion',
                            'instance.instanceObservedVersion',
                            'instance.instanceProfile',
                            'instance.instanceVolumeBackend',
                            'instance.instanceServicesNamespace',
                            'instance.instanceMessage',
                            'instance.instanceLastResultAt',
                            'instance.createdAt',
                        ],
                    },
                },

                browser: {
                    title: 'Instances',
                    icon: 'pi pi-clone',
                    permission: {
                        browse: 'kustomize.instance.find',
                        add: 'kustomize.instance.add',
                        edit: 'kustomize.instance.find',
                        delete: 'kustomize.instance.remove',
                    },
                    toolbar: [
                        {
                            label: 'Reconcile',
                            icon: 'pi pi-refresh',
                            permission: 'kustomize.reconcile',
                            confirm:
                                'Run a reconcile pass now? Objects the plan wants and the cluster lacks are created, and changed ones are updated. Nothing is deleted.',
                            method: 'kustomize.reconcile.run',
                            // From the CR, which is the declaration this page is about: a pass from
                            // the registry origin reconciles the install this process *is* instead —
                            // a plan built before its artifact is materialized, which names no volume
                            // identity and waits on a fill Job that never exists (@@F-502). The tenant
                            // is left to the handler: a suite's own portal is configured with its
                            // namespace, and the operator's portal is answered about whatever CRs it
                            // can see, with the answer naming which one it read.
                            params: {apply: true, from: 'cr'},
                            refresh: true,
                        },
                    ],
                },
            };
        },
);
