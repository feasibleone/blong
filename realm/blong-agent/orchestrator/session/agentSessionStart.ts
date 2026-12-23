import {randomUUID} from 'node:crypto';

import {handler, type IMeta} from '@feasibleone/blong';

import {agentSettings, type IAgentDispatchPort} from '../../source/settings.ts';
import {sessionRunDetached, type ISessionRunPorts} from './sessionRunDetached.ts';

/**
 * `agent.session.start` — open a session from a person's own prompt, and run it.
 *
 * This is the one write the New page makes (`@@D-1054`). A ticket session is opened by a claim, which
 * also takes the ticket out of the pool; a session a person starts has no pool to take from, so the
 * row, the workspace and the engine account are decided here instead:
 *
 * - the engine account is the caller's (`engineAccount`) or the deployment's default, and the mode
 *   comes from the account unless the caller names one;
 * - the workspace is the account's own root when the runtime host owns it (a `copilot` account),
 *   else a directory prepared under the new session's id — the same rule a claim applies (`@@D-978`);
 * - the prompt becomes the session's title, so the browse page has a row to name before the run has
 *   produced a word.
 *
 * The run is **detached**: `agent.session.start` answers with the row as soon as it exists, and the
 * loop reports through the same telemetry the Open page watches. A request that awaits a real task
 * would hold an HTTP connection for minutes; a session that finishes marks itself `done` (or
 * `failed`) from the same detached promise.
 *
 * A ticket may be named (`ticketId`/`ticketTitle`), which is the seam a ticket-initiated session
 * uses: the row then says `source: 'issue'` — a GitHub-issue ticket is not the task adapter's, so it
 * is never released here — and a second click on an issue that already has an open session answers
 * that session instead of opening a second one. The claiming itself belongs to the skill, not to this
 * handler (`@@D-1054`).
 */
export interface IAgentSessionStartParams {
    /** What the person asked for; it becomes the session's title and its opening turn. */
    prompt: string;
    /** The active issue a session is initiated on top of, when one is. */
    ticketId?: string;
    ticketTitle?: string;
    personaId?: string;
    /** The engine instance and the account inside it; absent uses the deployment's. */
    engineAdapter?: string;
    engineAccount?: string;
    engineMode?: 'step' | 'native';
}

/** The statuses an issue's session may be continued rather than opened again. */
const OPEN = new Set(['claimed', 'running', 'awaiting', 'suspended', 'stopped']);

/** The first line of a prompt as a title, shortened to what the column holds. */
const titleOf = (prompt: string): string => {
    const line =
        prompt
            .split('\n')
            .map(part => part.trim())
            .find(part => part.length > 0) ?? 'Prompt session';
    return line.length > 120 ? `${line.slice(0, 117)}…` : line;
};

export default handler(
    ({
        handler: {
            'db/agentSessionAdd': agentSessionAdd,
            'db/agentSessionFind': agentSessionFind,
            'db/agentSessionEdit': agentSessionEdit,
            'db/agentEventAdd': agentEventAdd,
            'db/agentEventFind': agentEventFind,
            workspaceRepoPrepare,
            engineAccountCheck,
            agentSessionRun,
        },
        errors: {errorAgentEngineAccountMissing, errorAgentEngineFailed},
    }) => ({
        async agentSessionStart(
            params: IAgentSessionStartParams,
            $meta: IMeta,
        ): Promise<{session?: Record<string, unknown>; existing?: boolean}> {
            const port = this as unknown as IAgentDispatchPort;
            const settings = agentSettings(port.config);
            const text = String(params.prompt ?? '').trim();
            const account = params.engineAccount?.trim() || settings.engineAccount;
            if (!account) throw errorAgentEngineAccountMissing();
            // The account is the worker (`@@D-1236`): one session at a time per account, and the same
            // value a plan claim names as its host. The pod's own name is not an identity, because the
            // next rollout changes it.
            const workerId = account;
            const ticketId = params.ticketId?.trim() || undefined;
            // An issue already being worked is continued rather than opened twice: two clicks are a
            // person asking to see the work, not to start a second one (`@@D-1054`).
            if (ticketId) {
                const found = (await agentSessionFind({ticketId, limit: 10}, $meta)) as {
                    sessions?: Array<Record<string, unknown>>;
                };
                const open = (found.sessions ?? []).find(candidate =>
                    OPEN.has(String(candidate.status ?? '')),
                );
                if (open) return {session: open, existing: true};
            }
            const checked = (await engineAccountCheck({account}, $meta)) as {
                reachable?: boolean;
                kind?: string;
                mode?: string;
                workspaceRoot?: string;
                modelName?: string;
                error?: string;
            };
            if (checked.reachable === false)
                throw errorAgentEngineFailed({
                    engineAccount: account,
                    reason: checked.error ?? 'the account is not reachable from this process',
                });
            const sessionId = randomUUID();
            // The runtime host owns this directory and clones into it, so it is the workspace
            // itself; a local account gets a directory prepared under the session's own id — the
            // workspace adapter names what it prepares `ticketId`, and a session id serves as one
            // (`@@D-978`).
            const remoteRoot = checked.workspaceRoot?.replace(/\/+$/, '');
            const prepared = remoteRoot
                ? {workspacePath: remoteRoot}
                : ((await workspaceRepoPrepare({ticketId: ticketId ?? sessionId}, $meta)) as {
                      workspacePath: string;
                      baseCommit?: string;
                  });
            const added = (await agentSessionAdd(
                {
                    sessionId,
                    // The column is `NOT NULL` in every database that predates prompt sessions
                    // (a schema sync adds columns rather than relaxing one), and the chat realm
                    // already stands its conversation key in for the ticket. A prompt session's own
                    // id is the workspace key its tools address, so it serves here too; `source`
                    // is what says this row has no ticket to release (`@@D-1054`).
                    ticketId: ticketId ?? sessionId,
                    ticketTitle: params.ticketTitle?.trim() || titleOf(text),
                    // A GitHub issue is not the task adapter's ticket, so a run must never try to
                    // release it: the source is the statement that decides that (`@@D-1054`).
                    source: ticketId ? 'issue' : 'prompt',
                    ...(params.personaId && {personaId: params.personaId}),
                    status: 'running',
                    engineAdapter: params.engineAdapter ?? settings.engineAdapter,
                    engineAccount: account,
                    engineMode: params.engineMode ?? checked.mode ?? 'step',
                    // What answered the session, when the account names it: a header that said
                    // nothing left a reader unable to tell one model's trouble from another's
                    // (`@@T-854`).
                    ...(checked.modelName && {modelName: checked.modelName}),
                    workerId,
                    workspacePath: prepared.workspacePath,
                    workspaceKind: remoteRoot ? 'remote' : 'local',
                    ...(prepared.baseCommit && {baseCommit: prepared.baseCommit}),
                },
                $meta,
            )) as {session: Record<string, unknown>};
            port.signal?.agentSessionStarted?.({sessionId, workerId});
            // The run owns the session from here: the caller has a row to open and a feed to watch,
            // and the detached promise is what moves the row out of `running`.
            sessionRunDetached(
                {
                    run: agentSessionRun as unknown as ISessionRunPorts['run'],
                    edit: agentSessionEdit as unknown as ISessionRunPorts['edit'],
                    record: async (recordParams, recordMeta) => {
                        const known = (await agentEventFind(
                            {sessionId: recordParams.sessionId, limit: 500},
                            recordMeta,
                        )) as {events?: unknown[]};
                        await agentEventAdd(
                            {
                                eventId: randomUUID(),
                                sessionId: recordParams.sessionId,
                                sequence: (known.events?.length ?? 0) + 1,
                                kind: recordParams.kind,
                                payloadJSON:
                                    recordParams.payload === undefined
                                        ? undefined
                                        : JSON.stringify(recordParams.payload).slice(0, 8000),
                            },
                            recordMeta,
                        );
                    },
                },
                {sessionId, workerId, prompt: text, claim: true},
                $meta,
                port,
            );
            return {session: added.session};
        },
    }),
);
