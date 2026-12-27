import type {IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

import {channelTitleCalls} from '../../../source/channelTitleStub.ts';

/** `test.agent.channel.title` — record the channel title updates a test asserts on (`@@D-1545`). */
export default handler(() => ({
    async testAgentChannelTitle(
        params: {
            platform?: string;
            account?: string;
            conversationId?: string;
            purpose?: string;
        },
        _meta: IMeta,
    ): Promise<{conversationId?: string; purpose?: string}> {
        channelTitleCalls.push({...params});
        return {conversationId: params.conversationId, purpose: params.purpose};
    },
}));
