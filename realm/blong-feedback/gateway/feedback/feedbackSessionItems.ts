import {validation} from '@feasibleone/blong';

/** `feedback.session.items` — one session with its comments and their anchors (`@@T-472`). */
export default validation(
    async ({lib: {type, keyParamsOf, openRowOf, tableOf}, schema}) =>
        function feedbackSessionItems() {
            const sessionTable = tableOf(schema, 'feedback', 'session');
            const box = type.Object({
                x: type.Number(),
                y: type.Number(),
                width: type.Number(),
                height: type.Number(),
            });
            const item = type.Object(
                {
                    feedbackItemId: type.String(),
                    targetId: type.String(),
                    targetKind: type.String(),
                    targetLabel: type.Optional(type.String()),
                    domHint: type.Optional(type.String()),
                    anchor: type.Optional(box),
                    callout: type.Optional(box),
                    commentText: type.String(),
                    refinedText: type.Optional(type.String()),
                    removedAt: type.Optional(type.String()),
                    itemIndex: type.Number(),
                },
                {additionalProperties: true},
            );
            return {
                params: keyParamsOf(sessionTable, 'sessionId'),
                result: type.Object({
                    session: openRowOf(schema, 'feedback', 'session'),
                    items: type.Array(item),
                }),
            };
        },
);
