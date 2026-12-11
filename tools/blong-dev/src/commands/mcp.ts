/**
 * `blong-dev mcp` — the servers an agent run starts for its own session.
 *
 * `channel` is the only one so far, and it exists because a copilot session's shell runs on the
 * runtime host with that host's environment: the realm cannot export `BLONG_CHANNEL_*` into it, but
 * it can name an MCP server for the runtime to start, and an MCP server *is* given an environment and
 * a working directory (`@@D-1160`). The same command then serves that channel on a socket, which is
 * what every other tool in this CLI asks (`@@D-1159`).
 *
 * Nothing is written to stdout but the protocol: the runtime reads it as JSON-RPC, so a banner here
 * would be a parse error there.
 */

import {serveChannelContext} from '../mcp/channelContext.ts';
import {usageHint} from '../usage.ts';
import {UsageError} from '../utils/usageError.ts';

/** The verbs {@link usageHint} may name when a call fails. */
const MCP_VERBS = new Set(['channel']);

export async function mcp(args: string[]): Promise<void> {
    const [verb] = args;
    try {
        if (verb === undefined) throw new UsageError('name a server to serve');
        if (!MCP_VERBS.has(verb)) throw new UsageError(`unknown verb "${verb}"`);
        await serveChannelContext();
    } catch (error) {
        if (!(error instanceof UsageError)) throw error;
        const hintVerb = verb !== undefined && MCP_VERBS.has(verb) ? verb : undefined;
        process.stderr.write(`blong-dev mcp: ${error.message}\n${usageHint('mcp', hintVerb)}\n`);
        process.exitCode = 1;
    }
}
