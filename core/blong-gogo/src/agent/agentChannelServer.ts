/**
 * The channel context server a native run starts on the host it works in (`@@D-1160`).
 *
 * A copilot session's own shell inherits the runtime host's environment, not this process's, so
 * `BLONG_CHANNEL_*` cannot be exported into it the way a step engine exports them. What the runtime
 * *does* start with an environment of its own choosing is an MCP stdio server — so the channel
 * travels as one, and the server is the repository's own CLI (`blong-dev mcp channel`), which is the
 * tool that asks for the channel anyway. One binary answers and asks, so producer and consumer cannot
 * drift.
 *
 * The host is not this machine: it runs the checkout at `workspaceRoot` with its own node and its own
 * `blong-dev`. A deployment whose `PATH` does not carry them — an nvm node is only on a login shell's
 * `PATH`, for instance — names the command through `IAgentEngineAccount.contextServer`, which is what
 * that field is for.
 */
import type {IAgentChannelContext} from '@feasibleone/blong/types';

import {AGENT_CHANNEL_CONTEXT_SOCKET, agentChannelEnv} from '@feasibleone/blong/types';

/** The name a session sees the server under, in its tool list and its logs. */
export const AGENT_CHANNEL_MCP_NAME = 'channel';

/** The command that serves the channel: the CLI the run's own tools are. */
export const AGENT_CHANNEL_COMMAND = 'blong-dev';

/** Its arguments: the `mcp` command, and the `channel` verb (`@@D-1160`). */
export const AGENT_CHANNEL_ARGS = ['mcp', 'channel'] as const;

/** How a deployment says where that CLI is, when the runtime's `PATH` does not carry it. */
export interface IAgentContextServer {
    command: string;
    args?: string[];
}

/** Where a server's configuration comes from: the account, and the workspace it starts in. */
export interface IAgentChannelMcpOptions {
    /**
     * The directory the server starts in — the run's workspace, so the socket is bound where a tool
     * walking up from its own directory will find it.
     */
    workspacePath?: string;
    /** The deployment's own command for the server (`IAgentEngineAccount.contextServer`). */
    server?: IAgentContextServer;
}

/**
 * The session's `mcpServers` entry, or undefined when the run has no channel to serve.
 *
 * Pure, so a spec test asserts the configuration rather than a spawned process — the shape
 * `copilotSessionConfig` established. Nothing is spawned here: the runtime spawns it on the host the
 * working directory belongs to, and the channel reaches it as an environment, which is the only thing
 * an MCP stdio server is guaranteed to be given.
 */
export const agentChannelMcpServers = (
    channel: IAgentChannelContext | undefined,
    options: IAgentChannelMcpOptions = {},
): Record<string, unknown> | undefined => {
    const env = agentChannelEnv(channel);
    // The server exists to answer where the run is talking: a session with no conversation has
    // nothing to ask, and the host it carries is not a reason to start one (`@@D-1236`).
    if (!env || (!channel?.conversationId && !channel?.channelName)) return undefined;
    return {
        [AGENT_CHANNEL_MCP_NAME]: {
            type: 'stdio',
            command: options.server?.command ?? AGENT_CHANNEL_COMMAND,
            args: options.server?.args ?? [...AGENT_CHANNEL_ARGS],
            // The socket's name is stated here rather than left to the CLI's default, so one constant
            // names it for the engine and for every tool that asks.
            env: {...env, BLONG_CONTEXT_SOCKET: AGENT_CHANNEL_CONTEXT_SOCKET},
            ...(options.workspacePath && {workingDirectory: options.workspacePath}),
        },
    };
};
