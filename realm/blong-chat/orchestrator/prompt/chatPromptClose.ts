import {handler, type IMeta} from '@feasibleone/blong';

import {pendingWithdraw} from './pending.ts';

/**
 * `chat.prompt.close` — take a question back (`@@D-1142`).
 *
 * The ask waits as long as its channel allows, and the realm that asked may have moved on long
 * before: an agent session parks after half an hour, and a follow-up prompt, another answer or an
 * operator can resume it hours later. Whatever resumed it, the question is stale — the controls are
 * still live in the conversation and a person tapping them would answer something nobody is waiting
 * for. So the asker says so, and this closes the card and ends the parked ask.
 *
 * The parked promise is **rejected** with `chat.promptClosed` rather than resolved with an empty
 * answer: an answer is a person's decision and a withdrawal is not, and the caller has to be able
 * to tell them apart. `chat.prompt.ask` itself is no longer being awaited — its caller moved on —
 * so the rejection is for the record.
 *
 * `closed: false` is a question that was already answered, already timed out, or was never asked
 * here. That is not a failure: the caller withdrew something that no longer exists.
 */
export interface IChatPromptCloseParams {
    promptId: string;
    /** Why it closed, in the caller's words. The default says the session moved on. */
    notice?: string;
}

export default handler(({handler: {chatOutPromptClose}, errors: {errorChatPromptClosed}}) => ({
    async chatPromptClose(
        params: IChatPromptCloseParams,
        $meta: IMeta,
    ): Promise<{closed: boolean; messageId?: string}> {
        const found = pendingWithdraw(params.promptId);
        if (!found) return {closed: false};
        const {entry} = found;
        clearTimeout(entry.timer);
        const {platform, account, conversationId, prompt} = entry.params;
        // The card first, then the promise: a platform that refuses the edit leaves a stale
        // message, which is less bad than a question nobody will ever read the answer to.
        try {
            await chatOutPromptClose(
                {
                    platform,
                    ...(account && {account}),
                    conversationId,
                    ...(entry.messageId && {messageId: entry.messageId}),
                    prompt,
                    notice:
                        params.notice ??
                        '_The session moved on, so this question is closed — nobody is waiting for an answer._',
                },
                $meta,
            );
        } catch {
            // Best effort, exactly as the timeout's own close is (`@@T-524`).
        }
        entry.reject(errorChatPromptClosed({params: {promptId: params.promptId}}, $meta));
        return {closed: true, ...(entry.messageId && {messageId: entry.messageId})};
    },
}));
