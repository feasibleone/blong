/**
 * Where each primitive may live and what kind it may be.
 *
 * One table shared by the loader (`core/blong-gogo`) and the kukum audit
 * (`core/blong-kukum`), so the runtime and the command-line gate can never tell
 * two different stories about where a file belongs (@@D-1166).
 *
 * The pattern is relative to the realm root, `/`-separated. `<group>` is one
 * folder level inside a layer, `<name>` is the file stem. A pattern without
 * `<name>` matches every file beneath that folder; a pattern with `<name>`
 * matches the file itself.
 */

export interface Placement {
    /** Folder or file pattern relative to the realm root. */
    pattern: string;
    /** The `kind()` values (or `error`, `vocabulary`) the placement accepts. */
    accepts: readonly string[];
    /** True when a file may sit at this level (a port), false when a group is required. */
    file?: boolean;
    /** Why the rule exists, in one sentence. */
    note: string;
}

/** Structural files the loader never treats as primitives. */
const STRUCTURAL =
    /^(?:handlerGroup|config)\.(?:[mc]?[tj]sx?)$|^layer\.(?:server|browser)\.[mc]?[tj]sx?$|^~\.schema\.[mc]?[tj]sx?$/i;

const isStructural = (file: string): boolean =>
    STRUCTURAL.test(file) || /\.(?:test|play)\.[mc]?[tj]sx?$/i.test(file) || file.startsWith('.');

export const PLACEMENTS: readonly Placement[] = [
    {
        pattern: 'orchestrator/<group>',
        accepts: ['handler', 'lib', 'validation', 'api'],
        note: 'handlers and injected libraries live one folder deep, in a handler group',
    },
    {
        pattern: 'orchestrator/<name>.ts',
        accepts: ['orchestrator'],
        file: true,
        note: 'a file at the orchestrator root is a port definition (orchestrator() or a class extending one)',
    },
    {
        pattern: 'adapter/<group>',
        accepts: ['handler', 'lib', 'validation', 'api'],
        note: 'handlers and injected libraries live one folder deep, in a handler group',
    },
    {
        pattern: 'adapter/<name>.ts',
        accepts: ['adapter'],
        file: true,
        note: 'a file at the adapter root is a port definition (adapter() or a class extending one)',
    },
    {
        pattern: 'gateway/<group>',
        accepts: ['handler', 'lib', 'validation', 'api'],
        note: 'gateway handlers and validation maps live one folder deep, in a handler group',
    },
    {
        pattern: 'gateway/<name>.ts',
        accepts: ['api', 'validation', 'handler'],
        file: true,
        note: 'a gateway layer file is an api or validation definition',
    },
    {
        pattern: 'server/api/<group>',
        accepts: ['handler', 'lib', 'api', 'validation'],
        note: 'handlers and injected libraries live one folder deep, in a handler group',
    },
    {
        pattern: 'server/api/<name>.ts',
        accepts: ['handler', 'api'],
        file: true,
        note: 'a server/api file registers handlers or an api definition',
    },
    {
        pattern: 'meta/model/<name>.ts',
        accepts: ['model'],
        file: true,
        note: 'model() definitions live in meta/model',
    },
    {
        pattern: 'meta/type/<name>.ts',
        accepts: ['schema'],
        file: true,
        note: 'schema() definitions live in meta/type',
    },
    {
        pattern: 'meta/fixture/<name>.ts',
        accepts: ['handler', 'fixture'],
        file: true,
        note: 'mock fixtures are handler() or fixture() definitions in meta/fixture',
    },
    {
        pattern: 'meta/db/<name>.ts',
        accepts: ['handler'],
        file: true,
        note: 'meta/db holds handler() table registrations (db.ts)',
    },
    {
        pattern: 'meta/<name>.ts',
        accepts: ['handler', 'schema', 'model', 'api', 'validation'],
        file: true,
        note: 'other meta definitions stay in their own meta folder',
    },
    {
        pattern: 'error/<name>.ts',
        accepts: ['error', 'vocabulary', ''],
        file: true,
        note: 'error/*.ts default-exports an error map or a declared vocabulary',
    },
    {
        pattern: 'error/<group>',
        accepts: ['handler', 'lib', 'error', 'vocabulary'],
        note: 'handlers and libraries in error/ live one folder deep, in a handler group',
    },
    {
        pattern: 'lukaot/<name>.ts',
        accepts: ['vocabulary', 'lukaot'],
        file: true,
        note: 'lukaot/*.ts declares the realm vocabulary with lukaot()',
    },
    {
        pattern: 'sim/<name>.ts',
        accepts: ['handler', 'adapter', 'orchestrator', 'lib'],
        file: true,
        note: 'sim/ holds simulated adapter handlers',
    },
    {
        pattern: 'sim/<group>',
        accepts: ['handler', 'lib', 'validation', 'api'],
        note: 'simulators live one folder deep, in a handler group',
    },
    {
        pattern: 'server/test/test/<name>.ts',
        accepts: ['handler', 'lib', 'validation'],
        file: true,
        note: 'server test groups live in server/test/test',
    },
    {
        pattern: 'server/test/<name>.ts',
        accepts: ['handler', 'orchestrator', 'lib', 'validation', 'api'],
        file: true,
        note: 'server/test layer files are handlers or dispatch ports',
    },
    {
        pattern: 'server/test/<group>',
        accepts: ['handler', 'lib', 'validation', 'api'],
        note: 'server test groups live one folder deep, in a handler group',
    },
    {
        pattern: 'test/<name>.play.ts',
        accepts: ['play'],
        file: true,
        note: 'Playwright specs live in test/<name>.play.ts',
    },
    {
        pattern: 'test/<group>',
        accepts: ['handler', 'lib', 'play', 'validation', 'api'],
        note: 'test groups live one folder deep, in a handler group',
    },
    {
        pattern: 'test/<name>.ts',
        accepts: ['handler', 'play', 'orchestrator', 'lib', 'validation', 'api'],
        file: true,
        note: 'test dispatch ports and test handlers live in test/',
    },
    {
        pattern: 'browser/api/<group>',
        accepts: ['handler', 'lib', 'api', 'validation'],
        note: 'handlers and injected libraries live one folder deep, in a handler group',
    },
    {
        pattern: 'browser/api/<name>.ts',
        accepts: ['handler', 'api'],
        file: true,
        note: 'a browser/api file registers handlers or an api definition',
    },
    {
        pattern: 'browser/orchestrator/<group>',
        accepts: ['handler', 'lib', 'validation', 'api'],
        note: 'handlers and injected libraries live one folder deep, in a handler group',
    },
    {
        pattern: 'browser/orchestrator/<name>.ts',
        accepts: ['orchestrator', 'handler'],
        file: true,
        note: 'a file at the browser/orchestrator root is a port or handler definition',
    },
    {
        pattern: 'browser/init/<name>.ts',
        accepts: ['handler', 'lib'],
        file: true,
        note: 'browser/init holds init handlers',
    },
    {
        pattern: 'browser/test/<name>.ts',
        accepts: ['handler', 'play', 'orchestrator', 'lib', 'validation', 'api'],
        file: true,
        note: 'browser test definitions live in browser/test',
    },
    {
        pattern: 'browser/test/<group>',
        accepts: ['handler', 'lib', 'validation', 'api', 'orchestrator'],
        note: 'browser test groups live one folder deep, in a handler group',
    },
    {
        pattern: 'component/<name>.ts',
        accepts: ['handler'],
        file: true,
        note: 'component definitions are handler() components in component/',
    },
    {
        pattern: 'action/<name>.ts',
        accepts: ['handler'],
        file: true,
        note: 'browser actions are handlers in action/',
    },
    {
        pattern: 'actions/<name>.ts',
        accepts: ['handler'],
        file: true,
        note: 'browser actions are handlers in actions/',
    },
    {
        pattern: 'backend/<name>.ts',
        accepts: ['handler', 'adapter', 'orchestrator'],
        file: true,
        note: 'browser backend definitions live in backend/',
    },
    {
        pattern: 'api/<name>.ts',
        accepts: ['handler', 'api', 'validation'],
        file: true,
        note: 'api definitions live in api/',
    },
    {
        pattern: 'init/<name>.ts',
        accepts: ['handler', 'lib'],
        file: true,
        note: 'init handlers live in init/',
    },
];

/** Split a path into `/`-separated segments, dropping empty edges. */
const segmentsOf = (value: string): string[] => value.split('/').filter(Boolean);

/**
 * Match one pattern against a relative file path.
 *
 * Returns the captured `<group>` / `<name>` when it matches, or `undefined`.
 * A folder pattern (no `<name>`) matches files nested at least one level below
 * it; a file pattern matches the full path segment for segment.
 */
function matchPattern(
    pattern: string,
    path: string,
): {group?: string; name?: string; folderMatch: boolean} | undefined {
    const patternParts = segmentsOf(pattern);
    const pathParts = segmentsOf(path);
    const hasName = pattern.includes('<name>');
    if (hasName) {
        if (pathParts.length !== patternParts.length) return undefined;
        let group: string | undefined;
        let name: string | undefined;
        for (let index = 0; index < patternParts.length; index += 1) {
            const wanted = patternParts[index] as string;
            const actual = pathParts[index] as string;
            if (wanted === '<group>') {
                group = actual;
            } else if (wanted === '<name>') {
                name = actual;
            } else if (wanted.includes('<name>')) {
                const [prefix, suffix] = wanted.split('<name>') as [string, string];
                if (!actual.startsWith(prefix) || !actual.endsWith(suffix)) return undefined;
                name = actual.slice(prefix.length, actual.length - suffix.length);
            } else if (wanted !== actual) {
                return undefined;
            }
        }
        return {group, name, folderMatch: false};
    }
    if (pathParts.length <= patternParts.length) return undefined;
    let group: string | undefined;
    for (let index = 0; index < patternParts.length; index += 1) {
        const wanted = patternParts[index] as string;
        const actual = pathParts[index] as string;
        if (wanted === '<group>') group = actual;
        else if (wanted !== actual) return undefined;
    }
    return {group, name: pathParts[pathParts.length - 1], folderMatch: true};
}

/**
 * The folder a kind belongs in, for the message of a misplaced definition.
 *
 * A handler or library belongs in a group folder one level below the layer it
 * was placed in; every other kind names its own file pattern.
 */
function expectedFolder(kind: string, layer: string): string | undefined {
    if (kind === 'handler' || kind === 'lib') {
        const sameLayer = `${layer}/<group>`;
        if (PLACEMENTS.some(p => p.pattern === sameLayer && p.accepts.includes(kind))) {
            return `${sameLayer}/<name>.ts`;
        }
        const groupPattern = PLACEMENTS.find(
            placement => !placement.pattern.includes('<name>') && placement.accepts.includes(kind),
        );
        return groupPattern ? `${groupPattern.pattern}/<name>.ts` : undefined;
    }
    const match = PLACEMENTS.find(
        placement =>
            placement.pattern.includes('<name>') &&
            placement.accepts.includes(kind) &&
            !placement.accepts.includes('handler'),
    ) ?? PLACEMENTS.find(
        placement => placement.pattern.includes('<name>') && placement.accepts.includes(kind),
    );
    return match?.pattern;
}

/**
 * The placement problems for one file.
 *
 * @param layer The layer folder relative to the realm root (`orchestrator`, `meta`).
 * @param group The handler-group folder inside the layer, when the file is nested.
 * @param file The file name (basename, with extension).
 * @param kind The definition kind (`handler`, `lib`, `model`, `schema`, …).
 * @returns One message per problem; empty when the file is placed correctly.
 */
export function placementProblems(
    layer: string,
    group: string | undefined,
    file: string,
    kind: string,
): string[] {
    if (isStructural(file)) return [];
    const normalisedLayer = layer.replace(/\/+$/, '');
    const cleanGroup = group?.replace(/\.dev$/, '');
    const path = cleanGroup
        ? `${normalisedLayer}/${cleanGroup}/${file}`
        : `${normalisedLayer}/${file}`;
    const knownKind =
        kind || (normalisedLayer === 'error' ? 'error' : '');
    // An unclassifiable module is the loader's `frameworkSourceEmpty` problem,
    // not a placement question: without a kind there is no rule to fail.
    if (!knownKind) return [];

    let matched: {placement: Placement; group?: string; name?: string} | undefined;
    for (const placement of PLACEMENTS) {
        const result = matchPattern(placement.pattern, path);
        if (result) {
            matched = {placement, group: result.group, name: result.name};
            break;
        }
    }
    if (!matched) {
        return [
            `${path}: '${knownKind}' has no allowed placement in '${normalisedLayer}'` +
                ' — check the handler layout conventions or move it out of a scanned layer folder',
        ];
    }
    if (matched.placement.accepts.includes(knownKind)) return [];
    const where = expectedFolder(knownKind, normalisedLayer);
    const layerRoot = normalisedLayer;
    const suggestion = where ? `${where}` : `${layerRoot}/<group>/${file}`;
    return [
        `${path}: '${knownKind}' does not belong here (${matched.placement.note}); ` +
            `place it in ${suggestion}`,
    ];
}
