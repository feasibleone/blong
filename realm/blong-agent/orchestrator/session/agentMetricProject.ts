import type {IAgentTelemetryEvent} from '@feasibleone/blong';
import {library} from '@feasibleone/blong';

/**
 * `agent.telemetry.project` — what a session's feed adds up to (`T-791`, `@@D-992`).
 *
 * Pure, so the arithmetic is asserted without a broker or a table: the projector folds the events it
 * is handed into the row a list and a header read. It is applied as the events are published, which
 * is why the summary is available while the topic is, and after it has been swept.
 *
 * A turn is counted from the `status` event that opens one, which the engine adapter reports for
 * every kind — so the count does not depend on which engine answered. A native run reports no such
 * event per model call: it narrates, and the first words after a tool answered are the next turn,
 * which is counted the same way the page counts it (`sessionMetrics`, `@@D-1055`). Tokens are
 * estimated from the message and reasoning deltas at four characters per token, because a delta
 * stream carries no usage and a number that is close is worth more to a list than a number that
 * waits for an engine's final tally — and because the copilot runtime narrates through `reasoning`,
 * a projection that read only `message` counted nothing at all (`@@D-1055`).
 */
export interface IAgentSessionMetric {
    turnCount: number;
    messageTokens: number;
    toolCount: number;
    /** Per tool name: how often it ran and how long it took in total. */
    tools: Record<string, {count: number; durationMs: number}>;
    lastEventAt: number;
    /**
     * Whether the model's current stream has already been counted as a turn.
     *
     * A turn boundary is a *sequence* — words, then a tool answering, then more words — and a
     * projection folds one batch at a time, so the flag travels with the summary; without it every
     * batch that opened with a delta became a turn of its own (`@@D-1055`).
     */
    openStream?: boolean;
}

export const EMPTY_METRIC: IAgentSessionMetric = {
    turnCount: 0,
    messageTokens: 0,
    toolCount: 0,
    tools: {},
    lastEventAt: 0,
    openStream: false,
};

/** Characters per token, the rule of thumb every estimator starts from. */
const CHARS_PER_TOKEN = 4;

/**
 * The kinds that carry model output, and so tokens.
 *
 * `reasoning` is where the copilot runtime puts the narration between tool calls, and `prompt` is
 * the person's own words — the first is output, the second is not (`@@D-1055`).
 */
const TEXT_KINDS = new Set(['message', 'text', 'reasoning', 'thinking']);

const textOf = (payload: unknown): string => {
    if (typeof payload === 'string') return payload;
    const text = (payload as {text?: unknown} | undefined)?.text;
    return typeof text === 'string' ? text : '';
};

const toolOf = (payload: unknown): {toolName: string; durationMs: number} | undefined => {
    const candidate = payload as {toolName?: unknown; durationMs?: unknown} | undefined;
    if (typeof candidate?.toolName !== 'string') return undefined;
    const duration = Number(candidate.durationMs);
    return {
        toolName: candidate.toolName,
        durationMs: Number.isFinite(duration) && duration > 0 ? duration : 0,
    };
};

export const agentMetricProject = (
    previous: IAgentSessionMetric | undefined,
    events: IAgentTelemetryEvent[],
): IAgentSessionMetric => {
    const metric: IAgentSessionMetric = {
        ...(previous ?? EMPTY_METRIC),
        tools: {...(previous ?? EMPTY_METRIC).tools},
    };
    /** Whether the model's current stream has already been counted as a turn. */
    let streamOpen = previous?.openStream === true;
    for (const event of events) {
        switch (event.kind) {
            case 'status':
                // The opening status of a call is what a turn is.
                if ((event.payload as {state?: string} | undefined)?.state === 'running') {
                    metric.turnCount += 1;
                    streamOpen = true;
                }
                break;
            case 'tool-result': {
                const tool = toolOf(event.payload);
                // The model was handed something back: the next words it writes are a new turn.
                streamOpen = false;
                if (!tool) break;
                metric.toolCount += 1;
                const known = metric.tools[tool.toolName] ?? {count: 0, durationMs: 0};
                metric.tools[tool.toolName] = {
                    count: known.count + 1,
                    durationMs: known.durationMs + tool.durationMs,
                };
                break;
            }
            default:
                if (TEXT_KINDS.has(event.kind)) {
                    const text = textOf(event.payload);
                    metric.messageTokens += Math.ceil(text.length / CHARS_PER_TOKEN);
                    if (text !== '' && !streamOpen) {
                        metric.turnCount += 1;
                        streamOpen = true;
                    }
                }
                break;
        }
        if (event.at > metric.lastEventAt) metric.lastEventAt = event.at;
    }
    metric.openStream = streamOpen;
    return metric;
};

export default library(() => ({agentMetricProject}));
