/**
 * chat.ts — the payload contract between a chat platform port and the `chat` realm.
 *
 * One shape per direction, shared by both platforms: a port maps what a platform sent into
 * `IChatInbound` and renders `IChatPrompt` into whatever that platform can display, while the realm
 * decides what a message means and who is waiting for an answer (`@@D-678`). Keeping the shapes here
 * rather than in either package is what lets `blong-gogo` stay free of a dependency on
 * `realm/blong-chat`, and lets the realm compile against the platform it talks to without importing
 * it.
 */

/** The platforms this contract covers. A new platform is a new port, not a new field (`@@D-679`). */
export type ChatPlatform = 'slack' | 'viber';

/**
 * One bot account, as the configuration carries it.
 *
 * The alias is the key of the map, so it is not repeated here. `appId` and `clientId` are what an
 * incoming request names in its path — the UT shape, kept because it is what an existing app
 * configuration already points at (`@@D-677`).
 */
export interface IChatAccount {
    appId?: string;
    clientId?: string;
    /** Slack bot token (`xoxb-…`), used to call the Web API. */
    botToken?: string;
    /**
     * The account's own user id on the platform, learned from `auth.test` at start.
     *
     * A system message the platform generates for the app — a join, a purpose, a topic — carries the
     * app's user id and no `bot_id`, so this is what tells the app's own noise from a person's
     * message (`@@D-1159`). Kept in memory only: it is a fact about the token, not about the
     * account a deployment configures.
     */
    userId?: string;
    /** Slack signing secret, used to verify an incoming request. */
    signingSecret?: string;
    /** Viber auth token, used both to call the API and to verify an incoming request. */
    authToken?: string;
    /**
     * The API base this account calls — `https://slack.com/api/` or a simulator's `…/api/`.
     *
     * Per account rather than per port, because one process serves a real workspace and a test
     * account at once, and only the account knows which one a call is for (`@@D-687`).
     */
    url?: string;
    /**
     * The public address this account is reachable at, when a tunnel provides it.
     *
     * Viber is registered with it; Slack's dashboard is re-pointed at it, and both are settings a
     * restart refreshes rather than a deployment step (`@@D-688`).
     */
    ngrokUrl?: string;
    /** The public URL a Viber bot is registered with at `ready`. Defaults to `ngrokUrl` plus the path. */
    webhookUrl?: string;
    /** Slack app configuration token (`xoxe-1-…`), which may re-point the app's own URLs. */
    configToken?: string;
    /**
     * The refresh token that renews {@link configToken}.
     *
     * A Slack app configuration token expires and rotating it returns a new pair, so the token is a
     * pair rather than a value. It is **workspace-scoped**, not account-scoped: one pair authorizes
     * app management for every bot account of the workspace, so it is stored once in
     * {@link IChatWorkspace} and carried here resolved, for a port to read (`@@D-797`).
     */
    configRefreshToken?: string;
    /**
     * When {@link configToken} stops working, as the rotation answered it.
     *
     * Epoch seconds or an ISO string, because the rotation answers seconds while a database column
     * is a timestamp. Absent means nobody knows, and the port then leaves the pair alone: rotating a
     * token whose lifetime is unknown spends a rotation every start.
     */
    configTokenExpiresAt?: number | string;
    /**
     * The workspace whose configuration token maintains this account's app.
     *
     * The alias is what a renewed pair is stored under. An account without one may still name its own
     * token (a configured account), but nothing can keep the replacement (`@@D-797`).
     */
    workspace?: string;
    /**
     * The fixed public base this account is reachable at, when a deployment provides one.
     *
     * A tunnel address changes between starts and is discovered; a deployed host does not, and a
     * process behind an Ingress has no agent to ask (`@@D-796`).
     */
    publicUrl?: string;
}

/**
 * One Slack workspace's app-configuration credentials, by the alias an account names it with.
 *
 * A configuration token authorizes app management in a workspace rather than for one bot, so one pair
 * serves every account of that workspace and a rotation stores it once (`@@D-797`).
 */
export interface IChatWorkspace {
    configToken?: string;
    configRefreshToken?: string;
    configTokenExpiresAt?: number | string;
}

/** The workspaces a port instance carries, by alias. */
export type IChatWorkspaceMap = Record<string, IChatWorkspace>;

/** The accounts a port instance carries, by alias. A map, so a suite and an rc file can both add one. */
export type IChatAccountMap = Record<string, IChatAccount>;

/** What a platform sent, once the port has mapped it. */
export type ChatMessageType = 'text' | 'image' | 'location';

/** A file, picture or location a platform attached. */
export interface IChatAttachment {
    url?: string;
    thumbnail?: string;
    contentType?: string;
    filename?: string;
    title?: string;
    details?: {lat?: number; lon?: number; address?: string; [key: string]: unknown};
}

/** One inbound message or interaction, as the realm sees it. */
export interface IChatInbound {
    /** What arrived: something a person said, an answer, a form request, or a pick not yet submitted. */
    kind: 'message' | 'answer' | 'prompt.form' | 'prompt.pick' | 'event';
    /**
     * Which platform event a `kind: 'event'` delivery is, in the realm's vocabulary.
     *
     * Only events a consumer acts on are mapped: `channel.join` says the app was added to a
     * conversation, which is when onboarding makes sense. A system message about the channel — its
     * purpose, topic or name changing — is plumbing and never reaches a consumer (`@@D-1159`).
     */
    event?: string;
    platform: ChatPlatform;
    /** The account alias the port resolved — never the token that proved it. */
    account?: string;
    appId?: string;
    clientId?: string;
    conversationId: string;
    /** The platform's own id for the message, which is what a retry is matched against. */
    messageId?: string;
    /** Seconds since the epoch, as the platforms send it. */
    timestamp?: number;
    sender?: {id?: string; name?: string};
    type?: ChatMessageType;
    text?: string;
    attachments?: IChatAttachment[];
    /** Present on `kind: 'answer'`. */
    answer?: IChatAnswer;
    /** Present on `kind: 'prompt.form'`: the interaction that may open a form. */
    form?: {promptId: string; triggerId?: string};
    /**
     * Present on `kind: 'prompt.pick'`: a control toggled but not yet submitted.
     *
     * An inline question is a radio group or a checkbox list plus a submit, and the platform reports
     * every toggle as its own interaction. What a toggle carries is the element's whole current
     * selection, which is what lets a submit that arrives without one still be answered.
     */
    pick?: {promptId: string; value?: string; values?: string[]};
    /** The channel row this realm keeps, when it keeps one and the message arrived through it. */
    channel?: IChatChannel;
}

/** The controls a caller can ask for, in the one vocabulary every platform maps from. */
export type ChatPromptKind = 'choice' | 'multiChoice' | 'text' | 'confirm';

/**
 * A conversation this realm remembers, and the binding it carries for whatever consumes its messages.
 *
 * The three binding fields are the consumer's own vocabulary: this realm stores and returns them, and
 * never interprets them, so a second consumer realm brings its own kind and parameters (`@@D-725`).
 */
export interface IChatChannel {
    channelId: string;
    platform: string;
    account?: string;
    conversationId: string;
    conversationTitle?: string;
    /** Who receives this channel's messages; absent falls back to the port's configured forward. */
    consumerMethod?: string;
    bindingKind?: string;
    bindingKey?: string;
    bindingParams?: string;
    lastActivityAt?: string;
    turnCount?: number;
}

/**
 * How a question asks for its answer: in the conversation, in a form it opens, or in a form that is
 * itself a message.
 *
 * `inlineForm` is the default where a port can render it: a Block Kit container that holds input
 * blocks in the message, so a selection and a text box submit together without a dialog, and the
 * question stays where it was asked (`@@D-817`). `inline` is the plain message form — buttons, radio
 * buttons or checkboxes with a submit — for a question that takes no typing; `form` opens the
 * platform's dialog, which is what a port falls back to when the message cannot hold every control
 * (`@@D-818`). A port renders the one its platform can serve; where a platform has no dialog
 * (Viber), `form` and `inlineForm` are rendered as the inline controls rather than refused, because
 * the answer is the same either way.
 */
export type ChatPromptPresentation = 'inline' | 'form' | 'inlineForm';

/** One selectable answer. */
export interface IChatPromptOption {
    value: string;
    label: string;
    description?: string;
}

/**
 * A question, as the caller states it.
 *
 * `promptId` is minted by the realm and carried back by the platform — in a button's value on Slack, in
 * a keyboard button's payload on Viber — which is what lets an answer find the call waiting for it
 * without the realm keeping a conversation transcript (`@@D-677`).
 */
export interface IChatPrompt {
    promptId: string;
    kind: ChatPromptKind;
    text: string;
    /**
     * The reasoning, posted as a message above the question.
     *
     * A card is not a document: Slack shortens its title, so a question that argues its case in `text`
     * arrives cut in half with an ellipsis where the reasoning was. The explanation therefore travels
     * as its own message, before the card, and `text` stays the brief question the controls sit
     * under — which is what a person reads twice, once to decide whether to engage and once while
     * answering (`@@D-864`).
     */
    detail?: string;
    options?: IChatPromptOption[];
    placeholder?: string;
    /** `inline` unless the caller asks for a form (`@@D-691`). */
    presentation?: ChatPromptPresentation;
}

/** What a person chose, once the port has mapped the interaction back. */
export interface IChatAnswer {
    promptId: string;
    /**
     * Who answered, when the platform said.
     *
     * Part of the answer rather than of the question's bookkeeping because the answer is what gets
     * shown: a settled question says who settled it, and a group conversation needs that more than it
     * needs the value repeated (`@@D-693`). A caller answering from a program has no identity here.
     */
    sender?: {id?: string; name?: string};
    /** A single chosen value — a button, a radio button, a confirmation. */
    value?: string;
    /** Several chosen values — checkboxes. */
    values?: string[];
    /** Free text, as typed. */
    text?: string;
}

/** What a caller asks a platform to post. */
export interface IChatSendParams {
    account?: string;
    conversationId: string;
    text?: string;
    attachments?: IChatAttachment[];
}

/** What a caller asks a platform to render. */
export interface IChatPromptParams {
    account?: string;
    conversationId: string;
    prompt: IChatPrompt;
}

/**
 * What settling an answered question needs: the question as it was asked, what came back, and where
 * the message is.
 *
 * `messageId` is what the send reply named — `ts` on Slack, `message_token` on Viber — and it is
 * optional because a platform may not say. Without it the question is answered but its message cannot
 * be edited, which is the case the caller falls back to a fresh message for (`@@D-692`).
 */
export interface IChatPromptSettleParams extends IChatPromptParams {
    messageId?: string;
    answer: IChatAnswer;
    /**
     * The answer in words, with the labels the person saw rather than the values a caller switches on.
     *
     * Rendered by the caller because only it can: the words come from the question's own vocabulary,
     * and a port that had to derive them would carry a formatter for a contract it only displays
     * (`@@D-693`). A platform whose message has no blocks to mark writes this out instead.
     */
    answerText: string;
}

/**
 * What closing a question nobody answered needs: where its message is, and what to say instead.
 *
 * An expired question leaves its controls live, and a click on one resolves nothing — the interaction
 * arrives, finds no pending entry, and reads to the person as a broken button. The notice is the
 * caller's words because only the caller knows what it asked and how long it waited (`@@T-524`).
 */
export interface IChatPromptCloseParams extends IChatPromptParams {
    messageId?: string;
    /** What the message says in place of the controls, already phrased by the caller. */
    notice: string;
}

/**
 * What creating a channel needs: a name the platform accepts, and whether it is private.
 *
 * A channel is a conversation the realm did not meet through a message — it asked for it — so the
 * three calls that make one (`conversations.create`, `conversations.setTopic`, `conversations.invite`)
 * are the port's, and this is the first of them (`@@D-805`).
 */
export interface IChatChannelCreateParams {
    account?: string;
    /** The platform's own naming rules: Slack wants lowercase, digits, `-` and `_`. */
    channelName: string;
    isPrivate?: boolean;
}

/** What a channel's topic says: the issue or the plan it stands for. */
export interface IChatChannelTopicParams {
    account?: string;
    conversationId: string;
    topic: string;
}

/**
 * A conversation looked up by id, for the name a message never carries.
 *
 * Slack's message events name the channel and nothing else, so a conversation the realm did not
 * create arrives without a title: `conversations.info` is the only place the name is, and a row
 * without one leaves an agent talking to an id — and `plan init` unable to tell whether the channel
 * is already a plan's.
 */
export interface IChatChannelInfoParams {
    account?: string;
    conversationId: string;
}

/** The channel's readable title, which Slack keeps apart from its lowercase name. */
export interface IChatChannelPurposeParams {
    account?: string;
    conversationId: string;
    purpose: string;
}

/** Who is added to a channel the bot created; a private channel is invisible until it is. */
export interface IChatChannelInviteParams {
    account?: string;
    conversationId: string;
    /** Platform user ids — Slack's `U…` values. */
    invite: string[];
}

/** What a created channel is called, in the words a caller stores. */
export interface IChatChannelCreated {
    platform: string;
    account: string;
    /** The id a message is addressed with: Slack's channel id. */
    conversationId: string;
    channelName: string;
    topic?: string;
    /** Where a person opens it, naming the workspace when the account knows one (`@@D-1252`). */
    channelUrl?: string;
}

/**
 * What Slack says about the workspace an account's token belongs to (`@@D-1252`).
 *
 * Asked of the platform rather than configured, because the name an account row carries is this
 * repository's own record key (`feasible`) and not the workspace's Slack name (`feasibleone`) — the
 * two are not the same string, and a link built from the record opens nothing. `teamId` is the value
 * a deep link takes; `url` is the workspace's own host, which serves as the fallback.
 */
export interface IChatAccountIdentity {
    /** The team id Slack answers, e.g. `T0CD…`: what `app_redirect?team=` accepts. */
    teamId?: string;
    /** The workspace's display name, e.g. `feasible.one`. */
    team?: string;
    /** The workspace's Slack address, e.g. `https://feasibleone.slack.com/`. */
    url?: string;
}

/**
 * The link that opens a conversation, scoped to its workspace when one is known (`@@D-1252`).
 *
 * `slack.com/app_redirect?channel=<id>` is Slack's deep link, but it does not say **which**
 * workspace: a person who is signed in to several gets the channel looked up in whichever one the
 * browser last used, and a channel id that belongs to another answers nothing. Measured against
 * Slack, `&team=<team id>` is accepted (`T0CD…`; the workspace's *name* is a 404), and the workspace
 * host answers the same question — so the team id wins, the host is the fallback, and an account that
 * knows neither gets the unscoped link rather than a wrong one.
 */
export const chatChannelUrl = (input: {
    platform?: string;
    conversationId?: string;
    /** The team id Slack answered to `auth.test`. */
    team?: string;
    /** A workspace address — `https://feasibleone.slack.com/` or `feasibleone`. */
    workspaceUrl?: string;
}): string | undefined => {
    const conversationId = String(input.conversationId ?? '').trim();
    if (conversationId === '') return undefined;
    if (input.platform !== undefined && input.platform !== 'slack') return undefined;
    const channel = `channel=${encodeURIComponent(conversationId)}`;
    const team = String(input.team ?? '')
        .trim()
        .replace(/[^A-Za-z0-9]/g, '');
    if (team !== '') return `https://slack.com/app_redirect?${channel}&team=${team}`;
    let workspace = String(input.workspaceUrl ?? '')
        .trim()
        .replace(/^https?:\/\//i, '');
    const slash = workspace.indexOf('/');
    if (slash >= 0) workspace = workspace.slice(0, slash);
    workspace = workspace
        .replace(/\.slack\.com$/i, '')
        .replace(/[^A-Za-z0-9-]/g, '');
    if (workspace !== '') return `https://${workspace}.slack.com/app_redirect?${channel}`;
    return `https://slack.com/app_redirect?${channel}`;
};


/**
 * A channel's readable title, with the state of the work it carries as a leading indicator
 * (`@@D-1545`).
 *
 * A ticket and a session can disagree — the ticket is in `review` while a session is still
 * `running` — so a read session state that is active or failed wins over the ticket's state, and the
 * ticket describes the rest. Slack limits a purpose to 250 characters, so the composed title is cut
 * to fit rather than refused.
 */
const CHAT_TITLE_TICKET_INDICATORS: Record<string, string> = {
    draft: '📝',
    backlog: '🗂️',
    todo: '⏳',
    inProgress: '⚙️',
    review: '👀',
    done: '✅',
    failed: '❌',
    stopped: '⏹️',
};

const CHAT_TITLE_SESSION_INDICATORS: Record<string, string> = {
    running: '⚙️',
    awaiting: '⏸️',
    suspended: '⏸️',
    failed: '❌',
    stopped: '⏹️',
    done: '✅',
};

/** Session states that describe what the work is doing right now rather than the ticket's stage. */
const CHAT_TITLE_LIVE_SESSION = new Set([
    'running',
    'awaiting',
    'suspended',
    'failed',
    'stopped',
]);

export const chatChannelTitle = (input: {
    title: string;
    ticketState?: string;
    sessionStatus?: string;
}): string => {
    const title = String(input.title ?? '');
    const session = String(input.sessionStatus ?? '').trim();
    const ticket = String(input.ticketState ?? '').trim();
    const liveSession = CHAT_TITLE_LIVE_SESSION.has(session)
        ? CHAT_TITLE_SESSION_INDICATORS[session]
        : undefined;
    const sessionIndicator = liveSession ?? CHAT_TITLE_SESSION_INDICATORS[session];
    const ticketIndicator = CHAT_TITLE_TICKET_INDICATORS[ticket];
    const indicator = liveSession ?? ticketIndicator ?? sessionIndicator;
    const composed = indicator ? `${indicator} ${title}` : title;
    return composed.slice(0, 250);
};
