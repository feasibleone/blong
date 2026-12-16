import {validation} from '@feasibleone/blong';

/**
 * `core.config.get` — the gateway read of the realm-keyed configuration document. The handler
 * lives in `adapter/db`; this validation is what publishes its route.
 */
export default validation(
    async ({lib: {type}}) =>
        function coreConfigGet() {
            return {
                params: type.Object({}),
                result: type.Object({}, {additionalProperties: true}),
            };
        },
);
