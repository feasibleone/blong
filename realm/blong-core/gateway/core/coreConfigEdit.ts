import {validation} from '@feasibleone/blong';

/**
 * `core.config.edit` — the gateway write of a realm-keyed configuration document. The document is
 * permissive because its members are the realms' models; the handler persists it in one transaction.
 */
export default validation(
    async ({lib: {type}}) =>
        function coreConfigEdit() {
            return {
                params: type.Object({}, {additionalProperties: true}),
                result: type.Object({}, {additionalProperties: true}),
            };
        },
);
