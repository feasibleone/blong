/**
 * agent.ts — the contract between an engine adapter and the `agent` realm.
 *
 * A session names its mode, because the engines do not agree about who owns the loop (`@@D-708`): a
 * `step` engine answers one model turn and returns the tool calls it wants run, while a `native`
 * engine runs the whole loop itself and reports what it did. Both are described here once, so an
 * engine implementation in `blong-gogo` never has to import the realm and the realm never imports a
 * vendor SDK.
 *
 * The transcript is engine-neutral on purpose: it is what the realm checkpoints, and replaying it is
 * what lets a session resume on a different host or a different engine (`@@D-709`).
 */

/** Who owns the tool loop: the realm (`step`) or the engine (`native`). */
export type AgentEngineMode = 'step' | 'native';

/** The engine implementations one process can carry. `sim` replays a script and needs no network. */
export type AgentEngineKind = 'vercel' | 'mastra' | 'deepseek' | 'sim' | 'copilot';

/**
 * One engine account, as the configuration carries it.
 *
 * The alias is the key of the map, so the same model configured twice under two names is two
 * accounts rather than one field. `kind` picks the implementation and `mode` says who drives the
 * loop; an account that names neither mode takes the implementation's own default (`@@D-708`).
 */
export interface IAgentEngineAccount {
    kind: AgentEngineKind;
    modelName?: string;
    apiKey?: string;
    /**
     * Where the key is kept in a deployment: the name of the environment variable carrying it, which
     * a container fills from a Secret (`@@T-578`). Read only when `apiKey` is absent, so a checkout
     * that names the key in its rc file keeps working without one.
     */
    apiKeyEnv?: string;
    /** The API base this account calls — a vendor, or a simulator's address. */
    baseUrl?: string;
    /**
     * The wire format this account speaks: `kind` says who drives the loop, this says what the model
     * answers in (`@@D-723`).
     *
     * `openai` is the OpenAI chat-completions shape, and it is what most services publish as their
     * compatible endpoint — OpenAI itself, Azure, Ollama, vLLM, LM Studio, OpenRouter, Groq, Together,
     * Mistral, DeepSeek, xAI, Gemini's compatibility base, and Anthropic's. `anthropic` and `gateway`
     * are the native ones, and each needs the provider package installed beside `ai`; an account that
     * names one without it fails alone, exactly as an engine kind does (`@@D-700`).
     *
     * Unset is inferred: `anthropic` for a base URL or model name that says so, otherwise `openai`.
     */
    provider?: AgentEngineProvider;
    /** Extra request headers — Azure's `api-key` and `api-version` arrive this way. */
    headers?: Record<string, string>;
    /** The OpenAI organisation and project an account bills to. */
    organization?: string;
    project?: string;
    maxOutputTokens?: number;
    temperature?: number;
    /**
     * The GitHub login this account acts as, when it acts as somebody.
     *
     * A claim names the account, and the ticket's assignee is a login — on the portal's own column
     * and, through the mirror, on the issue. The two are one person, so the login belongs beside the
     * key that pays for the work (`@@D-1113`).
     */
    githubLogin?: string;
    /**
     * The hours this account's provider charges more, which the worker will not start work in.
     *
     * Empty means any hour is fine, which is what every account but a priced one wants: DeepSeek
     * halves its rate outside `01:00–04:00` and `06:00–10:00` UTC on weekdays, and a deployment
     * names that calendar here rather than in the realm (`@@D-1110`).
     */
    peakHours?: IAgentPeakHours;
    /**
     * How hard the model thinks, where the provider has a notion of it.
     *
     * Reaches the AI SDK as its own `reasoning` setting, which translates per provider: OpenAI-style
     * effort, Anthropic's thinking budget. `none` and `provider-default` are the two values every
     * provider understands.
     */
    reasoningEffort?: string;
    /**
     * Anything else the call takes, merged last: `topP`, `seed`, `stopSequences`, `frequencyPenalty`,
     * `providerOptions` (the per-provider bag), and the rest of the AI SDK's call settings.
     *
     * Last, so an account that names `parameters.reasoning` keeps it over `reasoningEffort` — the
     * escape hatch wins over the shortcut.
     */
    parameters?: Record<string, unknown>;
    mode?: AgentEngineMode;
    /** The directory DeepSeek Harness keeps its own session store in (`@@D-711`). */
    dshHome?: string;
    /** The `dsh` executable this account spawns, when it is not the one on the path. */
    dshBin?: string;
    /**
     * The Copilot runtime this account attaches to, as `host:port` — no scheme, because the wire is
     * plain JSON-RPC over TCP and not HTTP (`@@D-971`). A `copilot` account's only endpoint; the
     * connection is made when a session runs, so a process that opens none never connects.
     */
    runtimeUrl?: string;
    /**
     * Where the runtime's connection token is kept: the name of the environment variable carrying it,
     * which a container fills from a Secret (`@@T-578`). A non-loopback runtime refuses to start
     * without one, and a client that sends the wrong one cannot connect.
     */
    runtimeTokenEnv?: string;
    /** The token itself, for a checkout; a deployment supplies it through `runtimeTokenEnv`. */
    runtimeToken?: string;
    /**
     * The directory on the runtime host that holds the ticket workspaces (`@@D-978`). A copilot
     * session's workspace is `<workspaceRoot>/<ticketId>` there, created before the session, and it is
     * not the realm's `workspace.root`: the two hosts are not one filesystem.
     */
    workspaceRoot?: string;
    /** How long one native run waits for the engine to go idle, in milliseconds. */
    timeoutMs?: number;
    /** The directory a native engine works in, when the caller does not derive one from `workspaceRoot`. */
    workingDirectory?: string;
    /**
     * The command that serves the run's channel on that host (`@@D-1160`).
     *
     * Defaults to `blong-dev mcp channel`, because the host is a machine this process only reaches
     * over TCP and the CLI is what the run's own tools are. A deployment whose runtime does not carry
     * the CLI on its `PATH` — an nvm node is only on a login shell's `PATH`, for instance — names the
     * command here, e.g. `bash -lc 'exec blong-dev mcp channel'`.
     */
    contextServer?: {command: string; args?: string[]};
    /** The dialogue a `sim` account replays, one entry per turn. */
    script?: IAgentScriptEntry[];
}

/** The wire formats a model account may speak (`@@D-723`). */
export type AgentEngineProvider = 'openai' | 'anthropic' | 'gateway';

/**
 * When an account's provider charges more.
 *
 * `windows` are half-open hours of the day in `timezone` (UTC when absent); `days` narrows them to
 * weekday names (`Mon`…`Sun`), all seven when absent. A worker inside one of these windows starts no
 * work — it tags the ticket and waits for a window to close (`@@D-1110`).
 */
export interface IAgentPeakHours {
    windows: Array<{from: string; to: string; days?: string[]}>;
    days?: string[];
    timezone?: string;
}

/** One line of a scripted dialogue. */
export type IAgentScriptEntry =
    | {text: string; finishReason?: string}
    | {toolCall: {toolName: string; args?: unknown; toolCallId?: string}; text?: string}
    /**
     * A question nobody answered: a native run reports it as `suspended` (`@@D-976`), which is how the
     * realm's suspension is exercised without a runtime. `question` is what the resume states back.
     */
    | {suspend: {promptId?: string; question?: string}}
    /**
     * A turn that fails instead of answering.
     *
     * A runtime the realm stops hearing from rejects, and the realm has to write that end down
     * rather than leave a `running` row behind (`@@D-1133`). A scripted account had no way to say
     * so, which is why the path went unproven until a deployment hit it.
     */
    | {error: string}
    /**
     * A line the native run reports as an engine event (`@@D-1548`), for a test to prove an event
     * kind the realm records reaches its own trace and feed.
     */
    | {event: {kind: string; payload?: unknown}};

/** A tool the model is allowed to call, in the neutral (TypeBox-derived) schema. */
export interface IAgentToolDefinition {
    toolName: string;
    toolDescription: string;
    parameters: unknown;
}

/** A tool call the model asked for, which the realm is expected to run. */
export interface IAgentToolCall {
    toolName: string;
    toolCallId?: string;
    args?: unknown;
}

/**
 * One turn of the conversation.
 *
 * `tool` carries the result of a call the realm ran, so a replay is self-describing: an engine can
 * rebuild its own view of the conversation from the transcript alone, which is what makes the
 * transcript the checkpoint rather than a debug artefact (`@@D-709`).
 */
export type IAgentMessage =
    | {role: 'system'; text: string}
    | {role: 'user'; text: string}
    | {role: 'assistant'; text?: string; toolCalls?: IAgentToolCall[]}
    | {role: 'tool'; toolName: string; toolCallId?: string; result: unknown};

/** What a `step` engine is asked for: one turn, with the tools it may name. */
export interface IAgentStepRequest {
    /** The account alias, not the kind: one process may hold two accounts of one kind. */
    account: string;
    /**
     * The session the turn belongs to, so a scripted kind keeps one dialogue per session rather than
     * one per account: two sessions of the same account run at once and each starts at its own top.
     */
    sessionKey?: string;
    instructions: string;
    history: IAgentMessage[];
    tools: IAgentToolDefinition[];
    /**
     * The two settings a kind that owns its loop needs when it is asked for one turn: whether the
     * deployment lets the session run commands, and where a tool call goes (`@@D-974`, `@@D-975`).
     */
    allowShell?: boolean;
    toolDispatch?: IAgentToolDispatch;
    /**
     * The engine's own session to continue, when the caller kept one.
     *
     * A harness that owns its loop keeps a transcript under this key, and a step asked of it is one
     * turn of that transcript. It is not `sessionKey`: that names the realm's dialogue, and a
     * scripted kind keys its script by it — handing a realm session id to a harness asks it to
     * resume a session it never created.
     */
    resumeKey?: string;
    /**
     * The chat channel the turn answers in, for a kind that owns its loop.
     *
     * A harness runs its own tools, so the channel reaches them the way a native run's do — the
     * values exported into the session and a context server in the workspace (`@@D-1160`). Without
     * it a step-mode plan channel started a *second* Slack channel, because `plan init` could not
     * see the one it was answering in.
     */
    channel?: IAgentChannelContext;
    /** Where what the turn reports goes, when the realm wants to watch it (`@@D-994`). */
    eventDispatch?: IAgentEventDispatch;
    /** Where the engine's own session id goes as soon as the session exists. */
    sessionKeyDispatch?: IAgentSessionKeyDispatch;
}

/** What a `step` engine answers: what it said, and the calls it wants run. Nothing is executed. */
export interface IAgentStepResult {
    text?: string;
    toolCalls: IAgentToolCall[];
    finishReason?: string;
    /**
     * The engine session this turn ran in, so the caller can continue it.
     *
     * A harness that owns its loop answers one turn of a transcript it keeps, and the key it names is
     * the only way to come back to that transcript. Absent from a kind that keeps nothing.
     */
    sessionKey?: string;
}

/** What a `native` engine is asked for: a prompt and the tools it may use on its own. */
export interface IAgentSessionRequest {
    account: string;
    prompt: string;
    tools: IAgentToolDefinition[];
    /** The engine's own session, when the caller is resuming rather than starting (`@@D-711`). */
    sessionKey?: string;
    /** The directory the engine works in — the ticket's workspace. */
    workspacePath?: string;
    /** The standing instruction block, carried as the engine's system message (`@@D-976`). */
    instructions?: string;
    /**
     * The chat channel the run answers in (`@@D-1159`).
     *
     * A native engine publishes it where its own tools read it (`@@D-1160`); a step engine exports it
     * to every command. Absent for a ticket session, which answers nowhere.
     */
    channel?: IAgentChannelContext;
    /** Whether the deployment lets this session run commands; a native engine applies its own tools. */
    allowShell?: boolean;
    /** How the engine's own tool call reaches the realm's tool boundary (`@@D-975`). */
    toolDispatch?: IAgentToolDispatch;
    /** Where what the run reports goes, when the realm wants to watch it (`@@D-994`). */
    eventDispatch?: IAgentEventDispatch;
    /**
     * Where the engine's own session id goes as soon as the session exists.
     *
     * A runtime session is created or resumed before the first model turn, and the realm otherwise
     * learns its id only when the turn returns. A process killed mid-turn then loses the id while the
     * runtime still holds the transcript, leaving recovery nothing to resume; handing the id over
     * here keeps the two in step from the moment the session exists.
     */
    sessionKeyDispatch?: IAgentSessionKeyDispatch;
    /**
     * The method that answers whether this session may use its tools (`@@D-1138`).
     *
     * A runtime's hooks are the moment a session first touches the workspace, which is the last moment
     * a decision can stop it: the instructions, the skills and the ticket are already in the
     * conversation by then, and a read is enough to pick up a file another hand changed. The engine
     * asks this once, before the first tool call, and the realm behind it either allows the session or
     * parks it — the answer the realm could not give by looking, because the directory belongs to the
     * runtime host.
     */
    gate?: {
        method: string;
        params?: Record<string, unknown>;
        meta?: Record<string, unknown>;
    };
    /**
     * The directories whose hook files this session may run (`@@D-1138`).
     *
     * A hook runs as a command where the workspace is, which is the only place a survey of it can
     * happen at all. Naming the directories rather than enabling repository discovery is what keeps
     * the files out of a person's own Copilot session: `.github/hooks` is loaded for anyone working
     * in this repository, while a directory handed over here is loaded only by a session that asks
     * for it. A relative path resolves against the workspace the session is opened in.
     */
    hookDirectories?: string[];
}

/**
 * What an engine reports while it works — one vocabulary for every kind (`@@D-994`).
 *
 * A kind maps its own SDK's events into these, and nothing downstream has to know which kind ran:
 * `reasoning` is a delta of the model's thinking, `message` a delta of what it says, `tool` a call
 * starting, `tool-result` what came back, `status` a change of state, and `note` a step the realm or
 * the engine took that has no other shape.
 *
 * `prompt` is the person's own turn. It is not the engine's to report — the realm writes it — but it
 * belongs to the same feed, because a transcript that shows only what the engine answered cannot say
 * what a follow-up was answering (`@@D-1054`).
 */
export type AgentTelemetryKind =
    | 'status'
    | 'reasoning'
    | 'message'
    | 'prompt'
    | 'tool'
    | 'tool-result'
    | 'note';

/** One thing an engine did, as a feed carries it. */
export interface IAgentTelemetryEvent {
    /** The session it belongs to — the partition key, so one session's events stay in order. */
    sessionId: string;
    /**
     * Its place among the events of one batch.
     *
     * Batches are ordered by where the broker put them (the offset), so this only says how the
     * events inside one message are read; a counter per batch is enough and survives a process
     * restart that a session-wide number would not.
     */
    seq: number;
    kind: AgentTelemetryKind;
    payload?: unknown;
    /** When the engine reported it, as epoch milliseconds. */
    at: number;
}

/**
 * Where a run's events go (`@@D-994`).
 *
 * A function cannot cross a port — and this one crosses one, because the engine adapter may live in
 * another process — so the realm names a method and the identifiers the call needs instead.
 */
export interface IAgentEventDispatch {
    /** The method a batch is dispatched to — `agent.telemetry.insert`. */
    method: string;
    sessionId: string;
    /** The call's metadata, forwarded so a batch is recorded under the same trace. */
    meta?: Record<string, unknown>;
}

/** What one dispatch carries: the events of one session, in the order the engine reported them. */
export interface IAgentEventBatch {
    sessionId: string;
    events: IAgentTelemetryEvent[];
}

/**
 * Where an engine hands over the id of its own session the moment that session exists.
 *
 * Structural for the same reason as the other dispatch descriptors: this crosses a port, so a
 * function cannot travel and the realm names a method and identifiers instead.
 */
export interface IAgentSessionKeyDispatch {
    /** The method the id is written through — `agent.session.key`. */
    method: string;
    /** The realm session the id belongs to. */
    sessionId: string;
    /** The call's metadata, forwarded so the write is recorded under the same trace. */
    meta?: Record<string, unknown>;
}

/** How a kind reports: called as it works, once per event. */
export type AgentTelemetryReport = (kind: AgentTelemetryKind, payload?: unknown) => void;

/**
 * Where a native engine's custom tool call goes (`@@D-975`).
 *
 * A function cannot cross a port, so the realm hands the engine a name and the identifiers the call
 * needs instead: the engine dispatches `method` with the tool call and the realm's tool boundary runs
 * it, which is what makes `askHuman` park a native session exactly as it parks a step one.
 */
export interface IAgentToolDispatch {
    /** The method a call is dispatched to — `agentToolRun`. */
    method: string;
    ticketId: string;
    sessionId: string;
    /** The conversation a question is asked in, carried from the claimed ticket. */
    channel?: {platform?: string; account?: string; conversationId?: string};
    /**
     * The call's metadata, forwarded so the dispatch is recorded under the same trace. Kept structural
     * rather than importing `IMeta`, because `types.ts` re-exports this module and the type would close
     * the cycle.
     */
    meta?: Record<string, unknown>;
}

/** What a `native` engine answers, once its loop has gone idle. */
export interface IAgentSessionResult {
    text?: string;
    /** The engine's session id, stored so a later resume can name it (`@@D-711`). */
    sessionKey?: string;
    finishReason?: string;
    /** Lines the engine reported, for the realm's event log. */
    events?: Array<{kind: string; payload?: unknown}>;
    /**
     * Set when the run parked on a question instead of finishing (`@@D-976`).
     *
     * A native engine cannot be handed the result of a call it made in another process, so the realm
     * suspends the session and delivers the answer as the next user turn when it resumes. The question
     * rides along because the resume states it to an engine that has no transcript to replay.
     */
    suspended?: {promptId?: string; question?: string};
    /**
     * Set when a person stopped the run while the engine was working.
     *
     * The turn was interrupted rather than failed: the transcript stays on the engine, so the next
     * prompt continues the same session instead of starting another one.
     */
    stopped?: boolean;
}

/** Which live engine session a steer or a stop addresses. */
export interface IAgentSessionControlRequest {
    /** The account alias whose engine holds the session, not the kind. */
    account: string;
    /** The engine's own session id, when the realm already stored it. */
    engineSessionId?: string;
    /** The realm session, for an engine that registered the live session under it. */
    realmSessionId?: string;
    /** The directory the run works in, when the engine must find a session without an id. */
    workspacePath?: string;
}

/** A prompt delivered to a run that is already working. */
export interface IAgentSessionSteerRequest extends IAgentSessionControlRequest {
    /** What the person said, as the next user message the engine sees. */
    prompt: string;
    /** `immediate` redirects the current turn; `enqueue` waits for the next one. */
    mode?: 'immediate' | 'enqueue';
}

/** Whether a steering prompt reached the live engine session. */
export interface IAgentSessionSteerResult {
    steered: boolean;
    messageId?: string;
    reason?: string;
}

/** Ask the engine to stop a run it is holding. */
export type IAgentSessionStopRequest = IAgentSessionControlRequest;

/** Whether the engine found and aborted the live session. */
export interface IAgentSessionStopResult {
    stopped: boolean;
    reason?: string;
}

/**
 * The chat channel a run answers in, as far as a tool or an engine cares (`@@D-1159`).
 *
 * Structural rather than a chat realm type, because it crosses into a workspace that has no access to
 * the realm: a step engine hands it to a command as `BLONG_CHANNEL_*`, and a native engine hands it
 * to the server that publishes it (`@@D-1160`).
 */
export interface IAgentChannelContext {
    platform?: string;
    account?: string;
    conversationId?: string;
    channelName?: string;
    /** What the channel is bound to — `persona` or `workflow` (`@@D-1159`). */
    bindingKind?: string;
    /** The persona, or the workflow a `workflow` binding names. */
    bindingKey?: string;
    /**
     * The GitHub login the session's engine account acts as (`@@D-1113`).
     *
     * A plan published from a chat session claims its issue under this name; without it the claim
     * fell back to whoever owned the `gh` token, so an issue the deployment meant to be worked as
     * its bot was assigned to a person's own account.
     */
    githubLogin?: string;
    /**
     * The session this command runs for, so what it publishes can be linked back to the transcript.
     *
     * A chat session's row carries the channel rather than a ticket, so the plan it publishes has
     * nowhere to sit until something names the session (`agent.session.link`). The id is the run's,
     * not the channel's, and a command is the only thing that both publishes the plan and knows it.
     */
    sessionId?: string;
    /**
     * The worker this session belongs to — the engine account it runs under (`@@D-1236`).
     *
     * A plan is claimed by a host, and the host that may work it is the worker that will take the
     * ticket: the account alias, not the realm pod, whose name the next rollout changes. A command
     * run for the session reads it as `BLONG_HOST`, so the `plan-host:` tag it writes is the one the
     * worker's own claim filter looks for.
     */
    host?: string;
}
