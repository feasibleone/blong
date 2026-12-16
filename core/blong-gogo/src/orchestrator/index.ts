import {realm} from '@feasibleone/blong/types';

export default realm(blong => ({
    url: import.meta.url,
    validation: blong.type.Object({
        openapi: blong.type.Boolean(),
        dispatch: blong.type.Boolean(),
        schedule: blong.type.Boolean(),
        common: blong.type.Boolean(),
    }),
    children: globalThis.window
        ? import.meta.glob(['./common/*.ts', '!./common/*.test.ts'])
        : ['./common'],
    config: {
        default: {
            openapi: false,
            dispatch: false,
            schedule: false,
            common: true,
        },
    },
}));
