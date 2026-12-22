import {handler, type IMeta} from '@feasibleone/blong';

export default handler(() => {
    return function webhookInServer(
        context: {
            request: {headers: Record<string, unknown>; body?: unknown};
            message?: unknown;
            result?: unknown;
        },
        _meta: IMeta,
    ) {
        if (context.request.headers['x-ack-mode'] === 'configured') return undefined;
        if (context.message === false) {
            const body = context.request.body as {challenge?: unknown} | undefined;
            return {code: 200, body: {challenge: body?.challenge}};
        }
        return {
            code: 202,
            body: {ok: true, result: context.result},
            headers: {'x-webhook-server': 'shaped'},
        };
    };
});
