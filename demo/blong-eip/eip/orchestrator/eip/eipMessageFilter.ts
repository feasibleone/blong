import {type IMeta, handler} from '@feasibleone/blong';
import type {EipMessage, EipResult} from '../../message.ts';

/** @description Message Filter: forwards the message only if the condition field is true */
type Handler = (params: EipMessage & {condition: boolean}) => Promise<EipResult | undefined>;

export default handler(
    ({handler: {mockPipeA}}) =>
        async function eipMessageFilter(
            {condition, ...rest}: Parameters<Handler>[0],
            $meta: IMeta,
        ): ReturnType<Handler> {
            if (condition) return mockPipeA(rest, $meta);
            return undefined;
        },
);
