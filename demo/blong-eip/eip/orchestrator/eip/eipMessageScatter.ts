import {type IMeta, handler} from '@feasibleone/blong';
import type {EipMessage} from '../../message.ts';

/**
 * @description Scatter Gatherer: sends the message to each handler named in the destinations array,
 * then collects and returns all results.
 */
type Handler = (params: EipMessage & {destinations: string[]}) => Promise<EipMessage[]>;

export default handler(
    ({handler}) =>
        async function eipMessageScatter(
            {destinations, ...rest}: Parameters<Handler>[0],
            $meta: IMeta,
        ): ReturnType<Handler> {
            const handlerMap = handler as Record<
                string,
                (params: EipMessage, $meta: IMeta) => Promise<EipMessage>
            >;
            return Promise.all(destinations.map(dest => handlerMap[dest](rest, $meta)));
        },
);
