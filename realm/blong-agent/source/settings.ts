/**
 * `orchestrator/settings.ts` — the settings a handler reads from the port it answered on.
 *
 * `this.config` inside a handler is the config of the port the method was dispatched on — the
 * `agent.agentDispatch` slice — and a group closure is handed its own folder's slice instead, so the
 * values a group needs are read here rather than from a folder (`@@F-641`). The defaults are the
 * activation's, repeated rather than imported because a realm does not depend on `blong-gogo` and
 * because a handler must answer with sane values when it is called on a port whose config never
 * merged.
 */

import type {VocabularyProxy} from '@feasibleone/blong/types';
export interface IAgentDispatchSettings {
    /** The method a human question is asked through. */
    questionMethod?: string;
    /** The method a chat turn's answer is sent through. */
    replyMethod?: string;
    /** The method a channel's readable title (Slack purpose) is updated through (`@@D-1545`). */
    channelTitleMethod?: string;
    /** The engine adapter instance and the default account a non-ticket session opens with. */
    engineAdapter?: string;
    /**
     * The account a Slack conversation or non-ticket session opens with.
     *
     * The worker tick does not use it to decide which hosts it serves: those are the `kind: copilot`
     * accounts in `agent.engine.accounts`, one worker per alias (`@@D-1236` `@@D-1270`).
     */
    engineAccount?: string;
    /** One pass of the worker. */
    tickMs?: number;
    /** How long a claim holds before another worker may take the ticket. */
    leaseMs?: number;
    /**
     * How recently a session of this host must have moved to count as work in progress.
     *
     * The worker runs one session at a time so the next one reuses the token cache, and "one at a
     * time" has to mean a live row: a process that was killed leaves a `running` session behind, and
     * a tick that read that as busy would idle the host for ever (`@@D-1111`). Older rows are the
     * recovery scanner's business.
     */
    busyTtlMs?: number;
    /** Renewed well inside the lease, including while a question is parked. */
    heartbeatMs?: number;
    /**
     * What the pool hands a worker (`@@D-1079`).
     *
     * The filters are the deployment's: a worker takes the tickets of one type, or carrying one tag,
     * or assigned to the login it answers to, and an absent filter takes whatever is free.
     */
    ticket?: {
        ticketTypeId?: string;
        tagName?: string;
        assigneeKey?: string;
        /**
         * What a session started from a ticket is told, with `{ticketId}`, `{ticketTitle}`,
         * `{ticketUrl}` and `{ticketDescription}` filled in.
         *
         * The sentences that name `blong-dev plan claim` and the blong-plan skill belong to the
         * harness that deploys this realm, not to the realm — which is what lets the same skill serve
         * a harness with no agent realm at all (`@@D-1112`). Empty falls back to the ticket's
         * description.
         *
         * A map is keyed by `ticketTypeId` with `default` for the rest, because a plan and a small
         * task are not told the same thing: a plan's prompt points at the issue, a task's carries the
         * text, and one prompt with the description in it made every plan repeat itself.
         */
        prompt?: string | Record<string, string>;
        /**
         * The tag that says a ticket is waiting for its host (`@@D-1116`).
         *
         * The ticket realm clears the same word when it claims, and cannot be imported to share it:
         * a realm does not depend on another realm. The default is the ticket realm's constant.
         */
        queuedTag?: string;
    };
    /**
     * How long the *run* waits for an answer before it parks the session (`@@D-1142`).
     *
     * This is the gate, not the question: half an hour of a worker's attention is all a parked ask
     * may hold, and the suspension is what frees the host for other work. The question itself lives
     * on in the channel (`questionLifetimeMs`) and an answer to it later resumes the session through
     * the answer row — which is why the two numbers are separate.
     */
    questionTimeoutMs?: number;
    /**
     * How long the *question* stays answerable in its channel (`@@D-1142`).
     *
     * Three days, because a person is not at the keyboard when the model gets stuck and a card that
     * closed overnight is a question that has to be asked again. The session is parked after
     * `questionTimeoutMs` regardless; what this buys is the answer, whenever it comes.
     */
    questionLifetimeMs?: number;
    /**
     * The verb a question is withdrawn through, when the session moves past it (`@@D-1142`).
     *
     * The counterpart of `questionMethod`: a question stays answerable for days, so a session that
     * was resumed by something else has to take it back. Empty is a deployment whose question
     * method has nothing to close — a test stub, or a realm that does not keep the question in a
     * channel at all.
     */
    questionCloseMethod?: string;
    /**
     * Where a question goes when the ticket names no conversation (`@@D-823`).
     *
     * The channel kept for ad-hoc questions — `#blong-ask` — because a ticket created outside
     * `plan init` has no channel of its own and its id is not a conversation the chat app can post
     * in. With neither, the question is written into the session's transcript and the session waits
     * to be prompted (`@@D-1138`).
     */
    questionFallback?: {platform?: string; account?: string; conversationId?: string};
    /**
     * The directories a session may run hook files from, relative to the workspace (`@@D-1138`).
     *
     * A hook is the only survey of a runtime host's workspace that can happen at all — it runs where
     * the directory and git are. The directories are named here rather than discovered, so a person
     * working in this repository loads none of them; `[]` is a deployment that wants no hooks.
     */
    hookDirectories?: string[];
    /**
     * Whether a session may run commands.
     *
     * A step engine's `runCommand` is refused by the workspace adapter's own `shell.enabled`; a native
     * engine runs its own shell, so the same statement is made here and handed to the engine
     * (`@@D-974`). A deployment that disables one disables both.
     */
    shellEnabled?: boolean;
    maxSteps?: number;
    maxToolCalls?: number;
    /**
     * The turns a session may spend before a person is asked whether it goes on.
     *
     * A hundred is the default because it is past what a ticket normally needs and short enough that
     * a runaway session reaches a person the same day; `0` switches the gate off. The count is the
     * session's own accumulated one, so the budget belongs to the session and not to the process
     * (`@@D-1134`).
     */
    maxTurns?: number;
    /** The window a chat session stays open, when the persona names none. */
    continuationMinutes?: number;
    /**
     * The personas this deployment ships, keyed by `personaKey`.
     *
     * Declared here rather than under a `persona` block because `this.config` inside a handler is the
     * slice of the port it answered on, and that port is this one (`@@F-641`). `agentPersonaPresetMerge`
     * writes them to the table when they are absent, so a row a person tuned survives a restart
     * (`@@D-726`).
     */
    personaPresets?: Record<string, IAgentPersonaPreset>;
    /**
     * Where a session's telemetry goes (`@@D-988`).
     *
     * `kafka` wherever a broker exists, which is dev, CI and every deployment; `memory` is the test
     * instrument a Playwright run chooses so it needs no broker at all.
     */
    telemetry?: {
        source?: 'kafka' | 'memory';
        /** The Kafka instance this realm publishes through, and the topic it names. */
        adapter?: string;
        topic?: string;
    };
    /**
     * The wake-up channel, when a broker is deployed (`@@D-709`).
     *
     * `channel` empty is a deployment with no subscription: the tick is the mechanism and a wake only
     * shortens the wait, so a realm with no broker must start and run without one. `adapter` is the
     * instance the channel is watched through — the subscription is opened by the orchestrator, which
     * is the layer that decides what a message means (`@@T-816`).
     */
    wake?: {
        adapter?: string;
        channel?: string;
        /** The realm method one wake is dispatched to. */
        method?: string;
    };
}

/** One shipped persona, as a deployment declares it. */
export interface IAgentPersonaPreset {
    title: string;
    description?: string;
    enabled?: boolean;
    sortOrder?: number;
    engineAdapter?: string;
    engineAccount?: string;
    engineMode?: string;
    provider?: string;
    modelName?: string;
    /** Merged over the account's parameters; written as JSON. */
    parameters?: Record<string, unknown>;
    /** Absent is every tool, `[]` is a toolless persona. */
    tools?: string[];
    disallowedTools?: string[];
    instructions?: string;
    workspaceMode?: 'none' | 'claim';
    maxSteps?: number;
    maxToolCalls?: number;
    continuationMinutes?: number;
    compaction?: 'summarize' | 'prune' | 'restart' | 'off';
    compactionTokens?: number;
    compactionKeep?: number;
    compactionModel?: string;
    greeting?: string;
}

export interface IAgentDispatchPort {
    config?: IAgentDispatchSettings;
    dispatch?: (params: unknown, $meta: unknown) => Promise<unknown>;
    /** The component's level face, still used where a line has no declared identifier yet. */
    log?: {warn?: (entry: unknown) => void};
    /**
     * The layer's declared vocabulary (`@@T-717`).
     *
     * A handler's `port` is this whole object; the declaration lives in `lukaot/signal.ts` and
     * `lukaot/error.ts`, and every call site writes `?.` because a realm loaded without the layer has no
     * vocabulary rather than an empty one.
     */
    signal?: VocabularyProxy;
}

export const agentSettings = (config: IAgentDispatchSettings | undefined) => ({
    questionMethod: config?.questionMethod ?? 'chat.prompt.ask',
    replyMethod: config?.replyMethod ?? 'chat.out.message.send',
    channelTitleMethod: config?.channelTitleMethod ?? 'chat.channel.purpose',
    engineAdapter: config?.engineAdapter ?? 'engine',
    engineAccount: config?.engineAccount ?? '',
    tickMs: config?.tickMs ?? 5_000,
    leaseMs: config?.leaseMs ?? 60_000,
    // A session that has not moved for this long is not work this host is doing: a step, a question
    // and a resume all touch the row well inside it.
    busyTtlMs: config?.busyTtlMs ?? 300_000,
    heartbeatMs: config?.heartbeatMs ?? 20_000,
    ticket: {
        ticketTypeId: config?.ticket?.ticketTypeId,
        tagName: config?.ticket?.tagName,
        assigneeKey: config?.ticket?.assigneeKey,
        prompt: config?.ticket?.prompt,
        queuedTag: config?.ticket?.queuedTag ?? 'queued',
    },
    questionTimeoutMs: config?.questionTimeoutMs ?? 1_800_000,
    questionLifetimeMs: config?.questionLifetimeMs ?? 259_200_000,
    questionCloseMethod: config?.questionCloseMethod ?? 'chat.prompt.close',
    hookDirectories: config?.hookDirectories ?? ['.github/blong-hooks'],
    questionFallback: {
        platform: config?.questionFallback?.platform ?? 'slack',
        account: config?.questionFallback?.account,
        conversationId: config?.questionFallback?.conversationId,
    },
    shellEnabled: config?.shellEnabled ?? true,
    maxSteps: config?.maxSteps ?? 40,
    maxToolCalls: config?.maxToolCalls ?? 12,
    maxTurns: config?.maxTurns ?? 100,
    continuationMinutes: config?.continuationMinutes ?? 1440,
    personaPresets: config?.personaPresets ?? {},
    telemetry: {
        source: config?.telemetry?.source ?? 'kafka',
        adapter: config?.telemetry?.adapter ?? 'kafka',
        // `<topicPrefix>.<namespace>.<feed>`, which is what the adapter's own guard expects (`D-990`).
        topic: config?.telemetry?.topic ?? 'blong.agent.telemetry',
    },
    wake: {
        adapter: config?.wake?.adapter ?? 'notify',
        // Empty by default: the channel is a deployment's, and a realm with no broker subscribes to
        // nothing rather than to a channel nobody publishes on.
        channel: config?.wake?.channel ?? '',
        method: config?.wake?.method ?? 'agent.answer.wake',
    },
});

/**
 * The tag a ticket carries while its session waits for a person (`@@D-1133`).
 *
 * The pool filters on tags, so a waiting ticket that carries nothing looks the same as one nobody has
 * picked up: the tag is how a reader — and the next claim — sees that the silence has a reason.
 */
export const AGENT_ASK_TAG = 'ask';

/**
 * The tag a ticket carries while its session waits for a prompt (`@@D-1138`).
 *
 * A question that cannot be delivered — no conversation, so nobody to ask — is written into the
 * session's own transcript instead, and the session ends there: the next prompt is both the answer
 * and the continuation. A different word says which of the two waits a reader is looking at.
 */
export const AGENT_PROMPT_TAG = 'prompt';

/** The two marks a wait leaves on its ticket, whichever of them the suspension chose. */
export const AGENT_WAIT_TAGS = [AGENT_ASK_TAG, AGENT_PROMPT_TAG];

/**
 * The states a session has while a run owns it.
 *
 * A row in one of these is work in flight, and one that has not moved for `busyTtlMs` is work whose
 * process is gone: the heartbeat touches the row while the run lives, so a stale active row is a
 * crash, not a slow step.
 */
export const AGENT_ACTIVE_STATUSES = ['claimed', 'running', 'awaiting'] as const;

/** Whether a session's status says a run owns it. */
export const sessionIsActive = (status: unknown): boolean =>
    AGENT_ACTIVE_STATUSES.includes(String(status ?? '') as (typeof AGENT_ACTIVE_STATUSES)[number]);

/**
 * Whether an active session is stale: its process stopped touching it longer than the busy window.
 *
 * The arithmetic is the one the worker's busy check and `sessionSettle` use, kept in one place so the
 * prompt path, the recovery pass and the tick cannot disagree about when a row stopped being live.
 * `lastActivityAt` is the activity clock: any transition that starts work must move it, because a
 * fresh `updatedAt` from an unrelated edit does not make a dead run live and an old
 * `lastActivityAt` on a run that just started made the revive pass start a second run beside it
 * (`@@F-999`).
 */
export const sessionIsStale = (
    session: Record<string, unknown>,
    freshMs: number,
    now: number = Date.now(),
): boolean => {
    if (!sessionIsActive(session.status)) return false;
    const raw = session.lastActivityAt ?? session.updatedAt;
    if (raw === undefined || raw === null) return false;
    const at = new Date(String(raw)).getTime();
    return Number.isFinite(at) && now - at >= freshMs;
};

/** The mark a failed run leaves on the ticket it hands to review (`@@D-1144`). */
export const AGENT_ERROR_TAG = 'error';

/** The mark a lease expiry leaves on the ticket it hands to review. */
export const AGENT_EXPIRED_TAG = 'expired';

/**
 * The prefix of the tag that says which worker may take a ticket (`@@D-1236`).
 *
 * The ticket realm leases a row and clears the `queued` mark, but the host a plan belongs to is the
 * plan tooling's own word, so it is repeated here rather than imported: a realm does not depend on
 * another package's CLI. A ticket with no tag under this prefix is unassigned and may be taken by
 * any idle worker; one that carries a `plan-host:` tag is offered only to the worker it names.
 */
export const PLAN_HOST_TAG_PREFIX = 'plan-host:';

/**
 * What a claim asks the pool for: the deployment's own filters, with the worker's host eligibility.
 *
 * A worker's identity is the engine account it runs, and the account alias is also the value the
 * plan tooling writes as `plan-host:` when a plan is published or claimed (`@@D-1236`). A ticket is
 * eligible when it carries no `plan-host:` tag at all, or carries this worker's own host tag; any
 * `ticket.tagName` the deployment names is still required as a pool tag.
 */
export const ticketFilterOf = (
    ticket: IAgentDispatchSettings['ticket'],
    workerId: string,
): {
    ticketTypeId?: string;
    tagNames: string[];
    hostTag: string;
    hostTagPrefix: string;
    assigneeKey?: string;
} => ({
    ticketTypeId: ticket?.ticketTypeId,
    tagNames: ticket?.tagName ? [ticket.tagName] : [],
    hostTag: `${PLAN_HOST_TAG_PREFIX}${workerId}`,
    hostTagPrefix: PLAN_HOST_TAG_PREFIX,
    assigneeKey: ticket?.assigneeKey,
});
