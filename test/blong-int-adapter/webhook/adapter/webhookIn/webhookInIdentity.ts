import {handler, type IMeta} from '@feasibleone/blong';

import {webhookHookState} from '../../hookState.ts';

interface IHookRequest {
    path: string;
    query: unknown;
    params: unknown;
    headers: Record<string, unknown>;
    rawBody?: Buffer;
    body?: unknown;
}

export default handler(({lib: {error}}) => {
    const errors = error({
        'test.webhook.signature': {
            message: 'The webhook signature is not valid',
            statusCode: 401,
        },
    });
    return function webhookInIdentity(request: IHookRequest, $meta: IMeta) {
        const raw = request.rawBody?.toString('utf8') ?? '';
        webhookHookState.identity.push({
            path: request.path,
            query: request.query,
            params: request.params,
            headers: request.headers,
            raw,
        });
        if (request.headers['x-signature'] !== 'valid-signature') {
            throw errors['test.webhook.signature']({}, $meta);
        }
        const requestId = request.headers['x-request-id'];
        return {
            account: 'demo',
            ...(typeof requestId === 'string' && {requestId}),
        };
    };
});
