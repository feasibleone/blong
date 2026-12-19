import {validation} from '@feasibleone/blong';

/**
 * gateway/kustomize/kustomize.instance.get.ts — the one BlongDeployment row the Open page loads.
 *
 * The name column of the Instances table opens `component/kustomize.instance.open`, whose
 * `loadAction` is this method; the validation is what puts the method in the gateway's
 * authorization map so its encrypted params are decoded rather than refused (`gateway.mleUndecoded`).
 */
export default validation(
    async ({lib: {type}}) =>
        function kustomizeInstanceGet() {
            return {
                params: type.Object({
                    /** The CR UID the Instances browse row carries as its key. */
                    instanceId: type.Optional(type.String()),
                    /** The CR name when the caller addresses it directly. */
                    instanceName: type.Optional(type.String()),
                    /** The tenant namespace to narrow the lookup to. */
                    namespace: type.Optional(type.String()),
                }),
                result: type.Object({}, {additionalProperties: true}),
            };
        },
);
