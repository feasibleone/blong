import {handler, type IMeta} from '@feasibleone/blong';
import {API_DOCS_PATH, readApiDocs} from '@feasibleone/blong-lib/apiDocs';

/** One card on the API docs page. */
export interface IBlongDocRow {
    docId: string;
    docName: string;
    docRealm?: string;
    docDeployment?: string;
    docVersion?: string;
    docUrl: string;
}

interface IDocFindParams {
    search?: string;
    filterBy?: Record<string, string>;
    orderBy?: {field?: string; dir?: string} | Array<{field?: string; dir?: string}>;
    paging?: {pageSize?: number; pageNumber?: number};
}

type DocPort = {
    config?: {doc?: {inventoryPath?: string}};
    log?: {warn?: (record: unknown, message?: string) => void};
};

const LOCAL_ROW: IBlongDocRow = {docId: 'local', docName: 'Local', docUrl: '/documentation'};

const normalize = (value: unknown): string => String(value ?? '').toLocaleLowerCase();

const matches = (row: IBlongDocRow, params: IDocFindParams): boolean => {
    if (params.search) {
        const needle = normalize(params.search);
        const haystack = Object.values(row).map(normalize).join(' ');
        if (!haystack.includes(needle)) return false;
    }
    for (const [field, text] of Object.entries(params.filterBy ?? {})) {
        if (text === '') continue;
        const value = row[field as keyof IBlongDocRow];
        if (!normalize(value).includes(normalize(text))) return false;
    }
    return true;
};

const sortRows = (rows: IBlongDocRow[], orderBy: IDocFindParams['orderBy']): IBlongDocRow[] => {
    const first = Array.isArray(orderBy) ? orderBy[0] : orderBy;
    const field = first?.field as keyof IBlongDocRow | undefined;
    if (!field) return rows;
    const direction = String(first?.dir ?? 'ASC').toLowerCase() === 'desc' ? -1 : 1;
    return [...rows].sort(
        (left, right) =>
            normalize(left[field]).localeCompare(normalize(right[field])) * direction,
    );
};

export default handler(
    () => ({
        async blongDocFind(
            params: IDocFindParams = {},
            _meta: IMeta,
        ): Promise<{items: IBlongDocRow[]; total: number}> {
            const port = this as unknown as DocPort;
            const inventoryPath = port.config?.doc?.inventoryPath ?? API_DOCS_PATH;
            let entries: IBlongDocRow[] | undefined;
            try {
                entries = readApiDocs(inventoryPath);
            } catch (error) {
                const unreadable = (error as NodeJS.ErrnoException).code !== undefined;
                port.log?.warn?.(
                    {
                        inventoryPath,
                        error: (error as Error).message,
                    },
                    unreadable
                        ? 'blong.doc.find: unreadable API docs inventory, falling back to local documentation'
                        : 'blong.doc.find: malformed API docs inventory, falling back to local documentation',
                );
            }
            const rows = entries && entries.length > 0 ? entries : [LOCAL_ROW];
            const filtered = rows.filter(row => matches(row, params));
            const sorted = sortRows(filtered, params.orderBy);
            const pageSize = params.paging?.pageSize;
            const pageNumber = params.paging?.pageNumber ?? 1;
            const items =
                pageSize && pageSize > 0
                    ? sorted.slice((pageNumber - 1) * pageSize, pageNumber * pageSize)
                    : sorted;
            return {items, total: filtered.length};
        },
    }),
);
