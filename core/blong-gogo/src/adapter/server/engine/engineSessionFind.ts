import {handler} from '@feasibleone/blong/types';

import type {CopilotSessionFindRequest} from '../../../agent/agentCopilot.ts';

/**
 * `engine.session.find` — find the runtime session a crashed realm session was talking to.
 *
 * A copilot runtime holds the transcript of a session that was created before its id reached the
 * realm; this is how the recovery looks it up by the prompt and the time window the session had.
 */
export default handler(() => ({
    async engineSessionFind(
        params: {account: string} & CopilotSessionFindRequest,
        _$meta: unknown,
    ): Promise<{engineSessionId?: string; scanned: number}> {
        const self = this as unknown as {
            engineSessionFind: (
                request: {account: string} & CopilotSessionFindRequest,
            ) => Promise<{engineSessionId?: string; scanned: number}>;
        };
        return self.engineSessionFind(params);
    },
}));
