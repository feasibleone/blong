throw new Error('broken-realm inactive sim layer was imported');

import {handler} from '@feasibleone/blong';

export default handler(
    () =>
        async function boom() {
            return {ok: true};
        },
);
