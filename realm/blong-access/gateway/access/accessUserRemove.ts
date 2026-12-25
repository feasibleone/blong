import {validation} from '@feasibleone/blong';

/**
 * `access.user.remove` — explicit validation override (`@@D-1467`).
 *
 * The handler takes the user either by `userId` or by `userName` as a flat
 * params object and answers `{success, userId, userName?}` rather than the
 * generic deleted-row count. The override keeps the gateway schema in step
 * with the custom handler.
 */
export default validation(
    async ({lib: {type}}) =>
        function accessUserRemove() {
            return {
                params: type.Object({
                    userId: type.Optional(type.String()),
                    userName: type.Optional(type.String()),
                }),
                result: type.Object(
                    {
                        success: type.Boolean(),
                        userId: type.String(),
                        userName: type.Optional(type.String()),
                    },
                    {additionalProperties: true},
                ),
            };
        },
);
