/**
 * browserConfig.ts — the browser's realm-keyed configuration document and the rule that merges
 * its layers (`@@D-1214` `@@D-1215`).
 *
 * The build-time bundle is the base, the deployment's rc block is served over it by
 * `browser.config.get`, and a database half the deployment names by method is merged last. The
 * same paths mean the same thing in every layer, so the merge is a pure recursive overlay rather
 * than a field mapping.
 */

/** A realm-keyed browser configuration document. */
export interface IBrowserConfig extends Record<string, unknown> {
    ui?: Record<string, unknown>;
    analytics?: {measurementId?: string} & Record<string, unknown>;
}

/** Keys the loader puts on the port's config slice; they configure the port, not the deployment. */
const LOADER_KEYS = [
    'namespace',
    'imports',
    'databaseSource',
    'publicRealms',
    'id',
    'pkg',
] as const;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

function cloneValue(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(cloneValue);
    if (isPlainObject(value)) {
        const copy: Record<string, unknown> = {};
        for (const [key, entry] of Object.entries(value)) copy[key] = cloneValue(entry);
        return copy;
    }
    return value;
}

function overlay(target: unknown, source: unknown): unknown {
    if (source === undefined) return cloneValue(target);
    if (!isPlainObject(target) || !isPlainObject(source)) return cloneValue(source);
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(target)) result[key] = cloneValue(value);
    for (const [key, value] of Object.entries(source)) {
        if (value === undefined) continue;
        result[key] = key in result ? overlay(result[key], value) : cloneValue(value);
    }
    return result;
}

/**
 * Merge the build-time, served and database documents into one.
 *
 * A later layer wins; an absent (`undefined`) member leaves the earlier value alone; a `null`
 * member is an explicit value and wins; arrays replace rather than concatenate. Inputs are never
 * mutated, and a top-level `null` layer is ignored.
 */
export function mergeBrowserConfig(
    built?: IBrowserConfig | null,
    served?: IBrowserConfig | null,
    database?: IBrowserConfig | null,
): IBrowserConfig {
    let result: unknown = {};
    for (const layer of [built, served, database]) {
        if (layer === undefined || layer === null) continue;
        result = overlay(result, layer);
    }
    return result as IBrowserConfig;
}

/**
 * The document a deployment wrote: the port's config slice without the loader's own keys
 * (`@@D-1224`).
 */
export function browserConfigDocument(
    config?: Record<string, unknown> | null,
): IBrowserConfig {
    if (!isPlainObject(config)) return {};
    const document = cloneValue(config) as Record<string, unknown>;
    for (const key of LOADER_KEYS) delete document[key];
    return document as IBrowserConfig;
}
