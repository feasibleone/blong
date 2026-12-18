import type {IAgentSessionSteerRequest, IAgentSessionSteerResult} from '@feasibleone/blong/types';
import {handler} from '@feasibleone/blong/types';

/** `engine.session.steer` — deliver a prompt into a run that is already working. */
export default handler(() => ({
    async engineSessionSteer(
        params: IAgentSessionSteerRequest,
        _$meta: unknown,
    ): Promise<IAgentSessionSteerResult> {
        const self = this as unknown as {
            engineSessionSteer: (
                request: IAgentSessionSteerRequest,
            ) => Promise<IAgentSessionSteerResult>;
        };
        return self.engineSessionSteer(params);
    },
}));
