import type {IMeta} from '@feasibleone/blong';
import {stat} from 'node:fs/promises';

import {
    fsForward,
    fsHandlerSettings,
    fsHeadersOf,
    fsLocalPod,
    fsMapError,
    fsOperationPath,
    fsRequireEnabled,
    fsRequireTarget,
} from '../../fs/fsDispatch.ts';
import {FsError, fsResolvePath} from '../../fs/fsPath.ts';
import {fsSseFrames} from '../../fs/fsForward.ts';
import {fsShellRun, type IFsShellFrame} from '../../fs/fsShell.ts';
import {handler} from './handlerGroup.ts';

/**
 * `fs.fs.shell` — run a bounded shell command and stream its output.
 *
 * The route streams through the gateway (`stream: {encrypt: false}`), so `$meta.abort` fires when
 * the reader goes away and the child's process group is killed. A remote target is forwarded with
 * `Accept: text/event-stream`; its SSE frames are parsed and re-yielded so the front gateway encodes
 * each frame once in its own stream.
 */
const SHELL_ACTION = 'fs.fs.shell'.replace(/\./g, '').toLowerCase();

export default handler(({errors, config, handler: {k8sPodFind, k8sPodProxy}}) => ({
    async fsFsShell(
        params: {pod: string; root: string; command: string; cwd?: string},
        $meta: IMeta,
    ): Promise<AsyncIterable<IFsShellFrame>> {
        const settings = fsHandlerSettings(config, this);
        fsRequireEnabled(errors, settings);
        if (!settings.shell.enabled) throw errors['fs.shellDisabled']();
        const actions = ($meta.auth as {actions?: string[]} | undefined)?.actions;
        if (Array.isArray(actions) && !actions.includes(SHELL_ACTION)) {
            throw errors['fs.shellDenied']();
        }
        if (!params.command || typeof params.command !== 'string') {
            throw errors['fs.invalidRequest']({params: {reason: 'command is required'}});
        }
        const pod = params.pod;
        const local = fsLocalPod();
        if (pod === local) {
            let cwd: string;
            try {
                const resolved = await fsResolvePath(
                    settings.roots,
                    params.root,
                    params.cwd ?? '',
                );
                const stats = await stat(resolved.path);
                if (!stats.isDirectory()) {
                    throw new FsError('FS_INVALID_PATH', 'cwd is not a directory');
                }
                cwd = resolved.path;
            } catch (error) {
                fsMapError(errors, error, {root: params.root, path: params.cwd ?? ''});
            }
            this.log?.info?.(
                {
                    audit: 'fs.shell',
                    pod,
                    root: params.root,
                    cwd,
                    command: params.command,
                    actorId: ($meta.auth as {actorId?: string | number} | undefined)?.actorId,
                    sessionId: ($meta.auth as {sessionId?: string} | undefined)?.sessionId,
                },
                'fs shell command',
            );
            return fsShellRun({
                command: params.command,
                cwd,
                timeoutMs: settings.shell.timeoutMs,
                maxOutputBytes: settings.shell.maxOutputBytes,
                ...($meta.abort && {signal: $meta.abort}),
            });
        }
        await fsRequireTarget(errors, k8sPodFind, settings, pod, $meta);
        const body = Buffer.from(
            JSON.stringify({
                root: params.root,
                command: params.command,
                ...(params.cwd !== undefined && {cwd: params.cwd}),
            }),
            'utf8',
        );
        const response = await fsForward(
            errors,
            k8sPodProxy,
            settings,
            {
                pod,
                method: 'POST',
                path: fsOperationPath(pod, 'shell'),
                headers: {
                    ...fsHeadersOf($meta),
                    'content-type': 'application/json',
                    accept: 'text/event-stream',
                },
                body,
                ...($meta.abort && {signal: $meta.abort}),
            },
            $meta,
        );
        if (response.statusCode !== 200) {
            const chunks: Buffer[] = [];
            let total = 0;
            for await (const chunk of response.stream as AsyncIterable<Buffer>) {
                chunks.push(chunk);
                total += chunk.length;
                if (total >= 4096) {
                    response.stream.destroy();
                    break;
                }
            }
            const reason = Buffer.concat(chunks).toString('utf8').slice(0, 500);
            throw errors['fs.forwardFailed']({
                params: {pod, reason: reason || `target answered ${response.statusCode}`},
            });
        }
        return fsSseFrames(response.stream) as unknown as AsyncIterable<IFsShellFrame>;
    },
}));
