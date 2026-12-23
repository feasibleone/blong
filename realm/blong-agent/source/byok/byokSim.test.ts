import {test} from 'tap';

import {startByokSim, type IByokRequest, type IByokState} from './byokSim.ts';

const chat = async (
    sim: {url: string},
    body: Record<string, unknown>,
): Promise<Response> =>
    fetch(`${sim.url}/chat/completions`, {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify(body),
    });

test('a JSON request is answered with assistant text and recorded', async t => {
    const sim = await startByokSim({
        turns: [
            () => ({
                text: 'ready',
                usage: {prompt_tokens: 3, completion_tokens: 1, total_tokens: 4},
            }),
        ],
    });
    t.teardown(() => sim.stop());
    const response = await chat(sim, {
        model: 'byok-sim',
        messages: [{role: 'user', content: 'say ready'}],
        tools: [{type: 'function', function: {name: 'bash', parameters: {}}}],
    });
    t.equal(response.status, 200, 'the request succeeds');
    const body = (await response.json()) as {
        object: string;
        choices: Array<{message: {content: string}; finish_reason: string}>;
        usage: {total_tokens: number};
    };
    t.equal(body.object, 'chat.completion');
    t.equal(body.choices[0]?.message.content, 'ready', 'the assistant text is returned');
    t.equal(body.choices[0]?.finish_reason, 'stop', 'and the turn finishes');
    t.equal(body.usage.total_tokens, 4, 'usage is carried when the script gives it');
    t.equal(sim.requests.length, 1, 'the request is logged');
    t.equal(sim.requests[0]?.model, 'byok-sim');
    t.same(sim.requests[0]?.tools, ['bash'], 'and the advertised tool names are read');
    t.equal(sim.requests[0]?.response?.status, 200, 'with its response');
    t.end();
});

test('a streaming request is answered with SSE chunks ending in DONE', async t => {
    const sim = await startByokSim({turns: [() => ({text: 'streamed'})]});
    t.teardown(() => sim.stop());
    const response = await chat(sim, {
        model: 'byok-sim',
        stream: true,
        messages: [{role: 'user', content: 'hi'}],
    });
    t.equal(response.status, 200);
    t.match(response.headers.get('content-type') ?? '', /text\/event-stream/);
    const raw = await response.text();
    const lines = raw
        .split('\n')
        .filter(line => line.startsWith('data: '))
        .map(line => line.slice('data: '.length));
    t.equal(lines.at(-1), '[DONE]', 'the stream ends with the OpenAI sentinel');
    const chunks = lines
        .slice(0, -1)
        .map(line => JSON.parse(line) as {choices: Array<{delta: {content?: string}; finish_reason?: string}>});
    t.equal(chunks[0]?.choices[0]?.delta.content, 'streamed', 'the text arrives as a delta');
    t.equal(chunks.at(-1)?.choices[0]?.finish_reason, 'stop', 'and the last chunk finishes it');
    t.equal(sim.requests[0]?.stream, true, 'the stream flag is recorded');
    t.end();
});

test('a tool call is emitted and the next turn reads its real tool result', async t => {
    const seen: Array<{index: number; content?: string; toolCallId?: string}> = [];
    const sim = await startByokSim({
        turns: [
            () => ({
                toolCalls: [{id: 'call_abc', name: 'bash', arguments: {command: 'echo hello'}}],
            }),
            (request: IByokRequest, state: IByokState) => {
                seen.push({
                    index: request.index,
                    content: request.lastToolResult?.content,
                    toolCallId: request.lastToolResult?.toolCallId,
                });
                state['answer'] = request.lastToolResult?.content;
                return {text: 'done'};
            },
        ],
    });
    t.teardown(() => sim.stop());
    const first = await chat(sim, {
        model: 'byok-sim',
        messages: [{role: 'user', content: 'run a command'}],
        tools: [{type: 'function', function: {name: 'bash'}}],
    });
    const firstBody = (await first.json()) as {
        choices: Array<{
            message: {content: null; tool_calls: Array<{id: string; function: {name: string; arguments: string}}>};
            finish_reason: string;
        }>;
    };
    const call = firstBody.choices[0]?.message.tool_calls[0];
    t.equal(call?.id, 'call_abc', 'the tool call keeps its id');
    t.equal(call?.function.name, 'bash');
    t.equal(call?.function.arguments, '{"command":"echo hello"}', 'arguments are JSON encoded');
    t.equal(firstBody.choices[0]?.finish_reason, 'tool_calls');
    t.equal(sim.requests[0]?.response?.toolCalls?.[0]?.name, 'bash', 'the response log names the call');

    const second = await chat(sim, {
        model: 'byok-sim',
        messages: [
            {role: 'user', content: 'run a command'},
            {
                role: 'assistant',
                content: null,
                tool_calls: [{id: 'call_abc', type: 'function', function: {name: 'bash', arguments: '{}'}}],
            },
            {role: 'tool', tool_call_id: 'call_abc', content: 'hello\n'},
        ],
    });
    const secondBody = (await second.json()) as {choices: Array<{message: {content: string}}>};
    t.equal(secondBody.choices[0]?.message.content, 'done', 'the second turn answers');
    t.same(
        seen,
        [{index: 2, content: 'hello\n', toolCallId: 'call_abc'}],
        'the turn saw the real tool result and its id',
    );
    t.equal(sim.state['answer'], 'hello\n', 'and the scenario state carries it forward');
    t.end();
});

test('multiple tool calls are emitted in one response', async t => {
    const sim = await startByokSim({
        turns: [
            () => ({
                text: 'working',
                toolCalls: [
                    {name: 'bash', arguments: {command: 'echo one'}},
                    {name: 'view', arguments: {path: 'x'}},
                ],
            }),
        ],
    });
    t.teardown(() => sim.stop());
    const response = await chat(sim, {
        model: 'byok-sim',
        messages: [{role: 'user', content: 'two things'}],
    });
    const body = (await response.json()) as {
        choices: Array<{
            message: {content: string; tool_calls: Array<{id: string; function: {name: string}}>};
            finish_reason: string;
        }>;
    };
    t.equal(body.choices[0]?.message.content, 'working');
    t.same(
        body.choices[0]?.message.tool_calls.map(call => call.function.name),
        ['bash', 'view'],
        'both calls are present',
    );
    t.equal(body.choices[0]?.finish_reason, 'tool_calls', 'the finish reason says tool calls');
    t.end();
});

test('models are answered and unknown paths are 404 with a clear error', async t => {
    const sim = await startByokSim({turns: []});
    t.teardown(() => sim.stop());
    const models = await fetch(`${sim.url}/models`);
    t.equal(models.status, 200, 'the provider probe is answered');
    const list = (await models.json()) as {data: Array<{id: string}>};
    t.equal(list.data[0]?.id, 'byok-sim', 'with the named model');

    const missing = await fetch(`${sim.url}/unknown`);
    t.equal(missing.status, 404, 'an unsupported path is refused');
    const error = (await missing.json()) as {error: {message: string}};
    t.match(error.error.message, /unsupported path/, 'and says what it was asked for');
    t.equal(sim.requests.length, 2, 'both requests are recorded');
    t.equal(sim.requests[1]?.response?.status, 404);
    t.end();
});
