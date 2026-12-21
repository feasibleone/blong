/**
 * `fs/fsConfig.ts` — the realm's settings and the pure checks over them.
 *
 * The settings a deployment writes live under `fs.fsDispatch` (the dispatch port that owns the
 * namespace), following the rule `@@F-641`: a handler reads the block of the port it answered on.
 * A group's own slice (`fs.fs`) is also honoured and the port's block wins over it, the way the
 * blob realm merges its slices. The defaults are repeated here so a handler on a port whose config
 * never merged still answers with sane values.
 */
import {isAbsolute} from 'node:path';

export interface IFsShellSettings {
    /** Whether `fs.fs.shell` may run a command at all. */
    enabled: boolean;
    /** How long one command may run before it is killed. */
    timeoutMs: number;
    /** How much combined stdout/stderr one command may produce. */
    maxOutputBytes: number;
}

export interface IFsSettings {
    /** Whether the realm serves anything useful at all; false in production. */
    enabled: boolean;
    /** Named roots; every request is confined to the root it names. */
    roots: Record<string, string>;
    /** The largest body a read or write may stream, in bytes. */
    maxFileSize: number;
    /** The target pod's gateway port, used by the Kubernetes pod proxy. */
    gatewayPort: number;
    /** Which pods may be targeted. */
    targetScope: string;
    /** Shell settings. */
    shell: IFsShellSettings;
    /** The namespace suite pods live in; the cluster adapter falls back to `BLONG_NAMESPACE`. */
    namespace?: string;
    /** The node this process runs on, reported by `fs.fs.info` when configured. */
    nodeName?: string;
    /** The label selector that names a pod carrying the fs realm. */
    podSelector?: string;
}

/** The framework package inside the image: a hot fix may edit the runtime itself. */
export const FS_GOGO_ROOT = '/opt/blong/common/deploy/core/blong-gogo';
/** The suite artifact volume every suite process mounts. */
export const FS_SUITE_ROOT = '/opt/deploy/suite';
/** The label every process carrying the companion realm gets. */
export const FS_POD_SELECTOR = 'blong.feasible.one/namespace-fs=true';

export const FS_DEFAULTS: IFsSettings = {
    enabled: false,
    roots: {suite: FS_SUITE_ROOT, gogo: FS_GOGO_ROOT},
    maxFileSize: 52_428_800,
    gatewayPort: 8080,
    targetScope: 'suite',
    shell: {enabled: false, timeoutMs: 600_000, maxOutputBytes: 5_242_880},
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
    Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const mergeRoots = (...sources: Array<unknown>): Record<string, string> => {
    const roots: Record<string, string> = {suite: FS_SUITE_ROOT, gogo: FS_GOGO_ROOT};
    for (const source of sources) {
        if (!isRecord(source)) continue;
        for (const [alias, path] of Object.entries(source)) {
            if (typeof path === 'string') roots[alias] = path;
        }
    }
    return roots;
};

const mergeShell = (...sources: Array<unknown>): IFsShellSettings => {
    const shell: IFsShellSettings = {...FS_DEFAULTS.shell};
    for (const source of sources) {
        if (!isRecord(source)) continue;
        if (typeof source.enabled === 'boolean') shell.enabled = source.enabled;
        if (typeof source.timeoutMs === 'number') shell.timeoutMs = source.timeoutMs;
        if (typeof source.maxOutputBytes === 'number') shell.maxOutputBytes = source.maxOutputBytes;
    }
    return shell;
};

/**
 * Shape the settings from a group slice (`fs.fs`) and the port's block (`fs.fsDispatch`), the port
 * winning because it is the more specific statement.
 */
export function fsSettings(
    config?: Partial<IFsSettings> | Record<string, unknown>,
    port?: Partial<IFsSettings> | Record<string, unknown>,
): IFsSettings {
    const group = isRecord(config) ? config : {};
    const own = isRecord(port) ? port : {};
    const pick = (key: keyof IFsSettings): unknown => own[key] ?? group[key];
    return {
        enabled: pick('enabled') === true,
        roots: mergeRoots(group.roots, own.roots),
        maxFileSize:
            typeof pick('maxFileSize') === 'number'
                ? (pick('maxFileSize') as number)
                : FS_DEFAULTS.maxFileSize,
        gatewayPort:
            typeof pick('gatewayPort') === 'number'
                ? (pick('gatewayPort') as number)
                : FS_DEFAULTS.gatewayPort,
        targetScope:
            typeof pick('targetScope') === 'string'
                ? (pick('targetScope') as string)
                : FS_DEFAULTS.targetScope,
        shell: mergeShell(group.shell, own.shell),
        ...(typeof pick('namespace') === 'string' && {namespace: pick('namespace') as string}),
        ...(typeof pick('nodeName') === 'string' && {nodeName: pick('nodeName') as string}),
        ...(typeof pick('podSelector') === 'string' && {
            podSelector: pick('podSelector') as string,
        }),
    };
}

const ROOT_ALIAS = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** One thing wrong with the settings, as a sentence. */
export function fsConfigIssues(settings: IFsSettings): string[] {
    const issues: string[] = [];
    const roots = settings.roots;
    if (!roots || Object.keys(roots).length === 0) {
        issues.push('roots: at least one named root is required');
    } else {
        for (const [alias, path] of Object.entries(roots)) {
            if (
                !ROOT_ALIAS.test(alias) ||
                alias === '.' ||
                alias === '..' ||
                alias.includes('/') ||
                alias.includes('\\') ||
                alias.includes('..')
            ) {
                issues.push(
                    `roots: root alias "${alias}" must be a single word without a separator or traversal segment`,
                );
            }
            if (typeof path !== 'string' || !isAbsolute(path)) {
                issues.push(`roots.${alias}: expected an absolute directory path, found "${path}"`);
            }
        }
    }
    if (!(settings.maxFileSize > 0) || !Number.isFinite(settings.maxFileSize)) {
        issues.push(`maxFileSize: expected a positive number, found ${settings.maxFileSize}`);
    }
    if (
        !Number.isInteger(settings.gatewayPort) ||
        settings.gatewayPort < 1 ||
        settings.gatewayPort > 65535
    ) {
        issues.push(`gatewayPort: expected a TCP port, found ${settings.gatewayPort}`);
    }
    if (!settings.targetScope) {
        issues.push('targetScope: expected a non-empty value');
    }
    if (!(settings.shell.timeoutMs > 0) || !Number.isFinite(settings.shell.timeoutMs)) {
        issues.push(
            `shell.timeoutMs: expected a positive number, found ${settings.shell.timeoutMs}`,
        );
    }
    if (!(settings.shell.maxOutputBytes > 0) || !Number.isFinite(settings.shell.maxOutputBytes)) {
        issues.push(
            `shell.maxOutputBytes: expected a positive number, found ${settings.shell.maxOutputBytes}`,
        );
    }
    return issues;
}

/** Throw when the settings cannot describe a usable filesystem. */
export function fsValidateSettings(settings: IFsSettings): void {
    const issues = fsConfigIssues(settings);
    if (issues.length) throw new Error(`fs configuration is invalid:\n  ${issues.join('\n  ')}`);
}
