import {handler} from '@feasibleone/blong';

import {webhookHookState} from '../../hookState.ts';

export default handler(() => {
    return function webhookInMessage(request: {
        headers: Record<string, unknown>;
        rawBody?: Buffer;
        body?: unknown;
    }) {
        webhookHookState.message.push({
            headers: request.headers,
            raw: request.rawBody?.toString('utf8'),
            body: request.body,
        });
        const body = request.body as Record<string, unknown> | undefined;
        if (body?.type === 'url_verification') return false;
        return body ?? request;
    };
});
