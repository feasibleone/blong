import {model} from '@feasibleone/blong';

export default model(
    () =>
        async function spec() {
            return {
                subject: 'broken',
                object: 'spec',
                schema: {properties: {spec: {properties: {}}}},
            };
        },
);
