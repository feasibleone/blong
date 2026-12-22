import {adapter} from '@feasibleone/blong';

export default adapter(() => ({
    extends: 'adapter.webhook',
    activation: {
        default: {
            namespace: 'webhook',
            hook: 'webhookIn',
            imports: [/\.webhookIn$/],
            listen: true,
            path: '/hook/{action?}',
            server: {host: '127.0.0.1', port: 30097},
            mode: 'reply',
            response: {code: 201, body: {received: 'reply'}},
            destination: 'test.webhook.receive',
            bodyLimit: 512,
        },
    },
}));
