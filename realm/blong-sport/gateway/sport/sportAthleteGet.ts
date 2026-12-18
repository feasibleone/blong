import {validation} from '@feasibleone/blong';

/**
 * `sport.athlete.get` — the profile aggregate by key.
 *
 * Phase-1 manual override: the generated validation describes the profile table, which
 * the flat payload the handler assembles does not match. Replaced in phase 2 (`@@D-1326`).
 */
export default validation(
    async ({lib: {type}}) =>
        function sportAthleteGet() {
            const participationRow = type.Object({}, {additionalProperties: true});
            return {
                params: type.Object({}, {additionalProperties: true}),
                result: type.Object(
                    {
                        athlete: type.Object({}, {additionalProperties: true}),
                        participation: type.Array(participationRow),
                    },
                    {additionalProperties: true},
                ),
            };
        },
);
