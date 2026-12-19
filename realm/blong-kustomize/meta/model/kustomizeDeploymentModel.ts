import {model} from '@feasibleone/blong';

/**
 * meta/model/kustomizeDeploymentModel.ts — the Deployments page: the Kubernetes Deployments of
 * every suite this operator serves, read back through `kustomize.deployment.find` and narrowed by
 * the namespace navigator on the left. Reconcile belongs to the Instances page, which lists the
 * BlongDeployment declarations a reconcile pass actually converges.
 */
export default model(
    () =>
        async function kustomizeDeploymentModel() {
            return {
                subject: 'kustomize',
                object: 'deployment',
                objectTitle: 'Deployment',
                public: true,
                nameField: 'deployment.deploymentName',

                schema: {
                    properties: {
                        deployment: {
                            properties: {
                                // deploymentId and createdAt come from the cluster row
                                // (the object UID and its creation timestamp); the server
                                // schema describes them, so they stay undeclared here.
                                deploymentName: {
                                    title: 'Name',
                                    filter: true,
                                    sort: true,
                                    readOnly: true,
                                },
                                deploymentNamespace: {
                                    title: 'Namespace',
                                    filter: true,
                                    sort: true,
                                    readOnly: true,
                                },
                                deploymentStatus: {
                                    title: 'Status',
                                    readOnly: true,
                                    widget: {
                                        options: [
                                            {value: 'ready', label: 'Ready'},
                                            {value: 'pending', label: 'Pending'},
                                        ],
                                    },
                                },
                                createdAt: {title: 'Created', readOnly: true},
                            },
                            widget: {
                                columns: [
                                    'deploymentName',
                                    'deploymentNamespace',
                                    'deploymentStatus',
                                    'createdAt',
                                ],
                                // The selected navigator namespace narrows `kustomize.deployment.find`;
                                // the handler's own param is `namespace`, so the master maps that key
                                // from the navigator row's `namespaceName`.
                                master: {namespace: 'namespaceName'},
                            },
                        },
                        navigator: {
                            widget: {
                                listAction: 'kustomize.namespace.find',
                                keyField: 'namespaceName',
                                labelField: 'namespaceName',
                            },
                        },
                    },
                },

                cards: {
                    browse: {
                        label: 'Deployments',
                        widgets: ['deployment'],
                    },
                    edit: {
                        label: 'Deployment Details',
                        widgets: [
                            'deployment.deploymentName',
                            'deployment.deploymentNamespace',
                            'deployment.deploymentStatus',
                            'deployment.createdAt',
                        ],
                    },
                },

                browser: {
                    title: 'Deployments',
                    icon: 'pi pi-cloud',
                    // Opening a row shows the read-only details page; the page's own permission
                    // therefore names the read the login reports, not an edit the cluster owns.
                    permission: {
                        browse: 'kustomize.deployment.find',
                        add: 'kustomize.deployment.add',
                        edit: 'kustomize.deployment.find',
                        delete: 'kustomize.deployment.remove',
                    },
                    toolbar: [
                        {
                            label: 'Metrics',
                            icon: 'pi pi-chart-line',
                            title: 'Show the metrics of the selected deployment',
                            permission: 'kustomize.deployment.find',
                            enabled: 'current',
                            // A component route like the model's own page actions: `useAction`
                            // resolves `component/<page>` and opens it in a tab, with the selected
                            // row travelling as its params.
                            method: 'component/kustomize.metrics',
                            params: '${current}',
                        },
                    ],
                },
            };
        },
);
