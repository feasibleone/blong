import assert from 'node:assert/strict';
import http from 'node:http';
import type {AddressInfo} from 'node:net';
import test from 'node:test';

import {runShellCommand} from './restFsShellClient.ts';

const start = async (
    handler: (request: http.IncomingMessage, response: http.ServerResponse) => void,
): Promise<{url: string; close: () => Promise<void>}> => {
    const server = http.createServer(handler);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    return {
        url: `http://127.0.0.1:${port}/rpc/fs`,
        close: () => new Promise<void>(resolve => server.close(() => resolve())),
    };
};

test('streams split multi-byte output and returns the exit-status frame code', async () => {
    let seenPath = '';
    let seenAuthorization = '';
    let seenBody = '';
    const server = await start((request, response) => {
        seenPath = request.url ?? '';
        seenAuthorization = String(request.headers.authorization ?? '');
        request.on('data', chunk => {
            seenBody += chunk;
        });
        response.writeHead(200, {'content-type': 'text/event-stream'});
        const frame = Buffer.from(
            'data: {"type":"stdout","data":"héllo 😀\\n"}\n\n' +
                'data: {"type":"stderr","data":"warn\\n"}\n\n' +
                'data: {"type":"exit","code":7}\n\n',
        );
        const emojiStart = frame.indexOf(Buffer.from('😀'));
        response.write(frame.subarray(0, emojiStart + 2));
        setTimeout(() => response.end(frame.subarray(emojiStart + 2)), 5);
    });
    try {
        const chunks: string[] = [];
        const code = await runShellCommand({
            baseUrl: server.url,
            headers: {authorization: 'Bearer test'},
            pod: 'pod-a',
            root: 'suite',
            command: 'run',
            write: text => chunks.push(text),
        });
        assert.equal(code, 7);
        assert.ok(chunks.join('').includes('héllo 😀\r\n'));
        assert.ok(chunks.join('').includes('warn\r\n'));
        assert.equal(seenPath, '/rpc/fs/pod-a/shell');
        assert.equal(seenAuthorization, 'Bearer test');
        assert.deepEqual(JSON.parse(seenBody) as unknown, {root: 'suite', command: 'run'});
    } finally {
        await server.close();
    }
});

test('connection failures report an error and exit non-zero', async () => {
    const chunks: string[] = [];
    const code = await runShellCommand({
        baseUrl: 'http://127.0.0.1:1/rpc/fs',
        pod: 'pod-a',
        root: 'suite',
        command: 'run',
        write: text => chunks.push(text),
    });
    assert.equal(code, 1);
    assert.ok(chunks.join('').includes('Shell request failed'));
});

test('an aborted task ends with the abort status', async () => {
    let closed = false;
    const server = await start((_request, response) => {
        response.writeHead(200, {'content-type': 'text/event-stream'});
        response.write('data: {"type":"stdout","data":"start\\n"}\n\n');
        response.on('close', () => {
            closed = true;
        });
    });
    try {
        const controller = new AbortController();
        setTimeout(() => controller.abort(), 30);
        const chunks: string[] = [];
        const code = await runShellCommand({
            baseUrl: server.url,
            pod: 'pod-a',
            root: 'suite',
            command: 'run',
            signal: controller.signal,
            write: text => chunks.push(text),
        });
        assert.equal(code, 130);
        assert.ok(chunks.join('').includes('start\r\n'));
        await new Promise(resolve => setTimeout(resolve, 50));
        assert.ok(closed);
    } finally {
        await server.close();
    }
});

test('a non-2xx response reports its JSON error instead of assuming success', async () => {
    const server = await start((_request, response) => {
        response.writeHead(403, {'content-type': 'application/json'});
        response.end(JSON.stringify({error: {type: 'gateway.notAllowed', message: 'denied'}}));
    });
    try {
        const chunks: string[] = [];
        const code = await runShellCommand({
            baseUrl: server.url,
            pod: 'pod-a',
            root: 'suite',
            command: 'run',
            write: text => chunks.push(text),
        });
        assert.equal(code, 1);
        assert.ok(chunks.join('').includes('denied'));
    } finally {
        await server.close();
    }
});
