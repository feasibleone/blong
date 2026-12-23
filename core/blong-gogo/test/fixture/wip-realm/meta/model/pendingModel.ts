import {model} from '@feasibleone/blong';

export default model(
    () =>
        async function pendingModel() {
            return {
                subject: 'wip',
                object: 'pending',
                public: true,
            };
        },
);
