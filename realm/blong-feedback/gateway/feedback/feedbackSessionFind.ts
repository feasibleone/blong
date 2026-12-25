import {validation} from '@feasibleone/blong';

/**
 * `feedback.session.find` — the review list (`@@T-472`).
 *
 * Paging, ordering and filtering are the generic CRUD's; the result is the page
 * of session rows without their pictures, which is what makes the list cheap.
 */
export default validation(
    async ({lib: {type, listParamsOf, openRowOf, tableOf}, schema}) =>
        function feedbackSessionFind() {
            const sessionTable = tableOf(schema, 'feedback', 'session');
            const row = openRowOf(schema, 'feedback', 'session');
            const page = type.Object(
                {
                    items: type.Array(row),
                    pagination: type.Object(
                        {recordsTotal: type.Number()},
                        {additionalProperties: true},
                    ),
                },
                {additionalProperties: true},
            );
            return {
                params: listParamsOf(sessionTable),
                result: type.Union([type.Array(row), page]),
            };
        },
);
