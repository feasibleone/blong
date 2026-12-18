import {library} from '@feasibleone/blong';

/**
 * In-memory store for the integration-only athlete/participation multi-crud handlers.
 * It proves the phase-1 contract (generated keys, derived values, change envelopes)
 * without waiting for phase 2 persistence (`@@D-1326`).
 */
type Row = Record<string, unknown>;
interface IAggregate {
    athlete: Row;
    participation: Row[];
}

const records = new Map<string, IAggregate>();
let sequence = 0;

function nextId(prefix: string): string {
    sequence += 1;
    return `${prefix}-${Date.now()}-${sequence}`;
}

function composeName(athlete: Row): string | undefined {
    const parts = [athlete.firstName, athlete.middleName, athlete.lastName].filter(
        part => typeof part === 'string' && part.trim(),
    ) as string[];
    if (parts.length) return parts.join(' ');
    return typeof athlete.personName === 'string' && athlete.personName.trim()
        ? athlete.personName.trim()
        : undefined;
}

function validateEnvelope(envelope: unknown): void {
    if (envelope === undefined) return;
    if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
        throw new Error('participation change envelope must be an object');
    }
    const env = envelope as Record<string, unknown>;
    for (const key of Object.keys(env)) {
        if (!['added', 'edited', 'deleted'].includes(key)) {
            throw new Error(`unknown change envelope key: ${key}`);
        }
    }
    for (const key of ['added', 'edited'] as const) {
        if (env[key] !== undefined && !Array.isArray(env[key])) {
            throw new Error(`participation.${key} must be an array`);
        }
    }
    if (env.deleted !== undefined && !Array.isArray(env.deleted)) {
        throw new Error('participation.deleted must be an array');
    }
}

function cloneAggregate(aggregate: IAggregate): IAggregate {
    return structuredClone(aggregate);
}

function memoryAdd(params: Record<string, unknown>): IAggregate {
    validateEnvelope(params.participation);
    const athleteInput = (params.athlete ?? {}) as Row;
    const athleteId = nextId('athlete');
    const athlete: Row = {
        ...athleteInput,
        athleteId,
        personName: composeName(athleteInput) ?? athleteInput.personName ?? 'Unnamed Athlete',
    };
    const envelope = (params.participation ?? {}) as {
        added?: Row[];
        edited?: Row[];
        deleted?: unknown[];
    };
    const participation = (envelope.added ?? []).map(row => ({
        ...row,
        athleteId,
        participationId: row.participationId || nextId('participation'),
    }));
    const aggregate: IAggregate = {athlete, participation};
    records.set(athleteId, aggregate);
    return cloneAggregate(aggregate);
}

function memoryGet(params: Record<string, unknown>): IAggregate | undefined {
    const id = params.athleteId ?? (params.athlete as Row | undefined)?.athleteId;
    if (typeof id !== 'string') return undefined;
    const found = records.get(id);
    return found ? cloneAggregate(found) : undefined;
}

function memoryEdit(params: Record<string, unknown>): IAggregate {
    validateEnvelope(params.participation);
    const input = (params.athlete ?? {}) as Row;
    const id = typeof input.athleteId === 'string' ? input.athleteId : '';
    const existing = records.get(id);
    if (!existing) throw new Error(`unknown athlete: ${id || '(missing)'}`);
    const athlete: Row = {
        ...existing.athlete,
        ...input,
        athleteId: id,
        personName: composeName(input) ?? existing.athlete.personName,
    };
    const envelope = (params.participation ?? {}) as {
        added?: Row[];
        edited?: Row[];
        deleted?: unknown[];
    };
    let participation = existing.participation.map(row => ({...row}));
    for (const row of envelope.added ?? []) {
        participation.push({
            ...row,
            athleteId: id,
            participationId: row.participationId || nextId('participation'),
        });
    }
    for (const row of envelope.edited ?? []) {
        const key = row.participationId;
        const index = participation.findIndex(entry => entry.participationId === key);
        if (index >= 0) {
            participation[index] = {
                ...participation[index],
                ...row,
                athleteId: id,
            };
        } else if (key) {
            participation.push({...row, athleteId: id});
        } else {
            throw new Error('an edited participation row needs participationId');
        }
    }
    const deleted = new Set((envelope.deleted ?? []).map(String));
    if (deleted.size) {
        participation = participation.filter(
            row => !deleted.has(String(row.participationId ?? '')),
        );
    }
    const aggregate: IAggregate = {athlete, participation};
    records.set(id, aggregate);
    return cloneAggregate(aggregate);
}

export default library(() => ({memoryAdd, memoryGet, memoryEdit}));
