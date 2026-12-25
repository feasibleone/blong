import {type IMeta, handler} from '@feasibleone/blong';
import type {EipMessage} from '../../message.ts';

export default handler(
    () =>
        async function mockDataEnrich(_params: EipMessage, _$meta: IMeta): Promise<{enrichment: string}> {
            return {enrichment: 'extra-data'};
        },
);
