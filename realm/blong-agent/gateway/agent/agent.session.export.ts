import {validation} from '@feasibleone/blong';

/**
 * `agent.session.export` — render a native Copilot session as a downloadable Markdown transcript
 * (`@@D-1268`).
 */
export default validation(
    async ({lib: {type}}) =>
        function agentSessionExport() {
            return {
                params: type.Object({
                    sessionId: type.String({format: 'uuid'}),
                }),
                result: type.Object({
                    filename: type.String(),
                    content: type.String(),
                    contentType: type.String(),
                    sessionId: type.String(),
                }),
            };
        },
);
