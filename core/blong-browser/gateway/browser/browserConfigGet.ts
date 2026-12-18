import {validation} from '@feasibleone/blong';

/**
 * `browser.config.get` — the public configuration route (`@@D-1216`).
 *
 * `auth: false` because the portal asks for its configuration before a session exists, and a
 * public route returns early from the gateway's RBAC check. The block is public by contract: no
 * secret belongs in `browser.config`.
 */
export default validation(
    async ({lib: {type}}) =>
        function browserConfigGet() {
            return {
                auth: false,
                params: type.Object({}),
                result: type.Object({}, {additionalProperties: true}),
            };
        },
);
