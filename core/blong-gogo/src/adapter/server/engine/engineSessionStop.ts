import type {IAgentSessionStopRequest, IAgentSessionStopResult} from '@feasibleone/blong/types';
import {handler} from '@feasibleone/blong/types';

/** `engine.session.stop` — abort the turn a live native session is processing. */
export default handler(() => ({
    async engineSessionStop(
        params: IAgentSessionStopRequest,
        _$meta: unknown,
    ): Promise<IAgentSessionStopResult> {
        const self = this as unknown as {
            engineSessionStop: (
                request: IAgentSessionStopRequest,
            ) => Promise<IAgentSessionStopResult>;
        };
        return self.engineSessionStop(params);
    },
}));
