import {validation} from '@feasibleone/blong';

/**
 * `agent.event.find` — a session's persisted trace (`@@D-1054`).
 *
 * The live feed is telemetry: it is rich, it streams, and it lives in a broker or a process. When
 * the feed is gone — an old session whose records fell out of the topic's tail, or a run whose
 * telemetry went to the in-memory ring of a process that has since stopped — these rows are what is
 * left of the conversation. The Open page reads them when the stream has produced nothing, so a
 * session row never opens on an empty page.
 *
 * Read-only, and granted with the session read: a person who may see a session may see what it did.
 */
export default validation(
    async ({lib: {type}}) =>
        function agentEventFind() {
            return {
                params: type.Object({
                    sessionId: type.String({format: 'uuid'}),
                    limit: type.Optional(type.Number()),
                }),
                result: type.Object({
                    events: type.Array(type.Object({}, {additionalProperties: true})),
                }),
            };
        },
);
