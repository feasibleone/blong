import {realm} from '@feasibleone/blong';

/** Webhook adapter realm with local hooks and a test destination. */
export default realm(blong => ({
    url: import.meta.url,
    validation: blong.type.Object({}),
    children: ['./test'],
    config: {
        default: {},
        microservice: {
            adapter: true,
        },
        'adapter.webhook': {
            adapter: true,
            test: true,
        },
    },
}));
