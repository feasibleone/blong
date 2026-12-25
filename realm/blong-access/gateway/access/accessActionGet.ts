import {validation} from '@feasibleone/blong';

/**
 * `access.action.get` — explicit read validation for a browse-only access model.
 *
 * The model is no longer `public: true` (so `subject.validation` publishes no
 * generated CRUD writes); this route keeps the page's read reachable.
 */
export default validation(
    async ({lib: {type, detailTablesOf, envelopeOf, keyFieldOf, openRow, openRowOf, readParamsOf, tableOf}, schema}) =>
        function accessActionGet() {
            const table = tableOf(schema, 'access', 'action');
            const keyField = keyFieldOf(table, 'actionId', 'action');
            const details = detailTablesOf(schema, 'access', 'action', keyField).map(reference => ({
                object: reference.object,
                row: openRow(reference.table),
            }));
            return {
                params: readParamsOf(table, keyField),
                result: envelopeOf('action', openRowOf(schema, 'access', 'action'), details),
                description: 'Get action by key',
            };
        },
);
