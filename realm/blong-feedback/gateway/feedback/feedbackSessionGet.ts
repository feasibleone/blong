import {validation} from '@feasibleone/blong';

/** `feedback.session.get` — one session by key, with its items (`@@T-472`). */
export default validation(
    async ({lib: {envelopeOf, openRowOf, readParamsOf, tableOf}, schema}) =>
        function feedbackSessionGet() {
            const sessionTable = tableOf(schema, 'feedback', 'session');
            return {
                params: readParamsOf(sessionTable, 'sessionId'),
                result: envelopeOf('session', openRowOf(schema, 'feedback', 'session'), [
                    {object: 'item', row: openRowOf(schema, 'feedback', 'item')},
                    {object: 'shot', row: openRowOf(schema, 'feedback', 'shot')},
                ]),
            };
        },
);
