import {randomUUID} from 'node:crypto';

import {handler, type IMeta} from '@feasibleone/blong';

import {recordChannelSender} from '../../source/channelSender.ts';
import {agentSettings, type IAgentDispatchPort} from '../../source/settings.ts';
import {agentHistory} from '../../source/tools.ts';
import type {questionParts} from './questionParts.ts';

/**
 * `agent.question.ask` — the question a human answers, and the checkpoint that makes the wait cold-safe.
 *
 * The pending checkpoint is written **before** the ask, not after it: a process that dies while the
 * question is out has to leave behind the prompt id, the tool call it belongs to and the transcript up
 * to it, or the answer that arrives later has nothing to attach to (`@@D-709`). Writing it afterwards
 * would make the interruption safe only while the asker survives.
 *
 * The ask is the port's `questionMethod`, which is `chat.prompt.ask` unless a deployment or a test names
 * another: the realm does not know how a question reaches a person, only that it does (`@@D-702`). A
 * timeout is not an error here — it is the suspension the session then takes, so the session decides
 * what a timeout means and this method only reports it.
 */
export interface IAgentQuestionAskParams {
    sessionId: string;
    ticketId: string;
    question: string;
    options?: string[];
    /** The conversation the question is asked in, when the ticket named one. */
    platform?: string;
    account?: string;
    conversationId?: string; /** The tool call this question belongs to, so a resume can answer it. */
    toolCallId?: string;
    timeoutMs?: number;
}

/**
 * The answer inside whatever the question method replied with.
 *
 * A dispatch answers the response the callee produced, sometimes wrapped in the array the transport
 * carries, and every platform names the selection differently — `value` for a choice, `text` for a typed
 * reply, `answer.value` when the answer is nested. Reading all three here is what keeps the realm from
 * inventing a fourth.
 */
const answerOf = (
    value: unknown,
): {value?: string; text?: string; senderName?: string; answer?: {value?: string}} => {
    if (Array.isArray(value)) return answerOf(value[0]);
    if (value && typeof value === 'object')
        return value as {value?: string; text?: string; senderName?: string};
    return {};
};

/**
 * Whether a rejection is somebody taking the question away rather than a failure to ask it.
 *
 * `chat.prompt.close` withdraws a question another event made moot, and it answers the parked ask
 * with `chat.promptClosed`. That is the session moving on, so it must not be read as "the platform
 * refused" and written into the transcript as the session's last word (`@@D-1142`).
 */
const withdrawn = (error: unknown): boolean => {
    const first = (Array.isArray(error) ? error[0] : error) as
        | {type?: unknown; code?: unknown; message?: unknown}
        | undefined;
    return /promptClosed|prompt closed|withdrawn/i.test(
        String(first?.type ?? first?.code ?? first?.message ?? ''),
    );
};

const timed = async <T>(promise: Promise<T>, timeoutMs: number): Promise<T | 'timeout'> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expiry = new Promise<'timeout'>(resolve => {
        timer = setTimeout(() => resolve('timeout'), timeoutMs);
        // A pending question must not hold the process open by itself.
        (timer as unknown as {unref?: () => void}).unref?.();
    });
    try {
        return await Promise.race([promise, expiry]);
    } finally {
        if (timer) clearTimeout(timer);
    }
};

export default handler(
    ({
        handler: {
            'db/agentCheckpointLastGet': agentCheckpointLastGet,
            'db/agentCheckpointAdd': agentCheckpointAdd,
            'db/agentEventFind': agentEventFind,
            'db/agentEventAdd': agentEventAdd,
            'db/agentSessionEdit': agentSessionEdit,
            agentTelemetryInsert,
        },
        lib: {questionParts: questionPartsLib},
        errors: {errorAgentSessionNotFound},
    }) => ({
        async agentQuestionAsk(
            params: IAgentQuestionAskParams,
            $meta: IMeta,
        ): Promise<{
            promptId: string;
            answerText?: string;
            senderName?: string;
            suspended?: boolean;
            /** The question could not be delivered, so the session waits to be prompted. */
            undelivered?: boolean;
        }> {
            const port = this as unknown as IAgentDispatchPort;
            const settings = agentSettings(port.config);
            if (!port.dispatch) throw errorAgentSessionNotFound({sessionId: params.sessionId});
            const promptId = randomUUID();
            /**
             * The pending checkpoint, at the next sequence the table actually has.
             *
             * The sequence is read and then written, and two writers can be doing that at once — the
             * run that is about to park, and a scan asking about the same session a moment later
             * (`@@D-1144`). A lost race is a duplicate key, not a fault: the answer is to read the
             * sequence again and take the one after it, once. A failure that is not a duplicate is
             * the caller's.
             */
            const writePending = async (attempt = 0): Promise<void> => {
                const last = (await agentCheckpointLastGet(
                    {sessionId: params.sessionId},
                    $meta,
                )) as {checkpoint?: Record<string, unknown>};
                const historyJSON = JSON.stringify(agentHistory(last.checkpoint?.historyJSON));
                const sequence = Number(last.checkpoint?.sequence ?? 0) + 1;
                const stepCount = Number(last.checkpoint?.stepCount ?? 0);
                try {
                    await agentCheckpointAdd(
                        {
                            checkpointId: randomUUID(),
                            sessionId: params.sessionId,
                            sequence,
                            historyJSON,
                            pendingPromptId: promptId,
                            pendingToolCallId: params.toolCallId,
                            pendingQuestionText: params.question.slice(0, 4000),
                            stepCount,
                        },
                        $meta,
                    );
                } catch (error) {
                    const failure = error as {code?: string; message?: string};
                    const duplicate =
                        failure?.code === 'ER_DUP_ENTRY' ||
                        /duplicate entry/i.test(String(failure?.message ?? ''));
                    if (attempt === 0 && duplicate) return writePending(1);
                    throw error;
                }
            };
            await writePending();
            // Two windows, and they are not the same one (`@@D-1142`). `gateMs` is how long this
            // run holds its host for an answer; `lifetimeMs` is how long the question stays
            // answerable in the channel, which outlives the run by days on purpose.
            const gateMs = params.timeoutMs ?? settings.questionTimeoutMs;
            const lifetimeMs = Math.max(gateMs, settings.questionLifetimeMs);
            // A model writes the question, and a model writes more than a card holds: the first
            // sentence is what the controls belong to and the whole question goes above them
            // (`@@D-864`).
            const parts = questionPartsLib(params.question) as ReturnType<typeof questionParts>;
            const fallback = settings.questionFallback;
            /**
             * Where this question goes: the ticket's own conversation, else the one kept for questions.
             *
             * A ticket created outside `plan init` names no channel, and its id is not a conversation
             * the chat app can post in — sending it as one is what Slack refused (`@@F-934`). The
             * deployment's `#blong-ask` is the channel for a question that belongs to no plan
             * (`@@D-823`), so the ask lands there instead of nowhere. The ticket id stays the last
             * resort because a deployment whose question method ignores the conversation is answered
             * without one.
             */
            const conversationId =
                params.conversationId ?? fallback?.conversationId ?? params.ticketId;
            const platform = params.platform ?? fallback?.platform ?? 'slack';
            const account = params.account ?? fallback?.account;
            const askDispatch = port
                .dispatch(
                        {
                            platform,
                            account,
                            conversationId,
                            text: parts.text,
                            ...(parts.detail && {detail: parts.detail}),
                            kind: params.options?.length ? 'choice' : 'text',
                            options: params.options?.map(value => ({value, label: value})),
                            promptId,
                            timeoutMs: lifetimeMs,
                        },
                        {...$meta, method: settings.questionMethod, mtid: 'request'},
                    )
                    /**
                     * A question the platform refuses is written where the session can be read.
                     *
                     * `chat.prompt.ask` answers `slack.refused` when the app was never in the
                     * conversation, and thrown from here that refusal took the whole worker down
                     * (`@@F-934`). So a failed ask becomes the other kind of wait: the question goes
                     * into the session's own transcript as the last thing it said, and the answer is
                     * the next prompt (`@@T-956`).
                     */
                    .catch(async (error: unknown) => {
                        // A question somebody withdrew is not a question that failed: the session
                        // moved on (`customer.prompt.close` answers `chat.promptClosed`) and the
                        // transcript has nothing to add (`@@D-1142`).
                        if (withdrawn(error)) return 'withdrawn' as const;
                        const events = (await agentEventFind(
                            {sessionId: params.sessionId, limit: 500},
                            $meta,
                        )) as {events: Array<Record<string, unknown>>};
                        await agentEventAdd(
                            {
                                eventId: randomUUID(),
                                sessionId: params.sessionId,
                                sequence: (events.events ?? []).length + 1,
                                kind: 'step',
                                payloadJSON: JSON.stringify({text: params.question}).slice(0, 8000),
                            },
                            $meta,
                        );
                        await Promise.resolve(
                            agentTelemetryInsert(
                                {
                                    sessionId: params.sessionId,
                                    events: [
                                        {
                                            sessionId: params.sessionId,
                                            seq: 0,
                                            kind: 'message',
                                            payload: {text: params.question},
                                            at: Date.now(),
                                        },
                                    ],
                                },
                                $meta,
                            ),
                        ).catch(() => undefined);
                        port.log?.warn?.({
                            message: 'the question could not be asked and is in the transcript',
                            sessionId: params.sessionId,
                            conversationId,
                            error: error instanceof Error ? error.message : String(error),
                        });
                        return 'undelivered' as const;
                    });
            const askPromise = askDispatch as Promise<
                Awaited<typeof askDispatch> | 'undelivered' | 'withdrawn'
            >;
            const asked = await timed(askPromise, gateMs);
            if (asked === 'undelivered') return {promptId, suspended: true, undelivered: true};
            if (asked === 'withdrawn') return {promptId, suspended: true};
            await recordChannelSender(
                agentSessionEdit,
                params.sessionId,
                {platform, ...(account && {account}), conversationId},
                $meta,
                entry => port.log?.warn?.(entry),
                fallback,
            );
            if (asked === 'timeout') {
                /**
                 * The run stops waiting here; the question does not stop existing.
                 *
                 * The dispatch above was left running against the channel's own, much longer
                 * window, so an answer that arrives tomorrow still has somewhere to go: it is
                 * handed to `agent.answer.receive`, which writes the answer row and wakes the
                 * session the tick then resumes. Without this the parked promise would resolve into
                 * nobody and the person's answer would be lost (`@@D-1142`).
                 */
                const pending = askPromise;
                void pending
                    .then(async answerValue => {
                        if (answerValue === 'timeout' || answerValue === 'undelivered') return;
                        if (answerValue === 'withdrawn') return;
                        const picked = answerOf(answerValue);
                        const late = picked.value ?? picked.text ?? picked.answer?.value ?? '';
                        if (late.trim() === '') return;
                        await Promise.resolve(
                            port.dispatch?.(
                                {
                                    promptId,
                                    answerText: late,
                                    ...(picked.senderName && {senderName: picked.senderName}),
                                },
                                {...$meta, method: 'agent.answer.receive', mtid: 'request'},
                            ),
                        );
                    })
                    .catch((error: unknown) => {
                        port.log?.warn?.({
                            message: 'a late answer could not be delivered to the session',
                            sessionId: params.sessionId,
                            promptId,
                            error: error instanceof Error ? error.message : String(error),
                        });
                    });
                return {promptId, suspended: true};
            }
            const picked = answerOf(asked);
            const answerText = picked.value ?? picked.text ?? picked.answer?.value ?? '';
            return {promptId, answerText, senderName: picked.senderName};
        },
    }),
);
