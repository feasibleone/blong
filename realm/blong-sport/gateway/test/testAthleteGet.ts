import {validation} from '@feasibleone/blong';

/** Phase-1 manual validation for the integration-only in-memory aggregate read. */
export default validation(
    async ({lib: {type}}) =>
        function testAthleteGet() {
            return {
                params: type.Object({}, {additionalProperties: true}),
                result: type.Object(
                    {
                        athlete: type.Object({}, {additionalProperties: true}),
                        participation: type.Array(
                            type.Object({}, {additionalProperties: true}),
                        ),
                    },
                    {additionalProperties: true},
                ),
            };
        },
);
