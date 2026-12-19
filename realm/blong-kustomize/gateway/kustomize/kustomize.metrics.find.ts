import {validation} from '@feasibleone/blong';

/**
 * gateway/kustomize.metrics.find.ts — the ring-buffer metrics of one deployment's process.
 *
 * The deployment row names both halves: `deploymentName` and `namespace` (the page sends the row's
 * `deploymentNamespace`). The result is left open because the histories are the framework's own
 * `IMetricHistory` shape, which this realm passes through rather than restating.
 */
export default validation(
    async ({lib: {type}}) =>
        function kustomizeMetricsFind() {
            return {
                params: type.Object({
                    /** The namespace the Deployment lives in; the process's suite namespace when absent. */
                    namespace: type.Optional(type.String()),
                    /** The Deployment whose process serves the metrics. */
                    deploymentName: type.Optional(type.String()),
                }),
                result: type.Object({}, {additionalProperties: true}),
            };
        },
);
