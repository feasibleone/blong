import {handler} from '@feasibleone/blong/types';

/**
 * `engine.account.list` — the accounts this process carries and their kinds.
 *
 * A worker is an account whose kind is `copilot`, one per configured runtime; the tick asks this
 * list to know which workers it owns. The alias is the account key, so the copies here are what the
 * `plan-host:` label names (`@@D-1236` `@@D-1270`).
 */
export default handler(() => ({
    async engineAccountList(
        _params: Record<string, never> = {},
        _$meta: unknown,
    ): Promise<{accounts: Array<{account: string; kind: string; mode: string}>}> {
        const self = this as unknown as {
            engineAccounts: () => Promise<Array<{account: string; kind: string; mode: string}>>;
        };
        return {accounts: await self.engineAccounts()};
    },
}));
