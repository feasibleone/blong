import {realm} from '@feasibleone/blong';

/** GitHub adapter realm pointed at a local fake HTTP server. */
export default realm(blong => ({
    url: import.meta.url,
    validation: blong.type.Object({}),
    children: ['./test'],
    config: {
        default: {},
        microservice: {
            adapter: true,
        },
        'adapter.github': {
            adapter: true,
            test: true,
        },
    },
}));
