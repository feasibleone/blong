import {handler, type IMeta} from '@feasibleone/blong';

import {recordChannelSender} from '../../source/channelSender.ts';
import {updateChannelTitle} from '../../source/channelTitle.ts';
import {agentSettings, type IAgentDispatchPort} from '../../source/settings.ts';

/**
 * `agent.session.announce` — say in the ticket's own conversation that the work has started.
 *
 * A worker claims a ticket and starts a session without a word to anybody: the only sign in the
 * channel was a question, so a session that asked nothing was silent, and the recent faults — a
 * finished ticket claimed again, a lease that came back from the dead — were invisible until
 * somebody looked at the board (`@@F-936`). A start is now a message.
 *
 * It is posted **only when nothing else is**: a session that is about to ask (the workspace gate, a
 * model's `askHuman`) already speaks in the channel, and a second line saying "started" beside the
 * question is noise. The caller knows whether it will ask, so the decision is the caller's —
 * `agentSessionRun` announces when it does not gate, and the gate's own question is the message
 * otherwise.
 *
 * A ticket that names no conversation has one kept for exactly this: the deployment's
 * `questionFallback` (`#blong-ask`), which is where a question with no plan channel already goes
 * (`@@D-823`). Announcing into it says "work started on ticket X" to the one room that is about the
 * agent's own work, which is better than saying nothing at all — the silence is what this exists to
 * end. With no fallback either, the caller gets `announced: false` and the session carries on.
 */
export interface IAgentSessionAnnounceParams {
    sessionId: string;
    /** What the message names the work by, so a reader knows which ticket started. */
    ticketTitle?: string;
    ticketId?: string;
    /** The host doing the work, which is the other half of "who started what". */
    workerId?: string;
    /** The ticket's address on its mirror, when it has one: the message links it. */
    ticketUrl?: string;
    /**
     * Which moment this is: the start of the work, or the end of it.
     *
     * One handler for both, because they are one line each in one conversation: a reader who saw
     * the work start needs to see how it ended, and the two must not be able to choose different
     * channels (`@@D-1144`).
     */
    kind?: 'started' | 'finished' | 'failed';
    /** What the run said, or how it failed — carried by the two endings. */
    text?: string;
    /** The conversation the ticket names. Absent falls back to the one kept for questions. */
    channel?: {platform?: string; account?: string; conversationId?: string};
}

export default handler(({handler: {'db/agentSessionEdit': agentSessionEdit}}) => ({
    async agentSessionAnnounce(
        params: IAgentSessionAnnounceParams,
        $meta: IMeta,
    ): Promise<{announced: boolean; reason?: string}> {
        const port = this as unknown as IAgentDispatchPort;
        const settings = agentSettings(port.config);
        const fallback = settings.questionFallback;
        const conversationId = params.channel?.conversationId ?? fallback.conversationId;
        const platform = params.channel?.platform ?? fallback.platform ?? 'slack';
        const account = params.channel?.account ?? fallback.account;
        if (!conversationId)
            return {announced: false, reason: 'there is no conversation to say it in'};
        if (!port.dispatch) return {announced: false, reason: 'this port cannot send'};
        const title = params.ticketTitle?.trim() || params.ticketId || 'the ticket';
        // The link first, because it is what a reader clicks; the host is the detail after it.
        const link = params.ticketUrl?.trim();
        const host = params.workerId ? ` on ${params.workerId}` : '';
        const where = `${title}${link ? ` — ${link}` : ''}`;
        const kind = params.kind ?? 'started';
        const said = params.text?.trim() ?? '';
        /**
         * The line, per moment.
         *
         * A finished run leads with the session's own last word, because that is what a reader of
         * the channel wanted from it — the summary the model wrote, not a status. A failed one says
         * so in the first three words and then the reason, so the channel is not silent about work
         * that stopped (`@@D-1144`).
         */
        const text =
            kind === 'started'
                ? `Started: ${where}${host}.`
                : kind === 'failed'
                  ? `Failed: ${where}\n${said === '' ? 'The run ended without saying why.' : said}`
                  : `Finished: ${where}\n${said === '' ? 'The run ended.' : said}`;
        try {
            await port.dispatch(
                {
                    platform,
                    ...(account && {account}),
                    conversationId,
                    text,
                },
                {...$meta, method: settings.replyMethod, mtid: 'request'},
            );
            await recordChannelSender(
                agentSessionEdit,
                params.sessionId,
                {platform, ...(account && {account}), conversationId},
                $meta,
                entry => port.log?.warn?.(entry),
                fallback,
            );
            if (kind !== 'started') {
                await updateChannelTitle(port, port.config, $meta, {
                    title: params.ticketTitle?.trim() || params.ticketId || 'the ticket',
                    ...(kind === 'finished' && {ticketState: 'review'}),
                    sessionStatus: kind === 'failed' ? 'failed' : 'done',
                    channel: {platform, ...(account && {account}), conversationId},
                });
            }
            return {announced: true};
        } catch (error) {
            // A channel that refuses the line must not stop the work it was announcing: the
            // session is the point, and the message is a courtesy (`@@F-934`).
            port.log?.warn?.({
                message: 'a session announcement could not be posted',
                sessionId: params.sessionId,
                conversationId,
                error: error instanceof Error ? error.message : String(error),
            });
            return {announced: false, reason: 'the channel refused the message'};
        }
    },
}));
