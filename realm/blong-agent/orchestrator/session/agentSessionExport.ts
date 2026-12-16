import {
    copilotSessionFilename,
    copilotSessionMarkdown,
    type ICopilotEvent,
} from '@feasibleone/blong-lib/copilotSession';
import {handler, type IMeta} from '@feasibleone/blong';

/**
 * `agent.session.export` — a native Copilot session's event log as a conversation-only Markdown
 * document (`@@D-1268`).
 *
 * The row names the runtime account and the runtime's own session id; the log is read through the
 * engine adapter without running a turn (`@@D-1264`), and the renderer in `core/blong-lib` is the
 * same one the CLI calls. A step session or a non-copilot engine has no runtime JSONL to export, and
 * is refused with a typed error rather than an empty document.
 */
export interface IAgentSessionExportParams {
    sessionId: string;
}

export default handler(
    ({
        handler: {
            'db/agentSessionGet': agentSessionGet,
            engineAccountCheck,
            engineSessionEvents,
        },
        errors: {
            errorAgentSessionNotFound,
            errorAgentSessionExportUnsupported,
            errorAgentEngineFailed,
        },
    }) => ({
        async agentSessionExport(
            params: IAgentSessionExportParams,
            $meta: IMeta,
        ): Promise<{filename: string; content: string; contentType: string; sessionId: string}> {
            const found = (await agentSessionGet({sessionId: params.sessionId}, $meta)) as {
                session?: Record<string, unknown>;
            };
            const row = found.session;
            if (!row) throw errorAgentSessionNotFound({sessionId: params.sessionId});

            const engineMode = String(row.engineMode ?? '');
            if (engineMode !== 'native')
                throw errorAgentSessionExportUnsupported({
                    sessionId: params.sessionId,
                    reason: `the session runs in ${engineMode || 'an unknown'} mode; only native sessions have a Copilot JSONL log`,
                });
            const engineSessionId = String(row.engineSessionId ?? '');
            if (engineSessionId === '')
                throw errorAgentSessionExportUnsupported({
                    sessionId: params.sessionId,
                    reason: 'the session has no engine session id yet',
                });
            const account = String(row.engineAccount ?? '');
            const checked = (await engineAccountCheck({account}, $meta)) as {
                reachable?: boolean;
                kind?: string;
                mode?: string;
                error?: string;
            };
            if (checked?.kind !== 'copilot')
                throw errorAgentSessionExportUnsupported({
                    sessionId: params.sessionId,
                    reason: `engine account ${account || '(none)'} is ${checked?.kind ?? 'unavailable'}, not a copilot runtime`,
                });
            if (checked.reachable === false)
                throw errorAgentEngineFailed({
                    engineAccount: account,
                    reason: String(checked.error ?? 'the copilot runtime is not reachable'),
                });

            const read = (await engineSessionEvents(
                {account, engineSessionId},
                $meta,
            )) as {events?: ICopilotEvent[]};
            const content = copilotSessionMarkdown(read.events ?? [], {
                sessionId: String(row.sessionId ?? params.sessionId),
                title:
                    typeof row.ticketTitle === 'string' && row.ticketTitle !== ''
                        ? row.ticketTitle
                        : undefined,
                modelName: typeof row.modelName === 'string' ? row.modelName : undefined,
                workerId: typeof row.workerId === 'string' ? row.workerId : undefined,
                workspacePath:
                    typeof row.workspacePath === 'string' ? row.workspacePath : undefined,
                status: typeof row.status === 'string' ? row.status : undefined,
            });
            return {
                filename: copilotSessionFilename(String(row.sessionId ?? params.sessionId)),
                content,
                contentType: 'text/markdown; charset=utf-8',
                sessionId: params.sessionId,
            };
        },
    }),
);
