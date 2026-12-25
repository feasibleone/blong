import {validation} from '@feasibleone/blong';

/**
 * `access.capability.remove` — explicit validation override (`@@D-1467`).
 *
 * The custom handler removes a capability's graph edges and resource row and
 * answers `{success}` rather than the generic deleted-row count.
 */
export default validation(
    async ({lib: {type}}) =>
        function accessCapabilityRemove() {
            return {
                params: type.Object({
                    capabilityId: type.Optional(type.String()),
                }),
                result: type.Object(
                    {success: type.Boolean()},
                    {additionalProperties: true},
                ),
            };
        },
);
