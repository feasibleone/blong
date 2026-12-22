import {realm} from '@feasibleone/blong';

/** Viber adapter realm pointing at a local fake receiver. */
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
