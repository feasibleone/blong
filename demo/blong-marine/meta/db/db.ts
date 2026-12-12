import {handler} from '@feasibleone/blong';

/**
 * `meta/db/db.ts` — the `marine` schema configuration.
 *
 * The numbers are local to this realm: no foreign key is declared (`familyId` and `habitatId` are
 * plain integers), so all four share the 350 band and the declaration order decides between them
 * (`@@D-1181`).
 */
export default handler(() => ({
    config: {
        schema: {
            tables: {
                'marine.coral': 350,
                'marine.family': 350,
                'marine.species': 350,
                'marine.habitat': 350,
            },
        },
        mock: {
            marineFamilyModel: true,
            marineSpeciesModel: true,
            marineHabitatModel: true,
        },
    },
}));
