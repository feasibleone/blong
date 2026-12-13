import {handler} from '@feasibleone/blong/types';

/**
 * `engine.session.close` — release what the account holds.
 *
 * Called in `finally`, so a failed session never leaves a scripted cursor or a harness subprocess
 * behind (`@@D-708`).
 */
export default handler(() => ({
    async engineSessionClose(
        params: {
            account: string;
            sessionKey?: string;
            workspacePath?: string;
            /**
             * The engine's own transcript id, when the caller knows it.
             *
             * `sessionKey` is the realm's name for the session, which is what a scripted cursor is
             * keyed by; a runtime that owns its transcript names it itself, and closing by the realm's
             * name would disconnect whichever runtime session shares the folder (`@@T-1096`).
             */
            engineSessionId?: string;
        },
        _$meta: unknown,
    ): Promise<{closed: boolean}> {
        const self = this as unknown as {
            engineClose: (request: {
                account: string;
                sessionKey?: string;
                workspacePath?: string;
                engineSessionId?: string;
            }) => Promise<{closed: boolean}>;
        };
        return self.engineClose(params);
    },
}));
