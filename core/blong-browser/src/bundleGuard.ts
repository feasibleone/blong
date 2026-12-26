/**
 * The browser bundle's forbidden-module inventory and the build-only Vite guard.
 *
 * A portal build must stay free of server-only modules, node-only tooling, tests and Storybook
 * stories. The inventory lives here so `browserBundle.test.ts` and the Vite build plugin that
 * `defineBlongViteConfig` installs enforce the same rules; the plugin's failure prints the import
 * chain that reached the offending module (D-1411).
 */

import type {Plugin} from 'vite';

/** Modules that must never be reachable from a browser entry. */
export const SERVER_ONLY: Array<[RegExp, string]> = [
    [
        /\/blong-gogo\/src\/(RpcServer|Gateway|ApiGateway|RestFs|SystemDebug|Mcp|tls|swagger|static|template-files|Watch)\.ts$/,
        'a blong-gogo module the browser platform never loads',
    ],
    [
        /\/blong-gogo\/src\/(codec\/server|adapter\/server)\.ts$/,
        'the node half of a codec or adapter pair',
    ],
    [/\/semantic-log\/src\/service\//, 'the semantic-log HTTP service'],
    [
        /^blong-allure$|\/blong-allure\//,
        'the Allure reporting integration, which writes result files',
    ],
    [
        /@sinclair\/typebox-codegen/,
        'the server-only schema code generator the watcher loads',
    ],
    [
        /^(?:fastify|avvio|find-my-way|light-my-request|fastify-plugin)(?:@|$)|^@fastify\//,
        'the fastify server stack',
    ],
    [
        /^(?:cacache|ssri|fs-minipass)(?:@|$)|^@npmcli\//,
        'the on-disk log cache',
    ],
    [/^(?:got|http2-wrapper|cacheable-request)(?:@|$)/, 'a node HTTP client'],
    [
        /^@(?:kubernetes|octokit|slack|modelcontextprotocol|hono)\//,
        'a server integration',
    ],
    [/^(?:chokidar|tap)(?:@|$)/, 'node-only tooling'],
    [/^storybook(?:@|$)|^@storybook\//, 'the Storybook UI tooling'],
    [/\.stories\.[cm]?[jt]sx?$/, 'a Storybook story module'],
    [/\.(?:test|play)\.[cm]?[jt]sx?$/, 'a test or Playwright module'],
];

/**
 * The node builtins a browser build is allowed to need, and the only modules allowed to need
 * them. A pair that is not listed fails on purpose: that is how an unseen node-only dependency
 * announces itself, even when the builtin it drags in happens to be one of these.
 */
export const ALLOWED_BUILTINS: Record<string, {importers: RegExp[]; reason: string}> = {
    assert: {
        importers: [/\/blong-gogo\/src\/Registry\.ts$/, /\/blong-chain\/index\.ts$/],
        reason: 'invariants in the layer registry and in the EIP chain',
    },
    crypto: {
        importers: [
            /\/blong-lib\/secret\.ts$/,
            /\/blong-fn\/secret\.ts$/,
            /\/blong-mle\/src\/crypto\.ts$/,
        ],
        reason:
            'the sealed-value pair and the MLE codec: both are shared through modules the browser ' +
            'bundles (`blong-config`, a codec) and each touches the builtin only inside a function ' +
            'a browser never calls — `secret.ts` imports it as a namespace for exactly that reason',
    },
    events: {
        importers: [/\/blong-chain\/index\.ts$/],
        reason: 'the EIP chain is an event emitter',
    },
    'dns/promises': {
        importers: [/\/@apidevtools\/json-schema-ref-parser\//],
        reason:
            'reached through ApiSchema; json-schema-ref-parser only calls the dynamic dns import ' +
            'after its browser guard (no `window`), so a browser never evaluates it',
    },
    path: {
        importers: [/\/@apidevtools\/json-schema-ref-parser\//],
        reason: 'reached through ApiSchema, which validates schemas in the browser',
    },
    test: {
        importers: [/\/blong-gogo\/src\/chain\.ts$/],
        reason: 'the EIP chain wires a runner',
    },
    util: {
        importers: [/\/@apidevtools\/swagger-parser\//, /\/blong-mle\/src\/crypto\.ts$/],
        reason: 'the same two modules as above use it for formatting',
    },
};

export const BUNDLE_GUARD_PLUGIN = 'blong-bundle-guard';

export interface IModuleEdges {
    imported: readonly string[];
    dynamic: readonly string[];
}

export type ModuleGraph = ReadonlyMap<string, IModuleEdges>;

export interface IGuardFinding {
    kind: 'forbidden-module' | 'unexpected-builtin';
    module: string;
    reason: string;
    chain: string[];
}

/** Third-party package of a module id, or the first-party package name. */
export const packageOf = (id: string): string =>
    id.split('/.pnpm/')[1]?.split('/')[0]?.replace(/\+/g, '/') ??
    /\/blong\/(?:core|realm|suite|demo|test|tools)\/([^/]+)\//.exec(id)?.[1] ??
    id;

/**
 * `__vite-browser-external:node:assert` -> `assert`: a node builtin vite had to
 * replace, because something in the graph imports it.
 */
export const builtinOf = (id: string): string | undefined =>
    /__vite-browser-external:(?:node:)?(.+)$/.exec(id)?.[1];

/** The reason a module id is forbidden, matching either its package or its full id. */
export const forbiddenModuleReason = (id: string): string | undefined => {
    const candidates = [packageOf(id), id];
    for (const [pattern, reason] of SERVER_ONLY) {
        if (candidates.some(candidate => pattern.test(candidate))) return reason;
    }
    return undefined;
};

/** Everyone who imports a module, straight from the graph. */
export const importersOf = (modules: ModuleGraph, target: string): string[] =>
    [...modules]
        .filter(
            ([, edges]) =>
                edges.imported.includes(target) || edges.dynamic.includes(target),
        )
        .map(([id]) => id);

/** How the graph reached a module, from an entry through importers. */
export const chainTo = (
    modules: ModuleGraph,
    target: string,
    entries: readonly string[],
): string[] => {
    const parents = new Map<string, string | null>();
    const queue: string[] = [];
    for (const entry of entries) {
        if (!parents.has(entry)) {
            parents.set(entry, null);
            queue.push(entry);
        }
    }
    while (queue.length > 0) {
        const current = queue.shift() as string;
        if (current === target) {
            const path: string[] = [];
            for (let node: string | null = current; node; node = parents.get(node) ?? null) {
                path.unshift(node);
            }
            return path;
        }
        const edges = modules.get(current);
        for (const next of [...(edges?.imported ?? []), ...(edges?.dynamic ?? [])]) {
            if (!parents.has(next)) {
                parents.set(next, current);
                queue.push(next);
            }
        }
    }
    return [target];
};

/** Run the forbidden-module and allowed-builtin checks over one module graph. */
export const checkModuleGraph = (
    modules: ModuleGraph,
    entries: readonly string[],
): IGuardFinding[] => {
    const findings: IGuardFinding[] = [];
    for (const id of modules.keys()) {
        const reason = forbiddenModuleReason(id);
        if (reason) {
            findings.push({
                kind: 'forbidden-module',
                module: id,
                reason,
                chain: chainTo(modules, id, entries),
            });
        }
        const builtin = builtinOf(id);
        if (!builtin) continue;
        const allowed = ALLOWED_BUILTINS[builtin];
        for (const importer of importersOf(modules, id)) {
            if (allowed?.importers.some(pattern => pattern.test(importer))) continue;
            findings.push({
                kind: 'unexpected-builtin',
                module: importer,
                reason:
                    `a browser build needed the node builtin "${builtin}"` +
                    (allowed ? ` (only ${allowed.reason} may use it)` : ''),
                chain: chainTo(modules, importer, entries),
            });
        }
    }
    return findings;
};

/** The text a failed build or test prints for the guard's findings. */
export const formatGuardFindings = (
    findings: readonly IGuardFinding[],
    short: (id: string) => string = id => id,
): string =>
    findings
        .map(
            finding =>
                `${short(finding.module)} (${finding.reason})\n` +
                `        -> ${finding.chain.map(short).join(' -> ')}`,
        )
        .join('\n');

/**
 * A Vite build-only plugin enforcing the browser bundle inventory.
 *
 * Skipped in dev (`apply: 'build'`) so hot reload stays fast; a build that reaches a forbidden
 * module or an unexpected node builtin fails with the import chain that pulled it in.
 */
export const bundleGuardPlugin = (): Plugin => ({
    name: BUNDLE_GUARD_PLUGIN,
    apply: 'build',
    buildEnd() {
        const modules = new Map<string, IModuleEdges>();
        const entries: string[] = [];
        for (const id of this.getModuleIds()) {
            const info = this.getModuleInfo(id);
            if (!info) continue;
            if (info.isEntry) entries.push(id);
            modules.set(id, {
                imported: [...info.importedIds],
                dynamic: [...info.dynamicallyImportedIds],
            });
        }
        const findings = checkModuleGraph(modules, entries);
        if (findings.length > 0) {
            this.error(
                `blong-bundle-guard: browser build reached forbidden module(s):\n${formatGuardFindings(findings)}`,
            );
        }
    },
});
