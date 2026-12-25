import {validation} from '@feasibleone/blong';

/**
 * `access.action.find` — explicit read validation for a browse-only access model.
 *
 * The model is no longer `public: true` (so `subject.validation` publishes no
 * generated CRUD writes); this route keeps the page's read reachable.
 */
export default validation(
    async ({lib: {type, listParamsOf, openRowOf, tableOf}, schema}) =>
        function accessActionFind() {
            const table = tableOf(schema, 'access', 'action');
            const row = openRowOf(schema, 'access', 'action');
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
                params: listParamsOf(table),
                result: type.Union([type.Array(row), page]),
                description: 'Find action with optional paging',
            };
        },
);
