import {readFileSync} from 'node:fs';

/** Directory the kustomize generator mounts the API docs inventory at. */
export const API_DOCS_MOUNT_DIR = '/etc/blong/api-docs';
/** File the kustomize generator writes the API docs inventory to. */
export const API_DOCS_FILE = 'api-docs.json';
export const API_DOCS_PATH = `${API_DOCS_MOUNT_DIR}/${API_DOCS_FILE}`;

/** One namespace's entry in the deployment's generated API docs inventory (`@@D-1313`). */
export interface IApiDocEntry {
    docId: string;
    docName: string;
    docRealm?: string;
    docDeployment?: string;
    docVersion?: string;
    docUrl: string;
}

export interface IApiDocsDocument {
    docs: IApiDocEntry[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === 'object' && !Array.isArray(value);

const requiredString = (
    entry: Record<string, unknown>,
    field: string,
    index: number,
): string => {
    const value = entry[field];
    if (typeof value !== 'string' || value.length === 0)
        throw new Error(`API docs inventory entry ${index} is missing ${field}`);
    return value;
};

const optionalString = (
    entry: Record<string, unknown>,
    field: string,
    index: number,
): string | undefined => {
    const value = entry[field];
    if (value === undefined) return undefined;
    if (typeof value !== 'string')
        throw new Error(`API docs inventory entry ${index} has a non-string ${field}`);
    return value;
};

/** Parse and validate the generated inventory, throwing a readable message on malformed input. */
export function parseApiDocs(text: string): IApiDocEntry[] {
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch (error) {
        throw new Error(
            `API docs inventory is not valid JSON: ${(error as Error).message}`,
            {cause: error},
        );
    }
    if (!isRecord(parsed) || !Array.isArray(parsed.docs))
        throw new Error('API docs inventory must be an object with a docs array');
    return parsed.docs.map((value, index) => {
        if (!isRecord(value))
            throw new Error(`API docs inventory entry ${index} must be an object`);
        const docId = requiredString(value, 'docId', index);
        const docName = requiredString(value, 'docName', index);
        const docUrl = requiredString(value, 'docUrl', index);
        const docRealm = optionalString(value, 'docRealm', index);
        const docDeployment = optionalString(value, 'docDeployment', index);
        const docVersion = optionalString(value, 'docVersion', index);
        return {
            docId,
            docName,
            ...(docRealm !== undefined && {docRealm}),
            ...(docDeployment !== undefined && {docDeployment}),
            ...(docVersion !== undefined && {docVersion}),
            docUrl,
        };
    });
}

/**
 * Read the mounted inventory. A missing file is local development rather than an error and
 * answers `undefined`; a malformed file throws the parser's readable error.
 */
export function readApiDocs(path: string = API_DOCS_PATH): IApiDocEntry[] | undefined {
    try {
        return parseApiDocs(readFileSync(path, 'utf8'));
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
        throw error;
    }
}

/** Deterministic inventory order: Deployment, then namespace; no Deployment sorts first. */
export function sortApiDocEntries(entries: IApiDocEntry[]): IApiDocEntry[] {
    return [...entries].sort(
        (left, right) =>
            (left.docDeployment ?? '').localeCompare(right.docDeployment ?? '') ||
            left.docName.localeCompare(right.docName),
    );
}

/** The document the generator writes and the realm reads, sorted deterministically. */
export function buildApiDocsDocument(entries: IApiDocEntry[]): IApiDocsDocument {
    return {docs: sortApiDocEntries(entries)};
}
