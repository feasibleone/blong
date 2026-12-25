import {type IMeta, handler} from '@feasibleone/blong';
import type {EipMessage, EipResult, EipValue} from '../../message.ts';

export default handler(
    () =>
        async function mockItemProcess(item: EipResult, _$meta: IMeta): Promise<EipMessage> {
            return {processed: true, item: item as EipValue};
        },
);
