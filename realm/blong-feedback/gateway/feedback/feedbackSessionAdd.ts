import {validation} from '@feasibleone/blong';

/**
 * `feedback.session.add` — one submission in, its identifier out (`@@T-472`).
 *
 * The payload is the contract in `@feasibleone/blong` (`IFeedbackSessionInput`);
 * the result is deliberately small, because the review page reads the stored
 * rows rather than echoing back what it sent.
 */
export default validation(
    async ({lib: {type}}) =>
        function feedbackSessionAdd() {
            const box = type.Object({
                x: type.Number(),
                y: type.Number(),
                width: type.Number(),
                height: type.Number(),
            });
            const targetKind = type.Union([
                type.Literal('page'),
                type.Literal('editor'),
                type.Literal('toolbar'),
                type.Literal('button'),
                type.Literal('tab'),
                type.Literal('card'),
                type.Literal('field'),
                type.Literal('label'),
                type.Literal('column'),
                type.Literal('table'),
                type.Literal('menu'),
                type.Literal('menuItem'),
                type.Literal('widget'),
                type.Literal('section'),
            ]);
            const item = type.Object({
                targetId: type.String(),
                targetKind,
                targetLabel: type.Optional(type.String()),
                domHint: type.Optional(type.String()),
                anchor: type.Optional(box),
                commentText: type.String(),
                refinedText: type.Optional(type.String()),
                itemIndex: type.Optional(type.Number()),
                removedAt: type.Optional(type.String()),
                callout: type.Optional(box),
            });
            const shot = type.Object({
                shotData: type.String(),
                mimeType: type.String(),
                shotWidth: type.Optional(type.Number()),
                shotHeight: type.Optional(type.Number()),
                byteSize: type.Optional(type.Number()),
            });
            const session = type.Object(
                {
                    pageUrl: type.String(),
                    pageTitle: type.Optional(type.String()),
                    pageSubject: type.Optional(type.String()),
                    pageObject: type.Optional(type.String()),
                    pageKind: type.Optional(type.String()),
                    languageCode: type.Optional(type.String()),
                    viewportJSON: type.Optional(type.String()),
                    shotStatus: type.Union([
                        type.Literal('captured'),
                        type.Literal('denied'),
                        type.Literal('unavailable'),
                    ]),
                    items: type.Array(item),
                    shot: type.Optional(shot),
                },
                {additionalProperties: true},
            );
            return {
                params: type.Object({session}),
                result: type.Object({
                    sessionId: type.String(),
                    itemCount: type.Number(),
                }),
            };
        },
);
