import {realm} from '@feasibleone/blong/types';

export default realm(blong => ({
    url: import.meta.url,
    validation: blong.type.Object({}),
    children: globalThis.window
        ? import.meta.glob([
              './adapter/**/*.ts',
              // A colocated test is not a codec. This glob imports every module it matches,
              // so a `*.test.ts` beside an adapter was bundled into every browser build with the
              // whole of tap behind it: 109 node builtins no import of the app's own could
              // explain (`@@D-1065`).
              '!./adapter/**/*.test.ts',
              './test/**/*.ts',
              '!./test/**/*.test.ts',
          ])
        : ['./adapter', './test'],
    config: {
        default: {
            adapter: true,
        },
        dev: {},
        microservice: {},
        integration: {
            test: true,
        },
    },
}));
