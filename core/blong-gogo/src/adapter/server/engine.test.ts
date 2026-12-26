import t from 'tap';

import type {IAgentStepRequest} from '@feasibleone/blong/types';

import engineAdapter, {
    copilotKindLoaded,
    engineDispatchResult,
    nativeStepRequest,
} from './engine.ts';

/**
 * What a kind reads off a dispatch (`@@T-823`).
 *
 * The adapter hands a `native` engine one `dispatch` for its custom tools, and a local request answers
 * with the pair the framework packs a decoded result into: the handler's value first, its meta second.
 * A kind that read `result` off the pair found nothing and answered the model with its own fallback —
 * a question put to a person came back as `{ok: true}` while the person's answer sat in the first
 * element.
 */

t.test('the framework envelope comes off a dispatched answer', async t => {
    t.same(
        engineDispatchResult([
            {result: {promptId: 'p-1', answerText: 'yes'}},
            {method: 'agent.tool.run', mtid: 'response'},
        ]),
        {result: {promptId: 'p-1', answerText: 'yes'}},
        'the payload is the first element of the pair',
    );
    t.same(
        engineDispatchResult({result: {finished: true}}),
        {result: {finished: true}},
        'an answer that is not the pair is handed over as it came',
    );
    t.same(
        engineDispatchResult(['a', 'b']),
        ['a', 'b'],
        'and so is a handler that returned a pair of its own',
    );
    t.same(
        engineDispatchResult([{done: true}, {method: 'x'}]),
        [{done: true}, {method: 'x'}],
        'a second element that is not a response meta is not an envelope',
    );
    t.same(engineDispatchResult(undefined), undefined, 'nothing stays nothing');
    t.end();
});

/**
 * The turn a harness is asked for in step mode (`@@D-1195`).
 *
 * Three fields decide whether a step-mode conversation survives and whether its questions reach a
 * person: the transcript to resume, the dispatch its own tools call back through, and the prompt
 * being the turn's own words. Each was missing in the deployed run — a plan channel lost the
 * conversation between messages and its `askHuman` answered that no dispatch existed.
 */
const stepOf = (extra: Partial<IAgentStepRequest> = {}): IAgentStepRequest => ({
    account: 'nuc',
    sessionKey: 'realm-session-id',
    instructions: 'You are working one ticket.',
    history: [
        {role: 'system', text: 'You are working one ticket.'},
        {role: 'user', text: 'first question'},
        {role: 'assistant', text: 'an earlier answer'},
        {role: 'user', text: 'Carry on with the plan'},
    ],
    tools: [],
    ...extra,
});

t.test('a step asked of a harness carries the transcript and the tool dispatch', async t => {
    const toolDispatch = {
        method: 'agent.tool.run',
        ticketId: 'slack:blong-bot:C0CRGGYGL9M',
        sessionId: 'realm-session-id',
    };
    const request = nativeStepRequest(
        stepOf({resumeKey: 'engine-session-id', toolDispatch, allowShell: true}),
    );
    t.equal(request.prompt, 'Carry on with the plan', 'the turn is the last thing the person said');
    t.equal(
        request.sessionKey,
        'engine-session-id',
        'the engine session is resumed, not the realm dialogue name',
    );
    t.not(request.sessionKey, 'realm-session-id', 'which a harness never created');
    t.same(request.toolDispatch, toolDispatch, 'and its own tools reach the realm');
    t.equal(request.allowShell, true, 'the deployment command switch travels too');
    t.end();
});

t.test('a step with no engine session starts the conversation', async t => {
    const request = nativeStepRequest(stepOf());
    t.equal(request.sessionKey, undefined, 'nothing is resumed');
    t.equal(request.toolDispatch, undefined, 'and no dispatch is invented');
    t.equal(request.prompt, 'Carry on with the plan', 'the words are still the turn');
    t.end();
});

/**
 * The cleanup a short-lived run owes the account check it made.
 *
 * The worker tick asks `engine.account.check` before a claim, and for a copilot account that check
 * starts a runtime client whose TCP connection holds the event loop. The flag `stop` is guarded by
 * was set only when a session was dispatched, so a run that checked and never ran a session — the
 * `upgrade` Job — stopped its adapters and then sat Running for ever.
 */
t.test('an account check arms the copilot cleanup that stop runs', async t => {
    t.equal(copilotKindLoaded(), false, 'nothing is armed before the kind is loaded');
    const definition = engineAdapter({} as never) as unknown as {
        engineCheck: (this: unknown, params: {account: string}) => Promise<{reachable?: boolean}>;
        stop: (this: unknown) => Promise<unknown>;
    };
    // `stop` calls `super.stop()`, which the runtime supplies through the definition's prototype.
    Object.setPrototypeOf(definition, {stop: async () => undefined});
    const host = {config: {accounts: {checked: {kind: 'copilot'}}}};
    const checked = (await definition.engineCheck.call(host, {account: 'checked'})) as {
        reachable?: boolean;
    };
    t.equal(checked.reachable, false, 'an account with no runtimeUrl is not reachable');
    t.equal(copilotKindLoaded(), true, 'the check loaded the kind, so a client may exist');
    await t.resolves(definition.stop.call(host), 'stop closes the clients the check started');
    t.end();
});
