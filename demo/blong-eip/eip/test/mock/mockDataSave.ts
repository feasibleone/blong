import {type IMeta, handler} from '@feasibleone/blong';
import type {EipMessage} from '../../message.ts';

export default handler(
    () =>
        async function mockDataSave(_data: EipMessage, _$meta: IMeta): Promise<{id: string}> {
            return {id: 'claim-id'};
        },
);
