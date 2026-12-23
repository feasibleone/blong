import {createHmac} from 'node:crypto';

import {simRequests} from './simRecord.ts';
import {TEST_PORTS} from './testPorts.ts';

/**
 * What a tap group needs to talk to the realm the way a platform does.
 *
 * The signature is the platform's own algorithm over the bytes that are sent, so a test that signs a
 * body exercises the receiver's parser and its verification together — a stubbed header would pass
 * whatever the code did.
 *
 * The addresses are the listeners' own ports, not the simulators': a platform posts to the port, and
 * which API the port posts back to is the account's setting (`@@D-687`). `CHAT_TEST_PORT` shifts all
 * four of them, which is what lets the suite run while a developer's `blong` process holds the real
 * ones — see `testPorts`.
 */
export const SLACK_SECRET = 'slack-signing-secret';
/** A second account on the same listener, whose messages no `forward` entry names. */
export const SLACK_OTHER_URL = `http://127.0.0.1:${TEST_PORTS.slack}/chat/slack/A2/T2`;
export const SLACK_URL = `http://127.0.0.1:${TEST_PORTS.slack}/chat/slack/A1/T1`;

export const slackHeaders = (
    raw: string,
    contentType = 'application/json',
): Record<string, string> => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature =
        'v0=' +
        createHmac('sha256', SLACK_SECRET).update(`v0:${timestamp}:`).update(raw).digest('hex');
    return {
        'content-type': contentType,
        'x-slack-signature': signature,
        'x-slack-request-timestamp': timestamp,
    };
};

export const slackPost = async (
    raw: string,
    contentType = 'application/json',
    headers = slackHeaders(raw, contentType),
    url = SLACK_URL,
): Promise<{status: number; text: string}> => {
    const response = await fetch(url, {method: 'POST', headers, body: raw});
    return {status: response.status, text: await response.text()};
};

export const VIBER_SECRET = 'viber-token';
export const VIBER_URL = `http://127.0.0.1:${TEST_PORTS.viber}/chat/viber/pa1/C1`;

export const viberHeaders = (raw: string): Record<string, string> => ({
    'content-type': 'application/json',
    'x-viber-content-signature': createHmac('sha256', VIBER_SECRET).update(raw).digest('hex'),
});

/** Viber signs the body itself, with no timestamp, so the same body is accepted whenever it arrives. */
export const viberPost = async (
    raw: string,
    headers = viberHeaders(raw),
): Promise<{status: number; text: string}> => {
    const response = await fetch(VIBER_URL, {method: 'POST', headers, body: raw});
    return {status: response.status, text: await response.text()};
};

/**
 * Wait for a state the realm reaches after the HTTP answer has already been sent.
 *
 * A platform is acknowledged before the realm processes the message (`mode: 'server'`), so the record
 * a step asserts on appears a tick later. Polling is the honest way to write that; a fixed sleep is
 * either too short on a loaded runner or wasted on an idle one.
 */
export const waitFor = async <T>(
    what: () => Promise<T | undefined> | T | undefined,
    timeoutMs = 3000,
): Promise<T> => {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        const value = await what();
        if (value) return value;
        if (Date.now() > deadline) throw new Error('timed out waiting for the expected state');
        await new Promise(resolve => setTimeout(resolve, 25));
    }
};

/** One Slack Web API call the simulator recorded, in the shape the person helpers read. */
export interface ISlackRecordedMessage {
    path: string;
    channel?: string;
    ts?: string;
    text?: string;
    blocks?: unknown[];
    body: Record<string, unknown>;
}

/** The outbound Slack messages and edits recorded by the simulator. */
export const slackMessages = (channel?: string): ISlackRecordedMessage[] =>
    simRequests('slack')
        .filter(
            entry =>
                entry.path.endsWith('chat.postMessage') ||
                entry.path.endsWith('chat.update'),
        )
        .map(entry => {
            const body = (entry.body ?? {}) as Record<string, unknown>;
            return {
                path: entry.path,
                ...(typeof body['channel'] === 'string' && {channel: body['channel']}),
                ...(typeof body['ts'] === 'string' && {ts: body['ts']}),
                ...(typeof body['text'] === 'string' && {text: body['text']}),
                ...(Array.isArray(body['blocks']) && {blocks: body['blocks'] as unknown[]}),
                body,
            };
        })
        .filter(message => !channel || message.channel === channel);

export const waitForSlackMessage = (
    predicate: (message: ISlackRecordedMessage) => boolean,
    timeoutMs = 5_000,
): Promise<ISlackRecordedMessage> => waitFor(() => slackMessages().find(predicate), timeoutMs);

/** The `conversations.create` calls the simulator recorded. */
export const slackChannelCreates = (): Array<Record<string, unknown>> =>
    simRequests('slack')
        .filter(entry => entry.path.endsWith('conversations.create'))
        .map(entry => (entry.body ?? {}) as Record<string, unknown>);

export interface ISlackTopicUpdate {
    channel?: string;
    topic?: string;
    purpose?: string;
    body: Record<string, unknown>;
}

const slackChannelCalls = (method: string, channel?: string): ISlackTopicUpdate[] =>
    simRequests('slack')
        .filter(entry => entry.path.endsWith(method))
        .map(entry => {
            const body = (entry.body ?? {}) as Record<string, unknown>;
            return {
                ...(typeof body['channel'] === 'string' && {channel: body['channel']}),
                ...(typeof body['topic'] === 'string' && {topic: body['topic']}),
                ...(typeof body['purpose'] === 'string' && {purpose: body['purpose']}),
                body,
            };
        })
        .filter(entry => !channel || entry.channel === channel);

/** The topic updates recorded by the simulator. */
export const slackTopics = (channel?: string): ISlackTopicUpdate[] =>
    slackChannelCalls('conversations.setTopic', channel);

export const waitForSlackTopic = (
    predicate: (update: ISlackTopicUpdate) => boolean,
    timeoutMs = 5_000,
): Promise<ISlackTopicUpdate> => waitFor(() => slackTopics().find(predicate), timeoutMs);

/** The purpose updates recorded by the simulator. */
export const slackPurposes = (channel?: string): ISlackTopicUpdate[] =>
    slackChannelCalls('conversations.setPurpose', channel);

/** A prompt card's interactive control, read from the blocks Slack was asked to render. */
export interface ISlackPromptAction {
    promptId: string;
    value: string;
    actionId: string;
    label?: string;
}

export interface ISlackPromptCard {
    channel?: string;
    text?: string;
    /** The Block Kit surface the card was posted as. */
    kind: 'buttons' | 'inlineForm';
    actions: ISlackPromptAction[];
    /** For an `inlineForm`, the submit button and the control state to send with it. */
    submitActionId?: string;
    controlBlock?: string;
    controlActionId?: string;
    message: ISlackRecordedMessage;
}

const actionsIn = (value: unknown, output: ISlackPromptAction[]): void => {
    if (Array.isArray(value)) {
        for (const item of value) actionsIn(item, output);
        return;
    }
    if (!value || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    if (typeof record['action_id'] === 'string') {
        const actionId = record['action_id'];
        if (actionId.startsWith('chatPrompt:')) {
            const [, promptId = '', ...rest] = actionId.split(':');
            const rawValue = rest.length > 0 ? rest.join(':') : String(record['value'] ?? '');
            const text = record['text'] as {text?: unknown} | undefined;
            output.push({
                promptId,
                value: rawValue,
                actionId,
                ...(typeof text?.text === 'string' && {label: text.text}),
            });
        }
    }
    for (const child of Object.values(record)) actionsIn(child, output);
};

const inlineFormCard = (
    message: ISlackRecordedMessage,
): ISlackPromptCard | undefined => {
    const blocks = message.blocks ?? [];
    for (const block of blocks) {
        if (!block || typeof block !== 'object') continue;
        const container = block as {
            type?: string;
            title?: {text?: unknown};
            child_blocks?: unknown[];
        };
        if (container.type !== 'container' || !Array.isArray(container.child_blocks)) continue;
        let promptId = '';
        let submitActionId = '';
        let controlBlock: string | undefined;
        let controlActionId: string | undefined;
        let options: Array<{value: string; label: string}> = [];
        for (const child of container.child_blocks) {
            if (!child || typeof child !== 'object') continue;
            const record = child as {
                block_id?: string;
                type?: string;
                element?: {
                    action_id?: string;
                    options?: Array<{value?: unknown; text?: {text?: unknown}}>;
                };
                elements?: Array<{action_id?: string; value?: unknown}>;
            };
            if (record.element) {
                controlBlock = record.block_id;
                controlActionId = record.element.action_id;
                options = (record.element.options ?? [])
                    .map(option => ({
                        value: String(option?.value ?? ''),
                        label: String(option?.text?.text ?? option?.value ?? ''),
                    }))
                    .filter(option => option.value !== '');
            }
            if (record.type === 'actions' && Array.isArray(record.elements)) {
                const submit = record.elements.find(element =>
                    String(element?.action_id ?? '').startsWith('chatPromptSubmit:'),
                );
                if (submit) {
                    submitActionId = String(submit.action_id ?? '');
                    promptId = submitActionId.slice('chatPromptSubmit:'.length);
                }
            }
        }
        if (!submitActionId) continue;
        const actions: ISlackPromptAction[] = options.map(option => ({
            promptId,
            value: option.value,
            actionId: submitActionId,
            label: option.label,
        }));
        if (actions.length === 0) continue;
        return {
            ...(message.channel && {channel: message.channel}),
            text: String(container.title?.text ?? message.text ?? ''),
            kind: 'inlineForm',
            actions,
            submitActionId,
            ...(controlBlock && {controlBlock}),
            ...(controlActionId && {controlActionId}),
            message,
        };
    }
    return undefined;
};

/** Find the prompt cards posted to Slack, newest last. */
export const slackPromptCards = (
    filter: {channel?: string; promptId?: string; text?: string | RegExp} = {},
): ISlackPromptCard[] =>
    slackMessages(filter.channel)
        .map((message): ISlackPromptCard | undefined => {
            const form = inlineFormCard(message);
            if (form) return form;
            const actions: ISlackPromptAction[] = [];
            if (message.blocks) actionsIn(message.blocks, actions);
            if (actions.length === 0) return undefined;
            return {
                ...(message.channel && {channel: message.channel}),
                ...(message.text && {text: message.text}),
                kind: 'buttons',
                actions,
                message,
            };
        })
        .filter((card): card is ISlackPromptCard => card !== undefined)
        .filter(card => {
            if (filter.promptId && !card.actions.some(action => action.promptId === filter.promptId))
                return false;
            if (filter.text) {
                const text = card.text ?? '';
                if (typeof filter.text === 'string' ? !text.includes(filter.text) : !filter.text.test(text))
                    return false;
            }
            return true;
        });

export const waitForSlackPromptCard = (
    filter: {channel?: string; promptId?: string; text?: string | RegExp} = {},
    timeoutMs = 5_000,
): Promise<ISlackPromptCard> =>
    waitFor(() => slackPromptCards(filter).at(-1), timeoutMs);

let personSequence = 0;

/** Post a signed Slack message event as a person in a conversation. */
export const slackPersonMessage = async (input: {
    conversationId: string;
    text: string;
    user?: string;
    eventId?: string;
    url?: string;
}): Promise<{status: number; text: string; eventId: string}> => {
    personSequence += 1;
    const eventId = input.eventId ?? `Ev-person-${personSequence}`;
    const ts = `${Math.floor(Date.now() / 1000)}.${String(personSequence).padStart(6, '0')}`;
    const raw = JSON.stringify({
        type: 'event_callback',
        event_id: eventId,
        event: {
            type: 'message',
            client_msg_id: eventId,
            ts,
            channel: input.conversationId,
            user: input.user ?? 'U1',
            text: input.text,
        },
    });
    const answer = await slackPost(
        raw,
        'application/json',
        slackHeaders(raw),
        input.url ?? SLACK_URL,
    );
    return {...answer, eventId};
};

/** Post a signed Slack `block_actions` interaction. */
export const slackClickAction = async (input: {
    conversationId: string;
    actionId: string;
    value?: string;
    state?: unknown;
    userId?: string;
    userName?: string;
    url?: string;
}): Promise<{status: number; text: string}> => {
    const payload = {
        type: 'block_actions',
        trigger_id: `trigger-${Date.now()}`,
        channel: {id: input.conversationId},
        user: {id: input.userId ?? 'U1', name: input.userName ?? 'Person'},
        actions: [
            {
                type: 'button',
                action_id: input.actionId,
                ...(input.value !== undefined && {value: input.value}),
                text: {type: 'plain_text', text: input.value ?? input.actionId},
            },
        ],
        ...(input.state !== undefined && {state: input.state}),
    };
    const raw = `payload=${encodeURIComponent(JSON.stringify(payload))}`;
    return slackPost(
        raw,
        'application/x-www-form-urlencoded',
        slackHeaders(raw, 'application/x-www-form-urlencoded'),
        input.url ?? SLACK_URL,
    );
};

/** Click a control on a prompt card, building the interaction from what Slack was asked to post. */
export const slackClickPromptCard = async (input: {
    card: ISlackPromptCard;
    value?: string;
    label?: string;
    conversationId?: string;
    userId?: string;
    userName?: string;
    url?: string;
}): Promise<{status: number; text: string; action: ISlackPromptAction}> => {
    const {card} = input;
    const action =
        input.value !== undefined
            ? card.actions.find(candidate => candidate.value === input.value)
            : input.label !== undefined
              ? card.actions.find(
                    candidate =>
                        (candidate.label ?? '').toLowerCase() === input.label!.toLowerCase(),
                )
              : card.actions[0];
    if (!action)
        throw new Error(
            `no prompt action matched ${JSON.stringify({value: input.value, label: input.label})} ` +
                `on ${JSON.stringify(card.actions.map(candidate => ({value: candidate.value, label: candidate.label})))}`,
        );
    const conversationId = input.conversationId ?? card.channel ?? '';
    if (!conversationId) throw new Error('the prompt card names no channel');
    if (card.kind === 'inlineForm') {
        const submitActionId = card.submitActionId ?? action.actionId;
        const state = {
            values: {
                [card.controlBlock ?? 'prompt']: {
                    [card.controlActionId ?? 'value']: {
                        type: 'radio_buttons',
                        selected_option: {value: action.value},
                    },
                },
            },
        };
        const answer = await slackClickAction({
            conversationId,
            actionId: submitActionId,
            value: action.promptId,
            state,
            ...(input.userId && {userId: input.userId}),
            ...(input.userName && {userName: input.userName}),
            ...(input.url && {url: input.url}),
        });
        return {...answer, action};
    }
    const answer = await slackClickAction({
        conversationId,
        actionId: action.actionId,
        value: action.value,
        ...(input.userId && {userId: input.userId}),
        ...(input.userName && {userName: input.userName}),
        ...(input.url && {url: input.url}),
    });
    return {...answer, action};
};
