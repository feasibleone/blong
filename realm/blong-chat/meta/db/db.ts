import {handler} from '@feasibleone/blong';

/**
 * `meta/db/db.ts` — the `chat` schema configuration.
 *
 * The numbers are local to this realm: no table carries a foreign key (the workspace and account
 * columns are aliases, not references), so all three share the 350 band (`@@D-1181`). The suite's
 * children decide the order between realms (`@@D-1176`).
 *
 * `dbTest` is deliberately not pinned here, for the reason `realm/blong-agent` records (`@@F-613`):
 * whether the test seeds dispatch is the shared `srv.db` adapter's decision.
 */
export default handler(() => ({
    config: {
        schema: {
            tables: {
                'chat.workspace': 350,
                'chat.account': 350,
                'chat.channel': 350,
            },
        },
    },
}));
