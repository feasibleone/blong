import type {
    IAgentEngineAccount,
    IAgentSessionRequest,
    IAgentSessionResult,
    IAgentSessionSteerRequest,
    IAgentSessionSteerResult,
    IAgentSessionStopRequest,
    IAgentSessionStopResult,
    IAgentStepRequest,
    IAgentStepResult,
} from '@feasibleone/blong/types';
import {adapter, type Adapter} from '@feasibleone/blong/types';

import type {CopilotDispatch, CopilotSessionFindRequest} from '../../agent/agentCopilot.ts';
import {simReset, simSession, simStep} from '../../agent/agentSim.ts';
import {agentTelemetry} from '../../agent/agentTelemetry.ts';

/**
 * `adapter.engine` — the engine adapter: one turn in, tool calls out, and a native run for the engines
 * that own their loop (`@@D-708`).
 *
 * Four implementations sit behind it, chosen per account alias by `kind`:
 *
 * - `sim` replays a script and needs no network, which is what the realm's tests use;
 * - `vercel` and `mastra` answer one model turn and execute nothing, so the realm keeps the loop;
 * - `deepseek` drives the published harness client, which spawns its own runtime and runs the tools
 *   itself (`@@D-711`).
 *
 * The three vendor modules are imported dynamically inside the call, not at load: a deployment that
 * configures one engine does not carry the other two, and a package that is missing or an alpha
 * fails one account rather than the process (`@@D-700`).
 *
 * The namespace is the instance's, not the realm's, and one process may hold several instances of
 * this adapter under different names (`@@D-712`) — the registry keeps their accounts apart.
 */
export interface IConfig {
    accounts?: Record<string, IAgentEngineAccount>;
}

const accountOf = (self: Adapter<IConfig>, alias: string): IAgentEngineAccount | undefined =>
    (self.config as IConfig | undefined)?.accounts?.[alias];

/**
 * Whether the copilot kind was loaded in this process, which is what can start a runtime client.
 *
 * Set when the kind is loaded, not when an account is configured: a deployment whose copilot
 * accounts were never used has no client to stop and must not load the module to find that out.
 * The load is the line that matters, not a session: `copilotCheck` — the account ping the worker
 * asks before a claim — starts a client too, and the TCP connection that client holds keeps the
 * event loop alive. A run that pinged and never ran a session (`upgrade`, the migrate Job) stopped
 * its adapters and then hung for ever, because the flag was only set when a session was dispatched.
 */
let copilotStarted = false;

/** Whether the copilot kind was loaded, so a test can see the cleanup armed (`stop` reads this). */
export const copilotKindLoaded = (): boolean => copilotStarted;

/** The kind's default mode, when the account does not name one. */
const modeOf = (account: IAgentEngineAccount): 'step' | 'native' =>
    account.mode ?? (account.kind === 'deepseek' || account.kind === 'copilot' ? 'native' : 'step');

const unavailable = (account: IAgentEngineAccount): never => {
    throw new Error(`engine kind ${account.kind} is not available in this process`);
};

/**
 * Load a kind's implementation at call time.
 *
 * The specifier is computed so the compiler does not require the module to exist: an engine package
 * that a deployment did not install, or an alpha that changed shape, fails the one account that
 * named it rather than the whole process (`@@D-700`).
 *
 * The implementations live in `src/agent/`, not beside this file, because `adapter/server/` is a
 * folder the loader **scans and imports whole** in every process: a module there is evaluated even
 * when no account names it, which for an engine means loading an SDK nobody asked for. Here the
 * import is the call, so a process with no `deepseek` account never touches the harness client
 * (`@@T-593`: each kind's own header says where it loads from).
 */
const loadKind = async (name: string): Promise<Record<string, unknown>> => {
    // Loading the copilot kind is what can open a runtime connection — a ping as much as a session
    // — so the flag is set here rather than at the one call site that dispatches a session.
    if (name === 'Copilot') copilotStarted = true;
    return (await import(`../../agent/agent${name}.ts`)) as Record<string, unknown>;
};

/**
 * The native request a step asks for: one prompt, and everything the harness needs to answer it.
 *
 * Three things are easy to lose here and each of them was: the dialogue name a harness never
 * created, the engine session it *should* resume, and the dispatch its own tools call back
 * through. A turn asked without the last two is a turn in a cold conversation whose `askHuman`
 * answers "this session has no tool dispatch to reach the realm" — which is exactly what a deployed
 * plan channel reported (`@@D-1195`).
 */
export const nativeStepRequest = (request: IAgentStepRequest): IAgentSessionRequest => {
    const lastUser = [...request.history].reverse().find(message => message.role === 'user') as
        | {text?: string}
        | undefined;
    return {
        account: request.account,
        prompt: lastUser?.text ?? '',
        tools: request.tools,
        instructions: request.instructions,
        allowShell: request.allowShell,
        ...(request.toolDispatch && {toolDispatch: request.toolDispatch}),
        // The harness's transcript, not the realm's dialogue: continued turns are one conversation
        // only if the engine is told which one.
        ...(request.resumeKey && {sessionKey: request.resumeKey}),
        // The channel its own tools read: without it a plan command in a step-mode session sees no
        // channel at all.
        ...(request.channel && {channel: request.channel}),
        // The turn's feed is the session's, so the one dispatch the realm named serves both.
        ...(request.eventDispatch && {eventDispatch: request.eventDispatch}),
        // And the session id the harness creates is reported while the turn is still running.
        ...(request.sessionKeyDispatch && {sessionKeyDispatch: request.sessionKeyDispatch}),
    };
};

/**
 * A native engine asked for one turn: a session whose prompt is that turn.
 *
 * Shared by every kind that owns its loop, so the two of them cannot answer a step request two
 * different ways.
 */
const nativeAsStep = async (
    self: Adapter<IConfig>,
    request: IAgentStepRequest,
    dispatch: CopilotDispatch,
): Promise<IAgentStepResult> => {
    const native = await sessionOf(self, nativeStepRequest(request), dispatch);
    return {
        text: native.text,
        toolCalls: [],
        finishReason: native.finishReason ?? 'native',
        // Handed back so the caller can name the same transcript next time.
        ...(native.sessionKey && {sessionKey: native.sessionKey}),
    };
};

const stepOf = async (
    self: Adapter<IConfig>,
    request: IAgentStepRequest,
    dispatch: CopilotDispatch,
): Promise<IAgentStepResult> => {
    const account = accountOf(self, request.account);
    if (!account) throw new Error(`engine account ${request.account} is not configured`);
    const telemetry = agentTelemetry(dispatch, request.eventDispatch);
    try {
        // The start of the call is the adapter's to report, so a turn is counted the same way
        // whichever kind answered it; how it ended is the kind's, because only it knows.
        telemetry.report('status', {state: 'running', mode: 'step'});
        switch (account.kind) {
            case 'sim':
                return simStep(account.script ?? [], request.account, request);
            case 'vercel': {
                const {vercelStep} = (await loadKind('Vercel').catch(() =>
                    unavailable(account),
                )) as {
                    vercelStep: (
                        a: IAgentEngineAccount,
                        r: IAgentStepRequest,
                        report?: typeof telemetry.report,
                    ) => Promise<IAgentStepResult>;
                };
                return vercelStep(account, request, telemetry.report);
            }
            case 'mastra': {
                const {mastraStep} = (await loadKind('Mastra').catch(() =>
                    unavailable(account),
                )) as {
                    mastraStep: (
                        a: IAgentEngineAccount,
                        r: IAgentStepRequest,
                        report?: typeof telemetry.report,
                    ) => Promise<IAgentStepResult>;
                };
                return mastraStep(account, request, telemetry.report);
            }
            case 'deepseek':
            case 'copilot':
                // The harness owns its loop, so a one-turn request becomes a session with one prompt.
                return nativeAsStep(self, request, dispatch);
            default:
                return unavailable(account);
        }
    } finally {
        // Whatever the turn reported goes out before the call answers, so a batch is never held
        // by a run that has already finished.
        await telemetry.flush();
    }
};

const sessionOf = async (
    self: Adapter<IConfig>,
    request: IAgentSessionRequest,
    dispatch: CopilotDispatch,
): Promise<IAgentSessionResult> => {
    const account = accountOf(self, request.account);
    if (!account) throw new Error(`engine account ${request.account} is not configured`);
    const telemetry = agentTelemetry(dispatch, request.eventDispatch);
    try {
        // A run is a turn too, and its start is reported here for the same reason.
        telemetry.report('status', {state: 'running', mode: 'native'});
        switch (account.kind) {
            case 'sim':
                return simSession(account.script ?? [], request.account, request, telemetry.report);
            case 'deepseek': {
                const {deepseekSession} = (await loadKind('Deepseek').catch(() =>
                    unavailable(account),
                )) as {
                    deepseekSession: (
                        a: IAgentEngineAccount,
                        r: IAgentSessionRequest,
                        report?: typeof telemetry.report,
                    ) => Promise<IAgentSessionResult>;
                };
                return deepseekSession(account, request, telemetry.report);
            }
            case 'copilot': {
                copilotStarted = true;
                const {copilotSession} = (await loadKind('Copilot').catch(() =>
                    unavailable(account),
                )) as {
                    copilotSession: (
                        a: IAgentEngineAccount,
                        r: IAgentSessionRequest,
                        d: CopilotDispatch,
                        deps?: {report?: typeof telemetry.report},
                    ) => Promise<IAgentSessionResult>;
                };
                return copilotSession(account, request, dispatch, {report: telemetry.report});
            }
            case 'vercel':
            case 'mastra':
                // A step engine has no loop of its own: one prompt is one turn.
                return {
                    text: (
                        await stepOf(
                            self,
                            {
                                account: request.account,
                                instructions: '',
                                history: [{role: 'user', text: request.prompt}],
                                tools: request.tools,
                                ...(request.eventDispatch && {
                                    eventDispatch: request.eventDispatch,
                                }),
                            },
                            dispatch,
                        )
                    ).text,
                    finishReason: 'step',
                };
            default:
                return unavailable(account);
        }
    } finally {
        await telemetry.flush();
    }
};

/**
 * What a dispatch answered, once the framework's own envelope is off it.
 *
 * A local request answers with the pair a decoded result is packed into — `[payload, meta]`, the meta
 * carrying `mtid: 'response'` — and a kind that read `result` off the pair found nothing: a question
 * put to a person reached the model as `{ok: true}` while the answer sat in the first element
 * (`@@T-823`). Anything that is not that pair is handed over as it came, because a handler is free to
 * return an array of its own.
 */
export const engineDispatchResult = (answered: unknown): unknown => {
    if (!Array.isArray(answered) || answered.length !== 2) return answered;
    const envelope = answered[1] as {mtid?: unknown} | undefined;
    return envelope !== null && typeof envelope === 'object' && envelope.mtid === 'response'
        ? answered[0]
        : answered;
};

export default adapter<IConfig>(api => {
    /**
     * The realm's tool boundary, reached by name (`@@D-975`).
     *
     * A native engine's custom tool handler runs in this process, so the call is local even when the
     * model runs on another host; the `$meta` method is what names the handler.
     *
     * `remote.dispatch` rather than `api.dispatch`: this module is always *extended* by a realm's
     * own instance, and the context an `extends` chain hands a parent carries `remote`, `registry`,
     * `rpc`, `local`, `schema` and the error registrar — not `dispatch`. The call answered
     * `api.dispatch is not a function` at the moment a feed asked it to publish, which is the first
     * time anything used it (`@@F-832`).
     */
    const dispatch: CopilotDispatch = async (params, meta) =>
        engineDispatchResult(await api.remote.dispatch(params, meta));

    return {
        activation: {
            default: {
                namespace: 'engine',
                imports: [/\.engine$/],
                accounts: {},
            },
        },
        /**
         * Open the adapter's loop before the platform starts serving.
         *
         * A base adapter that never calls `super.connect()` leaves the port's queue without a loop, and the
         * platform's `start` then waits for a promise that never settles — the log still shows
         * `adapter.start` and `adapter.ready`, which is what made this cost an afternoon (`@@F-651`).
         */
        start(this: Adapter<IConfig>) {
            super.connect();
            return super.start();
        },
        /**
         * Stop the runtime clients this process started.
         *
         * A started client holds a TCP connection and the connection holds the event loop, so a run that
         * loaded the copilot kind — a session as much as an account check — does not exit without this:
         * the process finished its work and then hung until it was killed. The client is shared by every
         * session that named its endpoint, which is why the close belongs to the platform rather than to a
         * session's own close (`@@D-971`).
         */
        async stop(this: Adapter<IConfig>) {
            if (copilotStarted) {
                const {copilotStopClients} = (await loadKind('Copilot').catch(() => ({}))) as {
                    copilotStopClients?: () => Promise<void>;
                };
                await copilotStopClients?.();
            }
            return super.stop();
        },
        /** One model turn, executed by the account's kind. The realm's loop calls this (`@@D-708`). */
        async engineStep(this: Adapter<IConfig>, request: IAgentStepRequest) {
            return stepOf(this, request, dispatch);
        },
        /** A native run, for an engine that owns its loop (`@@D-711`). */
        async engineSession(this: Adapter<IConfig>, request: IAgentSessionRequest) {
            return sessionOf(this, request, dispatch);
        },
        /** Release whatever the account is holding: a scripted cursor, or a harness subprocess. */
        async engineClose(
            this: Adapter<IConfig>,
            params: {
                account: string;
                sessionKey?: string;
                workspacePath?: string;
                /** The runtime's own transcript id, which a copilot session is keyed by. */
                engineSessionId?: string;
            },
        ) {
            const account = accountOf(this, params.account);
            if (!account) return {closed: false};
            // A step dialogue starts over with the next run; a native one stops where it parked, because
            // the close that follows a suspension is what the resume continues from (`@@D-976`).
            if (account.kind === 'sim' && modeOf(account) === 'step')
                simReset(params.account, params.sessionKey, params.workspacePath);
            if (account.kind === 'deepseek') {
                const {deepseekClose} = (await loadKind('Deepseek').catch(() =>
                    unavailable(account),
                )) as {deepseekClose: (a: IAgentEngineAccount, w?: string) => void};
                deepseekClose(account, params.workspacePath);
            }
            if (account.kind === 'copilot') {
                const {copilotClose} = (await loadKind('Copilot').catch(() =>
                    unavailable(account),
                )) as {
                    copilotClose: (
                        a: IAgentEngineAccount,
                        w?: string,
                        engineSessionId?: string,
                    ) => void;
                };
                copilotClose(account, params.workspacePath, params.engineSessionId);
            }
            return {closed: true};
        },
        /**
         * Read a native session's event log through its runtime, without running a turn
         * (`@@D-1264`).
         */
        async engineEvents(
            this: Adapter<IConfig>,
            params: {account: string; engineSessionId: string},
        ) {
            const account = accountOf(this, params.account);
            if (!account) throw new Error(`engine account ${params.account} is not configured`);
            if (account.kind !== 'copilot')
                throw new Error(
                    `engine kind ${account.kind} does not expose session events; only native copilot sessions have a JSONL log`,
                );
            const {copilotSessionEvents} = (await loadKind('Copilot').catch(() =>
                unavailable(account),
            )) as {
                copilotSessionEvents: (
                    a: IAgentEngineAccount,
                    engineSessionId: string,
                ) => Promise<unknown[]>;
            };
            return {events: await copilotSessionEvents(account, params.engineSessionId)};
        },
        /**
         * Find the runtime session a crashed realm session was talking to, when its id was lost.
         *
         * Only a copilot runtime keeps sessions that can be enumerated this way; every other kind
         * answers that it scanned nothing.
         */
        async engineSessionFind(
            this: Adapter<IConfig>,
            params: {account: string} & CopilotSessionFindRequest,
        ) {
            const account = accountOf(this, params.account);
            if (!account) throw new Error(`engine account ${params.account} is not configured`);
            if (account.kind !== 'copilot') return {scanned: 0};
            const {copilotSessionFind} = (await loadKind('Copilot').catch(() =>
                unavailable(account),
            )) as {
                copilotSessionFind: (
                    a: IAgentEngineAccount,
                    r: CopilotSessionFindRequest,
                ) => Promise<{engineSessionId?: string; scanned: number}>;
            };
            return copilotSessionFind(account, params);
        },
        /**
         * Deliver a steering prompt to a run that is already working, when the kind supports it.
         *
         * Only a kind that owns its loop and exposes steering can redirect a live turn; the others
         * answer that they cannot, and the realm decides what to do with the prompt.
         */
        async engineSessionSteer(
            this: Adapter<IConfig>,
            params: IAgentSessionSteerRequest,
        ): Promise<IAgentSessionSteerResult> {
            const account = accountOf(this, params.account);
            if (!account) throw new Error(`engine account ${params.account} is not configured`);
            if (account.kind !== 'copilot')
                return {
                    steered: false,
                    reason: `engine kind ${account.kind} cannot steer a running turn`,
                };
            const {copilotSteer} = (await loadKind('Copilot').catch(() =>
                unavailable(account),
            )) as {
                copilotSteer: (
                    a: IAgentEngineAccount,
                    r: IAgentSessionSteerRequest,
                ) => Promise<IAgentSessionSteerResult>;
            };
            return copilotSteer(account, params);
        },
        /** Stop the turn a live native session is processing, when the kind supports it. */
        async engineSessionStop(
            this: Adapter<IConfig>,
            params: IAgentSessionStopRequest,
        ): Promise<IAgentSessionStopResult> {
            const account = accountOf(this, params.account);
            if (!account) throw new Error(`engine account ${params.account} is not configured`);
            if (account.kind !== 'copilot')
                return {
                    stopped: false,
                    reason: `engine kind ${account.kind} cannot stop a running turn`,
                };
            const {copilotStop} = (await loadKind('Copilot').catch(() => unavailable(account))) as {
                copilotStop: (
                    a: IAgentEngineAccount,
                    r: IAgentSessionStopRequest,
                ) => Promise<IAgentSessionStopResult>;
            };
            return copilotStop(account, params);
        },
        /** The configured accounts and their kinds, so a worker can find the runtimes it owns (`@@D-1270`). */
        async engineAccounts(this: Adapter<IConfig>) {
            const accounts = (this.config as IConfig | undefined)?.accounts ?? {};
            return Object.entries(accounts).map(([account, accountConfig]) => ({
                account,
                kind: accountConfig.kind,
                mode: modeOf(accountConfig),
            }));
        },
        /** Whether this process can answer for the account at all, and in which mode. */
        async engineCheck(this: Adapter<IConfig>, params: {account: string}) {
            const account = accountOf(this, params.account);
            if (!account) return {reachable: false, kind: 'none', mode: 'none'};
            if (account.kind === 'vercel' || account.kind === 'mastra')
                await (account.kind === 'vercel' ? loadKind('Vercel') : loadKind('Mastra')).catch(
                    () => unavailable(account),
                );
            if (account.kind === 'deepseek')
                await loadKind('Deepseek').catch(() => unavailable(account));
            if (account.kind === 'copilot') {
                const {copilotCheck} = (await loadKind('Copilot').catch(() =>
                    unavailable(account),
                )) as {
                    copilotCheck: (a: IAgentEngineAccount) => Promise<{
                        reachable: boolean;
                        kind: string;
                        mode: string;
                        tools: string[];
                        workspaceRoot?: string;
                    }>;
                };
                try {
                    return await copilotCheck(account);
                } catch (error) {
                    // A runtime that is down is an account nobody can claim on, not a crash
                    // (`@@D-970`). The reason travels with it: a refused token, a missing token and a
                    // dead host all read as `reachable: false` otherwise, and the first question a
                    // deployment asks is which one it was.
                    return {
                        reachable: false,
                        kind: 'copilot',
                        mode: 'native',
                        tools: [],
                        error: error instanceof Error ? error.message : String(error),
                        ...(account.workspaceRoot && {workspaceRoot: account.workspaceRoot}),
                        ...(account.githubLogin && {githubLogin: account.githubLogin}),
                    };
                }
            }
            return {
                reachable: true,
                kind: account.kind,
                mode: modeOf(account),
                // Where a kind's workspace lives is a property of the account, not of the kind
                // (`@@D-978`): a scripted account names one to exercise the remote path too.
                ...(account.workspaceRoot && {workspaceRoot: account.workspaceRoot}),
                // The person the work is done as, which a claim writes to the ticket
                // (`@@D-1113`).
                ...(account.githubLogin && {githubLogin: account.githubLogin}),
                // The hours this account's provider charges more, which the worker will not start
                // work in (`@@D-1110`).
                ...(account.peakHours && {peakHours: account.peakHours}),
            };
        },
    };
});
