import {handler} from '@feasibleone/blong';

import {viberState} from '../../viberState.ts';

export default handler(() => {
    return async function testViberReceive(params: Record<string, unknown>) {
        viberState.received.push(params);
        return {received: true};
    };
});
