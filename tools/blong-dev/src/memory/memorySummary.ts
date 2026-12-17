/**
 * Derived memory views: status totals and the grouped index bullets.
 *
 * Neither is stored in a memory file — totals are summed from the entries and the
 * bullets are rendered on demand, so parallel branches cannot conflict in a shared
 * counter row or a generated list.
 */

import {wrapText} from './memoryFormat.ts';
import {
    KIND_STATUSES,
    type IMemoryEntry,
    type IMemorySection,
    type IMemoryStructure,
    type MemoryKind,
} from './memoryTypes.ts';

/** One status group in a derived view. */
export interface ISummaryRow {
    /** Status name, or `unparsed` for an entry with no usable meta line. */
    status: string;
    count: number;
    entries: IMemoryEntry[];
}

/** Group entries by status, in the order the kind lists them, then unparsed. */
export function summaryRows(kind: MemoryKind, entries: readonly IMemoryEntry[]): ISummaryRow[] {
    const rows: ISummaryRow[] = [];
    for (const status of KIND_STATUSES[kind]) {
        const group = entries.filter(entry => entry.meta?.status === status);
        if (group.length > 0) rows.push({status, count: group.length, entries: group});
    }
    const unparsed = entries.filter(entry => entry.meta === null);
    if (unparsed.length > 0) {
        rows.push({status: 'unparsed', count: unparsed.length, entries: unparsed});
    }
    return rows;
}

/** How many user-owned manual items a structure carries. */
export function manualCountOf(manual: IMemorySection | undefined): number {
    if (!manual) return 0;
    return manual.other.filter(line => /^- \[[ xX]\]\s/.test(line)).length + manual.entries.length;
}

/** The totals rows (`open (95)`, `done (403)`, …) for a set of entries. */
export function summaryLines(
    kind: MemoryKind,
    entries: readonly IMemoryEntry[],
    manualCount = 0,
): string[] {
    const lines = summaryRows(kind, entries).map(row =>
        row.status === 'unparsed'
            ? `unparsed (${row.count}) — no valid meta line, see \`check\``
            : `${row.status} (${row.count})`,
    );
    if (kind === 'todo' && manualCount > 0) {
        lines.push(`manual (${manualCount}) — user-owned, listed below, never indexed`);
    }
    return lines;
}

/** One index bullet, wrapped to the maximum line length. */
function bullet(entry: IMemoryEntry): string[] {
    const area = entry.meta?.area ?? '?';
    return wrapText(`- \`${entry.id}\` · ${area} — ${entry.title}`, '', '  ');
}

/**
 * Grouped bullets, the view the old generated index used to carry, without the
 * markers or the file header. `memory list` prints this on demand.
 */
export function buildIndexLines(
    kind: MemoryKind,
    entries: readonly IMemoryEntry[],
    manualCount = 0,
): string[] {
    const lines: string[] = [];
    for (const row of summaryRows(kind, entries)) {
        lines.push(
            row.status === 'unparsed'
                ? `unparsed (${row.count}) — no valid meta line, see \`check\``
                : `${row.status} (${row.count})`,
            '',
        );
        for (const entry of row.entries) lines.push(...bullet(entry));
        lines.push('');
    }
    if (kind === 'todo' && manualCount > 0) {
        lines.push(`manual (${manualCount}) — user-owned, listed below, never indexed`);
    }
    while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
    return lines;
}

/** All status names across kinds, in the order they are displayed. */
export const ALL_STATUSES: readonly string[] = Array.from(
    new Set(Object.values(KIND_STATUSES).flat()),
);

/** Totals across several kinds, for the summary's overall section. */
export function aggregateSummaryLines(
    inputs: ReadonlyArray<{kind: MemoryKind; entries: readonly IMemoryEntry[]}>,
): string[] {
    const all = inputs.flatMap(input => input.entries);
    const lines: string[] = [];
    for (const status of ALL_STATUSES) {
        const count = all.filter(entry => entry.meta?.status === status).length;
        if (count > 0) lines.push(`${status} (${count})`);
    }
    const unparsed = all.filter(entry => entry.meta === null).length;
    if (unparsed > 0) lines.push(`unparsed (${unparsed}) — no valid meta line, see \`check\``);
    return lines;
}

/** Derive the rows and bullets for a parsed document. */
export function summaryOfStructure(
    structure: IMemoryStructure,
    kind: MemoryKind,
): {rows: string[]; bullets: string[]} {
    const manual = structure.sections.find(section => section.heading === 'Manual');
    const manualCount = manualCountOf(manual);
    return {
        rows: summaryLines(kind, structure.entries, manualCount),
        bullets: buildIndexLines(kind, structure.entries, manualCount),
    };
}
