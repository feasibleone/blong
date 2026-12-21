import * as vscode from 'vscode';

import { resolveShellTarget, runShellCommand } from './restFsShellClient';

type RestFsWorkspaceConfig = Record<
    string,
    {
        baseUrl: string;
        headers?: Record<string, string>;
    }
>;

interface RestShellTaskDefinition extends vscode.TaskDefinition {
    type: 'restfs-shell';
    workspace: string;
    command: string;
    /** The pod and root to run in, as `<pod>/<root>` (or `/<pod>/<root>`). */
    target?: string;
    cwd?: string;
}

export class RestShellTaskProvider implements vscode.TaskProvider {
    static readonly taskType = 'restfs-shell';

    constructor(private readonly config: RestFsWorkspaceConfig) {}

    provideTasks(): vscode.ProviderResult<vscode.Task[]> {
        return [];
    }

    resolveTask(task: vscode.Task): vscode.Task | undefined {
        const definition = task.definition as RestShellTaskDefinition;

        if (!definition.workspace || !definition.command) {
            return undefined;
        }

        const execution = new vscode.CustomExecution(async resolvedDefinition => {
            return this.createPseudoterminal(resolvedDefinition as RestShellTaskDefinition);
        });

        return new vscode.Task(
            definition,
            task.scope ?? vscode.TaskScope.Workspace,
            task.name,
            RestShellTaskProvider.taskType,
            execution,
        );
    }

    private createPseudoterminal(definition: RestShellTaskDefinition): vscode.Pseudoterminal {
        const writeEmitter = new vscode.EventEmitter<string>();
        const closeEmitter = new vscode.EventEmitter<void | number>();
        const controller = new AbortController();

        const pty: vscode.Pseudoterminal = {
            onDidWrite: writeEmitter.event,
            onDidClose: closeEmitter.event,
            open: () => {
                void this.runShell(definition, writeEmitter, closeEmitter, controller.signal);
            },
            close: () => {
                controller.abort();
            },
        };

        return pty;
    }

    private async runShell(
        definition: RestShellTaskDefinition,
        writeEmitter: vscode.EventEmitter<string>,
        closeEmitter: vscode.EventEmitter<void | number>,
        signal: AbortSignal,
    ): Promise<void> {
        const workspaceConfig = this.config[definition.workspace];

        if (!workspaceConfig) {
            writeEmitter.fire(`Unknown REST FS workspace: ${definition.workspace}\r\n`);
            closeEmitter.fire(1);
            return;
        }

        try {
            const target = await resolveShellTarget({
                baseUrl: workspaceConfig.baseUrl,
                headers: workspaceConfig.headers,
                target: definition.target,
                signal,
            });
            const code = await runShellCommand({
                baseUrl: workspaceConfig.baseUrl,
                headers: workspaceConfig.headers,
                pod: target.pod,
                root: target.root,
                command: definition.command,
                cwd: definition.cwd,
                signal,
                write: text => writeEmitter.fire(text),
            });
            closeEmitter.fire(code);
        } catch (error) {
            if (signal.aborted) {
                closeEmitter.fire(130);
                return;
            }
            writeEmitter.fire(
                `Shell request failed: ${(error as Error).message}\r\n`,
            );
            closeEmitter.fire(1);
        }
    }
}
