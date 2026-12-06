import type {IAgentPeakHours} from '@feasibleone/blong/types';
import {handler} from '@feasibleone/blong/types';

/**
 * `engine.account.check` — whether this process can answer for an account, and in which mode.
 *
 * A deployment asks before it claims a ticket, so a missing engine package is a decision at the pool
 * rather than a failure halfway through a session (`@@D-700`).
 */
export default handler(() => ({
    async engineAccountCheck(
        params: {account: string},
        _$meta: unknown,
    ): Promise<{
        reachable: boolean;
        kind: string;
        mode: string;
        workspaceRoot?: string;
        /** The GitHub login the account acts as, when it names one (`@@D-1113`). */
        githubLogin?: string;
        /** The hours the account's provider charges more (`@@D-1110`). */
        peakHours?: IAgentPeakHours;
    }> {
        const self = this as unknown as {
            engineCheck: (request: {account: string}) => Promise<{
                reachable: boolean;
                kind: string;
                mode: string;
                workspaceRoot?: string;
                githubLogin?: string;
                peakHours?: IAgentPeakHours;
            }>;
        };
        return self.engineCheck(params);
    },
}));
