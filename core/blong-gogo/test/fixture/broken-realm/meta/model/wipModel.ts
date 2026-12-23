import {model} from '@feasibleone/blong';

export default model(
    () =>
        async function wipModel() {
            return {
                subject: 'broken',
                object: 'wip',
                public: true,
            };
        },
);
