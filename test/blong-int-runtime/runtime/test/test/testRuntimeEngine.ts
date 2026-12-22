import {handler, type IAssert} from '@feasibleone/blong';

type StepMeta = {$meta: Record<string, unknown>};

export default handler(
    ({
        lib: {group},
        handler: {
            engineAccountList,
            engineAccountCheck,
            engineStepRun,
            engineSessionRun,
            engineSessionSteer,
            engineSessionStop,
            engineSessionClose,
            engineSessionEvents,
            engineSessionFind,
        },
    }) => ({
        testRuntimeEngine: ({name = 'runtime engine'}: {name?: string} = {}) =>
            group(name)([
                async function accountsListed(assert: IAssert, {$meta}: StepMeta) {
                    const listed = (await engineAccountList({}, $meta)) as {
                        accounts: Array<{account: string; kind: string; mode: string}>;
                    };
                    assert.deepEqual(
                        listed.accounts.map(account => account.account).sort(),
                        ['native', 'parked', 'step', 'unavailable'],
                        'every configured account is listed',
                    );
                    const step = listed.accounts.find(account => account.account === 'step');
                    assert.deepEqual(step, {account: 'step', kind: 'sim', mode: 'step'});
                    const native = listed.accounts.find(account => account.account === 'native');
                    assert.deepEqual(native, {account: 'native', kind: 'sim', mode: 'native'});
                    return listed;
                },

                async function accountChecked(
                    assert: IAssert,
                    {$meta, accountsListed}: StepMeta & {accountsListed: Promise<unknown>},
                ) {
                    await accountsListed;
                    const step = (await engineAccountCheck({account: 'step'}, $meta)) as Record<
                        string,
                        unknown
                    >;
                    assert.equal(step.reachable, true);
                    assert.equal(step.kind, 'sim');
                    assert.equal(step.mode, 'step');
                    const native = (await engineAccountCheck({account: 'native'}, $meta)) as Record<
                        string,
                        unknown
                    >;
                    assert.equal(native.workspaceRoot, '/runtime/workspaces/native');
                    assert.equal(native.githubLogin, 'runtime-bot');
                    const missing = (await engineAccountCheck(
                        {account: 'missing'},
                        $meta,
                    )) as Record<string, unknown>;
                    assert.deepEqual(missing, {reachable: false, kind: 'none', mode: 'none'});
                    return {step, native, missing};
                },

                async function stepTurnAndToolCall(
                    assert: IAssert,
                    {$meta, accountChecked}: StepMeta & {accountChecked: Promise<unknown>},
                ) {
                    await accountChecked;
                    const mounted: unknown[] = [];
                    const telemetry = globalThis as {__runtimeTelemetry?: unknown[]};
                    telemetry.__runtimeTelemetry = mounted;
                    const eventDispatch = {
                        method: 'test.runtime.record',
                        sessionId: 'telemetry-session',
                        meta: {traceId: 'runtime-test'},
                    };
                    const first = (await engineStepRun(
                        {
                            account: 'step',
                            instructions: 'write the note',
                            history: [{role: 'user', text: 'start'}],
                            tools: [{name: 'writeFile'}],
                            sessionKey: 'step-turn',
                            eventDispatch,
                        } as never,
                        $meta,
                    )) as {
                        text?: string;
                        toolCalls?: Array<{toolName: string; args?: Record<string, unknown>}>;
                        finishReason?: string;
                    };
                    assert.equal(first.finishReason, 'tool-calls', 'first turn asks for a tool');
                    assert.equal(first.toolCalls?.[0]?.toolName, 'writeFile');
                    assert.deepEqual(first.toolCalls?.[0]?.args, {
                        path: 'NOTES.md',
                        content: 'ready',
                    });
                    const second = (await engineStepRun(
                        {
                            account: 'step',
                            instructions: 'write the note',
                            history: [{role: 'user', text: 'continue'}],
                            tools: [{name: 'writeFile'}],
                            sessionKey: 'step-turn',
                        } as never,
                        $meta,
                    )) as {text?: string; toolCalls?: unknown[]; finishReason?: string};
                    assert.equal(second.text, 'step done', 'second turn answers');
                    assert.deepEqual(second.toolCalls, [], 'answer carries no tool call');
                    assert.equal(second.finishReason, 'stop');
                    assert.ok(mounted.length > 0, 'telemetry went to the event dispatch');
                    const batch = mounted[0] as {sessionId?: string; events?: unknown[]};
                    assert.equal(batch.sessionId, 'telemetry-session');
                    assert.ok((batch.events?.length ?? 0) > 0, 'batch carries engine events');
                    const exhausted = (await engineStepRun(
                        {
                            account: 'step',
                            instructions: 'write the note',
                            history: [{role: 'user', text: 'again'}],
                            tools: [],
                            sessionKey: 'step-turn',
                        } as never,
                        $meta,
                    )) as {text?: string; finishReason?: string};
                    assert.equal(exhausted.text, 'Nothing left to do.');
                    assert.equal(exhausted.finishReason, 'stop');
                    return first;
                },

                async function stepSessionEnvelope(
                    assert: IAssert,
                    {$meta, stepTurnAndToolCall}: StepMeta & {stepTurnAndToolCall: Promise<unknown>},
                ) {
                    await stepTurnAndToolCall;
                    const result = (await engineSessionRun(
                        {
                            account: 'step',
                            prompt: 'run the script',
                            tools: [],
                            instructions: 'use the sim',
                        } as never,
                        $meta,
                    )) as {
                        text?: string;
                        sessionKey?: string;
                        finishReason?: string;
                        events?: Array<{kind: string}>;
                    };
                    assert.equal(result.text, 'step done', 'step-mode sim answers the last script line');
                    assert.equal(result.finishReason, 'stop');
                    assert.match(String(result.sessionKey), /^sim-/);
                    assert.ok(
                        Array.isArray(result.events) && result.events.length === 2,
                        'session result carries the script events',
                    );
                    return result;
                },

                async function nativeSessionRun(
                    assert: IAssert,
                    {$meta, stepSessionEnvelope}: StepMeta & {stepSessionEnvelope: Promise<unknown>},
                ) {
                    await stepSessionEnvelope;
                    const result = (await engineSessionRun(
                        {
                            account: 'native',
                            prompt: 'run natively',
                            tools: [],
                            instructions: 'use the native sim',
                            workspacePath: '/runtime/workspaces/native/t1',
                        } as never,
                        $meta,
                    )) as {
                        text?: string;
                        sessionKey?: string;
                        finishReason?: string;
                        events?: Array<{kind: string; payload?: unknown}>;
                    };
                    assert.equal(result.text, 'native end');
                    assert.equal(result.finishReason, 'stop');
                    assert.match(String(result.sessionKey), /^sim-native\|/);
                    assert.deepEqual(
                        result.events?.map(event => event.kind),
                        ['text', 'tool', 'text'],
                        'native events preserve text and tool order',
                    );
                    assert.deepEqual(result.events?.[1]?.payload, {
                        toolName: 'readFile',
                        args: {path: 'NOTES.md'},
                    });
                    return result;
                },

                async function parkedSessionAndOperations(
                    assert: IAssert,
                    {$meta, nativeSessionRun}: StepMeta & {nativeSessionRun: Promise<unknown>},
                ) {
                    await nativeSessionRun;
                    const parked = (await engineSessionRun(
                        {
                            account: 'parked',
                            prompt: 'ask me',
                            tools: [],
                            instructions: 'park',
                            workspacePath: '/runtime/workspaces/parked',
                        } as never,
                        $meta,
                    )) as {
                        finishReason?: string;
                        suspended?: {promptId?: string; question?: string};
                        sessionKey?: string;
                    };
                    assert.equal(parked.finishReason, 'suspended');
                    assert.deepEqual(parked.suspended, {
                        promptId: 'parked-1',
                        question: 'Keep going?',
                    });
                    const resumed = (await engineSessionRun(
                        {
                            account: 'parked',
                            prompt: 'answer',
                            tools: [],
                            instructions: 'resume',
                            workspacePath: '/runtime/workspaces/parked',
                            sessionKey: parked.sessionKey,
                        } as never,
                        $meta,
                    )) as {text?: string; finishReason?: string};
                    assert.equal(resumed.text, 'resumed after answer');
                    assert.equal(resumed.finishReason, 'stop');

                    const steered = (await engineSessionSteer(
                        {account: 'step', engineSessionId: 's1', prompt: 'change'},
                        $meta,
                    )) as {steered?: boolean; reason?: string};
                    assert.equal(steered.steered, false);
                    assert.match(String(steered.reason), /cannot steer/);
                    const stopped = (await engineSessionStop(
                        {account: 'step', engineSessionId: 's1'},
                        $meta,
                    )) as {stopped?: boolean; reason?: string};
                    assert.equal(stopped.stopped, false);
                    assert.match(String(stopped.reason), /cannot stop/);
                    const closed = (await engineSessionClose(
                        {account: 'step', sessionKey: 'step-turn'},
                        $meta,
                    )) as {closed?: boolean};
                    assert.equal(closed.closed, true);
                    const missingClose = (await engineSessionClose(
                        {account: 'missing'},
                        $meta,
                    )) as {closed?: boolean};
                    assert.equal(missingClose.closed, false);
                    const found = (await engineSessionFind(
                        {account: 'step', since: 0, until: Date.now(), prompt: 'x'},
                        $meta,
                    )) as {scanned?: number};
                    assert.equal(found.scanned, 0, 'non-copilot kinds scan nothing');
                    await assert.rejects(
                        async () =>
                            engineSessionEvents(
                                {account: 'step', engineSessionId: 'sim-step'},
                                $meta,
                            ),
                        /does not expose session events/,
                    );
                    return {parked, resumed};
                },

                async function unknownAndUnavailable(
                    assert: IAssert,
                    {$meta, parkedSessionAndOperations}: StepMeta & {
                        parkedSessionAndOperations: Promise<unknown>;
                    },
                ) {
                    await parkedSessionAndOperations;
                    await assert.rejects(
                        async () =>
                            engineStepRun(
                                {
                                    account: 'missing',
                                    instructions: '',
                                    history: [{role: 'user', text: 'x'}],
                                    tools: [],
                                } as never,
                                $meta,
                            ),
                        /engine account missing is not configured/,
                    );
                    await assert.rejects(
                        async () =>
                            engineSessionRun({account: 'missing', prompt: 'x'} as never, $meta),
                        /engine account missing is not configured/,
                    );
                    await assert.rejects(
                        async () =>
                            engineStepRun(
                                {
                                    account: 'unavailable',
                                    instructions: '',
                                    history: [{role: 'user', text: 'x'}],
                                    tools: [],
                                } as never,
                                $meta,
                            ),
                        /engine kind mystery is not available/,
                    );
                    await assert.rejects(
                        async () =>
                            engineSessionSteer(
                                {account: 'missing', engineSessionId: 's', prompt: 'p'},
                                $meta,
                            ),
                        /engine account missing is not configured/,
                    );
                    await assert.rejects(
                        async () =>
                            engineSessionStop(
                                {account: 'missing', engineSessionId: 's'},
                                $meta,
                            ),
                        /engine account missing is not configured/,
                    );
                    await assert.rejects(
                        async () =>
                            engineSessionFind(
                                {account: 'missing', since: 0, until: 1, prompt: 'p'},
                                $meta,
                            ),
                        /engine account missing is not configured/,
                    );
                    return {refused: true};
                },
            ]),
    }),
);
