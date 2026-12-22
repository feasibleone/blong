import {createServer, type IncomingMessage, type Server, type ServerResponse} from 'node:http';

export interface IGithubFakeCall {
    method: string;
    path: string;
    query: Record<string, string>;
    body: unknown;
    authorization?: string;
}

export interface IGithubFakeState {
    calls: IGithubFakeCall[];
    nextFault?: {status: number; message?: string};
}

export const fakeGithubState: IGithubFakeState = {calls: []};

export let fakeGithubUrl = '';

let server: Server | undefined;

const readBody = (request: IncomingMessage): Promise<string> =>
    new Promise(resolve => {
        let body = '';
        request.on('data', chunk => {
            body += chunk.toString();
        });
        request.on('end', () => resolve(body));
    });

const send = (response: ServerResponse, status: number, body?: unknown): void => {
    response.statusCode = status;
    if (body === undefined) {
        response.end();
        return;
    }
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify(body));
};

export async function startFakeGithub(): Promise<string> {
    server = createServer(async (request, response) => {
        const url = new URL(request.url ?? '/', 'http://localhost');
        const text = await readBody(request);
        let parsed: unknown = undefined;
        if (text) {
            try {
                parsed = JSON.parse(text) as unknown;
            } catch {
                parsed = text;
            }
        }
        const call: IGithubFakeCall = {
            method: request.method ?? 'GET',
            path: url.pathname,
            query: Object.fromEntries(url.searchParams.entries()),
            body: parsed,
            ...(request.headers.authorization ? {authorization: request.headers.authorization} : {}),
        };
        fakeGithubState.calls.push(call);
        const fault = fakeGithubState.nextFault;
        if (fault) {
            fakeGithubState.nextFault = undefined;
            send(response, fault.status, {message: fault.message ?? `fault ${fault.status}`});
            return;
        }
        const parts = url.pathname.split('/').filter(Boolean);
        const method = request.method ?? 'GET';
        const body = (parsed ?? {}) as Record<string, unknown>;
        if (method === 'POST' && url.pathname === '/graphql') {
            send(response, 200, {data: {deleteIssue: {clientMutationId: null}}});
            return;
        }
        if (parts[0] === 'repos' && parts[3] === 'issues') {
            const number = Number(parts[4]);
            if (method === 'POST' && parts.length === 4) {
                send(response, 201, {
                    number: 41,
                    title: body.title,
                    body: body.body,
                    state: 'open',
                    updated_at: '2030-01-01T00:00:00Z',
                    html_url: 'https://github.test/feasibleone/blong/issues/41',
                });
                return;
            }
            if (method === 'GET' && parts.length === 4) {
                send(response, 200, [{number: 41, title: 'Listed issue'}]);
                return;
            }
            if (method === 'GET' && parts.length === 5) {
                send(response, 200, {
                    number,
                    node_id: `I_${number}`,
                    title: 'Mirrored',
                    state: 'open',
                });
                return;
            }
            if (method === 'PATCH' && parts.length === 5) {
                send(response, 200, {number, ...body});
                return;
            }
            if (parts[5] === 'comments') {
                if (method === 'POST') {
                    send(response, 201, {id: 5, body: body.body});
                    return;
                }
                if (method === 'GET') {
                    send(response, 200, [{id: 5, body: 'first comment'}]);
                    return;
                }
            }
        }
        if (parts[0] === 'repos' && parts[3] === 'releases') {
            if (method === 'POST' && parts.length === 4) {
                send(response, 201, {id: 9, tag_name: body.tag_name, name: body.name});
                return;
            }
            if (method === 'GET' && parts.length === 4) {
                send(response, 200, [{id: 9, tag_name: 'v1'}]);
                return;
            }
            if (method === 'GET' && parts[4] === 'latest') {
                send(response, 200, {id: 9, tag_name: 'latest'});
                return;
            }
            if (method === 'GET' && parts[4] === 'tags') {
                send(response, 200, {id: 9, tag_name: parts[5]});
                return;
            }
            if (parts[4]) {
                const id = Number(parts[4]);
                if (method === 'GET') {
                    send(response, 200, {id, tag_name: 'v1'});
                    return;
                }
                if (method === 'PATCH') {
                    send(response, 200, {id, ...body});
                    return;
                }
                if (method === 'DELETE') {
                    send(response, 204);
                    return;
                }
            }
        }
        send(response, 404, {message: 'Not Found'});
    });
    await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve));
    server.unref();
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    fakeGithubUrl = `http://127.0.0.1:${port}`;
    return fakeGithubUrl;
}

export async function stopFakeGithub(): Promise<void> {
    if (!server) return;
    const closing = server;
    server = undefined;
    await new Promise<void>(resolve => closing.close(() => resolve()));
}
