/**
 * Multi-crud pure helpers: baseline diffing, save request building and aggregate response
 * application. Kept free of React so both the Editor and tests can use the contract directly.
 */
import type {
    IModelAggregateRow,
    IModelChangeEnvelope,
    IModelChangeSet,
    IModelDetail,
    IModelDetailResolved,
} from '@feasibleone/blong';

export const SYNTHETIC_ROW_KEY = '__key';

type DetailLike = Partial<IModelDetail & IModelDetailResolved> & {object: string};
type ModelLike = {object: string; details?: readonly DetailLike[]};

/** The aggregate key of a detail (the related model's object name, or the declared object). */
export function detailKeyOf(detail: DetailLike): string {
    return detail.relatedObject ?? detail.object.split('.').pop() ?? detail.object;
}

/** The primary key field of a detail's rows. */
export function detailKeyField(detail: DetailLike): string {
    return detail.keyField ?? `${detailKeyOf(detail)}Id`;
}

function isNewKey(value: unknown): boolean {
    return value === undefined || value === null || value === '';
}

/** Remove the table widget's synthetic row identity. */
export function stripSyntheticRow(row: IModelAggregateRow): IModelAggregateRow {
    const {[SYNTHETIC_ROW_KEY]: _synthetic, ...clean} = row;
    return clean;
}

function normalize(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === 'object') {
        const sorted: Record<string, unknown> = {};
        for (const key of Object.keys(value as Record<string, unknown>).sort()) {
            const entry = (value as Record<string, unknown>)[key];
            if (entry !== undefined) sorted[key] = normalize(entry);
        }
        return sorted;
    }
    return value;
}

function rowsEqual(a: IModelAggregateRow, b: IModelAggregateRow): boolean {
    return JSON.stringify(normalize(stripSyntheticRow(a))) === JSON.stringify(normalize(stripSyntheticRow(b)));
}

export function emptyChangeSet(): IModelChangeSet {
    return {added: [], edited: [], deleted: []};
}

export function isChangeSetEmpty(change: IModelChangeSet): boolean {
    return change.added.length === 0 && change.edited.length === 0 && change.deleted.length === 0;
}

/** Diff one related table against its loaded/saved baseline. */
export function diffDetailChanges(
    detail: DetailLike,
    baselineRows: readonly IModelAggregateRow[],
    currentRows: readonly IModelAggregateRow[],
    mode: 'new' | 'edit' = 'edit',
): IModelChangeSet {
    const change = emptyChangeSet();
    if (mode === 'new') {
        change.added = currentRows.map(row => stripSyntheticRow({...row}));
        return change;
    }
    const keyField = detailKeyField(detail);
    const baselineByKey = new Map<string, IModelAggregateRow>();
    for (const row of baselineRows) {
        const key = row[keyField];
        if (!isNewKey(key)) baselineByKey.set(String(key), row);
    }
    const currentKeys = new Set<string>();
    for (const raw of currentRows) {
        const row = stripSyntheticRow({...raw});
        const key = row[keyField];
        if (isNewKey(key)) {
            change.added.push(row);
            continue;
        }
        currentKeys.add(String(key));
        const baselineRow = baselineByKey.get(String(key));
        if (!baselineRow) {
            change.added.push(row);
        } else if (!rowsEqual(baselineRow, row)) {
            change.edited.push(row);
        }
    }
    for (const [key, row] of baselineByKey) {
        if (!currentKeys.has(key)) change.deleted.push(row[keyField]);
    }
    return change;
}

/** Build the per-table envelopes for only the related tables whose rows changed. */
export function diffRelatedChanges(
    details: readonly DetailLike[],
    baseline: Record<string, unknown> | undefined,
    current: Record<string, unknown>,
    mode: 'new' | 'edit' = 'edit',
): IModelChangeEnvelope {
    const envelope: IModelChangeEnvelope = {};
    for (const detail of details) {
        const key = detailKeyOf(detail);
        const currentRows = Array.isArray(current[key])
            ? (current[key] as IModelAggregateRow[])
            : [];
        const baselineRows = Array.isArray(baseline?.[key])
            ? (baseline?.[key] as IModelAggregateRow[])
            : [];
        const change = diffDetailChanges(detail, baselineRows, currentRows, mode);
        if (!isChangeSetEmpty(change)) envelope[key] = change;
    }
    return envelope;
}

/**
 * Build the save request: the main object plus one change envelope per changed related table.
 * In `new` mode every related row is added, because there is no baseline yet.
 */
export function buildSaveRequest(
    model: ModelLike,
    baseline: Record<string, unknown> | undefined,
    current: Record<string, unknown>,
    mode: 'new' | 'edit' = 'edit',
): Record<string, unknown> {
    const mainKey = model.object;
    const mainValue =
        current[mainKey] &&
        typeof current[mainKey] === 'object' &&
        !Array.isArray(current[mainKey])
            ? stripSyntheticRow({...current[mainKey] as IModelAggregateRow})
            : {};
    const request: Record<string, unknown> = {[mainKey]: structuredClone(mainValue)};
    const envelope = diffRelatedChanges(model.details ?? [], baseline, current, mode);
    return {...request, ...structuredClone(envelope)};
}

/** Apply a get/add/edit aggregate response as the form value and the new baseline. */
export function applyAggregateResponse(
    model: ModelLike,
    response: Record<string, unknown> | undefined,
): Record<string, unknown> {
    const mainKey = model.object;
    const source = response ?? {};
    const aggregate: Record<string, unknown> =
        source && typeof source === 'object' && !Array.isArray(source)
            ? structuredClone(source)
            : {};
    if (!(mainKey in aggregate)) {
        aggregate[mainKey] = {};
    }
    for (const detail of model.details ?? []) {
        const key = detailKeyOf(detail);
        aggregate[key] = Array.isArray(aggregate[key]) ? aggregate[key] : [];
    }
    return aggregate;
}
