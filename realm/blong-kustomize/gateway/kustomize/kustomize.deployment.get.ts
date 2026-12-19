import {validation} from '@feasibleone/blong';

/**
 * gateway/kustomize/kustomize.deployment.get.ts — the one deployment row the Open page loads.
 *
 * The name column of the Deployments table opens `component/kustomize.deployment.open`, whose
 * `loadAction` is this method. A method the gateway has no validation for is not in its
 * authorization map, so the portal's encrypted request reaches the gateway with no route that
 * decodes MLE and is refused as `gateway.mleUndecoded` (the page shows `JOSE Header missing`).
 */
export default validation(
    async ({lib: {type}}) =>
        function kustomizeDeploymentGet() {
            return {
                params: type.Object({
                    /** The cluster object UID the browse row carries as its key. */
                    deploymentId: type.Optional(type.String()),
                    /** The Deployment's name when the caller addresses it directly. */
                    deploymentName: type.Optional(type.String()),
                    /** The namespace to look in; every managed namespace when absent. */
                    namespace: type.Optional(type.String()),
                }),
                result: type.Object({}, {additionalProperties: true}),
            };
        },
);
