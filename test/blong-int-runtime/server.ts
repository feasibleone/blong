import {server} from '@feasibleone/blong';

/** Server-only runtime host: sim engines, a temporary workspace and schedule jobs. */
export default server(blong => ({
    url: import.meta.url,
    validation: blong.type.Object({}),
    children: ['./runtime'],
    config: {
        default: {
            rpcServer: {port: 0},
            gateway: {port: 0},
            runtime: {},
        },
        microservice: {},
        integration: {
            runtime: {},
            watch: {
                test: ['test.runtime.engine', 'test.runtime.workspace', 'test.runtime.schedule'],
            },
        },
    },
}));
