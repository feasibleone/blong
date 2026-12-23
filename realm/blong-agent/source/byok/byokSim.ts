import {createServer, type IncomingMessage, type ServerResponse} from 'node:http';
import type {AddressInfo} from 'node:net';

/**
 * `byokSim.ts` — the model provider the real copilot runtime is pointed at.
 *
 * The runtime owns the loop, its tools and the transcript; what it sends here is the wire a real
 * provider sees: an OpenAI chat-completions request carrying the conversation so far (including tool
 * results) and the tool catalogue. A scenario is a list of turns that answer those requests, reading
 * the real tool results to compose later calls (`@@D-1365`, `@@D-1366`).
 */
export interface IByokMessage {
    role?: string;
    content?: unknown;
    tool_calls?: unknown;
    tool_call_id?: string;
}

export interface IByokToolCallInput {
    id?: string;
    name: string;
    arguments?: Record<string, unknown> | string;
}

export interface IByokUsage {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
}

export interface IByokReply {
    text?: string;
    toolCalls?: IByokToolCallInput[];
    finishReason?: string;
    usage?: IByokUsage;
}

export interface IByokToolResult {
    toolCallId: string;
    content: string;
    raw: unknown;
}

export interface IByokResponseRecord {
    status: number;
    stream: boolean;
    model?: string;
    finishReason?: string;
    toolCalls?: Array<{id: string; name: string; arguments: string}>;
    reply?: IByokReply;
    body?: unknown;
}

export interface IByokRequest {
    index: number;
    method: string;
    path: string;
    body: Record<string, unknown>;
    messages: IByokMessage[];
    tools: string[];
    stream: boolean;
    model?: string;
    lastToolResult?: IByokToolResult;
    response?: IByokResponseRecord;
}

export interface IByokState {
    [key: string]: unknown;
}

export type IByokTurnReply = IByokReply | Promise<IByokReply>;

export interface IByokTurn {
    name?: string;
    /** Whether this turn answers the request; absent means the next unconsumed turn in order. */
    match?: (request: IByokRequest, state: IByokState) => boolean;
    respond: (request: IByokRequest, state: IByokState) => IByokTurnReply;
}

export type IByokTurnSpec = IByokTurn | ((request: IByokRequest, state: IByokState) => IByokTurnReply);

export interface IByokSimScenario {
    turns: IByokTurnSpec[];
    state?: IByokState;
    model?: string;
}

export interface IByokSim {
    /** The OpenAI-compatible base URL to put in a BYOK provider's `baseUrl`. */
    url: string;
    port: number;
    model: string;
    requests: IByokRequest[];
    state: IByokState;
    stop: () => Promise<void>;
}

const toolArgumentsOf = (value: unknown): string =>
    typeof value === 'string' ? value : JSON.stringify(value ?? {});

const textOfContent = (content: unknown): string => {
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
        const parts = content
            .map(part => {
                if (typeof part === 'string') return part;
                const text = (part as {text?: unknown} | undefined)?.text;
                return typeof text === 'string' ? text : '';
            })
            .filter(Boolean);
        return parts.length > 0 ? parts.join('') : JSON.stringify(content);
    }
    return content === undefined ? '' : JSON.stringify(content);
};

const lastToolResultOf = (messages: IByokMessage[]): IByokToolResult | undefined => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
        const message = messages[index];
        if (message?.role !== 'tool') continue;
        return {
            toolCallId: String(message.tool_call_id ?? ''),
            content: textOfContent(message.content),
            raw: message,
        };
    }
    return undefined;
};

const toolsOf = (body: Record<string, unknown>): string[] => {
    const tools = body['tools'];
    if (!Array.isArray(tools)) return [];
    return tools
        .map(tool => {
            const fn = (tool as {function?: {name?: unknown}; name?: unknown})?.function;
            const name = fn?.name ?? (tool as {name?: unknown})?.name;
            return typeof name === 'string' ? name : '';
        })
        .filter(Boolean);
};

const readBody = async (request: IncomingMessage): Promise<string> => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    return Buffer.concat(chunks).toString('utf8');
};

const sendJson = (response: ServerResponse, status: number, body: unknown): void => {
    const raw = JSON.stringify(body);
    response.writeHead(status, {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(raw),
    });
    response.end(raw);
};

const sendSse = (response: ServerResponse, chunks: unknown[]): void => {
    response.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
    });
    for (const chunk of chunks) response.write(`data: ${JSON.stringify(chunk)}\n\n`);
    response.write('data: [DONE]\n\n');
    response.end();
};

/**
 * Start a scripted model endpoint on an ephemeral loopback port.
 *
 * The first matching turn answers each chat request; the request's response is recorded beside it so
 * a test asserts the real wire rather than the script it wrote (`@@D-1365`).
 */
export const startByokSim = async (scenario: IByokSimScenario): Promise<IByokSim> => {
    const state: IByokState = scenario.state ?? {};
    const model = scenario.model ?? 'byok-sim';
    const requests: IByokRequest[] = [];
    const turns = scenario.turns.map((spec, index): IByokTurn =>
        typeof spec === 'function' ? {name: `turn-${index}`, respond: spec} : spec,
    );
    const consumed = new Set<number>();
    let cursor = 0;

    const nextTurn = (request: IByokRequest): IByokTurn => {
        for (let index = cursor; index < turns.length; index += 1) {
            if (consumed.has(index)) continue;
            const turn = turns[index]!;
            if (turn.match && !turn.match(request, state)) continue;
            consumed.add(index);
            if (!turn.match || index === cursor) cursor = index + 1;
            return turn;
        }
        throw new Error(
            `byokSim: no turn matched request #${request.index} ` +
                `(last message: ${JSON.stringify(request.messages.at(-1) ?? null).slice(0, 240)})`,
        );
    };

    const answerChat = async (
        request: IByokRequest,
        response: ServerResponse,
    ): Promise<void> => {
        let reply: IByokReply;
        try {
            const turn = nextTurn(request);
            reply = await turn.respond(request, state);
        } catch (error) {
            const message = String((error as Error)?.message ?? error);
            request.response = {status: 500, stream: request.stream, body: {error: {message}}};
            sendJson(response, 500, {error: {message, type: 'byok_sim_error'}});
            return;
        }
        const created = Math.floor(Date.now() / 1000);
        const id = `chatcmpl-${request.index}`;
        const toolCalls = (reply.toolCalls ?? []).map((call, index) => ({
            id: call.id ?? `call_${request.index}_${index}`,
            type: 'function' as const,
            function: {name: call.name, arguments: toolArgumentsOf(call.arguments)},
        }));
        const finishReason = reply.finishReason ?? (toolCalls.length > 0 ? 'tool_calls' : 'stop');
        const choice = {
            index: 0,
            message: {
                role: 'assistant',
                content: reply.text ?? null,
                ...(toolCalls.length > 0 && {tool_calls: toolCalls}),
            },
            finish_reason: finishReason,
        };
        request.response = {
            status: 200,
            stream: request.stream,
            model,
            finishReason,
            ...(toolCalls.length > 0 && {
                toolCalls: toolCalls.map(call => ({
                    id: call.id,
                    name: call.function.name,
                    arguments: call.function.arguments,
                })),
            }),
            reply,
        };
        if (request.stream) {
            const first = {
                id,
                object: 'chat.completion.chunk',
                created,
                model,
                choices: [
                    {
                        index: 0,
                        delta: {
                            role: 'assistant',
                            ...(reply.text !== undefined && {content: reply.text}),
                            ...(toolCalls.length > 0 && {
                                tool_calls: toolCalls.map((call, index) => ({index, ...call})),
                            }),
                        },
                        finish_reason: null,
                    },
                ],
            };
            const final = {
                id,
                object: 'chat.completion.chunk',
                created,
                model,
                choices: [{index: 0, delta: {}, finish_reason: finishReason}],
                ...(reply.usage && {usage: reply.usage}),
            };
            sendSse(response, [first, final]);
            return;
        }
        sendJson(response, 200, {
            id,
            object: 'chat.completion',
            created,
            model,
            choices: [choice],
            ...(reply.usage && {usage: reply.usage}),
        });
    };

    const handle = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
        const method = request.method ?? 'GET';
        const path = request.url ?? '/';
        const raw = method === 'GET' || method === 'HEAD' ? '' : await readBody(request);
        let body: Record<string, unknown> = {};
        if (raw.trim() !== '') {
            try {
                body = JSON.parse(raw) as Record<string, unknown>;
            } catch (error) {
                const record: IByokRequest = {
                    index: requests.length + 1,
                    method,
                    path,
                    body: {},
                    messages: [],
                    tools: [],
                    stream: false,
                };
                record.response = {status: 400, stream: false, body: {error: {message: String(error)}}};
                requests.push(record);
                sendJson(response, 400, {
                    error: {message: 'invalid JSON body', type: 'invalid_request_error'},
                });
                return;
            }
        }

        if (path.endsWith('/models')) {
            const record: IByokRequest = {
                index: requests.length + 1,
                method,
                path,
                body,
                messages: [],
                tools: [],
                stream: false,
            };
            const answer = {
                object: 'list',
                data: [{id: model, object: 'model', created: 1700000000, owned_by: 'byok'}],
            };
            record.response = {status: 200, stream: false, model, body: answer};
            requests.push(record);
            sendJson(response, 200, answer);
            return;
        }

        if (!path.endsWith('/chat/completions')) {
            const record: IByokRequest = {
                index: requests.length + 1,
                method,
                path,
                body,
                messages: [],
                tools: [],
                stream: false,
            };
            record.response = {status: 404, stream: false};
            requests.push(record);
            sendJson(response, 404, {
                error: {
                    message: `byokSim: unsupported path ${method} ${path}`,
                    type: 'invalid_request_error',
                },
            });
            return;
        }

        const messages = Array.isArray(body['messages'])
            ? (body['messages'] as IByokMessage[])
            : [];
        const record: IByokRequest = {
            index: requests.length + 1,
            method,
            path,
            body,
            messages,
            tools: toolsOf(body),
            stream: body['stream'] === true,
            ...(typeof body['model'] === 'string' && {model: body['model']}),
            lastToolResult: lastToolResultOf(messages),
        };
        requests.push(record);
        await answerChat(record, response);
    };

    const server = createServer((request, response) => {
        void handle(request, response).catch(error => {
            if (!response.headersSent)
                sendJson(response, 500, {
                    error: {message: String((error as Error)?.message ?? error)},
                });
            else response.end();
        });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    return {
        url: `http://127.0.0.1:${port}/v1`,
        port,
        model,
        requests,
        state,
        stop: async () => {
            server.closeAllConnections?.();
            await new Promise<void>(resolve => server.close(() => resolve()));
        },
    };
};
