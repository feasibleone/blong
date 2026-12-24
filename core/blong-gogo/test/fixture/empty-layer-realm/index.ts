import {server} from '@feasibleone/blong';

export default server(() => ({
    url: import.meta.url,
    children: [
        async function emptyLayerRealm() {
            return import('./server.ts');
        },
    ],
    config: {default: {emptyLayerRealm: {}}, integration: {emptyLayerRealm: {}}},
}));
