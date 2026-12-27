import {handler, type IMeta} from '@feasibleone/blong';

/**
 * `chat.channel.purpose` — set what an existing channel's readable title says.
 *
 * Slack keeps the readable title in the channel's purpose, apart from the lowercase name and the
 * issue-first topic (`@@D-805`, `@@D-812`). A plan or a ticket session updates it as the work moves
 * (`@@D-1545`), so this mirrors `chat.channel.topic`: the platform call is the port's, and the realm
 * refuses a platform that has no such control and reads an answer that failed while still answering
 * `ok: false`.
 */
export interface IChatChannelPurposeInput {
    platform: 'slack' | 'viber';
    account?: string;
    /** The conversation the purpose belongs to, as the caller stored it. */
    conversationId: string;
    /** The readable title, at most the platform's 250 characters. */
    purpose: string;
}

export default handler(
    ({
        handler: {slackChannelPurpose},
        errors: {errorChatPlatformUnsupported, errorChatChannelPurposeFailed},
    }) => ({
        async chatChannelPurpose(
            params: IChatChannelPurposeInput,
            $meta: IMeta,
        ): Promise<{conversationId: string; purpose: string}> {
            if (params.platform !== 'slack') {
                throw errorChatPlatformUnsupported(
                    {
                        params: {
                            platformName: String(params.platform),
                            controlKind: 'channel purpose',
                        },
                    },
                    $meta,
                );
            }

            const answer = (await slackChannelPurpose(
                {
                    account: params.account,
                    conversationId: params.conversationId,
                    purpose: params.purpose,
                },
                $meta,
            )) as {ok?: boolean; error?: string} | undefined;

            if (answer && answer.ok === false) {
                throw errorChatChannelPurposeFailed(
                    {
                        params: {
                            platformName: params.platform,
                            conversationId: params.conversationId,
                            reason: answer.error ?? 'the platform refused the purpose',
                        },
                    },
                    $meta,
                );
            }

            return {conversationId: params.conversationId, purpose: params.purpose};
        },
    }),
);
