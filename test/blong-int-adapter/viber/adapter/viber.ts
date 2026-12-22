import {adapter} from '@feasibleone/blong';

const receiver = process.env.VIBER_FAKE_URL ?? 'http://127.0.0.1:30096/pa/';

export default adapter(() => ({
    extends: 'adapter.viber',
    activation: {
        default: {
            namespace: 'viber',
            url: receiver,
            listen: true,
            path: '/chat/viber/{appId}/{clientId}',
            hook: 'viberIn',
            mode: 'server',
            server: {host: '127.0.0.1', port: 30095},
            response: {code: 200, body: {status: 0}},
            destination: 'test.viber.receive',
            imports: [/\.viber$/],
            accounts: {
                demo: {
                    appId: 'A1',
                    clientId: 'T1',
                    authToken: 'viber-token',
                    url: receiver,
                    webhookUrl: 'http://public.test/chat/viber/A1/T1',
                },
                broken: {
                    appId: 'A2',
                    clientId: 'T2',
                    authToken: 'viber-token-2',
                    url: receiver,
                },
            },
        },
    },
}));
