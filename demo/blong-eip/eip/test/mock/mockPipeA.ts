import {type IMeta, handler} from '@feasibleone/blong';
import type {EipMessage} from '../../message.ts';

export default handler(
    () =>
        async function mockPipeA(params: EipMessage, _$meta: IMeta): Promise<EipMessage> {
            return Object.assign({}, params as object, {pipeA: true});
        },
);
