import {validation} from '@feasibleone/blong';

/**
 * `sport.athlete.add` — the flat profile payload plus the phase-1 related change envelope.
 *
 * Phase 1 manual override: the generated validation knows only the profile table, so it
 * would demand a PK the caller never sends and refuse the person fields. Phase 2 replaces
 * this with validation generated from the resolved multi-crud model (`@@D-1326`).
 */
export default validation(
    async ({lib: {type}}) =>
        function sportAthleteAdd() {
            const participationRow = type.Object(
                {
                    participationId: type.Optional(type.Union([type.String(), type.Null()])),
                    editionId: type.Optional(type.Union([type.String(), type.Null()])),
                    athleteId: type.Optional(type.Union([type.String(), type.Null()])),
                    sportId: type.Optional(type.Union([type.String(), type.Null()])),
                    disciplineId: type.Optional(type.Union([type.String(), type.Null()])),
                    participationFormat: type.Optional(type.Union([type.String(), type.Null()])),
                    participationStatus: type.Optional(type.Union([type.String(), type.Null()])),
                    teamName: type.Optional(type.Union([type.String(), type.Null()])),
                    partnerName: type.Optional(type.Union([type.String(), type.Null()])),
                    participationNote: type.Optional(type.Union([type.String(), type.Null()])),
                },
                {additionalProperties: true},
            );
            return {
                params: type.Object(
                    {
                        athlete: type.Object({}, {additionalProperties: true}),
                        participation: type.Optional(
                            type.Object(
                                {
                                    added: type.Optional(type.Array(participationRow)),
                                    edited: type.Optional(type.Array(participationRow)),
                                    deleted: type.Optional(type.Array(type.String())),
                                },
                                {additionalProperties: false},
                            ),
                        ),
                    },
                    {additionalProperties: false},
                ),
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
