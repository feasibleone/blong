import {handler} from '@feasibleone/blong';

/**
 * meta/db/db.ts — `feedback` schema configuration (`@@T-455`).
 *
 * The numbers are local to this realm and follow the bands (`@@D-1181`):
 * `feedback.session` carries three foreign keys (370), and `item` and `shot`
 * carry one each into the session (371) — above the target, because the
 * dependency overrides the band (`@@D-1182`).
 *
 * `meta/dbTest` seeds an empty-ish database with sessions that the review page can show during
 * development and in the Storybook story. The `dbTest` flag that turns those seeds on belongs to
 * the shared `srv.db` adapter's `dev`/`ci` activations, not here: a realm that pins it re-enables
 * the test seeds in every intent, `upgrade` included (F-613). The fixture folder is deliberately
 * absent: the feedback surfaces read the real tables, and a Storybook story points at a running
 * backend instead of a mock.
 */
export default handler(() => ({
    config: {
        schema: {
            tables: {
                'feedback.session': 370,
                'feedback.item': 371,
                'feedback.shot': 371,
            },
        },
    },
}));
