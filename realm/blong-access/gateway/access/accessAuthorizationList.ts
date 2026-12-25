import {validation} from '@feasibleone/blong';

/**
 * `access.authorization.list` — resolve a permission bitmask to action names (`@@D-1471`).
 *
 * The wire carries a serialized `Buffer` (`{type: 'Buffer', data: number[]}`), which the
 * handler's `getSetBits` decodes; the internal gateway authorize call passes a `Buffer`
 * directly and bypasses route validation.
 */
export default validation(
    async ({lib: {type}}) =>
        function accessAuthorizationList() {
            return {
                params: type.Object({
                    permissionMap: type.Object({
                        type: type.Literal('Buffer'),
                        data: type.Array(type.Number()),
                    }),
                    ttl: type.Optional(type.Number()),
                }),
                result: type.Array(type.String()),
            };
        },
);
