import {type IMeta, handler} from '@feasibleone/blong';
import type {EipMessage} from '../../message.ts';

export default handler(
    () =>
        async function mockPipeC(params: EipMessage, _$meta: IMeta): Promise<EipMessage> {
            return Object.assign({}, params as object, {pipeC: true});
        },
);
