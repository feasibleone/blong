import type {
    IAgentEngineAccount,
    IAgentSessionRequest,
    IAgentToolCall,
} from '@feasibleone/blong/types';
import type {CopilotClient, CopilotSession} from '@microsoft/copilot-sdk';
import {test} from 'tap';

import {
    COPILOT_CONTINUE_PROMPT,
    COPILOT_SELF_ANSWERED_TOOLS,
    COPILOT_SHELL_TOOLS,
    COPILOT_TOOL_NAMES,
    clientOf,
    copilotClose,
    copilotEndpoint,
    copilotPermissionFor,
    copilotReset,
    copilotSession,
    copilotSessionConfig,
    copilotSessionEvents,
    copilotSessionFind,
    copilotSteer,
    copilotStop,
    copilotToolOf,
    type CopilotSdk,
} from './agentCopilot.ts';

/**
 * The Copilot kind without a runtime: the spec it sends, the tools it registers and the policy it
 * applies, asserted against stand-ins for the SDK and the client (`@@D-970` .. `@@D-975`).
 *
 * What a real runtime would prove and this cannot is the wire; what this proves and a runtime would
 * hide is that the provider block carries BYOK rather than a Copilot login, that only the two tools
 * the realm can bridge are registered, and that a parked question comes back as `suspended` instead
 * of a finished run (`@@D-976`).
 */
const account: IAgentEngineAccount = {
    kind: 'copilot',
    runtimeUrl: '10.0.1.10:4321',
    runtimeTokenEnv: 'COPILOT_CONNECTION_TOKEN',
    workspaceRoot: '/srv/blong-agent/workspaces',
    modelName: 'deepseek-flash',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKeyEnv: 'AGENT_ENGINE_API_KEY',
};

const request = (overrides: Partial<IAgentSessionRequest> = {}): IAgentSessionRequest => ({
    account: 'srv1',
    prompt: 'Work the ticket.',
    instructions: 'Keep the change small.',
    workspacePath: '/srv/blong-agent/workspaces/T-1001',
    allowShell: true,
    tools: [
        {
            toolName: 'askHuman',
            toolDescription: 'Ask the person who opened the ticket.',
            parameters: {type: 'object', properties: {question: {type: 'string'}}},
        },
        {
            toolName: 'finish',
            toolDescription: 'Stop and report.',
            parameters: {type: 'object', properties: {summary: {type: 'string'}}},
        },
        {
            toolName: 'writeFile',
            toolDescription: 'Write a file.',
            parameters: {type: 'object', properties: {}},
        },
    ],
    toolDispatch: {method: 'agent.tool.run', ticketId: 'T-1001', sessionId: 's-1'},
    ...overrides,
});

type StubSession = CopilotSession & {
    emitted: (type: string, event: unknown) => void;
    aborted: boolean;
};

const stubSession = (content = 'done', onSend?: () => Promise<void>): StubSession => {
    const handlers: Record<string, Array<(event: unknown) => void>> = {};
    const session = {
        sessionId: 's-1',
        aborted: false,
        on: (type: string, handler: (event: unknown) => void) => {
            (handlers[type] ??= []).push(handler);
            return () => undefined;
        },
        abort: async () => {
            session.aborted = true;
        },
        send: async (options: unknown) => {
            const holder = session as unknown as {sent?: unknown[]};
            holder.sent ??= [];
            holder.sent.push(options);
            return 'message-1';
        },
        disconnect: async () => undefined,
        sendAndWait: async (...args: unknown[]) => {
            (session as unknown as {waits?: unknown[][]}).waits ??= [];
            (session as unknown as {waits: unknown[][]}).waits.push(args);
            await onSend?.();
            return {data: {content}};
        },
        emitted: (type: string, event: unknown) =>
            (handlers[type] ?? []).forEach(handler => handler(event)),
    };
    return session as unknown as StubSession;
};

const stubSdk = (): CopilotSdk =>
    ({
        defineTool: (name: string, config: Record<string, unknown>) => ({name, ...config}),
        RuntimeConnection: {forTcp: () => ({})},
        CopilotClient: class {} as unknown as CopilotSdk['CopilotClient'],
    }) as CopilotSdk;

test('copilot.endpoint reads host:port and refuses anything else', t => {
    t.same(copilotEndpoint('10.0.1.10:4321'), {host: '10.0.1.10', port: 4321}, 'plain host:port');
    t.same(
        copilotEndpoint('http://10.0.1.11:4321'),
        {host: '10.0.1.11', port: 4321},
        'a scheme written out of habit is tolerated',
    );
    t.throws(() => copilotEndpoint('10.0.1.10'), /host:port/, 'a bare host is not an endpoint');
    t.end();
});

test('copilot.config routes inference through BYOK and carries the run', t => {
    const previous = process.env.AGENT_ENGINE_API_KEY;
    process.env.AGENT_ENGINE_API_KEY = 'sk-deepseek';
    try {
        const config = copilotSessionConfig(account, request());
        t.same(config.github, {capi: {enabled: false}}, 'Copilot inference is off');
        t.equal(config.model, 'deepseek-flash', 'the model comes from the account');
        t.same(
            config.inference,
            {
                defaultProvider: 'byok',
                providers: [
                    {
                        name: 'byok',
                        type: 'openai',
                        baseUrl: 'https://api.deepseek.com/v1',
                        apiKey: 'sk-deepseek',
                        wireApi: 'completions',
                    },
                ],
            },
            'DeepSeek is one OpenAI-compatible provider and the key is read from the variable',
        );
        t.same(
            config.systemMessage,
            {mode: 'append', content: 'Keep the change small.'},
            'the ticket instructions are appended to the harness prompt',
        );
        t.equal(
            config.workingDirectory,
            '/srv/blong-agent/workspaces/T-1001',
            'the session works in the ticket directory on the runtime host',
        );
        t.equal(
            config.enableConfigDiscovery,
            true,
            'the workspace instructions, agents and skills are discovered, not assumed',
        );
        t.same(
            config.skills,
            {directories: ['.github/skills']},
            'and its skills directory is named, relative to the directory the session works in',
        );
        t.notOk(
            'reasoningEffort' in (config.inference as Record<string, unknown>),
            'a BYOK model is not asked to reason',
        );
    } finally {
        if (previous === undefined) delete process.env.AGENT_ENGINE_API_KEY;
        else process.env.AGENT_ENGINE_API_KEY = previous;
    }
    t.end();
});

test('copilot.config carries the channel to a server the runtime host starts', t => {
    // The runtime's own shell inherits no `BLONG_CHANNEL_*` from this process, so the channel travels
    // as a server: the runtime spawns the repository's own CLI with the values in its environment and
    // the workspace as its directory, and the socket that CLI binds is what a tool asks (`@@D-1160`).
    const config = copilotSessionConfig(account, {
        ...request(),
        channel: {
            platform: 'slack',
            account: 'blong-bot',
            conversationId: 'C-plan',
            channelName: 'plan-seed-audit',
            bindingKind: 'workflow',
            bindingKey: 'plan',
        },
    });
    const servers = config.mcpServers as Record<string, Record<string, unknown>>;
    const channel = servers?.channel;
    t.ok(channel, 'the session is given one server, named for what it serves');
    t.equal(channel?.['type'], 'stdio', 'it is spoken to over stdio, as an MCP server');
    t.equal(channel?.['command'], 'blong-dev', "and it is the CLI the run's own tools are");
    t.same(channel?.['args'], ['mcp', 'channel'], 'started by the verb that serves the channel');
    t.equal(
        channel?.['workingDirectory'],
        '/srv/blong-agent/workspaces/T-1001',
        'and it starts in the workspace, which is where its socket is bound',
    );
    t.same(
        channel?.['env'],
        {
            BLONG_CHANNEL_PLATFORM: 'slack',
            BLONG_CHANNEL_ACCOUNT: 'blong-bot',
            BLONG_CHANNEL_ID: 'C-plan',
            BLONG_CHANNEL_NAME: 'plan-seed-audit',
            BLONG_CHANNEL_WORKFLOW: 'plan',
            BLONG_CONTEXT_SOCKET: '.blong_channel.sock',
        },
        'with the channel in its environment, under the names a command already reads',
    );
    t.notOk(
        'mcpServers' in copilotSessionConfig(account, request()),
        'a ticket session has no channel and starts no server',
    );
    t.end();
});

test('copilot.config omits what the account did not configure', t => {
    const config = copilotSessionConfig({kind: 'copilot'}, {});
    t.notOk('model' in config, 'no model is invented');
    t.notOk('systemMessage' in config, 'no instruction block is invented');
    t.notOk('workingDirectory' in config, 'and no directory is guessed');
    t.same(
        (config.inference as {providers: Array<{baseUrl: string}>}).providers[0].baseUrl,
        'https://api.openai.com/v1',
        'the provider base falls back to OpenAI',
    );
    t.end();
});

test('copilot.config refuses a base URL whose wire the account did not name', t => {
    t.throws(
        () => copilotSessionConfig({...account, baseUrl: 'https://api.deepseek.com/anthropic'}, {}),
        /Anthropic wire/,
        'the Anthropic path with the default OpenAI shape is a configuration mistake, not a 404',
    );
    const named = copilotSessionConfig(
        {...account, provider: 'anthropic', baseUrl: 'https://api.deepseek.com/anthropic'},
        {},
    );
    t.equal(
        (named.inference as {providers: Array<{type: string}>}).providers[0].type,
        'anthropic',
        'naming the wire is what makes it legal',
    );
    t.end();
});

test('copilot.tools bridge only what the realm can serve', async t => {
    const dispatched: unknown[] = [];
    let parked: string | undefined;
    const sdk = stubSdk();
    const definition = request().tools[0];
    const tool = copilotToolOf(
        sdk,
        definition,
        async call => {
            dispatched.push(call);
            return {result: {answerText: 'the second one'}};
        },
        promptId => {
            parked = promptId;
        },
    ) as unknown as {name: string; handler: (args: unknown) => Promise<unknown>};
    t.equal(tool.name, 'askHuman', 'the tool keeps the realm name');
    const result = await tool.handler({question: 'Which fix?'});
    t.same(
        dispatched,
        [{toolName: 'askHuman', args: {question: 'Which fix?'}}],
        'the call reaches the realm unchanged',
    );
    t.same(result, {answerText: 'the second one'}, 'and the answer is the tool result');
    t.notOk(parked, 'an answered question parks nothing');

    const suspending = copilotToolOf(
        sdk,
        definition,
        async () => ({result: {suspended: true, promptId: 'p-1'}}),
        promptId => {
            parked = promptId;
        },
    ) as unknown as {handler: (args: unknown) => Promise<unknown>};
    const answer = (await suspending.handler({question: 'Which fix?'})) as {
        resultType?: string;
        textResultForLlm?: string;
    };
    t.equal(parked, 'p-1', 'an unanswered question parks the session with its prompt id');
    t.equal(answer.resultType, 'failure', 'and tells the model the call did not complete');
    t.match(String(answer.textResultForLlm), /parked/, 'in words the harness can read');
    t.end();
});

test('copilot.permissions apply the deployment command switch', t => {
    t.same(
        copilotPermissionFor(false)({kind: 'shell'}),
        {
            kind: 'reject',
            feedback: 'Running commands is disabled for this deployment.',
        },
        'a shell call is refused when the switch is off',
    );
    t.same(
        copilotPermissionFor(false)({kind: 'write'}),
        {kind: 'approve-once'},
        'editing still works',
    );
    t.same(
        copilotPermissionFor(true)({kind: 'shell'}),
        {kind: 'approve-once'},
        'and is approved when on',
    );
    t.same(
        copilotPermissionFor(undefined)({kind: 'shell'}),
        {kind: 'approve-once'},
        'unset means on',
    );
    t.end();
});

test('copilot.session gates the first tool call and carries the hook switches', async t => {
    const calls: Array<{method?: string; toolName?: string}> = [];
    const dispatch = async (params: unknown, meta: {method?: string}) => {
        calls.push({method: meta?.method, toolName: (params as {toolName?: string}).toolName});
        return {allow: true};
    };
    const session = stubSession('done');
    let created: Record<string, unknown> | undefined;
    const client = {
        createSession: async (config: Record<string, unknown>) => {
            created = config;
            return session;
        },
        resumeSession: async () => session,
    } as unknown as CopilotClient;
    const result = await copilotSession(
        account,
        request({
            gate: {method: 'agent.session.gate', params: {sessionId: 's-1'}},
            hookDirectories: ['.github/blong-hooks'],
        }),
        dispatch,
        {sdk: stubSdk(), client},
    );
    t.equal(result.finishReason, 'idle', 'a session that was let through runs');
    const hooks = created?.hooks as {
        handlers?: {onPreToolUse?: (input: {toolName: string}) => Promise<unknown>};
        directories?: string[];
        enableRepositoryHooks?: boolean;
    };
    t.same(
        hooks?.directories,
        ['.github/blong-hooks'],
        'the hook files are named, so no repository discovery has to be switched on',
    );
    t.equal(
        hooks?.enableRepositoryHooks,
        undefined,
        "and `.github/hooks` is not enabled, so nobody else's session loads them",
    );
    const answer = await hooks?.handlers?.onPreToolUse?.({toolName: 'read_file'});
    t.same(
        answer,
        {permissionDecision: 'allow'},
        'the gate is asked before a read, not only before a write',
    );
    // The same run asks once: the second question would be the question it just answered.
    await hooks?.handlers?.onPreToolUse?.({toolName: 'write_file'});
    t.same(
        calls,
        [{method: 'agent.session.gate', toolName: 'read_file'}],
        'and it is asked once for the session',
    );
});

test("copilot.session pushes the SDK's sixty-second idle default out of the way", async t => {
    // The SDK ends a wait after 60s of *total* time, which killed plan runs that were working. The
    // account's timeout is an idle window the adapter enforces itself, so the SDK's timer only guards
    // a wait that never settles (`@@F-938`).
    const session = stubSession();
    const client = {createSession: async () => session} as unknown as CopilotClient;
    // The token the account names is what a client is built from, so the fixture supplies one.
    process.env.COPILOT_CONNECTION_TOKEN = 'test-token';
    try {
        await copilotSession(account, request(), async () => ({result: {}}), {
            sdk: stubSdk(),
            client,
        });
    } finally {
        delete process.env.COPILOT_CONNECTION_TOKEN;
    }
    const args = (session as unknown as {waits?: unknown[][]}).waits?.[0] ?? [];
    const ceiling = Number(args[1]);
    t.ok(ceiling > 60_000, 'the wait is given a ceiling far past the SDK default');
    t.equal(ceiling, 86_400_000, 'a day, which no run reaches');
    t.end();
});

test('copilot.session cuts off a runtime that goes quiet', async t => {
    // The real runtime rejects the wait when it is aborted, which is what ends a silent run.
    let abortWait: ((error: Error) => void) | undefined;
    const silent = stubSession(
        'never answers',
        () =>
            new Promise<void>((_, reject) => {
                abortWait = reject;
            }),
    );
    silent.abort = async () => {
        silent.aborted = true;
        abortWait?.(new Error('aborted'));
    };
    const client = {createSession: async () => silent} as unknown as CopilotClient;

    const failure = await copilotSession(
        {...account, timeoutMs: 300},
        request(),
        async () => ({result: {}}),
        {sdk: stubSdk(), client},
    ).then(
        () => undefined,
        (error: Error) => error,
    );
    t.match(failure?.message, /went quiet/, 'a silent runtime ends the run with a reason');
    t.ok(silent.aborted, 'and the abort is what ended the wait');
});

test('copilot.session lets a runtime that keeps reporting run past the timeout', async t => {
    let ticks = 0;
    const busy = stubSession('still working', async () => {
        for (let tick = 0; tick < 8; tick += 1) {
            await new Promise(resolve => setTimeout(resolve, 60));
            ticks += 1;
            busy.emitted('assistant.message_delta', {data: {delta: '.'}});
        }
    });
    const client = {createSession: async () => busy} as unknown as CopilotClient;

    const result = await copilotSession(
        {...account, timeoutMs: 300},
        request(),
        async () => ({result: {}}),
        {sdk: stubSdk(), client},
    );
    t.equal(ticks, 8, 'a run that keeps reporting continues past the timeout');
    t.equal(result.text, 'still working', 'and its own ending is the one reported');
});

test('copilot.session creates a BYOK session and reports what it said', async t => {
    const session = stubSession('Wrote NOTES.md.');
    let created: Record<string, unknown> | undefined;
    const client = {
        createSession: async (config: Record<string, unknown>) => {
            created = config;
            return session;
        },
        resumeSession: async () => session,
    } as unknown as CopilotClient;
    const result = await copilotSession(account, request(), async () => ({result: {}}), {
        sdk: stubSdk(),
        client,
    });
    t.equal(result.sessionKey, 's-1', 'the runtime session id is what a resume names');
    t.equal(result.text, 'Wrote NOTES.md.', 'the final message is the summary');
    t.equal(result.finishReason, 'idle', 'and the run finished');
    t.notOk(result.suspended, 'nothing parked');
    const definitions = (created?.tools as {definitions: Array<{name: string}>}).definitions;
    t.same(
        definitions.map(definition => definition.name),
        [...COPILOT_TOOL_NAMES],
        'only the two tools the realm can bridge are registered',
    );
    t.same(
        (created?.permissions as {onRequest: (permission: unknown) => unknown}).onRequest({
            kind: 'shell',
        }),
        {kind: 'approve-once'},
        'the command switch is the deployment’s',
    );
    t.equal(
        (created?.filesystem as {trustWorkingDirectory?: string}).trustWorkingDirectory,
        'session',
        'the ticket directory is trusted for this session only',
    );
    t.end();
});

test('copilot.session drops the shell tool when the deployment says so', async t => {
    const created = async (allowShell: boolean): Promise<Record<string, unknown>> => {
        let config: Record<string, unknown> = {};
        const client = {
            createSession: async (options: Record<string, unknown>) => {
                config = options;
                return stubSession();
            },
            resumeSession: async () => stubSession(),
        } as unknown as CopilotClient;
        await copilotSession(account, request({allowShell}), async () => ({result: {}}), {
            sdk: stubSdk(),
            client,
        });
        return config;
    };
    const off = await created(false);
    t.same(
        (off.tools as {excludedTools?: string[]}).excludedTools,
        [...COPILOT_SELF_ANSWERED_TOOLS, ...COPILOT_SHELL_TOOLS],
        'a deployment that forbids commands excludes the runtime shell tools',
    );
    const on = await created(true);
    t.same(
        (on.tools as {excludedTools?: string[]}).excludedTools,
        [...COPILOT_SELF_ANSWERED_TOOLS],
        'and offers the shell when it allows it, while the question tool is never offered',
    );
    t.end();
});

test('copilot.session resumes by session id and delivers a parked question', async t => {
    let definitions: Array<{name: string; handler: (args: unknown) => Promise<unknown>}> = [];
    // The question is asked during the turn, which is what parks the session.
    const session = stubSession('The answer was applied.', async () => {
        const ask = definitions.find(definition => definition.name === 'askHuman');
        await ask?.handler({question: 'Which fix?'});
    });
    let resumed: {id?: string; config?: Record<string, unknown>} = {};
    const client = {
        createSession: async () => session,
        resumeSession: async (id: string, config: Record<string, unknown>) => {
            resumed = {id, config};
            definitions = (config.tools as {definitions: typeof definitions}).definitions;
            return session;
        },
    } as unknown as CopilotClient;
    const result = await copilotSession(
        account,
        request({sessionKey: 's-1'}),
        async () => ({result: {suspended: true, promptId: 'p-7'}}),
        {sdk: stubSdk(), client},
    );
    t.equal(resumed.id, 's-1', 'a resume names the runtime session');
    t.equal(result.suspended?.promptId, 'p-7', 'a parked question is reported as a suspension');
    t.equal(result.finishReason, 'suspended', 'and the run did not finish');
    t.equal(result.sessionKey, 's-1', 'the session id is kept for the next resume');
    t.end();
});

test('copilot.session refuses an account without a model', async t => {
    await t.rejects(
        copilotSession({kind: 'copilot'}, request(), async () => ({result: {}}), {
            sdk: stubSdk(),
            client: {} as CopilotClient,
        }),
        /needs modelName/,
        'BYOK requires a model and the account did not name one',
    );
    t.end();
});

test('copilot.client names a missing runtime token rather than letting the handshake refuse it', async t => {
    copilotReset();
    const remote: IAgentEngineAccount = {kind: 'copilot', runtimeUrl: '10.0.1.10:4321'};
    await t.rejects(
        clientOf(remote),
        /sends no runtime token: set runtimeToken/,
        'an account with no token on a remote endpoint says which field it wanted',
    );
    // The mistake that costs an afternoon: a token value where the field wants the *name* of a
    // variable. The message must name the field without echoing the value.
    const tokenValue = '63ddd756e8ded31e83bd37cda17d1e034e3fec998e006908393454db87fa3162';
    await t.rejects(
        clientOf({...remote, runtimeTokenEnv: tokenValue}),
        /runtimeTokenEnv is not a variable name/,
        'a token written into runtimeTokenEnv is named as the mistake',
    );
    t.end();
});

test('copilot.session reports the narration a runtime sends whole, and what the run cost', async t => {
    // Runtime 1.0.114 emits no delta events: the model's words before a tool call arrive as one
    // `assistant.message` per turn, so a feed that listened only for deltas showed a session that
    // thought nothing between twelve tool calls (`@@T-824`). The runtime also counts every model
    // call, which is the usage a header had no way to learn from a native run (`@@T-594`).
    const reported: Array<{kind: string; payload?: unknown}> = [];
    const session = stubSession('All done.', async () => {
        session.emitted('assistant.message', {data: {content: ''}});
        session.emitted('assistant.message', {data: {content: 'Running echo first.'}});
        session.emitted('assistant.reasoning', {data: {content: 'The user wants a tour.'}});
        session.emitted('tool.execution_start', {data: {toolCallId: 'call-1', toolName: 'bash'}});
        session.emitted('tool.execution_complete', {data: {toolCallId: 'call-1', success: true}});
        session.emitted('assistant.usage', {
            data: {inputTokens: 12_000, outputTokens: 40, cacheReadTokens: 512, reasoningTokens: 9},
        });
        session.emitted('assistant.usage', {data: {inputTokens: 12_561, outputTokens: 60}});
        session.emitted('assistant.message', {data: {content: 'All done.'}});
    });
    const client = {
        createSession: async () => session,
        resumeSession: async () => session,
    } as unknown as CopilotClient;
    await copilotSession(account, request(), async () => ({result: {}}), {
        sdk: stubSdk(),
        client,
        report: (kind, payload) => reported.push({kind, payload}),
    });
    t.same(
        reported.map(entry => entry.kind),
        ['message', 'reasoning', 'tool', 'tool-result', 'message', 'status'],
        'narration and reasoning reach the feed, and an empty message says nothing',
    );
    t.same(
        reported[0].payload,
        {text: 'Running echo first.'},
        'the narration is what stands between two tool calls',
    );
    t.same(reported[1].payload, {text: 'The user wants a tour.'}, 'and so is the thinking');
    const finished = reported[5].payload as {
        state?: string;
        usage?: {inputTokens?: number; outputTokens?: number; cacheReadTokens?: number};
    };
    t.equal(finished.state, 'finished', 'the run still says how it ended');
    t.same(
        finished.usage,
        {
            inputTokens: 12_561,
            outputTokens: 100,
            cacheReadTokens: 512,
            reasoningTokens: 9,
        },
        'the largest prompt is the context and the outputs add up',
    );
});

test('copilot.session says the final answer once, on the message rather than the state', async t => {
    // `sendAndWait` answers with the last assistant message, which is the same text that already went
    // to the feed as a `message`: a state that repeated it gave the page two copies of one paragraph
    // (`@@T-825`).
    const reported: Array<{kind: string; payload?: unknown}> = [];
    const session = stubSession('Tour complete.', async () => {
        session.emitted('assistant.message', {data: {content: 'Running the last step.'}});
        session.emitted('assistant.message', {data: {content: 'Tour complete.'}});
    });
    const client = {
        createSession: async () => session,
        resumeSession: async () => session,
    } as unknown as CopilotClient;
    const result = await copilotSession(account, request(), async () => ({result: {}}), {
        sdk: stubSdk(),
        client,
        report: (kind, payload) => reported.push({kind, payload}),
    });
    t.same(
        reported.map(entry => entry.kind),
        ['message', 'message', 'status'],
        'the narration, the answer, and the state',
    );
    t.same(reported[1].payload, {text: 'Tour complete.'}, 'the answer is the message');
    t.same(reported[2].payload, {state: 'finished'}, 'the state says only how it ended');
    t.equal(result.text, 'Tour complete.', 'and the run still returns the answer to its caller');
});

test('copilot.session keeps the provider refusal the runtime reports', async t => {
    // A provider that refuses the history it was given — DeepSeek's "reasoning_content in the
    // thinking mode must be passed back" is the one that costs a run — says so in a `session.error`,
    // with the provider's own call id. A run that reported nothing for it went idle as if it had
    // simply had nothing to say, and the trace held no reason to act on (`@@T-854`).
    const refusal = {
        errorType: 'query',
        message: 'The reasoning_content in the thinking mode must be passed back to the API.',
        providerCallId: 'req-7f3c',
        statusCode: 400,
    };
    const reported: Array<{kind: string; payload?: unknown}> = [];
    const session = stubSession('', async () => {
        session.emitted('tool.execution_start', {data: {toolCallId: 'call-1', toolName: 'bash'}});
        session.emitted('session.error', {data: refusal});
    });
    const client = {
        createSession: async () => session,
        resumeSession: async () => session,
    } as unknown as CopilotClient;
    const result = await copilotSession(account, request(), async () => ({result: {}}), {
        sdk: stubSdk(),
        client,
        report: (kind, payload) => reported.push({kind, payload}),
    });
    t.same(
        result.events?.find(event => event.kind === 'error')?.payload,
        refusal,
        'the trace carries the runtime’s own words, with the provider call id',
    );
    t.same(
        reported.find(entry => entry.kind === 'note')?.payload,
        {error: refusal},
        'and the feed says it while the run is live',
    );
});

test('copilot.session continues a turn the provider refused for a lost reasoning field', async t => {
    // A thinking model refuses a tool turn whose assistant message does not replay the reasoning
    // that produced it (`@@T-854 @@D-1234`). The refused turn keeps its tools and their results, so
    // the repair is a new system-sourced turn that asks the model to go on — proven against
    // runtime 1.0.124 by injecting the provider's 400 once into the wire.
    const reported: Array<{kind: string; payload?: unknown}> = [];
    let attempts = 0;
    const session = stubSession('Recovered.', async () => {
        attempts += 1;
        session.emitted('tool.execution_start', {
            data: {toolCallId: 'call-1', toolName: 'bash'},
        });
        if (attempts === 1) {
            const refusal = {
                errorType: 'query',
                message:
                    '400 The `reasoning_content` in the thinking mode must be passed back to the API.',
                providerErrorType: 'invalid_request_error',
                statusCode: 400,
            };
            session.emitted('session.error', {data: refusal});
            throw new Error(refusal.message);
        }
        session.emitted('assistant.message', {data: {content: 'Recovered.'}});
    });
    const client = {
        createSession: async () => session,
        resumeSession: async () => session,
    } as unknown as CopilotClient;
    const result = await copilotSession(account, request(), async () => ({result: {}}), {
        sdk: stubSdk(),
        client,
        report: (kind, payload) => reported.push({kind, payload}),
    });
    const waits = (session as unknown as {waits?: unknown[][]}).waits ?? [];
    t.equal(attempts, 2, 'the conversation is asked to go on once');
    t.same(
        waits[1]?.[0],
        {prompt: COPILOT_CONTINUE_PROMPT, source: 'system'},
        'the refused turn is kept and the notice is system-sourced, not a person’s message',
    );
    t.equal(result.text, 'Recovered.', 'and the continuation is the run’s answer');
    t.equal(result.finishReason, 'idle', 'the run finished rather than failing');
    t.ok(
        reported.some(
            entry => entry.kind === 'note' && JSON.stringify(entry.payload).includes('continued'),
        ),
        'the feed says the turn was continued',
    );
    t.end();
});

test('copilot.session records the runtime turn behind a reasoning-lost refusal', async t => {
    // The upgrade session's failure shape (`@@D-1548`): a shell completion notification, a
    // runtime-synthesised assistant message carrying `read_bash` with no model and no reasoning,
    // then the provider's 400. The diagnostic must name the synthetic turn, the shell and the
    // recovery outcome so the next occurrence is evidence rather than a guess.
    const reported: Array<{kind: string; payload?: unknown}> = [];
    let attempts = 0;
    const refusal = {
        errorType: 'query',
        message:
            '400 The `reasoning_content` in the thinking mode must be passed back to the API.',
        providerCallId: 'req-upgrade-1',
        statusCode: 400,
    };
    const session = stubSession('', async () => {
        attempts += 1;
        if (attempts === 1) {
            session.emitted('system.notification', {
                data: {
                    kind: 'shell_completed',
                    shellId: 'shell-upgrade-7',
                    description: 'read_bash completed',
                },
            });
            session.emitted('assistant.message', {
                data: {
                    content: '',
                    messageId: 'msg-synthetic-1',
                    turnId: 'turn-9',
                    toolRequests: [{name: 'read_bash', arguments: {shellId: 'shell-upgrade-7'}}],
                },
            });
            session.emitted('session.error', {data: refusal});
            throw new Error(refusal.message);
        }
        session.emitted('assistant.message', {data: {content: 'Recovered after diagnosis.'}});
    });
    const client = {
        createSession: async () => session,
        resumeSession: async () => session,
    } as unknown as CopilotClient;
    const result = await copilotSession(account, request(), async () => ({result: {}}), {
        sdk: stubSdk(),
        client,
        report: (kind, payload) => reported.push({kind, payload}),
    });
    const diagnostics = (result.events ?? []).filter(event => event.kind === 'diagnostic');
    const recovered = diagnostics.find(
        event =>
            (event.payload as {recovery?: string} | undefined)?.recovery === 'recovered',
    );
    t.ok(recovered, 'a diagnostic event records the recovered outcome');
    const payload = recovered?.payload as {
        reason?: string;
        provider?: {statusCode?: number; message?: string; messageId?: string};
        assistant?: {synthetic?: boolean; model?: boolean; reasoningLength?: number; toolNames?: string[]};
        shell?: {shellId?: string; description?: string};
        preceding?: Array<{type?: string; shellId?: string; description?: string}>;
    };
    t.equal(payload.reason, 'reasoning_content_lost', 'the reason names the failure class');
    t.equal(payload.provider?.statusCode, 400, 'the provider status is recorded');
    t.equal(payload.provider?.messageId, 'req-upgrade-1', 'and the provider call id');
    t.match(String(payload.provider?.message), /reasoning_content/, 'with the provider message');
    t.equal(payload.assistant?.synthetic, true, 'the synthetic assistant message is flagged');
    t.equal(payload.assistant?.model, false, 'with no model recorded');
    t.equal(payload.assistant?.reasoningLength, 0, 'and no reasoning text');
    t.ok(payload.assistant?.toolNames?.includes('read_bash'), 'and its read_bash tool call named');
    t.equal(payload.shell?.shellId, 'shell-upgrade-7', 'the shell notification is carried');
    t.ok(
        (payload.preceding ?? []).some(
            entry => entry.type === 'system.notification' && entry.shellId === 'shell-upgrade-7',
        ),
        'the preceding events include the shell completion',
    );
    const note = reported.find(
        entry =>
            entry.kind === 'note' &&
            JSON.stringify(entry.payload).includes('"recovery":"recovered"'),
    );
    t.ok(note, 'the live feed carries the same diagnostic note');
    t.equal(result.text, 'Recovered after diagnosis.', 'and the continuation is the answer');
    t.end();
});

test('copilot.session ends the run when the continuation is refused too', async t => {
    // A rewind would discard the turn and repeat whatever tools the model already ran, including
    // non-idempotent ones, so a second refusal is the run's outcome: a person continues from there.
    let attempts = 0;
    const session = stubSession('', async () => {
        attempts += 1;
        const refusal = {
            message:
                '400 The `reasoning_content` in the thinking mode must be passed back to the API.',
        };
        session.emitted('session.error', {data: refusal});
        throw new Error(refusal.message);
    });
    const client = {
        createSession: async () => session,
        resumeSession: async () => session,
    } as unknown as CopilotClient;
    let rejected: {events?: Array<{kind: string; payload?: unknown}>} | undefined;
    try {
        await copilotSession(account, request(), async () => ({result: {}}), {
            sdk: stubSdk(),
            client,
        });
    } catch (error) {
        rejected = error as {events?: Array<{kind: string; payload?: unknown}>};
    }
    t.ok(rejected, 'the provider’s refusal is the run’s failure');
    const waits = (session as unknown as {waits?: unknown[][]}).waits ?? [];
    t.equal(attempts, 2, 'the original prompt and one continuation');
    t.equal(waits.length, 2, 'the turn is not repeated a third time');
    t.end();
});

test('copilot.session does not recover a refusal that is not the lost reasoning field', async t => {
    // A continuation costs the turn a message, so only the sentence that names the field earns one.
    let attempts = 0;
    const session = stubSession('', async () => {
        attempts += 1;
        session.emitted('session.error', {data: {message: 'model not found', statusCode: 404}});
        throw new Error('model not found');
    });
    const client = {
        createSession: async () => session,
        resumeSession: async () => session,
    } as unknown as CopilotClient;
    await t.rejects(
        copilotSession(account, request(), async () => ({result: {}}), {
            sdk: stubSdk(),
            client,
        }),
        /model not found/,
        'an unrelated refusal is the run’s failure',
    );
    const waits = (session as unknown as {waits?: unknown[][]}).waits ?? [];
    t.equal(attempts, 1, 'the turn is tried once');
    t.equal(waits.length, 1, 'no continuation is sent');
    t.end();
});

test('copilot.session records the skills the runtime resolved', async t => {
    // A session that answered without a skill is either one the runtime never offered or one it
    // chose not to use, and the transcript alone cannot tell them apart (`@@D-1061`).
    const session = stubSession('done', async () => {
        session.emitted('session.skills_loaded', {
            data: {
                skills: [
                    {name: 'blong-handler', source: 'project', description: 'Handlers.'},
                    {name: 'blong-realm', source: 'project', description: 'Realms.'},
                    {description: 'no name at all'},
                ],
            },
        });
    });
    const client = {
        createSession: async () => session,
        resumeSession: async () => session,
    } as unknown as CopilotClient;
    const result = await copilotSession(account, request(), async () => ({result: {}}), {
        sdk: stubSdk(),
        client,
    });
    t.same(
        result.events?.find(event => event.kind === 'skills')?.payload,
        {
            text: '2 skills resolved',
            count: 2,
            skills: [
                {name: 'blong-handler', source: 'project'},
                {name: 'blong-realm', source: 'project'},
            ],
        },
        'the names and their source are kept, and an entry with no name is not invented',
    );
});

test('copilot.session keeps the text on the state when no message carried it', async t => {
    // A kind that reports no message — the scripted ones — would otherwise lose its answer, so the
    // suppression is a comparison and not a rule that the state never speaks (`@@T-825`).
    const reported: Array<{kind: string; payload?: unknown}> = [];
    const session = stubSession('Scripted answer.');
    const client = {
        createSession: async () => session,
        resumeSession: async () => session,
    } as unknown as CopilotClient;
    await copilotSession(account, request(), async () => ({result: {}}), {
        sdk: stubSdk(),
        client,
        report: (kind, payload) => reported.push({kind, payload}),
    });
    t.same(
        reported[reported.length - 1]?.payload,
        {state: 'finished', text: 'Scripted answer.'},
        'with no message to carry it, the state keeps the answer',
    );
});

test('copilot.session hands a whole message to the page once when the runtime streams deltas', async t => {
    // A runtime that streams deltas also emits the finished message, and reporting both shows every
    // sentence twice — so the delta is the source and the whole message is not (`@@T-824`).
    const reported: Array<{kind: string; payload?: unknown}> = [];
    const session = stubSession('Wrote NOTES.md.', async () => {
        session.emitted('assistant.message_delta', {data: {deltaContent: 'Wrote '}});
        session.emitted('assistant.message', {data: {content: 'Wrote NOTES.md.'}});
        session.emitted('assistant.reasoning_delta', {data: {deltaContent: 'think '}});
        session.emitted('assistant.reasoning', {data: {content: 'think twice'}});
    });
    const client = {
        createSession: async () => session,
        resumeSession: async () => session,
    } as unknown as CopilotClient;
    await copilotSession(account, request(), async () => ({result: {}}), {
        sdk: stubSdk(),
        client,
        report: (kind, payload) => reported.push({kind, payload}),
    });
    t.same(
        reported.map(entry => entry.kind),
        ['message', 'reasoning', 'status'],
        'the deltas once each, then the state',
    );
    t.same(reported[0].payload, {text: 'Wrote '}, 'from the delta, not the whole message');
    t.same(reported[1].payload, {text: 'think '}, 'and the same rule for the thinking');
});

test('copilot.session reports its deltas, tools and state into the feed', async t => {
    const reported: Array<{kind: string; payload?: unknown}> = [];
    const session = stubSession('Wrote NOTES.md.', async () => {
        session.emitted('assistant.reasoning_delta', {data: {deltaContent: 'look first '}});
        session.emitted('assistant.message_delta', {data: {deltaContent: 'Wrote '}});
        session.emitted('assistant.message_delta', {data: {deltaContent: 'NOTES.md.'}});
        session.emitted('assistant.message', {data: {content: 'Wrote NOTES.md.'}});
        session.emitted('tool.execution_start', {data: {toolCallId: 'call-1', toolName: 'bash'}});
        session.emitted('tool.execution_complete', {data: {toolCallId: 'call-1', success: true}});
    });
    const client = {
        createSession: async () => session,
        resumeSession: async () => session,
    } as unknown as CopilotClient;
    const result = await copilotSession(account, request(), async () => ({result: {}}), {
        sdk: stubSdk(),
        client,
        report: (kind, payload) => reported.push({kind, payload}),
    });
    t.same(
        reported.map(entry => entry.kind),
        ['reasoning', 'message', 'message', 'tool', 'tool-result', 'status'],
        'one vocabulary, in the order the run produced it',
    );
    t.same(reported[0].payload, {text: 'look first '}, 'reasoning is the thinking delta');
    t.same(reported[1].payload, {text: 'Wrote '}, 'a message is a text delta, not the whole reply');
    t.same(
        reported[3].payload,
        {toolCallId: 'call-1', toolName: 'bash'},
        'a tool call carries what the harness reported',
    );
    // The completion names neither its tool nor how long it took, and both are what a projection and
    // a header count — so the pair is what supplies them, attached to the event the consumer reads
    // (`@@T-819`).
    const completed = reported[4].payload as {
        toolCallId?: string;
        toolName?: string;
        durationMs?: number;
    };
    t.equal(completed.toolCallId, 'call-1', 'the result answers the call it names');
    t.equal(completed.toolName, 'bash', 'and carries the tool its start named');
    t.same(
        typeof completed.durationMs,
        'number',
        'with the time the pair measured, which neither event reported on its own',
    );
    t.same(
        reported[5].payload,
        {state: 'finished'},
        'and the run ends by saying how it ended, without repeating the answer the deltas built',
    );
    t.same(
        result.events?.map(event => event.kind),
        ['text', 'tool', 'tool-result'],
        'the resume trace keeps the shapes it always had',
    );
});

test('a custom tool hands the realm the call id the runtime gave it', async t => {
    // The realm records the pending call so a resume and a card can match it, and the id lives on the
    // invocation the SDK passes beside the arguments — a bridge that dropped it left the checkpoint's
    // `pendingToolCallId` null (`@@T-823`).
    const seen: IAgentToolCall[] = [];
    const tool = copilotToolOf(
        stubSdk(),
        {toolName: 'askHuman', toolDescription: 'Ask.', parameters: {}},
        async call => {
            seen.push(call);
            return {result: {promptId: 'p-1', answerText: 'yes'}};
        },
        () => undefined,
    ) as unknown as {
        handler: (args: unknown, invocation?: {toolCallId?: string}) => Promise<unknown>;
    };
    const answered = await tool.handler(
        {question: 'Is the tour going well?'},
        {toolCallId: 'call_00_abc'},
    );
    t.equal(seen[0]?.toolCallId, 'call_00_abc', 'the id travels with the call');
    t.equal(seen[0]?.toolName, 'askHuman', 'and so does the tool the runtime named');
    t.same(
        answered,
        {promptId: 'p-1', answerText: 'yes'},
        'and the answer is what the model is handed, not a bare acknowledgement',
    );
});

/** Two sessions of one account in one folder, which is what a step run leaves behind. */
const twoSessions = (): {
    client: CopilotClient;
    closed: string[];
} => {
    const closed: string[] = [];
    const named = (sessionId: string): StubSession => {
        const session = stubSession();
        (session as unknown as {sessionId: string}).sessionId = sessionId;
        (session as unknown as {disconnect: () => Promise<void>}).disconnect = async () => {
            closed.push(sessionId);
        };
        return session;
    };
    const first = named('s-1');
    const second = named('s-2');
    let created = 0;
    const client = {
        createSession: async () => (++created === 1 ? first : second),
        resumeSession: async () => second,
    } as unknown as CopilotClient;
    return {client, closed};
};

test('copilot.close takes the session it names, not the one in the same folder', async t => {
    // A close keyed by the workspace disconnected whichever session object sat at that key, so the run
    // that finished first aborted the other run's live turn (`@@T-1096`).
    const {client, closed} = twoSessions();
    process.env.COPILOT_CONNECTION_TOKEN = 'test-token';
    try {
        await copilotSession(account, request(), async () => ({result: {}}), {
            sdk: stubSdk(),
            client,
        });
        await copilotSession(account, request({sessionKey: 's-2'}), async () => ({result: {}}), {
            sdk: stubSdk(),
            client,
        });
        copilotClose(account, request().workspacePath, 's-2');
        t.same(closed, ['s-2'], 'only the session the caller named is disconnected');
    } finally {
        copilotReset();
        delete process.env.COPILOT_CONNECTION_TOKEN;
    }
    t.end();
});

test('copilot.close without an id falls back to the folder, once', async t => {
    const {client, closed} = twoSessions();
    process.env.COPILOT_CONNECTION_TOKEN = 'test-token';
    try {
        await copilotSession(account, request(), async () => ({result: {}}), {
            sdk: stubSdk(),
            client,
        });
        copilotClose(account, request().workspacePath);
        copilotClose(account, request().workspacePath);
        t.same(
            closed,
            ['s-1'],
            'the folder remembers the session it was last worked in, and forgets it',
        );
    } finally {
        copilotReset();
        delete process.env.COPILOT_CONNECTION_TOKEN;
    }
    t.end();
});

const eventsSession = (
    sessionId: string,
    events: unknown[] = [{type: 'assistant.message', data: {content: 'ready'}}],
) => {
    let disconnected = 0;
    let prompts = 0;
    return {
        session: {
            sessionId,
            on: () => () => undefined,
            abort: async () => undefined,
            getEvents: async () => events,
            disconnect: async () => {
                disconnected += 1;
            },
            sendAndWait: async () => {
                prompts += 1;
                return {data: {content: ''}};
            },
        } as unknown as CopilotSession,
        counters: () => ({disconnected, prompts}),
    };
};

test('copilot.session.events reads an open session without resuming or prompting', async t => {
    copilotReset();
    const {session, counters} = eventsSession('s-open');
    let resumed = 0;
    const client = {
        createSession: async () => session,
        resumeSession: async () => {
            resumed += 1;
            return session;
        },
    } as unknown as CopilotClient;
    process.env.COPILOT_CONNECTION_TOKEN = 'test-token';
    try {
        await copilotSession(account, request(), async () => ({result: {}}), {
            sdk: stubSdk(),
            client,
        });
        const events = await copilotSessionEvents(account, 's-open', {client});
        t.equal(events.length, 1, 'the open session answers its events');
        t.equal(resumed, 0, 'an open session is not resumed again');
        t.equal(counters().prompts, 1, 'only the original run sent a prompt');
    } finally {
        copilotReset();
        delete process.env.COPILOT_CONNECTION_TOKEN;
    }
    t.end();
});

test('copilot.session.events resumes, reads and disconnects only what it opened', async t => {
    copilotReset();
    const {session, counters} = eventsSession('s-history', [
        {type: 'user.message', data: {content: 'old'}},
        {type: 'assistant.message', data: {content: 'older answer'}},
    ]);
    let resumed: {id?: string; config?: Record<string, unknown>} = {};
    const client = {
        createSession: async () => {
            throw new Error('createSession must not be called');
        },
        resumeSession: async (id: string, config: Record<string, unknown>) => {
            resumed = {id, config};
            return session;
        },
    } as unknown as CopilotClient;
    const events = await copilotSessionEvents(account, 's-history', {client});
    t.equal(resumed.id, 's-history', 'the session id is what the runtime is asked for');
    t.equal(resumed.config?.model, 'deepseek-flash', 'the account config travels with the resume');
    t.same(events, [
        {type: 'user.message', data: {content: 'old'}},
        {type: 'assistant.message', data: {content: 'older answer'}},
    ]);
    t.equal(counters().prompts, 0, 'no prompt is sent to observe a session');
    t.equal(counters().disconnected, 1, 'the connection the read opened is disconnected again');
    t.end();
});

test('copilot.session hands over its session id before the first turn', async t => {
    const calls: Array<{params: Record<string, unknown>; meta: Record<string, unknown>}> = [];
    let dispatchedBeforeSend = false;
    const session = stubSession('ready', async () => {
        dispatchedBeforeSend = calls.length === 1;
    });
    const client = {
        createSession: async () => session,
        resumeSession: async () => session,
    } as unknown as CopilotClient;
    const result = await copilotSession(
        account,
        request({
            sessionKeyDispatch: {method: 'agent.session.key', sessionId: 'realm-1'},
        }),
        async (params, meta) => {
            calls.push({params: params as Record<string, unknown>, meta});
            return {result: {}};
        },
        {sdk: stubSdk(), client},
    );
    t.equal(result.sessionKey, 's-1', 'the run still reports its session id');
    t.equal(dispatchedBeforeSend, true, 'the id reaches the realm before the prompt is sent');
    t.same(
        calls[0]?.params,
        {sessionId: 'realm-1', engineSessionId: 's-1'},
        'with the realm session and the runtime session it names',
    );
    t.equal(calls[0]?.meta.method, 'agent.session.key', 'through the named method');
    t.end();
});

test('copilot.steer delivers a prompt into the session a run registered', async t => {
    copilotReset();
    const session = stubSession('done');
    const client = {
        createSession: async () => session,
        resumeSession: async () => session,
    } as unknown as CopilotClient;
    await copilotSession(
        account,
        request({sessionKeyDispatch: {method: 'agent.session.key', sessionId: 'realm-steer'}}),
        async () => ({result: {}}),
        {sdk: stubSdk(), client},
    );
    const steered = await copilotSteer(account, {
        account: 'srv1',
        realmSessionId: 'realm-steer',
        prompt: 'Use the smaller change instead',
        mode: 'immediate',
    });
    t.equal(steered.steered, true, 'the live session took the steering prompt');
    t.equal(steered.messageId, 'message-1', 'and the SDK returned its message id');
    t.same(
        (session as unknown as {sent?: unknown[]}).sent,
        [{prompt: 'Use the smaller change instead', mode: 'immediate'}],
        'the SDK is asked for immediate steering, not a queued turn',
    );
    copilotClose(account, request().workspacePath, 's-1');
    copilotReset();
    t.end();
});

test('copilot.stop aborts the live turn and reports it as stopped', async t => {
    copilotReset();
    let abortWait: ((error: Error) => void) | undefined;
    let started: () => void = () => undefined;
    const begun = new Promise<void>(resolve => {
        started = resolve;
    });
    const live = stubSession(
        'stopped part way',
        () =>
            new Promise<void>((_, reject) => {
                started();
                abortWait = reject;
            }),
    );
    live.abort = async () => {
        live.aborted = true;
        abortWait?.(new Error('aborted'));
    };
    const client = {createSession: async () => live} as unknown as CopilotClient;
    const running = copilotSession(
        account,
        request({sessionKeyDispatch: {method: 'agent.session.key', sessionId: 'realm-stop'}}),
        async () => ({result: {}}),
        {sdk: stubSdk(), client},
    );
    await begun;
    const stopped = await copilotStop(account, {
        account: 'srv1',
        realmSessionId: 'realm-stop',
    });
    t.equal(stopped.stopped, true, 'the live session was found and aborted');
    const result = await running;
    t.ok(live.aborted, 'the runtime session was aborted');
    t.equal(result.finishReason, 'stopped', 'the run reports it was stopped');
    t.equal(result.stopped, true, 'not finished or suspended');
    copilotReset();
    t.end();
});

test('copilot.session.find recovers a session by the prompt it was opened with', async t => {
    copilotReset();
    const stored: Record<string, unknown[]> = {
        's-other': [{type: 'user.message', data: {content: 'a different task entirely'}}],
        's-right': [
            {
                type: 'user.message',
                data: {content: 'Use the blong-planner skill to plan the work'},
            },
        ],
    };
    const client = {
        listSessions: async () => [
            {
                sessionId: 's-other',
                startTime: new Date('2026-12-17T10:32:10Z'),
                modifiedTime: new Date('2026-12-17T10:34:30Z'),
            },
            {
                sessionId: 's-right',
                startTime: new Date('2026-12-17T10:32:20Z'),
                modifiedTime: new Date('2026-12-17T10:34:00Z'),
            },
        ],
        resumeSession: async (id: string) => ({
            sessionId: id,
            on: () => () => undefined,
            abort: async () => undefined,
            getEvents: async () => stored[id] ?? [],
            disconnect: async () => undefined,
        }),
    } as unknown as CopilotClient;
    const found = await copilotSessionFind(
        account,
        {
            prompt: 'Use the blong-planner skill\nto plan the work',
            createdAt: '2026-12-17T10:32:00Z',
            lastActivityAt: '2026-12-17T10:34:00Z',
        },
        {client},
    );
    t.equal(
        found.engineSessionId,
        's-right',
        'the persisted prompt names the runtime session, not the newest one',
    );
    t.equal(found.scanned, 2, 'the newer non-matching candidate was inspected first');
    t.end();
});

test('copilot.session.events reports an unknown session or unreachable runtime clearly', async t => {
    copilotReset();
    const client = {
        resumeSession: async () => {
            throw new Error('Session s-missing not found');
        },
    } as unknown as CopilotClient;
    await t.rejects(
        copilotSessionEvents(account, 's-missing', {client}),
        /could not read events of copilot session s-missing: Session s-missing not found/,
        'the id and the runtime reason are both named',
    );
    await t.rejects(
        copilotSessionEvents(account, ''),
        /session id is required/,
        'an empty id is refused before a runtime is touched',
    );
    await t.rejects(
        copilotSessionEvents({kind: 'copilot'}, 's-1'),
        /could not read events of copilot session s-1:.*runtimeUrl/,
        'an account with no reachable runtime says so',
    );
    t.end();
});
