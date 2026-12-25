import {type IMeta, handler} from '@feasibleone/blong';
import type {EipMessage, EipResult, EipValue} from '../../message.ts';

/**
 * @description Content Filter: removes unwanted fields (skip) from the message
 * before forwarding the simplified message to mockItemProcess.
 */
type Handler = (params: EipMessage & {skip?: EipValue}) => Promise<EipResult>;

export default handler(
    ({handler: {mockItemProcess}}) =>
        async function eipMessageSimplify(
            {skip: _skip, ...rest}: Parameters<Handler>[0],
            $meta: IMeta,
        ): ReturnType<Handler> {
            return mockItemProcess(rest, $meta);
        },
);
