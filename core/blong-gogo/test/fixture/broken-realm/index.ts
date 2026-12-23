import {server} from '@feasibleone/blong';

export default server(() => ({
    url: import.meta.url,
    children: [
        async function brokenRealm() {
            return import('./server.ts');
        },
    ],
    config: {default: {brokenRealm: {}}, integration: {brokenRealm: {}}},
}));
