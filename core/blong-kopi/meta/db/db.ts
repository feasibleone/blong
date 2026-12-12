import {handler} from '@feasibleone/blong';

/**
 * meta/db/db.ts — `$subject` schema/seed configuration.
 *
 * Declares the two tables (`$subject.$object`, `$subject.line`). The numbers are local to this
 * realm and follow the bands: `350`–`359` for a table with no foreign key, `360`–`369` for one,
 * `370`–`379` for more. A number may repeat between tables that do not relate, and a table is
 * numbered above every target it points at. The suite's `children` decide the order between realms,
 * so list the new realm after the realms its foreign keys name.
 *
 * No `dbTest` flag: whether
 * `meta/dbTest/*.yaml` is dispatched is the shared `srv.db` adapter's decision, whose `dev` and
 * `ci` activations turn it on and whose `upgrade` and `release` activations leave it off. A realm
 * that pins the flag here re-enables the test seeds in *every* intent — `upgrade` included, where
 * their handler groups are not loaded and the merge dies mid-migration (F-613).
 * No `mock` entries — the model uses the real DB
 * tables via the auto-bound CRUD handlers, which is what the tap and Playwright
 * tests exercise.
 *
 * `mock` is the server-side twin of the Storybook fixture: `mock: true` mocks
 * every model, and `mock: {<modelHandlerName>: true}` (a RegExp value matches
 * by name) makes the shared `srv.db` adapter serve those models from
 * `${subject}Fixture` data instead of the database. `demo/blong-marine` uses it
 * deliberately — coral is served by the database while family/species/habitat
 * are mocked — so both paths stay covered by one suite. The template omits it so
 * a scaffolded realm starts against real tables.
 */
export default handler(() => ({
    config: {
        schema: {
            tables: {
                '$subject.$object': 350,
                '$subject.line': 360,
            },
        },
    },
}));
