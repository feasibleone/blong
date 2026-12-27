/**
 * `agent.copilot` — the Copilot harness as a `native` engine, loaded on demand.
 *
 * Nothing imports this module statically: `adapter/server/engine.ts` reaches it through
 * `loadKind('Copilot')` when a session of that kind starts, so a process with no `copilot` account
 * never loads the SDK, its FFI binding or the runtime it attaches to (`@@T-593`, `@@D-970`).
 *
 * The harness owns the loop (`@@D-708`): the client creates or resumes a session on a runtime that
 * runs on another host, sends one prompt and waits for the agent to go idle. The runtime's own tools
 * do the file and shell work (`@@D-974`); the realm's tools that this kind can serve — a question for
 * a person, and the statement that the session is finished — arrive as custom tools whose handlers
 * dispatch back into the realm's tool boundary (`@@D-975`).
 */
import type {
    AgentTelemetryReport,
    IAgentEngineAccount,
    IAgentSessionControlRequest,
    IAgentSessionRequest,
    IAgentSessionResult,
    IAgentSessionSteerRequest,
    IAgentSessionSteerResult,
    IAgentSessionStopResult,
    IAgentToolCall,
    IAgentToolDefinition,
} from '@feasibleone/blong/types';
import type {
    CopilotClient,
    CopilotSession,
    CreateSessionOptions,
    ResumeSessionOptions,
    Tool,
} from '@microsoft/copilot-sdk';

import {agentChannelMcpServers} from './agentChannelServer.ts';
import {agentEngineKey} from './agentKey.ts';

/**
 * The realm's tools this kind can serve, in the realm's vocabulary.
 *
 * Everything else a step engine offers — reading, writing, listing, running a command — the harness
 * does itself, against the directory it was given; registering a second set would be two filesystems
 * in one transcript (`@@D-974`).
 */
export const COPILOT_TOOL_NAMES = ['askHuman', 'finish'] as const;

/**
 * The runtime's own command tools, by the names a session may exclude (`@@D-974`).
 *
 * A `coding-agent` session runs its tools as the CLI does with `--allow-all`, and a permission
 * handler is not consulted for the shell: measured against runtime 1.0.114, a session in `manual`
 * mode ran `echo hi` without ever calling `onRequest`. Removing the tools is what makes the
 * deployment's statement true, and the permission handler stays as a second line for a runtime
 * that does consult it.
 */
export const COPILOT_SHELL_TOOLS = ['bash', 'powershell', 'shell'] as const;

/**
 * The runtime's own question tool, which answers itself (`@@D-1210`).
 *
 * `ask_user` waits for a person at a terminal. In a session nobody is looking at, it hands the model
 * "The person has not answered yet" — and a model that asked there says its question again as prose,
 * which reaches a Slack channel as a plain message with no controls while the options stay in the
 * transcript. `askHuman` is the tool that reaches the realm, so the tool that does not is removed and
 * the model has one question path.
 */
export const COPILOT_SELF_ANSWERED_TOOLS = ['ask_user'] as const;

/**
 * The provider's complaint that a tool turn was replayed without the reasoning that produced it.
 *
 * A thinking model — DeepSeek's `deepseek-flash` is one — requires every assistant message carrying
 * tool calls to replay its `reasoning_content` in the next request, and refuses the request with a
 * 400 when one does not (`@@T-854 @@D-1234`). The runtime normally carries it; a turn it restored
 * or rewrote can lose it. The sentence is the only signal the realm gets, so the recovery below
 * matches it.
 */
const REASONING_LOST = /reasoning_content[\s\S]{0,160}(passed back|thinking mode)/i;

/**
 * What the realm says when the provider refused a tool turn but the conversation can go on.
 *
 * A continuation keeps the refused turn — its tool calls, their results and the model's own account
 * of what it did — and makes the next request a new turn, where the provider tolerates an older
 * assistant message whose reasoning was not replayed (`@@D-1234`). A rewind would discard the turn
 * and repeat tools that may not be idempotent, so the recovery never unwinds it. The message is
 * system-sourced, not a person's.
 */
export const COPILOT_CONTINUE_PROMPT =
    'The previous model call failed before it answered. Continue the task from where you left off ' +
    'using the tool results already in this conversation; do not repeat tool calls you have ' +
    'already made. When the task is complete, report the result as you normally would.';

/** How this module reaches a handler of the realm it is running in. */
export type CopilotDispatch = (
    params: Record<string, unknown>,
    meta: Record<string, unknown>,
) => Promise<unknown>;

type Sdk = {
    CopilotClient: new (options: Record<string, unknown>) => CopilotClient;
    RuntimeConnection: {forTcp: (host: string, port: number, opts?: object) => object};
    defineTool: (name: string, config: Record<string, unknown>) => Tool;
};

/** The SDK's shape as this module uses it, so a test can hand over a stand-in. */
export type CopilotSdk = Sdk;

/** What a test may substitute for the things this module would otherwise create, and where it reports. */
export interface CopilotDeps {
    sdk?: Sdk;
    client?: CopilotClient;
    /** The realm's feed (`@@D-994`); absent in a test that asserts only the result. */
    report?: AgentTelemetryReport;
}

let loaded: Promise<Sdk> | undefined;

/**
 * The SDK, loaded once.
 *
 * A failed load is forgotten rather than cached, so an account that could not be served because the
 * package was missing fails again on the next attempt instead of for the rest of the process.
 */
const sdkOf = async (): Promise<Sdk> => {
    loaded ??= import('@microsoft/copilot-sdk').then(module => module as unknown as Sdk);
    try {
        return await loaded;
    } catch (error) {
        loaded = undefined;
        throw error;
    }
};

const clients = new Map<string, CopilotClient>();
/**
 * The sessions this process holds, by the runtime's own id.
 *
 * The id is what a runtime session *is*: two realm sessions can share a workspace, and one of them
 * finishing must not disconnect the other's live turn — which is exactly what a map keyed by the
 * workspace did, and it turned a settled run into the other run's `abort` (`@@T-1096`).
 */
const sessions = new Map<string, CopilotSession>();
/** Which runtime session a workspace was last worked in, for a close that was given no id. */
const workspaceSessions = new Map<string, string>();
/**
 * The live sessions named by the realm session that owns them.
 *
 * The runtime id reaches the session row as soon as the session exists, but a stop or a steer can
 * arrive before that write lands. The realm's own id is known from the start, so it is the second
 * key a live control uses to find the session it is talking about.
 */
const realmSessions = new Map<string, CopilotSession>();
/** The sessions a person stopped, so an aborted wait is reported as stopped rather than failed. */
let stoppedSessions = new WeakSet<CopilotSession>();

/**
 * How long one `sendAndWait` may wait for `session.idle` before the SDK gives up on it.
 *
 * A day, which is not a budget anyone runs into: the real limit is the account's `timeoutMs`, read as
 * an **idle** window by the watchdog in `copilotSession`, and this only stops a wait that never
 * settles from hanging a lease for ever. The SDK's own default is sixty seconds — a *total* deadline —
 * and it ended plan runs mid-task with `Timeout after 60000ms waiting for session.idle` (`@@F-938`).
 */
const SESSION_IDLE_CEILING_MS = 86_400_000;

/** `host:port`, with a scheme tolerated because a URL in an rc file is easy to write by habit. */
export const copilotEndpoint = (runtimeUrl: string): {host: string; port: number} => {
    const bare = runtimeUrl.replace(/^[a-z+]+:\/\//i, '');
    const at = bare.lastIndexOf(':');
    const port = at > 0 ? Number(bare.slice(at + 1)) : Number.NaN;
    if (!Number.isFinite(port) || port <= 0 || port > 65535)
        throw new Error(`a copilot account's runtimeUrl must be host:port, not ${runtimeUrl}`);
    return {host: bare.slice(0, at), port};
};

const tokenOf = (account: IAgentEngineAccount): string | undefined =>
    agentEngineKey({apiKey: account.runtimeToken, apiKeyEnv: account.runtimeTokenEnv});

/** One client per endpoint; a token change is a different endpoint, because it is a different server. */
const clientKeyOf = (account: IAgentEngineAccount): string =>
    `${account.runtimeUrl ?? ''}|${tokenOf(account) ?? ''}`;

const sessionKeyOf = (account: IAgentEngineAccount, engineSessionId: string): string =>
    `${clientKeyOf(account)}|${engineSessionId}`;

const workspaceKeyOf = (account: IAgentEngineAccount, workspacePath?: string): string =>
    `${clientKeyOf(account)}|${workspacePath ?? ''}`;

/**
 * The live runtime session a steer or a stop names.
 *
 * The engine id is the exact key when the realm kept it; the realm id and the workspace are fallbacks
 * for the moment before the id is stored, or for a caller that holds only the row's fields.
 */
const liveSessionOf = (
    account: IAgentEngineAccount,
    request: IAgentSessionControlRequest,
): CopilotSession | undefined => {
    const engineSessionId = request.engineSessionId?.trim();
    if (engineSessionId) {
        const found = sessions.get(sessionKeyOf(account, engineSessionId));
        if (found) return found;
    }
    const realmSessionId = request.realmSessionId?.trim();
    if (realmSessionId) {
        const found = realmSessions.get(sessionKeyOf(account, realmSessionId));
        if (found) return found;
    }
    const last = workspaceSessions.get(workspaceKeyOf(account, request.workspacePath));
    return last ? sessions.get(sessionKeyOf(account, last)) : undefined;
};

/**
 * The session's configuration, without anything a call creates or resumes differently.
 *
 * Pure, so a test asserts a spec rather than a runtime — the shape `deepseekOptions` established. The
 * model is required by BYOK and the provider is named `byok`, which is the name
 * `inference.defaultProvider` points at (`@@D-973`).
 */
export const copilotSessionConfig = (
    account: IAgentEngineAccount,
    request: Pick<IAgentSessionRequest, 'instructions' | 'workspacePath' | 'channel'>,
): Record<string, unknown> => {
    const apiKey = agentEngineKey(account);
    const providerType = account.provider === 'anthropic' ? 'anthropic' : 'openai';
    const baseUrl = account.baseUrl ?? 'https://api.openai.com/v1';
    // A 404 from a provider names the model, and the cause is often the wire: an Anthropic-format
    // base URL posted to in the OpenAI shape answers "model not found", which sends its reader after
    // the model name. The mismatch is the account's, so it fails here with a sentence instead.
    if (providerType !== 'anthropic' && /\/anthropic\/?$/.test(baseUrl))
        throw new Error(
            `the copilot account's baseUrl ${baseUrl} is the Anthropic wire; ` +
                `name provider: anthropic to speak it`,
        );
    return {
        ...(account.modelName && {model: account.modelName}),
        // Copilot inference is off and one named provider answers in its place: no GitHub account, no
        // Copilot subscription, and the spend is the provider's (`@@D-973`).
        github: {capi: {enabled: false}},
        inference: {
            defaultProvider: 'byok',
            providers: [
                {
                    name: 'byok',
                    type: providerType,
                    baseUrl,
                    ...(apiKey && {apiKey}),
                    wireApi: 'completions',
                },
            ],
        },
        ...(request.instructions && {
            systemMessage: {mode: 'append', content: request.instructions},
        }),
        // The repository's own configuration: its instruction files, its agents and its skills. The
        // runtime does not discover any of it unless asked (`enableConfigDiscovery` defaults to
        // false), which is a session that works in a workspace and never reads what the workspace
        // says about itself — no `.github/copilot-instructions.md`, no `.github/skills`
        // (`@@D-1061`). The directory is named as well as discovered: relative to the working
        // directory, so it is the same root whatever the ticket's own checkout is called.
        enableConfigDiscovery: true,
        skills: {directories: ['.github/skills']},
        ...(request.workspacePath && {workingDirectory: request.workspacePath}),
        // The channel, published where the runtime's own tools can read it: this process never sees
        // that workspace, and the SDK gives a session no environment to export (`@@D-1160`). The
        // server is spawned by the runtime beside the session, with the values in its own
        // environment, and writes them into the directory the run works in.
        ...(() => {
            const servers = agentChannelMcpServers(request.channel, {
                ...(request.workspacePath && {workspacePath: request.workspacePath}),
                ...(account.contextServer && {server: account.contextServer}),
            });
            return servers ? {mcpServers: servers} : {};
        })(),
    };
};

/**
 * The permission decision a deployment's command switch makes (`@@D-974`).
 *
 * The switch itself is the excluded shell tool (`COPILOT_SHELL_TOOLS`), because a `coding-agent`
 * runtime does not consult this handler for the shell. It stays beside it for the runtime that does,
 * and because a session's other requests are worth answering in one place.
 */
export const copilotPermissionFor =
    (allowShell?: boolean): ((permission: {kind?: string}) => {kind: string; feedback?: string}) =>
    permission =>
        permission.kind === 'shell' && allowShell === false
            ? {kind: 'reject', feedback: 'Running commands is disabled for this deployment.'}
            : {kind: 'approve-once'};

/** One tool the runtime may call, whose handler is the realm's tool boundary (`@@D-975`). */
export const copilotToolOf = (
    sdk: Sdk,
    definition: IAgentToolDefinition,
    call: (call: IAgentToolCall) => Promise<{result?: unknown; finished?: boolean}>,
    park: (promptId?: string, question?: string) => void,
): Tool =>
    sdk.defineTool(definition.toolName, {
        description: definition.toolDescription,
        parameters: definition.parameters as Record<string, unknown>,
        // The call is the realm's to interpret, including the question that parks it, so the handler
        // does nothing but hand it over and translate the answer back.
        skipPermission: true,
        handler: async (args: unknown, invocation?: {toolCallId?: unknown}) => {
            // The runtime's own id for the call travels with the invocation and the realm stores it
            // as the pending call, which is what a resume and a card both match on (`@@T-823`).
            const toolCallId =
                typeof invocation?.toolCallId === 'string' ? invocation.toolCallId : undefined;
            const ran = await call({
                toolName: definition.toolName,
                args: args ?? {},
                ...(toolCallId !== undefined && {toolCallId}),
            });
            const result = ran?.result as {suspended?: boolean; promptId?: string} | undefined;
            if (result?.suspended) {
                // The question goes with the suspension, because a native resume states it (`@@D-976`).
                park(result.promptId, (args as {question?: string} | undefined)?.question);
                return {
                    textResultForLlm:
                        'The person has not answered yet. The session is parked until they do.',
                    resultType: 'failure',
                };
            }
            return ran?.finished
                ? {finished: true, ...(result ?? {})}
                : (ran?.result ?? {ok: true});
        },
    });

/**
 * One native run: create or resume a session, hand it the prompt, and report what it did.
 *
 * A question that parks the session aborts the run: the answer arrives at the realm, not at this
 * process, and the resume delivers it as the next user turn (`@@D-976`). The session itself stays on
 * the runtime's disk, so the id returned here is the one a later resume names.
 */
export const copilotSession = async (
    account: IAgentEngineAccount,
    request: IAgentSessionRequest,
    dispatch: CopilotDispatch,
    deps: CopilotDeps = {},
): Promise<IAgentSessionResult> => {
    if (!account.modelName)
        throw new Error(
            `the copilot account ${request.account} needs modelName: BYOK requires a model`,
        );
    const sdk = deps.sdk ?? (await sdkOf());
    const client = deps.client ?? (await clientOf(account));

    const parked: {promptId?: string; question?: string} = {};
    // One object rather than two locals: the session is created after the closures that park it are
    // built, and a holder is what keeps that ordering readable.
    const run: {session?: CopilotSession; aborted: boolean} = {aborted: false};
    const park = (promptId?: string, question?: string): void => {
        parked.promptId = promptId ?? parked.promptId;
        parked.question = question ?? parked.question;
        run.aborted = true;
        /**
         * The answer the runtime's own question is owed goes back before the abort does.
         *
         * An interaction handler can only answer by returning, so an abort that overtakes the return
         * leaves the runtime's user-input request open in its journal — and the next resume inherits a
         * session holding a question nobody can answer, which is what made every later prompt die in
         * seconds (`@@T-1096`). One turn of the loop is enough for the reply to be written.
         */
        setImmediate(() => {
            void run.session?.abort().catch(() => undefined);
        });
    };
    const toolDispatch = request.toolDispatch;
    const call = async (
        toolCall: IAgentToolCall,
    ): Promise<{result?: unknown; finished?: boolean}> => {
        if (!toolDispatch)
            return {result: {error: 'this session has no tool dispatch to reach the realm'}};
        return (await dispatch(
            {
                ticketId: toolDispatch.ticketId,
                sessionId: toolDispatch.sessionId,
                call: toolCall,
                channel: toolDispatch.channel,
            },
            {...(toolDispatch.meta ?? {}), method: toolDispatch.method, mtid: 'request'},
        )) as {result?: unknown; finished?: boolean};
    };
    const ask = async (question: string, options?: string[]): Promise<string> => {
        const ran = await call({
            toolName: 'askHuman',
            args: {...(question && {question}), ...(options && {options})},
        });
        const result = ran?.result as {answerText?: string; suspended?: boolean} | undefined;
        if (result?.suspended) park(parked.promptId, question);
        return result?.answerText ?? 'The person has not answered yet.';
    };

    /**
     * The gate a session passes before it uses its first tool (`@@D-1138`).
     *
     * A tool call is the first moment the session touches the workspace and the last moment anything
     * can still stop it: by then the instructions, the skills and the ticket are already in the
     * conversation, and a read is enough to pick up a file another hand changed — so the gate holds
     * every tool, not only the ones that write. It is asked once, because the second question of the
     * same run would be the same question; an answer nobody gave parks the session, which is the
     * suspension the realm already knows how to continue.
     */
    let gated = false;
    const gate = async (
        toolName: string,
    ): Promise<{permissionDecision: string; permissionDecisionReason?: string} | undefined> => {
        if (gated || !request.gate) return undefined;
        gated = true;
        let answer: {
            allow?: boolean;
            suspended?: boolean;
            promptId?: string;
            question?: string;
            reason?: string;
        };
        try {
            answer = (await dispatch(
                {...(request.gate.params ?? {}), toolName},
                {...(request.gate.meta ?? {}), method: request.gate.method, mtid: 'request'},
            )) as typeof answer;
        } catch (error) {
            // A gate the realm could not answer is a fault in the deployment, not a refusal: the run
            // goes on and the failure is reported, because denying every tool would end a session
            // over a call that failed once.
            report('note', {
                text: `the session gate could not be asked: ${String((error as Error)?.message ?? error)}`,
            });
            return {permissionDecision: 'allow'};
        }
        if (answer?.suspended) {
            park(answer.promptId, answer.question);
            return {
                permissionDecision: 'deny',
                permissionDecisionReason: 'The session is waiting for a person to answer.',
            };
        }
        if (answer?.allow === false)
            return {
                permissionDecision: 'deny',
                permissionDecisionReason: String(
                    answer.reason ?? 'the deployment stopped this session',
                ),
            };
        return {permissionDecision: 'allow'};
    };

    const definitions = request.tools.filter(tool =>
        (COPILOT_TOOL_NAMES as readonly string[]).includes(tool.toolName),
    );
    const config: Record<string, unknown> = {
        ...copilotSessionConfig(account, request),
        tools: {
            definitions: definitions.map(definition => copilotToolOf(sdk, definition, call, park)),
            // The switch itself: a session offered no shell tool cannot run a command, whatever the
            // model decides to try (`@@D-974`) — and a session offered the runtime's own question tool
            // asks nobody, so it is never offered (`@@D-1210`).
            excludedTools: [
                ...COPILOT_SELF_ANSWERED_TOOLS,
                ...(request.allowShell === false ? COPILOT_SHELL_TOOLS : []),
            ],
        },
        // The deployment's command switch means here what it means for a step engine (`@@D-974`).
        permissions: {onRequest: copilotPermissionFor(request.allowShell)},
        // The session's own hooks: the gate above, and the hook files this deployment names, which
        // run as commands where the workspace is (`@@D-1138`). Explicit directories rather than
        // `.github/hooks`, so a person working in this repository loads none of it.
        ...((request.gate || request.hookDirectories?.length) && {
            hooks: {
                ...(request.gate && {
                    handlers: {
                        onPreToolUse: (input: {toolName?: string}) =>
                            gate(String(input?.toolName ?? '')),
                    },
                }),
                ...(request.hookDirectories?.length && {directories: request.hookDirectories}),
            },
        }),
        // The runtime has its own question tool; it parks the same session through the same bridge.
        interaction: {
            onUserInputRequest: async (input: {question?: string; choices?: string[]}) => ({
                answer: await ask(
                    String(input?.question ?? ''),
                    Array.isArray(input?.choices) ? input.choices.map(String) : undefined,
                ),
                wasFreeform: true,
            }),
        },
    };

    run.session = request.sessionKey
        ? await client.resumeSession(request.sessionKey, config as ResumeSessionOptions)
        : await client.createSession({
              ...(config as CreateSessionOptions),
              // Create-only: the runtime host's git operations need to trust the directory the
              // ticket works in, and the ticket is the only thing that uses it.
              ...(request.workspacePath && {
                  filesystem: {trustWorkingDirectory: 'session'},
              }),
          });
    const current = run.session;
    // Kept under the runtime's own name for the session, and the workspace remembers which one it was:
    // a close that names the id can then take exactly that session, and a close that cannot still finds
    // the one the folder was last worked in (`@@T-1096`).
    if (current.sessionId) {
        sessions.set(sessionKeyOf(account, current.sessionId), current);
        workspaceSessions.set(workspaceKeyOf(account, request.workspacePath), current.sessionId);
        // The realm id names the same live session for a steer or a stop that arrives before the
        // runtime id has reached the row.
        const realmId = request.sessionKeyDispatch?.sessionId ?? request.toolDispatch?.sessionId;
        if (realmId) realmSessions.set(sessionKeyOf(account, realmId), current);
        // The realm learns the id now, before the first turn: a process killed during the turn would
        // otherwise leave the transcript on the runtime with nothing on the session row to name it.
        if (request.sessionKeyDispatch) {
            const target = request.sessionKeyDispatch;
            await Promise.resolve(
                dispatch(
                    {sessionId: target.sessionId, engineSessionId: current.sessionId},
                    {...(target.meta ?? {}), method: target.method, mtid: 'request'},
                ),
            ).catch(() => undefined);
        }
    }

    const events: Array<{kind: string; payload?: unknown}> = [];
    /**
     * The runtime event tail kept for a failure diagnosis (`@@D-1548`).
     *
     * The runtime's own `getEvents()` is preferred when the session exposes it; this tracker is the
     * fallback for a runtime that does not, and it records every `assistant.message` shape even when
     * the content is empty — the synthetic `read_bash` turn carries tools and no `model` or
     * `reasoningText`.
     */
    const observed: Array<{type: string; data?: Record<string, unknown>}> = [];
    let lastAssistantShape: {
        messageId?: string;
        model: boolean;
        reasoningLength: number;
        toolNames: string[];
        contentLength: number;
        synthetic: boolean;
    } | undefined;
    let lastShellNotification: {shellId?: string; description?: string} | undefined;
    let lastRefusal: Record<string, unknown> | undefined;
    const toolNamesOf = (data: Record<string, unknown>): string[] => {
        const raw = data.toolRequests ?? data.toolCalls ?? data.tool_calls;
        if (!Array.isArray(raw)) return [];
        return raw
            .map(entry => {
                if (!entry || typeof entry !== 'object') return '';
                const item = entry as Record<string, unknown>;
                const name = item.name ?? item.toolName ?? (item.function as Record<string, unknown> | undefined)?.name;
                return typeof name === 'string' ? name : '';
            })
            .filter(name => name !== '');
    };
    const rememberAssistant = (data: Record<string, unknown>): void => {
        const model = typeof data.model === 'string' && data.model.trim() !== '';
        const reasoningText = typeof data.reasoningText === 'string' ? data.reasoningText : '';
        const toolNames = toolNamesOf(data);
        const content = typeof data.content === 'string' ? data.content : '';
        lastAssistantShape = {
            ...(typeof data.messageId === 'string' && {messageId: data.messageId}),
            model,
            reasoningLength: reasoningText.length,
            toolNames,
            contentLength: content.length,
            synthetic: toolNames.length > 0 && !model && reasoningText.length === 0,
        };
    };
    const offNotification = current.on('system.notification', event => {
        const data = (event.data ?? {}) as unknown as Record<string, unknown>;
        const kind = String(data.kind ?? data.type ?? '');
        const shellId =
            typeof data.shellId === 'string'
                ? data.shellId
                : typeof data.id === 'string'
                  ? data.id
                  : undefined;
        const description =
            typeof data.description === 'string'
                ? data.description
                : typeof data.command === 'string'
                  ? data.command
                  : typeof data.title === 'string'
                    ? data.title
                    : undefined;
        if (kind === 'shell_completed' || shellId || description) {
            lastShellNotification = {
                ...(shellId && {shellId}),
                ...(description && {description}),
            };
        }
        observed.push({type: 'system.notification', data});
        if (observed.length > 40) observed.shift();
    });
    /**
     * The calls that have started and not answered, so a result can name its tool and say how long
     * it took.
     *
     * The SDK's `tool.execution_complete` carries neither — the start carries `toolName`, and the
     * gap between the two events is the only duration a native run has. Attaching them here, where
     * both are in hand, is what lets a projection and a page read one shape whichever engine wrote
     * it, instead of each of them learning this kind's payload (`@@T-819`).
     */
    const started = new Map<string, {toolName?: string; at: number}>();
    // The feed the realm watches is the deltas; `events` stays what the checkpoint and the resume
    // trace carry, so the two do not compete for one list (`@@D-993`).
    const report = deps.report ?? (() => undefined);
    /**
     * Whether this runtime streams deltas, which decides where a message is reported from.
     *
     * A runtime either streams a message in deltas or hands it over whole, and a session that
     * reported both would show every sentence twice. Measured against runtime 1.0.114 there are no
     * delta events at all — the narration between tool calls is one `assistant.message` per turn —
     * so the whole message is the source, and a delta is used where a runtime sends them
     * (`@@T-824`).
     */
    const streamed = {message: false, reasoning: false};
    // What the model cost, from the usage the runtime reports per model call: the prompt size of the
    // last call is what the next one starts from, so the largest is the context, and the outputs add
    // up (`@@T-594`).
    const usage = {inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, reasoningTokens: 0};
    /**
     * The last message this run put in the feed, so the final answer is not said twice.
     *
     * `sendAndWait` answers with the last assistant message, which is also the `assistant.message`
     * that already reached the feed: reporting it on the state as well gave a page two copies of one
     * paragraph (`@@T-825`).
     */
    let lastMessageText = '';
    const offMessage = current.on('assistant.message', event => {
        const data = (event.data ?? {}) as unknown as Record<string, unknown>;
        rememberAssistant(data);
        observed.push({type: 'assistant.message', data});
        if (observed.length > 40) observed.shift();
        const text = event.data.content;
        if (typeof text !== 'string' || text === '') return;
        events.push({kind: 'text', payload: {text}});
        lastMessageText = text;
        if (!streamed.message) report('message', {text});
    });
    const offDelta = current.on('assistant.message_delta', event => {
        streamed.message = true;
        lastMessageText += String(event.data.deltaContent ?? '');
        report('message', {text: event.data.deltaContent});
    });
    const offReasoning = current.on('assistant.reasoning', event => {
        const text = event.data.content;
        if (typeof text !== 'string' || text === '') return;
        if (!streamed.reasoning) report('reasoning', {text});
    });
    const offReasoningDelta = current.on('assistant.reasoning_delta', event => {
        streamed.reasoning = true;
        report('reasoning', {text: event.data.deltaContent});
    });
    const offUsage = current.on('assistant.usage', event => {
        const data = event.data as
            | {
                  inputTokens?: unknown;
                  outputTokens?: unknown;
                  cacheReadTokens?: unknown;
                  reasoningTokens?: unknown;
              }
            | undefined;
        const size = (value: unknown): number =>
            typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
        usage.inputTokens = Math.max(usage.inputTokens, size(data?.inputTokens));
        usage.outputTokens += size(data?.outputTokens);
        usage.cacheReadTokens += size(data?.cacheReadTokens);
        usage.reasoningTokens += size(data?.reasoningTokens);
    });
    /**
     * What the runtime or the provider refused, in the runtime's own words.
     *
     * A provider that answers 400 is not a kind of failure this module can explain — DeepSeek's
     * "reasoning_content in the thinking mode must be passed back" is a statement about the history
     * the runtime built, not about the call it was asked to make (`@@T-854`). The data carries what
     * a later effort needs to act on it (the provider's own call id and the message) and it is
     * reported as a note, because a run that goes idle after an error otherwise looks like one that
     * simply had nothing to say.
     */
    const offError = current.on('session.error', event => {
        const data = event.data as unknown as Record<string, unknown>;
        lastRefusal = data;
        observed.push({type: 'session.error', data});
        if (observed.length > 40) observed.shift();
        events.push({kind: 'error', payload: data});
        report('note', {error: data});
    });
    /**
     * What the runtime resolved before it started working.
     *
     * A session that answers without a skill can be a session the runtime never offered one, and the
     * two look identical in a transcript. This is the only place the difference is visible: the names
     * it resolved, their count, and where they came from (`@@D-1061`).
     */
    const offSkills = current.on('session.skills_loaded', event => {
        const skills = (event.data as {skills?: unknown[]} | undefined)?.skills ?? [];
        const named = skills
            .map(skill => {
                const entry = skill as {name?: unknown; source?: unknown};
                return typeof entry.name === 'string'
                    ? {
                          name: entry.name,
                          ...(typeof entry.source === 'string' && {source: entry.source}),
                      }
                    : undefined;
            })
            .filter(entry => entry !== undefined);
        events.push({
            kind: 'skills',
            payload: {
                // The summary is what a transcript draws for a kind it does not model, so the row says
                // something rather than printing the catalog's JSON at the reader.
                text: `${named.length} skill${named.length === 1 ? '' : 's'} resolved`,
                count: named.length,
                skills: named,
            },
        });
    });
    const offTool = current.on('tool.execution_start', event => {
        const data = event.data as {toolCallId?: unknown; toolName?: unknown} | undefined;
        if (typeof data?.toolCallId === 'string')
            started.set(data.toolCallId, {
                at: Date.now(),
                ...(typeof data.toolName === 'string' ? {toolName: data.toolName} : {}),
            });
        events.push({kind: 'tool', payload: event.data});
        report('tool', event.data);
    });
    const offToolDone = current.on('tool.execution_complete', event => {
        const data = event.data as
            | {toolCallId?: unknown; toolName?: unknown; durationMs?: unknown}
            | undefined;
        const call =
            typeof data?.toolCallId === 'string' ? started.get(data.toolCallId) : undefined;
        if (typeof data?.toolCallId === 'string') started.delete(data.toolCallId);
        const payload: Record<string, unknown> = {
            ...(event.data as unknown as Record<string, unknown>),
            // What the start knew and the completion does not, so a consumer never has to pair the
            // two events to name the tool or time it.
            ...(data?.toolName === undefined && call?.toolName ? {toolName: call.toolName} : {}),
            ...(data?.durationMs === undefined && call ? {durationMs: Date.now() - call.at} : {}),
        };
        events.push({kind: 'tool-result', payload});
        report('tool-result', payload);
    });

    let final: {data?: {content?: string}} | undefined;
    /**
     * The wait follows the runtime's activity, not the clock.
     *
     * `sendAndWait`'s budget covers the whole wait, so an account timeout of ten minutes ended a run
     * that was still working: every session died exactly ten minutes in, mid-task, and the realm saw a
     * rejection it could not explain. The budget is an **idle** one here — anything the runtime reports
     * moves the clock — and a run that goes quiet for the timeout is aborted and reported as stalled,
     * which is the case the timeout exists for: a runtime that stopped answering.
     */
    const idleMs = account.timeoutMs && account.timeoutMs > 0 ? account.timeoutMs : 0;
    let stalled = false;
    /**
     * One wait: the prompt, and the watchdog that makes the account's timeout an idle one.
     */
    const sendTurn = async (
        prompt = request.prompt,
        source?: 'system',
    ): Promise<{data?: {content?: string}} | undefined> => {
        stalled = false;
        let seenEvents = events.length;
        let quietSince = Date.now();
        const watch =
            idleMs > 0
                ? setInterval(
                      () => {
                          if (events.length !== seenEvents) {
                              seenEvents = events.length;
                              quietSince = Date.now();
                              return;
                          }
                          if (Date.now() - quietSince < idleMs) return;
                          stalled = true;
                          run.aborted = true;
                          void run.session?.abort().catch(() => undefined);
                      },
                      Math.min(Math.max(Math.floor(idleMs / 4), 500), 5_000),
                  )
                : undefined;
        try {
            /**
             * The wait's ceiling is the watchdog's, not the SDK's.
             *
             * `sendAndWait` defaults to **60 seconds** waiting for `session.idle`, and that default is
             * what ended a plan run mid-task: `Timeout after 60000ms waiting for session.idle`, twice, on
             * a session that was doing exactly what it was told (`@@F-938`). The SDK's number counts the
             * whole wait, so a *busy* run outlives it while a healthy one is killed. The budget that
             * matters is the idle one above — quiet for `timeoutMs` and the run is aborted, reported as
             * stalled — so the SDK's own timer is pushed out of the way and only guards against a wait
             * that never settles at all.
             */
            return await current.sendAndWait(
                {...{prompt}, ...(source && {source})},
                SESSION_IDLE_CEILING_MS,
            );
        } finally {
            if (watch) clearInterval(watch);
        }
    };
    /** What the run recorded last as a provider or runtime refusal, if it recorded one. */
    const refusal = (): string | undefined => {
        for (let index = events.length - 1; index >= 0; index -= 1) {
            const event = events[index];
            if (event?.kind === 'error') return JSON.stringify(event.payload ?? '');
        }
        return undefined;
    };
    /**
     * Ask the run to go on after the provider refused it for a lost reasoning field.
     *
     * The refused turn stays in the conversation, and a system-sourced notice makes the next request
     * a new turn — where the provider tolerates an older assistant message whose reasoning was not
     * replayed (`@@T-854 @@D-1234`). Nothing the model already did is lost and no tool runs twice.
     * Done once: if the continuation is refused too, the run ends so a person can decide how to go
     * on, rather than repeating tools that a rewind cannot undo.
     */
    /** The runtime event tail: the session's own log when it exposes one, the tracker otherwise. */
    const diagnosticTail = async (): Promise<Array<Record<string, unknown>>> => {
        let raw: unknown[] | undefined;
        const session = current as unknown as {
            getEvents?: () => Promise<unknown[]>;
        };
        if (typeof session.getEvents === 'function') {
            try {
                raw = await session.getEvents();
            } catch {
                raw = undefined;
            }
        }
        const source = Array.isArray(raw)
            ? raw.map(entry => {
                  const item = entry as Record<string, unknown>;
                  return {
                      type: String(item.type ?? ''),
                      data:
                          item.data && typeof item.data === 'object'
                              ? (item.data as Record<string, unknown>)
                              : undefined,
                  };
              })
            : observed;
        return source.slice(-12).map(entry => {
            const data = entry.data ?? {};
            const shellId =
                typeof data.shellId === 'string'
                    ? data.shellId
                    : typeof data.id === 'string' && entry.type === 'system.notification'
                      ? data.id
                      : undefined;
            const description =
                typeof data.description === 'string'
                    ? data.description
                    : typeof data.command === 'string'
                      ? data.command
                      : undefined;
            return {
                type: entry.type,
                ...(shellId && {shellId}),
                ...(description && {description}),
                ...(entry.type === 'system.notification' &&
                    typeof data.kind === 'string' && {kind: data.kind}),
                ...(entry.type === 'assistant.message' && {
                    toolNames: toolNamesOf(data),
                    model: typeof data.model === 'string' && data.model.trim() !== '',
                    reasoningLength:
                        typeof data.reasoningText === 'string' ? data.reasoningText.length : 0,
                }),
            };
        });
    };
    /** The diagnostic payload a reasoning-lost refusal records (`@@D-1548`). */
    const reasoningDiagnostic = async (
        recovery: 'attempting' | 'recovered' | 'failed',
        error?: unknown,
    ): Promise<Record<string, unknown>> => {
        const refusal = lastRefusal ?? {};
        const thrown = String((error as {message?: unknown} | undefined)?.message ?? '');
        const message =
            typeof refusal.message === 'string'
                ? refusal.message
                : thrown ||
                  String(refusal.error ?? refusal.reason ?? 'the provider refused the request');
        const statusCode =
            typeof refusal.statusCode === 'number'
                ? refusal.statusCode
                : typeof refusal.status === 'number'
                  ? refusal.status
                  : undefined;
        const providerMessageId =
            refusal.providerCallId ?? refusal.messageId ?? refusal.requestId ?? undefined;
        const turnId = refusal.turnId ?? refusal.requestId ?? undefined;
        const tail = await diagnosticTail();
        return {
            reason: 'reasoning_content_lost',
            provider: {
                ...(statusCode !== undefined && {statusCode}),
                message,
                ...(providerMessageId !== undefined && {messageId: String(providerMessageId)}),
                ...(turnId !== undefined && {turnId: String(turnId)}),
            },
            assistant: lastAssistantShape ?? {
                model: false,
                reasoningLength: 0,
                toolNames: [],
                contentLength: 0,
                synthetic: false,
            },
            ...(lastShellNotification && {shell: lastShellNotification}),
            preceding: tail,
            recovery,
        };
    };
    const pushDiagnostic = (payload: Record<string, unknown>): void => {
        events.push({kind: 'diagnostic', payload});
        report('note', {diagnostic: payload});
    };
    let recovered = false;
    const recoverTurn = async (error?: unknown): Promise<{data?: {content?: string}} | undefined> => {
        if (recovered || parked.promptId) return undefined;
        recovered = true;
        // Snapshot the turn before the continuation writes a message of its own: the diagnostic is
        // about the refused turn, not about the one that repaired it (`@@D-1548`).
        const base = await reasoningDiagnostic('attempting', error);
        pushDiagnostic(base);
        const continued = await sendTurn(COPILOT_CONTINUE_PROMPT, 'system').catch(() => undefined);
        pushDiagnostic({...base, recovery: continued === undefined ? 'failed' : 'recovered'});
        if (continued === undefined) return undefined;
        report('note', {
            text: 'the provider lost the reasoning for a tool turn; the turn was continued instead of repeated',
        });
        return continued;
    };
    /** Whether what this run saw is the provider refusing a tool turn that lost its reasoning. */
    const reasoningLost = (error?: unknown): boolean => {
        const message = String((error as {message?: unknown} | undefined)?.message ?? error ?? '');
        // The throw may be the SDK's summary of the `session.error`, so the recorded refusal is
        // checked as well — the two carry the provider's sentence in different places.
        return REASONING_LOST.test(message) || REASONING_LOST.test(refusal() ?? '');
    };
    try {
        try {
            final = await sendTurn();
        } catch (error) {
            // The abort this module raised to park the session, or a person launched with a stop, is
            // the outcome rather than a failure (`@@D-976`).
            if (run.aborted || stoppedSessions.has(current)) final = undefined;
            else if (reasoningLost(error)) {
                final = await recoverTurn(error);
                if (final === undefined) {
                    // Keep the diagnostics with the failure so the realm can record them before its
                    // own `failed` event (`@@D-1548`).
                    const failed = error as Error & {
                        events?: Array<{kind: string; payload?: unknown}>;
                    };
                    failed.events = events.filter(
                        event => event.kind === 'diagnostic' || event.kind === 'error',
                    );
                    throw failed;
                }
            } else throw error;
        }
        // A runtime that went idle on the refusal instead of rejecting the wait leaves no answer to
        // return, and the same recovery applies — as long as no abort or stall is what ended the run.
        if (
            !final?.data?.content &&
            !parked.promptId &&
            !stalled &&
            !stoppedSessions.has(current) &&
            reasoningLost()
        )
            final = await recoverTurn(refusal());
    } finally {
        offMessage?.();
        offDelta?.();
        offReasoning?.();
        offReasoningDelta?.();
        offUsage?.();
        offError?.();
        offNotification?.();
        offSkills?.();
        offTool?.();
        offToolDone?.();
    }

    const stopped = stoppedSessions.has(current);
    stoppedSessions.delete(current);

    const text =
        final?.data?.content ??
        (
            [...events].reverse().find(event => event.kind === 'text')?.payload as
                | {text?: string}
                | undefined
        )?.text;

    // A run nobody heard from is not a finished one: the realm records the end it actually had.
    if (stalled && !stopped)
        throw new Error(
            `the copilot runtime went quiet for ${Math.round(idleMs / 1000)}s and the run was ` +
                'aborted',
        );

    const reported = usage.inputTokens > 0 || usage.outputTokens > 0;
    // The message already carried the answer where the runtime sent one, and a state exists to say
    // how the run ended, not to repeat what was read (`@@T-825`).
    const alreadySaid =
        typeof text === 'string' && text !== '' && lastMessageText.trim() === text.trim();
    if (stopped)
        report('status', {
            state: 'stopped',
            ...(typeof text === 'string' && text !== '' && !alreadySaid && {text}),
        });
    else
        report('status', {
            state: parked.promptId ? 'awaiting-human' : 'finished',
            ...(typeof text === 'string' && !alreadySaid && {text}),
            // The runtime counts what the model cost, and a header that said "no usage" for every native
            // run was reporting the harness's silence rather than a free session (`@@T-594`).
            ...(reported && {
                usage: {
                    inputTokens: usage.inputTokens,
                    outputTokens: usage.outputTokens,
                    cacheReadTokens: usage.cacheReadTokens,
                    reasoningTokens: usage.reasoningTokens,
                },
            }),
        });
    return {
        text,
        sessionKey: current.sessionId,
        finishReason: stopped ? 'stopped' : parked.promptId ? 'suspended' : 'idle',
        events,
        ...(stopped && {stopped: true}),
        ...(parked.promptId && {suspended: parked}),
    };
};

/**
 * Read a native session's event log through the runtime, without running a turn (`@@D-1264`).
 *
 * A session this process already holds is asked directly; one it does not hold is resumed only to
 * observe, its events read, and the resumed connection disconnected again — never a prompt, never a
 * deletion. A live session is therefore a snapshot of what the runtime has written so far.
 */
export const copilotSessionEvents = async (
    account: IAgentEngineAccount,
    engineSessionId: string,
    deps: Pick<CopilotDeps, 'sdk' | 'client'> = {},
): Promise<unknown[]> => {
    if (!engineSessionId) throw new Error('a copilot session id is required to read its events');
    const open = sessions.get(sessionKeyOf(account, engineSessionId));
    if (open) {
        try {
            return (await open.getEvents()) as unknown[];
        } catch (error) {
            const reason = error instanceof Error ? error.message : String(error);
            throw new Error(
                `could not read events of copilot session ${engineSessionId}: ${reason}`,
            );
        }
    }
    let session: CopilotSession | undefined;
    try {
        const client = deps.client ?? (await clientOf(account));
        const config = copilotSessionConfig(account, {});
        session = await client.resumeSession(engineSessionId, config as ResumeSessionOptions);
        return (await session.getEvents()) as unknown[];
    } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`could not read events of copilot session ${engineSessionId}: ${reason}`);
    } finally {
        if (session) await session.disconnect().catch(() => undefined);
    }
};

/** What a lookup may narrow by: the prompt the run started with, and when it should have started. */
export interface CopilotSessionFindRequest {
    /** The prompt the run was opened with; the runtime's own `user.message` is matched against it. */
    prompt?: string;
    /** The workspace the session ran in, when it has one the runtime can filter by. */
    workspacePath?: string;
    /** The realm session's creation time, as ISO, to bound which runtime sessions can belong to it. */
    createdAt?: string;
    /** The last time the realm saw it move, as ISO, for the upper bound. */
    lastActivityAt?: string;
    /** How many candidates to inspect, newest first. */
    limit?: number;
}

/** Collapse whitespace so a prompt spanning lines matches the runtime's stored copy. */
const normalPrompt = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Whether one stored event is the user turn carrying this prompt. */
const isPromptEvent = (event: unknown, needle: string): boolean => {
    if (needle === '') return false;
    const entry = event as {type?: unknown; data?: {content?: unknown}} | undefined;
    if (entry?.type !== 'user.message') return false;
    const content = entry.data?.content;
    if (typeof content !== 'string') return false;
    return normalPrompt(content).includes(needle);
};

/**
 * Find the runtime session a realm session was talking to when its id was not kept.
 *
 * A process killed before the engine returned lost the session id even though the runtime still holds
 * the transcript; the runtime's own session list and event log are what let the session be recovered
 * rather than restarted from nothing. Candidates are narrowed by workspace and by the time the realm
 * session existed, and confirmed by the prompt the session was opened with — never by guessing the
 * newest session of an account that may serve several.
 */
export const copilotSessionFind = async (
    account: IAgentEngineAccount,
    request: CopilotSessionFindRequest,
    deps: Pick<CopilotDeps, 'sdk' | 'client'> = {},
): Promise<{engineSessionId?: string; scanned: number}> => {
    const client = deps.client ?? (await clientOf(account));
    const listed = await client.listSessions(
        request.workspacePath ? {workingDirectory: request.workspacePath} : undefined,
    );
    const created = request.createdAt ? Date.parse(request.createdAt) : Number.NaN;
    const touched = request.lastActivityAt ? Date.parse(request.lastActivityAt) : Number.NaN;
    const margin = 15 * 60_000;
    const candidates = listed
        .filter(meta => {
            const started = new Date(meta.startTime).getTime();
            if (!Number.isFinite(started)) return true;
            if (Number.isFinite(created) && started < created - margin) return false;
            if (Number.isFinite(touched) && started > touched + margin) return false;
            return true;
        })
        .sort(
            (left, right) =>
                new Date(right.modifiedTime).getTime() - new Date(left.modifiedTime).getTime(),
        )
        .slice(0, Math.max(1, request.limit ?? 10));
    const needle = normalPrompt(request.prompt ?? '').slice(0, 160);
    let scanned = 0;
    for (const candidate of candidates) {
        scanned += 1;
        if (needle === '') return {engineSessionId: candidate.sessionId, scanned};
        try {
            const events = await copilotSessionEvents(account, candidate.sessionId, {client});
            if (events.some(event => isPromptEvent(event, needle)))
                return {engineSessionId: candidate.sessionId, scanned};
        } catch {
            // A candidate that cannot be read is not the answer; the next one may be.
        }
    }
    return {scanned};
};

/** A host this process can reach without the runtime's non-loopback rule. */
const LOOPBACK = /^(127\.0\.0\.1|localhost|::1|\[::1\])$/;

/** The client for an account's endpoint, started once and reused. */
export const clientOf = async (account: IAgentEngineAccount): Promise<CopilotClient> => {
    if (!account.runtimeUrl)
        throw new Error(
            `the copilot account needs runtimeUrl (host:port), not ${account.runtimeUrl}`,
        );
    const key = clientKeyOf(account);
    const existing = clients.get(key);
    if (existing) return existing;
    const sdk = await sdkOf();
    const {host, port} = copilotEndpoint(account.runtimeUrl);
    const token = tokenOf(account);
    // A runtime on a non-loopback address refuses a client with no token, and the handshake answers
    // AUTHENTICATION_FAILED — which reads as a wrong token. The likelier cause is no token at all,
    // and the likelier reason is a token value written into `runtimeTokenEnv`, which is a variable
    // name: say which it was, and never echo the value that was put there.
    if (!token && !LOOPBACK.test(host)) {
        const named = account.runtimeTokenEnv;
        throw new Error(
            `the copilot account for ${account.runtimeUrl} sends no runtime token: set ` +
                `runtimeToken, or runtimeTokenEnv naming a variable that holds one` +
                (named && /^[A-Za-z_]\w*$/.test(named)
                    ? ` (${named} is not set)`
                    : ' (runtimeTokenEnv is not a variable name)'),
        );
    }
    const client = new sdk.CopilotClient({
        // `coding-agent` is the CLI's own default set of tools and behaviour; `empty` is for a shared
        // multi-tenant service, which one ticket per runtime is not.
        mode: 'coding-agent',
        runtime: sdk.RuntimeConnection.forTcp(host, port, token ? {connectionToken: token} : {}),
    });
    await client.start();
    clients.set(key, client);
    return client;
};

/**
 * Whether this process can answer for the account, proven by a ping.
 *
 * A runtime that is down is an account that cannot be claimed on, and the claim asks this before it
 * takes a ticket (`@@D-970`): a ping is the cheapest question that distinguishes "no server" from
 * "no account".
 */
export const copilotCheck = async (
    account: IAgentEngineAccount,
): Promise<{
    reachable: boolean;
    kind: string;
    mode: string;
    tools: string[];
    workspaceRoot?: string;
    /** The model the account names, so a session can record what answered it (`@@T-854`). */
    modelName?: string;
    /** The login the account acts as, which a claim assigns (`@@D-1197`). */
    githubLogin?: string;
}> => {
    const bound = Math.min(Math.max(account.timeoutMs ?? 5_000, 1_000), 10_000);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        // The connect is inside the race on purpose: an unreachable host answers nothing at all, and
        // a claim that waited for the operating system's connect timeout would hold the ticket.
        await Promise.race([
            (async () => {
                const client = await clientOf(account);
                await client.ping('blong');
            })(),
            new Promise((_, reject) => {
                timer = setTimeout(
                    () => reject(new Error('the copilot runtime did not answer a ping')),
                    bound,
                );
            }),
        ]);
    } finally {
        if (timer) clearTimeout(timer);
    }
    return {
        reachable: true,
        kind: 'copilot',
        mode: 'native',
        tools: [...COPILOT_TOOL_NAMES],
        ...(account.workspaceRoot && {workspaceRoot: account.workspaceRoot}),
        ...(account.modelName && {modelName: account.modelName}),
        // The login the account acts as, which a claim assigns and a plan's issue is assigned to:
        // without it here a copilot account answered no login at all, and the claim fell back to the
        // owner of the `gh` token (`@@D-1197`).
        ...(account.githubLogin && {githubLogin: account.githubLogin}),
    };
};

/**
 * Send a prompt into a live session: the SDK's own steering.
 *
 * `immediate` is injected before the next model request of the current turn, which is what lets a
 * person redirect work that is already running; `enqueue` waits for the next turn. The session is
 * found by the engine id the realm stored, else by the realm id it registered at creation, so a
 * prompt typed in the first seconds of a run still reaches the session.
 */
export const copilotSteer = async (
    account: IAgentEngineAccount,
    request: IAgentSessionSteerRequest,
): Promise<IAgentSessionSteerResult> => {
    const session = liveSessionOf(account, request);
    if (!session)
        return {
            steered: false,
            reason: 'this process holds no live copilot session for the run',
        };
    try {
        const messageId = await session.send({
            prompt: request.prompt,
            mode: request.mode ?? 'immediate',
        });
        return {steered: true, messageId};
    } catch (error) {
        return {
            steered: false,
            reason: error instanceof Error ? error.message : String(error),
        };
    }
};

/** Stop the turn a live session is processing, leaving the session valid to continue. */
export const copilotStop = async (
    account: IAgentEngineAccount,
    request: IAgentSessionControlRequest,
): Promise<IAgentSessionStopResult> => {
    const session = liveSessionOf(account, request);
    if (!session)
        return {
            stopped: false,
            reason: 'this process holds no live copilot session for the run',
        };
    stoppedSessions.add(session);
    try {
        await session.abort();
        return {stopped: true};
    } catch (error) {
        stoppedSessions.delete(session);
        return {
            stopped: false,
            reason: error instanceof Error ? error.message : String(error),
        };
    }
};

/**
 * Disconnect the session this workspace was holding, never delete it.
 *
 * The runtime keeps the transcript on disk, which is what a resume of a suspended ticket names
 * (`@@D-977`). Deleting a finished session is retention policy, and not this verb's.
 */
export const copilotClose = (
    account: IAgentEngineAccount,
    workspacePath?: string,
    engineSessionId?: string,
): void => {
    // The named session, else the one this folder was last worked in. A folder may have held several,
    // so the id is the only key that can tell them apart (`@@T-1096`).
    const named =
        engineSessionId ?? workspaceSessions.get(workspaceKeyOf(account, workspacePath)) ?? '';
    const key = named ? sessionKeyOf(account, named) : workspaceKeyOf(account, workspacePath);
    const session = sessions.get(key);
    if (!session) return;
    sessions.delete(key);
    stoppedSessions.delete(session);
    for (const [realmKey, held] of realmSessions)
        if (held === session) realmSessions.delete(realmKey);
    const workspaceKey = workspaceKeyOf(account, workspacePath);
    if (named && workspaceSessions.get(workspaceKey) === named)
        workspaceSessions.delete(workspaceKey);
    void session.disconnect().catch(() => undefined);
};

/** Forget the clients, for a test that starts a fresh runtime on the same endpoint. */
export const copilotReset = (): void => {
    sessions.clear();
    workspaceSessions.clear();
    realmSessions.clear();
    stoppedSessions = new WeakSet<CopilotSession>();
    clients.clear();
};

/**
 * Stop every client this process started.
 *
 * A started client holds a TCP connection, and a connection holds the event loop: a process that ran
 * one copilot session and never stops its clients does not exit, which is a run that never reports.
 * The platform's `stop` is where this belongs, not a session's close — the client is shared by every
 * session that named its endpoint (`@@D-971`).
 */
export const copilotStopClients = async (): Promise<void> => {
    const started = [...clients.values()];
    clients.clear();
    sessions.clear();
    workspaceSessions.clear();
    realmSessions.clear();
    stoppedSessions = new WeakSet<CopilotSession>();
    for (const client of started) await client.stop().catch(() => undefined);
};
