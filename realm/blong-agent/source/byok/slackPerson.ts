/**
 * `slackPerson.ts` — the simulated person in a plan channel.
 *
 * The test creates the channel through the real chat API, posts signed Slack deliveries as a person
 * and clicks the cards the realm actually posted, then reads what the realm sent back. The wire
 * helpers live in the chat realm's `testSupport`, beside the simulator they read; this module names
 * the subset an agent lifecycle test needs, so the test reads like the workflow it proves
 * (`@@D-1370`).
 */
import type {IMeta} from '@feasibleone/blong';
import type {
    ISlackPromptAction,
    ISlackPromptCard,
    ISlackRecordedMessage,
    ISlackTopicUpdate,
} from '@feasibleone/blong-chat/testSupport.ts';
import {
    slackChannelCreates,
    slackClickAction,
    slackClickPromptCard,
    slackMessages,
    slackPersonMessage,
    slackPromptCards,
    slackPurposes,
    slackTopics,
    waitForSlackMessage,
    waitForSlackPromptCard,
    waitForSlackTopic,
} from '@feasibleone/blong-chat/testSupport.ts';

export type {
    ISlackPromptAction,
    ISlackPromptCard,
    ISlackRecordedMessage,
    ISlackTopicUpdate,
};
export {
    slackChannelCreates,
    slackClickAction,
    slackClickPromptCard,
    slackMessages,
    slackPersonMessage,
    slackPromptCards,
    slackPurposes,
    slackTopics,
    waitForSlackMessage,
    waitForSlackPromptCard,
    waitForSlackTopic,
};

/** Create the plan channel through the realm's real `chat.channel.create` path. */
export const slackCreateChannel = async (
    create: (params: object, meta: IMeta) => unknown,
    input: {
        channelName: string;
        title?: string;
        topic?: string;
        isPrivate?: boolean;
        bindingKind?: string;
        bindingKey?: string;
        invite?: string[];
    },
    meta: IMeta,
): Promise<{conversationId: string; channelName?: string; topic?: string}> => {
    const created = (await create(
        {
            platform: 'slack',
            account: 'demo',
            ...input,
        },
        meta,
    )) as {
        channel?: {conversationId?: string; channelName?: string; topic?: string};
    };
    const channel = created?.channel;
    if (!channel?.conversationId)
        throw new Error('chat.channel.create answered no conversation id');
    return {
        conversationId: channel.conversationId,
        ...(channel.channelName && {channelName: channel.channelName}),
        ...(channel.topic && {topic: channel.topic}),
    };
};
