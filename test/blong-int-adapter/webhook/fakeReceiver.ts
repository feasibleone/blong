import {createServer, type IncomingMessage, type Server, type ServerResponse} from 'node:http';

export interface IFakeReceiverCall {
    method: string;
    path: string;
    body: unknown;
    headers: Record<string, string | string[] | undefined>;
}

export const viberReceiverState: {calls: IFakeReceiverCall[]} = {calls: []};

export let viberFakeUrl = '';

let server: Server | undefined;

const readBody = (request: IncomingMessage): Promise<string> =>
    new Promise(resolve => {
        let body = '';
        request.on('data', chunk => {
            body += chunk.toString();
        });
        request.on('end', () => resolve(body));
    });

const send = (response: ServerResponse, status: number, body: unknown): void => {
    response.statusCode = status;
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify(body));
};

export async function startFakeViberReceiver(): Promise<string> {
    server = createServer(async (request, response) => {
        const raw = await readBody(request);
        let body: unknown = raw;
        try {
            body = raw ? (JSON.parse(raw) as unknown) : undefined;
        } catch {
            // keep raw text
        }
        const path = request.url ?? '/';
        viberReceiverState.calls.push({
            method: request.method ?? 'POST',
            path,
            body,
            headers: request.headers,
        });
        if (path.endsWith('/set_webhook')) {
            send(response, 200, {status: 0, status_message: 'ok'});
            return;
        }
        if (path.endsWith('/send_message')) {
            const receiver = (body as {receiver?: string} | undefined)?.receiver;
            send(
                response,
                200,
                receiver === 'refuse'
                    ? {status: 5, status_message: 'refused by fake'}
                    : {status: 0, status_message: 'ok', message_token: 1001},
            );
            return;
        }
        if (path.endsWith('/edit_message')) {
            send(response, 200, {status: 0, status_message: 'ok'});
            return;
        }
        send(response, 404, {status: 1, status_message: 'not found'});
    });
    await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve));
    server.unref();
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    viberFakeUrl = `http://127.0.0.1:${port}/pa/`;
    return viberFakeUrl;
}

export async function stopFakeViberReceiver(): Promise<void> {
    if (!server) return;
    const closing = server;
    server = undefined;
    await new Promise<void>(resolve => closing.close(() => resolve()));
}
