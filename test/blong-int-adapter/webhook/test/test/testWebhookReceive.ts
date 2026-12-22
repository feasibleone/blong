import {handler} from '@feasibleone/blong';

import {webhookHookState} from '../../hookState.ts';

export default handler(() => {
    return async function testWebhookReceive(params: Record<string, unknown>) {
        webhookHookState.destination.push(params);
        if (params?.fail) throw new Error('destination hook failed');
        return {received: true};
    };
});
