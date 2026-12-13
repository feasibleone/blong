import {validation} from '@feasibleone/blong';

/**
 * `chat.account.identity` — the Slack workspace an account's token belongs to (`@@D-1252`).
 *
 * A read that reaches the platform, not the database: the page and the plan tooling need the
 * workspace's own identity to build a conversation link that opens in the right workspace, and the
 * account row carries this repository's record key instead. Authenticated like every other channel
 * read, and read-only, so it answers anyone who may see a session.
 */
export default validation(
    async ({lib: {type}}) =>
        function chatAccountIdentity() {
            return {
                params: type.Object({
                    accountAlias: type.Optional(type.String({maxLength: 64})),
                }),
                result: type.Object(
                    {
                        identity: type.Object(
                            {
                                teamId: type.Optional(type.String({maxLength: 32})),
                                team: type.Optional(type.String({maxLength: 255})),
                                url: type.Optional(type.String({maxLength: 255})),
                            },
                            {additionalProperties: true},
                        ),
                    },
                    {additionalProperties: true},
                ),
            };
        },
);
