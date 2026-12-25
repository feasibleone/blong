import {type IMeta, handler} from '@feasibleone/blong';
import type {EipResult} from '../../message.ts';

/** @description Request-Reply: returns the given result unchanged */
type Handler = (params: {result: EipResult}) => Promise<EipResult>;

export default handler(
    () =>
        async function eipMessageReturn(
            params: Parameters<Handler>[0],
            _$meta: IMeta,
        ): ReturnType<Handler> {
            return params.result;
        },
);
