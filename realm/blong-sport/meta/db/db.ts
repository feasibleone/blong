import {handler} from '@feasibleone/blong';

/**
 * meta/db/db.ts — `sport` schema/seed configuration.
 *
 * The numbers are local to this realm and follow the bands (`@@D-1181`): 360 for one foreign key
 * (`sport.sport`, `sport.cycle`, `sport.area`), 370 for more than one, and a higher number only
 * where a table must follow a target in the same band. The suite's children decide the order
 * between realms, and `blong-sport` lists `party` before `sport` so the profile foreign keys
 * resolve (`@@D-1176`).
 *
 * Naming rule: a named object is resource-backed and its readable label is a
 * real column — `resource: {nameColumn: '<object>Name'}` — so
 * `core_resource.resourceName` mirrors it and every dropdown reads it. The five
 * profile tables share the party PK and are deliberately **not** resource-backed:
 * their resource is the person or organisation, created by the party realm.
 * @@D-595
 *
 * `meta/dbTest/*.yaml` loads in the dev and integration intents, where the adapter's
 * own `schema.dbTest` is on; an `upgrade` or `release` process must not dispatch those
 * seeds, because their handler groups are not loaded there.
 * No `mock` entries — every model is served by its real table.
 */
export default handler(() => ({
    config: {
        schema: {
            tables: {
                // Order is dependency order: a referenced table is created (and
                // its primary key applied) before the tables that point at it,
                // because the constraint pass walks the tables in this order.
                'sport.sport': {order: 360, resource: {nameColumn: 'sportName'}},
                'sport.discipline': {order: 370, resource: {nameColumn: 'disciplineName'}},
                'sport.cycle': {order: 360, resource: {nameColumn: 'cycleName'}},
                'sport.area': {order: 360, resource: {nameColumn: 'areaName'}},
                'sport.document': {order: 370, resource: {nameColumn: 'documentTitle'}},
                'sport.award': {order: 370, resource: {nameColumn: 'awardName'}},

                'sport.federation': 370,
                'sport.club': 370,

                'sport.athlete': 371,
                'sport.coach': 371,
                'sport.specialist': 370,

                'sport.competition': {order: 371, resource: {nameColumn: 'competitionName'}},
                'sport.edition': 372,
                'sport.participation': 373,
                'sport.result': 374,

                'sport.campaign': 372,
                'sport.qualification': 373,

                'sport.attachment': 371,
                'sport.conferral': 371,

                'sport.coaching': 372,
                'sport.support': 372,
                'sport.affiliation': 370,
            },
        },
    },
}));
