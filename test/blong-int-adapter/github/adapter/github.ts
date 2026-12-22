import {adapter} from '@feasibleone/blong';

export default adapter(() => ({
    extends: 'adapter.github',
    activation: {
        default: {
            namespace: 'github',
            imports: [/\.github$/],
            auth: 'test-token',
            baseUrl: process.env.GITHUB_FAKE_URL ?? 'http://127.0.0.1:30099',
        },
    },
}));
