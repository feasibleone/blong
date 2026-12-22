import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {adapter} from '@feasibleone/blong';

export interface IWorkspaceConfig {
    root?: string;
    template?: string;
    shell?: {
        enabled?: boolean;
        timeoutMs?: number;
        maxOutputBytes?: number;
        env?: Record<string, string>;
    };
}

export const runtimeWorkspaceRoot = join(
    tmpdir(),
    `blong-int-runtime-workspace-${process.pid}`,
);

export default adapter<IWorkspaceConfig>(() => ({
    extends: 'adapter.workspace',
    activation: {
        default: {
            namespace: 'workspace',
            root: runtimeWorkspaceRoot,
            shell: {enabled: true, timeoutMs: 30_000},
        },
        integration: {
            shell: {enabled: true, timeoutMs: 30_000},
        },
    },
}));
