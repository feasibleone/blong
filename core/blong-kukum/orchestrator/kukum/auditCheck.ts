import {library} from '@feasibleone/blong';
import type {IRegistry} from '@feasibleone/blong/types';

import type {PrimitiveHost} from '../../engine.ts';
import {
    diagnoseFor,
    type DiagnosticReport,
    type KukumLibContext,
    type OperationParams,
} from '../../operation.ts';
import {PRIMITIVES} from '../../primitives/index.ts';

export interface AuditCheckResult {
    target: string;
    messages: string[];
    diagnostics?: DiagnosticReport;
}

/** Extract the root-relative path a message opens with, when it names one. */
function pathOf(message: string): string | undefined {
    const match = /^([^\s:]+\.(?:[mc]?[tj]sx?|sql))\b/i.exec(message.trim());
    return match?.[1]?.replace(/^\.\//, '');
}

/** Run every descriptor's audit over `root`, deduplicate the findings and lint the files named. */
export async function runAuditCheck(
    host: PrimitiveHost,
    params: OperationParams,
    registry?: IRegistry,
    diagnoseFn: typeof diagnoseFor = diagnoseFor,
): Promise<AuditCheckResult> {
    const root = host.resolve(params.target ?? '.');
    const messages: string[] = [];
    const seen = new Set<string>();
    const paths = new Set<string>();
    for (const descriptor of PRIMITIVES) {
        if (!descriptor.audit) continue;
        const found = (await descriptor.audit({host, root})) ?? [];
        for (const message of found) {
            if (seen.has(message)) continue;
            const path = pathOf(message);
            if (path && paths.has(path)) continue;
            seen.add(message);
            messages.push(message);
            if (path) paths.add(path);
        }
    }
    void registry;
    const diagnostics = await diagnoseFn(host, root, [...paths]);
    return {target: params.target ?? '.', messages, diagnostics};
}

/** `kukum.audit.check` — the whole-tree conformance gate. */
export default library(
    () =>
        async function auditCheck(
            this: KukumLibContext,
            params: OperationParams = {},
        ): Promise<AuditCheckResult> {
            return runAuditCheck(this.platform, params, this.registry);
        },
);
