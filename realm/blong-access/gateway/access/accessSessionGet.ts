import {validation} from '@feasibleone/blong';

/**
 * `access.session.get` — explicit read validation for a browse-only access model.
 *
 * The model is no longer `public: true` (so `subject.validation` publishes no
 * generated CRUD writes); this route keeps the page's read reachable.
 */
export default validation(
    async ({lib: {type, detailTablesOf, envelopeOf, keyFieldOf, openRow, openRowOf, readParamsOf, tableOf}, schema}) =>
        function accessSessionGet() {
            const table = tableOf(schema, 'access', 'session');
            const keyField = keyFieldOf(table, 'sessionId', 'session');
            const details = detailTablesOf(schema, 'access', 'session', keyField).map(reference => ({
                object: reference.object,
                row: openRow(reference.table),
            }));
            return {
                params: readParamsOf(table, keyField),
                result: envelopeOf('session', openRowOf(schema, 'access', 'session'), details),
                description: 'Get session by key',
            };
        },
);
