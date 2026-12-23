import {handler} from '@feasibleone/blong';

export default handler(
    () =>
        async function foo() {
            return {ok: true};
        },
);
