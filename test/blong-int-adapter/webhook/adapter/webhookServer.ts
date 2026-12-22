import {adapter} from '@feasibleone/blong';

export default adapter(() => ({
    extends: 'adapter.webhook',
    activation: {
        default: {
            namespace: 'webhookServer',
            hook: 'webhookIn',
            imports: [/\.webhookIn$/],
            listen: true,
            path: '/server',
            server: {host: '127.0.0.1', port: 30098},
            mode: 'server',
            response: {code: 200, body: {accepted: true}},
            destination: 'test.webhook.receive',
        },
    },
}));
