export interface IWebhookHookState {
    identity: Array<Record<string, unknown>>;
    message: Array<Record<string, unknown>>;
    destination: Array<Record<string, unknown>>;
}

export const webhookHookState: IWebhookHookState = {
    identity: [],
    message: [],
    destination: [],
};
