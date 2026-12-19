import {validation} from '@feasibleone/blong';

/**
 * gateway/kustomize/kustomize.instance.find.ts — the Instances page's list of BlongDeployment
 * declarations.
 */
export default validation(
    async ({lib: {type}}) =>
        function kustomizeInstanceFind() {
            return {
                params: type.Object({
                    /** The tenant namespace to list; every managed namespace when absent. */
                    namespace: type.Optional(type.String()),
                }),
                result: type.Object({}, {additionalProperties: true}),
            };
        },
);
