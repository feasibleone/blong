import {handler} from '@feasibleone/blong';

/**
 * `agent.session.chat` — the transcript-and-composer widget (`@@D-1054`).
 *
 * The model's New and Open pages carry this as a `component` widget bound to `session.sessionId`
 * (`meta/model/agentSessionModel.ts`): the widget receives the id and renders the session's watch
 * stream under a prompt input. It returns a **component**, not a page descriptor, because that is
 * what `ComponentWidget` resolves and mounts — the same shape the framework's own
 * `portal.explorerDemo` mock answers.
 *
 * `component` is a dynamic import so the transcript — markdown, mermaid and the highlighter — stays
 * a chunk of its own (`@@D-991`).
 */
export default handler(() => ({
    async 'agent.session.chat'() {
        const {AgentSessionChat} = await import('../../../src/pages/agentSessionPage.js');
        return AgentSessionChat;
    },
}));
