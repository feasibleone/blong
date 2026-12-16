import {handler} from '@feasibleone/blong/types';

/**
 * `engine.session.events` — read a native session's event log through the runtime, without running a
 * turn (`@@D-1264`).
 */
export default handler(() => ({
    async engineSessionEvents(
        params: {account: string; engineSessionId: string},
        _$meta: unknown,
    ): Promise<{events: unknown[]}> {
        const self = this as unknown as {
            engineEvents: (request: {
                account: string;
                engineSessionId: string;
            }) => Promise<{events: unknown[]}>;
        };
        return self.engineEvents(params);
    },
}));
