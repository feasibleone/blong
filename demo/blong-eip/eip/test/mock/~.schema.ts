import {validationHandlers} from '@feasibleone/blong';
import type {EipMessage, EipResult} from '../../message.ts';

export default validationHandlers({});

declare module '@feasibleone/blong' {
    interface ISchema {
        mockPipeA(params: EipMessage, $meta: IMeta): Promise<EipMessage>;
        mockPipeB(params: EipMessage, $meta: IMeta): Promise<EipMessage>;
        mockPipeC(params: EipMessage, $meta: IMeta): Promise<EipMessage>;
        mockItemProcess(item: EipResult, $meta: IMeta): Promise<EipMessage>;
        mockDataEnrich(params: EipMessage, $meta: IMeta): Promise<{enrichment: string}>;
        mockDataSave(data: EipMessage, $meta: IMeta): Promise<{id: string}>;
        mockDataGet(params: {id: string}, $meta: IMeta): Promise<{id: string; payload: string}>;
    }
}
