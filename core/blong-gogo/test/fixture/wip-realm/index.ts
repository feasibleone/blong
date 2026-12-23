import {server} from '@feasibleone/blong';

export default server(() => ({
    url: import.meta.url,
    children: [
        async function wipRealm() {
            return import('./server.ts');
        },
    ],
    config: {default: {wipRealm: {}}, integration: {wipRealm: {}}},
}));
