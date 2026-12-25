import {validation} from '@feasibleone/blong';

/**
 * `blong.template.find` — what the service has learned to recognise.
 *
 * Declared in the `gateway` layer because that is what puts the method on the
 * RPC route (see `blongFlowFind.ts`).
 */
export default validation(
    async ({lib: {type}}) =>
        function blongTemplateFind() {
            return {
                params: type.Object({}),
                // The signal entry fields from the lukaot service, open for
                // forward-compatible additions (`@@D-1471`).
                result: type.Array(
                    type.Object(
                        {
                            ref: type.String(),
                            message: type.Optional(type.String()),
                            service: type.String(),
                            level: type.Optional(type.Number()),
                            levelName: type.Optional(type.String()),
                            count: type.Number(),
                            firstSeen: type.Number(),
                            lastSeen: type.Number(),
                            retiredAt: type.Optional(type.Number()),
                            exemplars: type.Array(type.String()),
                            intents: type.Array(type.String()),
                            declared: type.Boolean(),
                        },
                        {additionalProperties: true},
                    ),
                ),
            };
        },
);
