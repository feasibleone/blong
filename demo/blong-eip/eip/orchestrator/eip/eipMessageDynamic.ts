import {type IMeta, handler} from '@feasibleone/blong';
import type {EipMessage, EipResult} from '../../message.ts';

/** @description Dynamic Router: routes to a handler determined at runtime by the destination name */
type Handler = (params: EipMessage & {destination: string}) => Promise<EipResult>;

export default handler(
    ({handler}) =>
        async function eipMessageDynamic(
            {destination, ...rest}: Parameters<Handler>[0],
            $meta: IMeta,
        ): ReturnType<Handler> {
            const target = (
                handler as Record<string, (params: EipMessage, $meta: IMeta) => Promise<EipResult>>
            )[destination];
            return target(rest, $meta);
        },
);
