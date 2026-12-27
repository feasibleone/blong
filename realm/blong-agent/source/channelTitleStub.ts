/** Captured channel title updates for the integration test stub (`@@D-1545`). */
export interface IChannelTitleCall {
    platform?: string;
    account?: string;
    conversationId?: string;
    purpose?: string;
}

export const channelTitleCalls: IChannelTitleCall[] = [];

export const channelTitleStubReset = (): void => {
    channelTitleCalls.length = 0;
};
