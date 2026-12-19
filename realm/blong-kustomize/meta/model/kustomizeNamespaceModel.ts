import {model} from '@feasibleone/blong';

/**
 * meta/model/kustomizeNamespaceModel.ts — the lookup rows behind the Deployments namespace
 * navigator. It has no page of its own (`pages: 'none'`); it exists so the mock/Storybook backend,
 * which generates find handlers from models, can answer `kustomize.namespace.find` from the
 * fixture rows the same way the real orchestrator handler answers from the cluster.
 */
export default model(
    () =>
        async function kustomizeNamespaceModel() {
            return {
                subject: 'kustomize',
                object: 'namespace',
                objectTitle: 'Namespace',
                pages: 'none',
                keyField: 'namespaceName',
                nameField: 'namespace.namespaceName',
                schema: {
                    properties: {
                        namespace: {
                            properties: {
                                namespaceName: {title: 'Name'},
                            },
                        },
                    },
                },
            };
        },
);
