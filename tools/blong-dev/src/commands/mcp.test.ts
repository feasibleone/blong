/**
 * `blong-dev mcp channel`, started the way an agent runtime starts it (`@@D-1160`).
 *
 * The runtime spawns this command on the host the workspace belongs to, with the channel in its
 * environment and the workspace as its directory. What is asserted is the whole contract, spoken
 * with the same SDK client any MCP host would use: the model is offered a `channel_context` tool, and
 * a tool in that workspace gets the same answer off the socket.
 */

import {mkdtempSync, rmSync} from 'node:fs';
import {connect} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'tap';

import {CHANNEL_SOCKET, CHANNEL_TOOL} from '../mcp/channelContext.ts';

/** One question over the socket, retried while the server is still binding it. */
const askSocket = async (
    path: string,
    attempts = 60,
): Promise<Record<string, unknown> | undefined> => {
    for (let attempt = 0; attempt < attempts; attempt++) {
        const answer = await new Promise<Record<string, unknown> | undefined>(resolve => {
            const socket = connect({path});
            let text = '';
            const finish = (value?: Record<string, unknown>): void => {
                socket.destroy();
                resolve(value);
            };
            socket.on('connect', () => socket.write('channel.context\n'));
            socket.on('data', chunk => {
                text += chunk.toString();
                const at = text.indexOf('\n');
                if (at < 0) return;
                try {
                    finish(JSON.parse(text.slice(0, at)) as Record<string, unknown>);
                } catch {
                    finish();
                }
            });
            socket.on('error', () => finish());
        });
        if (answer) return answer;
        await new Promise(resolve => setTimeout(resolve, 25));
    }
    return undefined;
};

test('the channel server offers MCP a tool and tools a socket', async t => {
    const workspace = mkdtempSync(join(tmpdir(), 'blong-channel-'));
    // The CLI's own entry, run by this node: the command the runtime spawns, without depending on this
    // host's `PATH` carrying it.
    const cli = join(import.meta.dirname, '..', 'cli.ts');
    const env: Record<string, string> = {
        ...(process.env as Record<string, string>),
        BLONG_CHANNEL_PLATFORM: 'slack',
        BLONG_CHANNEL_ACCOUNT: 'blong-bot',
        BLONG_CHANNEL_ID: 'C-served',
        BLONG_CHANNEL_NAME: 'plan-served',
        BLONG_CHANNEL_WORKFLOW: 'plan',
    };
    const {Client} = await import('@modelcontextprotocol/sdk/client/index.js');
    const {StdioClientTransport} = await import('@modelcontextprotocol/sdk/client/stdio.js');
    const transport = new StdioClientTransport({
        command: process.execPath,
        args: [cli, 'mcp', 'channel'],
        cwd: workspace,
        env,
    });
    const client = new Client({name: 'blong-dev-test', version: '1.0.0'});
    try {
        await client.connect(transport);
        const listed = await client.listTools();
        t.ok(
            listed.tools.some(tool => tool.name === CHANNEL_TOOL),
            'the model is offered the channel as a tool',
        );
        const called = (await client.callTool({name: CHANNEL_TOOL, arguments: {}})) as {
            content?: Array<{type: string; text?: string}>;
        };
        const text = called.content?.find(part => part.type === 'text')?.text ?? '{}';
        const served = JSON.parse(text) as {
            context?: {conversationId?: string; workflow?: string};
            socket?: string;
        };
        t.equal(served.context?.conversationId, 'C-served', 'the tool answers with the channel');
        t.equal(served.context?.workflow, 'plan', 'and the workflow the channel was made for');
        t.equal(served.socket, join(workspace, CHANNEL_SOCKET), 'and says where to ask for it');

        const asked = await askSocket(join(workspace, CHANNEL_SOCKET));
        t.equal(asked?.['conversationId'], 'C-served', 'a tool that asks learns the channel id');
        t.equal(asked?.['channelName'], 'plan-served', 'and the name a person sees');
        t.ok(asked?.['servedAt'], 'stamped, so a caller can tell a live answer from an old one');
    } finally {
        await client.close();
        rmSync(workspace, {recursive: true, force: true});
    }
    t.end();
});
