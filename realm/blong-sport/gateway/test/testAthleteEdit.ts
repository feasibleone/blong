import {validation} from '@feasibleone/blong';

/** Phase-1 manual validation for the integration-only in-memory multi-crud handler. */
export default validation(
    async ({lib: {type}}) =>
        function testAthleteEdit() {
            const row = type.Object(
                {
                    participationId: type.Optional(type.Union([type.String(), type.Null()])),
                    editionId: type.Optional(type.Union([type.String(), type.Null()])),
                    athleteId: type.Optional(type.Union([type.String(), type.Null()])),
                    participationStatus: type.Optional(type.Union([type.String(), type.Null()])),
                },
                {additionalProperties: true},
            );
            const envelope = type.Optional(
                type.Object(
                    {
                        added: type.Optional(type.Array(row)),
                        edited: type.Optional(type.Array(row)),
                        deleted: type.Optional(type.Array(type.String())),
                    },
                    {additionalProperties: false},
                ),
            );
            return {
                params: type.Object(
                    {
                        athlete: type.Object({}, {additionalProperties: true}),
                        participation: envelope,
                    },
                    {additionalProperties: false},
                ),
                result: type.Object(
                    {
                        athlete: type.Object({}, {additionalProperties: true}),
                        participation: type.Array(row),
                    },
                    {additionalProperties: true},
                ),
            };
        },
);
