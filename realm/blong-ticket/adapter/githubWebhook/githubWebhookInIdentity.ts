import {createHmac, timingSafeEqual} from 'node:crypto';

import {handler} from '@feasibleone/blong';

/**
 * `githubWebhook.in.identity` — the delivery is GitHub's, or it is not read (`@@T-875`).
 *
 * GitHub signs the raw body with the hook's secret and sends the digest in `X-Hub-Signature-256`.
 * The bytes are the ones that arrived — any re-serialisation of the JSON changes them — and the
 * compare is constant-time, so a wrong signature is not a secret leaked a byte at a time. A port with
 * no secret configured refuses every delivery rather than accepting an unsigned one.
 */
interface IInboundRequest {
    headers: Record<string, unknown>;
    rawBody?: Buffer;
    body?: unknown;
}

export default handler(({lib: {error}}) => {
    const errors = error({
        'githubWebhook.secretMissing': {
            message: 'No webhook secret is configured',
            statusCode: 401,
        },
        'githubWebhook.signatureInvalid': {
            message: 'The X-Hub-Signature-256 does not match the body',
            statusCode: 401,
        },
    });

    return function githubWebhookInIdentity(
        this: {config?: {secret?: string}},
        request: IInboundRequest,
    ) {
        const secret = this.config?.secret;
        if (!secret) throw errors['githubWebhook.secretMissing']({});
        const header = String(request.headers['x-hub-signature-256'] ?? '');
        const body = request.rawBody ?? Buffer.from(JSON.stringify(request.body ?? {}));
        const expected = `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
        const left = Buffer.from(expected);
        const right = Buffer.from(header);
        if (left.length !== right.length || !timingSafeEqual(left, right))
            throw errors['githubWebhook.signatureInvalid']({});
        return {verified: true};
    };
});
