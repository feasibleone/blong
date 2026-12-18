import {validation} from '@feasibleone/blong';

/**
 * `sport.athlete.edit` — the flat profile payload, key included, plus the related
 * change envelope. Phase-1 manual override replaced in phase 2 (`@@D-1326`).
 */
export default validation(
    async ({lib: {type}}) =>
        function sportAthleteEdit() {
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
