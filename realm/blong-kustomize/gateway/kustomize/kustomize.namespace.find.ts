import {validation} from '@feasibleone/blong';

/**
 * gateway/kustomize/kustomize.namespace.find.ts — the namespaces the Deployments navigator lists.
 *
 * `NavigatorWidget` calls the configured `listAction` through the gateway like any other page read;
 * naming it here is what gives that call a route that decodes its encrypted params.
 */
export default validation(
    async ({lib: {type}}) =>
        function kustomizeNamespaceFind() {
            return {
                params: type.Object({}),
                result: type.Object({}, {additionalProperties: true}),
            };
        },
);
