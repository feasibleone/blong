import {PLACEMENTS} from '@feasibleone/blong-lib/placements';

import {walk, type PrimitiveHost} from '../engine.ts';

/** Layers whose direct sub-folders are handler groups, derived from the shared placement table. */
export const HANDLER_LAYERS: readonly string[] = Array.from(
    new Set(
        PLACEMENTS.filter(placement => placement.pattern.endsWith('/<group>')).map(placement =>
            placement.pattern.slice(0, -'/<group>'.length),
        ),
    ),
);

/** The file-name contract `Watch` applies to a handler-group folder. */
export const isGroupSource = (name: string): boolean =>
    /(?<!\.d)\.m?[tj]sx?$/i.test(name) &&
    !name.startsWith('.') &&
    !name.startsWith('~.') &&
    !/^layer\.(server|browser)\.[mc]?[tj]sx?$/i.test(name) &&
    !/^config\.[mc]?[tj]sx?$/i.test(name) &&
    !/^handlerGroup\.[mc]?[tj]sx?$/i.test(name) &&
    !/\.(test|play)\.[mc]?[tj]sx?$/i.test(name);

/** The factory a group keeps beside its handlers to type its `lib`. */
export const HANDLER_GROUP_FILE = 'handlerGroup.ts';

/** True when a module default-exports something the loader can classify. */
export const isDefaultExport = (source: string): boolean =>
    /\bexport default\b/.test(source) ||
    /\bexport\s*\{[^}]*\bdefault\b[^}]*\}\s*from\b/.test(source);

/** True when the default export is a `handler()`. */
export const isHandler = (source: string): boolean =>
    /\bexport default\s+handler(?:\s*<[^>]*>)?\s*\(/.test(source);

/** True when the default export is a `library()`. */
export const isLibrary = (source: string): boolean => /\bexport default\s+library\s*\(/.test(source);

/** The primitive kind a source file's default export names, for placement checks. */
export function sourceKind(source: string): string {
    const match =
        /\bexport\s+default\s+(?:async\s+)?(handler|library|model|schema|api|validation|fixture|adapter|orchestrator|lukaot)\b/.exec(
            source,
        );
    if (match) {
        const value = match[1] as string;
        return value === 'library' ? 'lib' : value;
    }
    if (/\bexport\s+default\s+\{/.test(source)) return 'error';
    if (/\bexport\s*\{[^}]*\bdefault\b[^}]*\}\s*from\b/.test(source)) return 'lib';
    return '';
}

/** A handler-group file on disk, as the audit and `find` see it. */
export interface GroupFile {
    /** The layer folder, e.g. `adapter` or `server/test`. */
    layer: string;
    /** The group folder inside the layer, or undefined for a file at the layer root. */
    group?: string;
    /** Root-relative path, for `find`. */
    path: string;
    /** File base name. */
    file: string;
    source: string;
}

/** Every source file inside a handler layer, at its root and in its group folders. */
export async function layerFiles(host: PrimitiveHost, root: string): Promise<GroupFile[]> {
    const found: GroupFile[] = [];
    for (const layer of HANDLER_LAYERS) {
        const layerDir = host.join(root, layer);
        if (!host.existsSync(layerDir)) continue;
        for (const entry of await host.scan(layerDir)) {
            if (entry.isFile() && isGroupSource(entry.name)) {
                const absolute = host.join(layerDir, entry.name);
                found.push({
                    layer,
                    path: `${layer}/${entry.name}`,
                    file: entry.name,
                    source: String(host.readFileSync(absolute, {encoding: 'utf-8'})),
                });
            }
            if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
            const groupDir = host.join(layerDir, entry.name);
            for (const file of await host.scan(groupDir)) {
                if (!file.isFile() || !isGroupSource(file.name)) continue;
                const absolute = host.join(groupDir, file.name);
                found.push({
                    layer,
                    group: entry.name,
                    path: `${layer}/${entry.name}/${file.name}`,
                    file: file.name,
                    source: String(host.readFileSync(absolute, {encoding: 'utf-8'})),
                });
            }
        }
    }
    return found;
}

/** Every source file that sits in a handler group of the realm/suite at `root`. */
export async function groupFiles(host: PrimitiveHost, root: string): Promise<GroupFile[]> {
    return (await layerFiles(host, root)).filter(file => file.group !== undefined);
}


/** Directories never walked by an audit: build output, reports and fixtures. */
const IGNORED_SEGMENTS = new Set([
    'node_modules',
    'dist',
    '.git',
    '.tap',
    '.ci-report',
    'rush-logs',
    'allure-results',
    'allure-results-tap',
    'coverage',
    'test/fixture',
    '.kukum-test',
    '.storybook',
]);

/** True when a root-relative path lies in a directory the audit never walks. */
export const isIgnoredPath = (relative: string): boolean =>
    relative
        .split('/')
        .some((segment, index, all) => {
            if (IGNORED_SEGMENTS.has(segment)) return true;
            return index > 0 && IGNORED_SEGMENTS.has(`${all[index - 1]}/${segment}`);
        }) || relative.includes('/node_modules/');

/** Root-relative paths of every source file under the audit root, skipping build output. */
export async function auditSourceFiles(host: PrimitiveHost, root: string): Promise<string[]> {
    const absolute = await walk(host, root);
    return absolute
        .map(file => host.relative(root, file).split('\\').join('/'))
        .filter(relative => !isIgnoredPath(relative))
        .filter(relative => /\.(?:[mc]?[tj]sx?|sql)$/i.test(relative));
}
