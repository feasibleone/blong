import {handler} from '@feasibleone/blong';

/**
 * `meta/db/db.ts` — `agent` schema configuration.
 *
 * The numbers are local to this realm and follow the bands (`@@D-1181`): `agent.persona` and
 * `agent.session` carry no foreign key (350), while `checkpoint`, `answer`, `event` and
 * `sessionMetric` carry one each into `agent.session` (360). The suite's children decide the order
 * between realms (`@@D-1176`).
 *
 * `dbTest` is deliberately not pinned here: whether `meta/dbTest/*.yaml` is dispatched is the shared
 * `srv.db` adapter's decision, and a realm that pins it re-enables the test seeds in every intent,
 * `upgrade` included (`@@F-613`). There is no fixture folder either: the realm's stand-in for the
 * ticket pool is the task adapter, not a model (`@@D-707`).
 */
export default handler(() => ({
    config: {
        schema: {
            tables: {
                'agent.persona': 350,
                'agent.session': 350,
                'agent.checkpoint': 360,
                'agent.answer': 360,
                'agent.event': 360,
                'agent.sessionMetric': 360,
            },
        },
    },
}));
