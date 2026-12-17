/**
 * Three-way semantic merge of one memory file.
 *
 * Entries are merged by id, the retired ledger by id and the user's Manual list by
 * item, so independent additions and closures combine without a conflict. Anything
 * the parser cannot describe falls back to a textual three-way merge with conflict
 * markers, never silently dropped.
 */

import {entryDigestMatches} from './memoryDigest.ts';
import {stripIndexBlock} from './memoryIndex.ts';
import {parseDoc} from './memoryParse.ts';
import {
    KIND_SECTIONS,
    KIND_TITLE,
    SECTION_FOR_STATUS,
    ledgerIdOf,
    type IMemoryEntry,
    type IMemorySection,
    type IMemoryStructure,
    type MemoryKind,
} from './memoryTypes.ts';

export interface IMergeOptions {
    /** Kind of the file, when the caller knows it from its path. */
    kind?: MemoryKind;
    /** Label printed on the `<<<<<<<` side of a conflict. */
    oursLabel?: string;
    /** Label printed on the `>>>>>>>` side of a conflict. */
    theirsLabel?: string;
    /** Conflict-marker size requested by git's `%L`. */
    markerSize?: number;
}

export interface IMergeResult {
    lines: string[];
    /** Human-readable conflicts; an entry conflict always names the entry id. */
    conflicts: string[];
    /** The entry ids that conflicted. */
    conflictIds: string[];
}

interface IEntryVersion {
    id: string;
    block: string[];
    entry: IMemoryEntry;
    status: string;
    section: string;
}

interface IHunk {
    baseStart: number;
    baseEnd: number;
    lines: string[];
    side: 'ours' | 'theirs';
}

function markerOf(char: '<' | '=' | '>', options: Pick<IMergeOptions, 'markerSize'>): string {
    const size = options.markerSize && options.markerSize > 0 ? options.markerSize : 7;
    return char.repeat(size);
}

const KIND_BY_TITLE: Record<string, MemoryKind> = {
    [KIND_TITLE.friction]: 'friction',
    [KIND_TITLE.todo]: 'todo',
    [KIND_TITLE.decision]: 'decision',
    [KIND_TITLE.faq]: 'faq',
};

/** Infer the memory kind from entries or the document title. */
function inferKind(
    structures: readonly IMemoryStructure[],
    supplied: MemoryKind | undefined,
): MemoryKind {
    if (supplied) return supplied;
    for (const structure of structures) {
        const entry = structure.entries[0];
        if (entry) {
            const prefix = entry.id.split('-')[0];
            if (prefix === 'F') return 'friction';
            if (prefix === 'T') return 'todo';
            if (prefix === 'D') return 'decision';
            if (prefix === 'Q') return 'faq';
        }
    }
    for (const structure of structures) {
        const title = (structure.title ?? '').split(' — ')[0] ?? '';
        const kind = KIND_BY_TITLE[title];
        if (kind) return kind;
    }
    return 'friction';
}

function compareIds(left: string, right: string): number {
    const parse = (id: string): [string, number, string] => {
        const match = /^([A-Z])-(\d+)$/.exec(id);
        return match ? [match[1] ?? '', Number(match[2] ?? 0), id] : [id, 0, id];
    };
    const a = parse(left);
    const b = parse(right);
    if (a[0] !== b[0]) return a[0].localeCompare(b[0]);
    if (a[1] !== b[1]) return a[1] - b[1];
    return a[2].localeCompare(b[2]);
}

function trimBlankEdges(lines: readonly string[]): string[] {
    let start = 0;
    let end = lines.length;
    while (start < end && lines[start]!.trim() === '') start += 1;
    while (end > start && lines[end - 1]!.trim() === '') end -= 1;
    return lines.slice(start, end);
}

function trimBlankEdgesMutable(lines: string[]): string[] {
    return trimBlankEdges(lines);
}

/** LCS match pairs between base and side, by line value. */
function lcsPairs(base: readonly string[], side: readonly string[]): Array<[number, number]> {
    const n = base.length;
    const m = side.length;
    const dp: Uint32Array[] = Array.from({length: n + 1}, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i -= 1) {
        for (let j = m - 1; j >= 0; j -= 1) {
            dp[i]![j] =
                base[i] === side[j]
                    ? (dp[i + 1]![j + 1] ?? 0) + 1
                    : Math.max(dp[i + 1]![j] ?? 0, dp[i]![j + 1] ?? 0);
        }
    }
    const pairs: Array<[number, number]> = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
        if (base[i] === side[j]) {
            pairs.push([i, j]);
            i += 1;
            j += 1;
        } else if ((dp[i + 1]![j] ?? 0) >= (dp[i]![j + 1] ?? 0)) {
            i += 1;
        } else {
            j += 1;
        }
    }
    return pairs;
}

/** Changes that turn base into side, expressed as base ranges replaced by side lines. */
function hunksFromBase(base: readonly string[], side: readonly string[]): IHunk[] {
    const pairs = lcsPairs(base, side);
    const hunks: IHunk[] = [];
    let baseAt = 0;
    let sideAt = 0;
    const push = (baseEnd: number, sideEnd: number) => {
        const lines = side.slice(sideAt, sideEnd);
        if (baseEnd === baseAt && lines.length === 0) return;
        hunks.push({baseStart: baseAt, baseEnd, lines, side: 'ours'});
        baseAt = baseEnd;
        sideAt = sideEnd;
    };
    for (const [bi, si] of pairs) {
        push(bi, si);
        baseAt = bi + 1;
        sideAt = si + 1;
    }
    push(base.length, side.length);
    return hunks;
}

function applyHunkRange(base: readonly string[], hunks: readonly IHunk[]): string[] {
    // Hunks in a group are non-overlapping except insertions at the same point or
    // overlapping edits; apply them in order over the base range.
    const out: string[] = [];
    const sorted = [...hunks].sort((a, b) => a.baseStart - b.baseStart || a.baseEnd - b.baseEnd);
    const start = Math.min(...sorted.map(hunk => hunk.baseStart));
    let at = start;
    for (const hunk of sorted) {
        if (hunk.baseStart > at) out.push(...base.slice(at, hunk.baseStart));
        out.push(...hunk.lines);
        at = Math.max(at, hunk.baseEnd);
    }
    const end = Math.max(...sorted.map(hunk => hunk.baseEnd));
    if (at < end) out.push(...base.slice(at, end));
    return out;
}

/** Textual three-way merge with conflict markers for overlapping changes. */
export function threeWayMergeLines(
    baseLines: readonly string[],
    oursLines: readonly string[],
    theirsLines: readonly string[],
    options: Pick<IMergeOptions, 'oursLabel' | 'theirsLabel' | 'markerSize'> = {},
): {lines: string[]; conflicts: string[]} {
    const base = [...baseLines];
    const oursHunks = hunksFromBase(base, oursLines).map(hunk => ({
        ...hunk,
        side: 'ours' as const,
    }));
    const theirsHunks = hunksFromBase(base, theirsLines).map(hunk => ({
        ...hunk,
        side: 'theirs' as const,
    }));
    const all = [...oursHunks, ...theirsHunks].sort(
        (a, b) => a.baseStart - b.baseStart || a.baseEnd - b.baseEnd,
    );
    const out: string[] = [];
    const conflicts: string[] = [];
    const labelOurs = options.oursLabel ?? 'ours';
    const labelTheirs = options.theirsLabel ?? 'theirs';
    let cursor = 0;
    let index = 0;
    while (index < all.length) {
        const first = all[index]!;
        if (first.baseStart < cursor) {
            index += 1;
            continue;
        }
        let groupEnd = first.baseEnd;
        let groupStart = first.baseStart;
        const group: IHunk[] = [first];
        index += 1;
        while (index < all.length) {
            const next = all[index]!;
            const overlaps =
                next.baseStart < groupEnd ||
                (next.baseStart === groupEnd &&
                    next.baseEnd === groupEnd &&
                    groupEnd === groupStart);
            if (!overlaps) break;
            group.push(next);
            groupEnd = Math.max(groupEnd, next.baseEnd);
            groupStart = Math.min(groupStart, next.baseStart);
            index += 1;
        }
        out.push(...base.slice(cursor, groupStart));
        const ours = group.filter(hunk => hunk.side === 'ours');
        const theirs = group.filter(hunk => hunk.side === 'theirs');
        if (ours.length > 0 && theirs.length === 0) {
            out.push(...applyHunkRange(base, ours));
        } else if (theirs.length > 0 && ours.length === 0) {
            out.push(...applyHunkRange(base, theirs));
        } else {
            const oursLines = applyHunkRange(base, ours);
            const theirsLines = applyHunkRange(base, theirs);
            if (oursLines.join('\n') === theirsLines.join('\n')) {
                out.push(...oursLines);
            } else {
                out.push(
                    `${markerOf('<', options)} ${labelOurs}`,
                    ...oursLines,
                    markerOf('=', options),
                    ...theirsLines,
                    `${markerOf('>', options)} ${labelTheirs}`,
                );
                conflicts.push('textual conflict');
            }
        }
        cursor = groupEnd;
    }
    out.push(...base.slice(cursor));
    return {lines: out, conflicts};
}

/** Preamble lines before the first section, excluding a legacy index block. */
function preambleOf(lines: readonly string[]): string[] {
    const clean = stripIndexBlock(lines);
    const at = clean.findIndex(line => /^##\s/.test(line));
    return trimBlankEdges(at < 0 ? clean : clean.slice(0, at));
}

interface IDocParts {
    kind: MemoryKind;
    preamble: string[];
    sections: Map<string, IMemorySection>;
    entries: Map<string, IEntryVersion>;
}

function partsOf(lines: readonly string[], kind: MemoryKind): IDocParts {
    const clean = stripIndexBlock(lines);
    const structure = parseDoc(clean);
    const sections = new Map<string, IMemorySection>();
    for (const section of structure.sections) sections.set(section.heading, section);
    const entries = new Map<string, IEntryVersion>();
    for (const entry of structure.entries) {
        entries.set(entry.id, {
            id: entry.id,
            block: trimBlankEdges(clean.slice(entry.start, entry.end + 1)),
            entry,
            status: entry.meta?.status ?? '',
            section: entry.section,
        });
    }
    return {kind, preamble: preambleOf(clean), sections, entries};
}

function blockKey(version: IEntryVersion | undefined): string | undefined {
    return version ? version.block.join('\n') : undefined;
}

/** A ledger block: one `- ID — fate` line plus any wrapped continuation lines. */
function ledgerBlocks(section: IMemorySection | undefined): Map<string, string[]> {
    const blocks = new Map<string, string[]>();
    if (!section) return blocks;
    let current: string[] | null = null;
    let id: string | null = null;
    for (const line of section.other) {
        const found = ledgerIdOf(line);
        if (found) {
            if (current && id) blocks.set(id, current);
            id = found;
            current = [line];
        } else if (current && /^\s+\S/.test(line)) {
            current.push(line);
        } else if (line.trim() === '') {
            if (current && id) blocks.set(id, current);
            current = null;
            id = null;
        }
    }
    if (current && id) blocks.set(id, current);
    return blocks;
}

/** Split Manual content into item blocks; each starts at a checkbox bullet. */
function manualItems(section: IMemorySection | undefined): string[][] {
    if (!section) return [];
    const items: string[][] = [];
    let current: string[] | null = null;
    for (const line of section.other) {
        if (/^- \[[ xX]\]\s/.test(line)) {
            if (current) items.push(current);
            current = [line];
        } else if (current) {
            if (line.trim() === '') {
                // A blank line after an item closes it unless continuation follows.
                continue;
            }
            current.push(line);
        }
    }
    if (current) items.push(current);
    return items;
}

function mergeManual(
    base: readonly string[][],
    ours: readonly string[][],
    theirs: readonly string[][],
    options: IMergeOptions,
): {items: string[][]; conflicts: string[]} {
    const conflicts: string[] = [];
    const items: string[][] = [];
    const key = (item: readonly string[]) => item.join('\n');
    const baseKeys = new Set(base.map(key));
    const max = Math.max(base.length, ours.length, theirs.length);
    for (let i = 0; i < max; i += 1) {
        const b = base[i];
        const o = ours[i];
        const t = theirs[i];
        const bk = b ? key(b) : undefined;
        const ok = o ? key(o) : undefined;
        const tk = t ? key(t) : undefined;
        if (i >= base.length) {
            // Additions beyond the base. If both sides added at this index they are
            // independent additions, so both are kept (deduplicated).
            if (o && !baseKeys.has(ok!)) items.push(o);
            if (t && !baseKeys.has(tk!) && tk !== ok) items.push(t);
            continue;
        }
        const oursChanged = ok !== bk;
        const theirsChanged = tk !== bk;
        if (!oursChanged && !theirsChanged) {
            items.push(b!);
        } else if (oursChanged && !theirsChanged) {
            if (o) items.push(o);
        } else if (!oursChanged && theirsChanged) {
            if (t) items.push(t);
        } else if (ok === tk) {
            if (o) items.push(o);
        } else {
            const labelOurs = options.oursLabel ?? 'ours';
            const labelTheirs = options.theirsLabel ?? 'theirs';
            items.push([
                `${markerOf('<', options)} ${labelOurs}`,
                ...(o ?? []),
                markerOf('=', options),
                ...(t ?? []),
                `${markerOf('>', options)} ${labelTheirs}`,
            ]);
            conflicts.push(`manual item ${i + 1} changed differently`);
        }
    }
    return {items, conflicts};
}

function conflictBlock(
    id: string,
    ours: readonly string[] | undefined,
    theirs: readonly string[] | undefined,
    options: IMergeOptions,
): string[] {
    const labelOurs = options.oursLabel ?? 'ours';
    const labelTheirs = options.theirsLabel ?? 'theirs';
    return [
        `${markerOf('<', options)} ${labelOurs}`,
        ...(ours ?? []),
        markerOf('=', options),
        ...(theirs ?? []),
        `${markerOf('>', options)} ${labelTheirs}`,
    ];
}

/** Merge one memory file's three versions. */
export function mergeMemoryFile(
    baseLines: readonly string[],
    oursLines: readonly string[],
    theirsLines: readonly string[],
    options: IMergeOptions = {},
): IMergeResult {
    const baseStructure = parseDoc(stripIndexBlock(baseLines));
    const oursStructure = parseDoc(stripIndexBlock(oursLines));
    const theirsStructure = parseDoc(stripIndexBlock(theirsLines));
    const kind =
        options.kind ?? inferKind([baseStructure, oursStructure, theirsStructure], undefined);
    const base = partsOf(baseLines, kind);
    const ours = partsOf(oursLines, kind);
    const theirs = partsOf(theirsLines, kind);

    const conflicts: string[] = [];
    const conflictIds: string[] = [];

    // Header/intro: textual three-way merge.
    const header = threeWayMergeLines(base.preamble, ours.preamble, theirs.preamble, options);
    conflicts.push(...header.conflicts);
    const headerLines = trimBlankEdges(header.lines);

    // Entries keyed by id across the whole file.
    const allIds = Array.from(
        new Set([...base.entries.keys(), ...ours.entries.keys(), ...theirs.entries.keys()]),
    ).sort(compareIds);
    const placed = new Map<string, Array<{id: string; lines: string[]}>>();
    for (const id of allIds) {
        const b = base.entries.get(id);
        const o = ours.entries.get(id);
        const t = theirs.entries.get(id);
        const bk = blockKey(b);
        const ok = blockKey(o);
        const tk = blockKey(t);
        let chosen: IEntryVersion | undefined;
        let conflicted = false;
        if (ok === tk) {
            chosen = o;
        } else if (ok === bk) {
            chosen = t;
        } else if (tk === bk) {
            chosen = o;
        } else {
            conflicted = true;
            conflicts.push(`entry ${id} changed differently on both sides`);
            conflictIds.push(id);
            const oursBlock = o?.block ?? [];
            const theirsBlock = t?.block ?? [];
            const fallbackSection = o?.section ?? t?.section ?? b?.section ?? 'Open';
            const section =
                SECTION_FOR_STATUS[o?.status ?? t?.status ?? b?.status ?? ''] ?? fallbackSection;
            const list = placed.get(section) ?? [];
            list.push({id, lines: conflictBlock(id, oursBlock, theirsBlock, options)});
            placed.set(section, list);
        }
        if (conflicted || !chosen) continue;
        // A digest that does not match is not accepted silently: keep it as a conflict
        // for `memory check` to surface rather than merging an edit nobody signed.
        if (chosen.entry.meta?.digest && !entryDigestMatches(chosen.entry)) {
            conflicts.push(`entry ${id} digest does not match its content`);
            conflictIds.push(id);
            const section = SECTION_FOR_STATUS[chosen.status] ?? chosen.section ?? 'Open';
            const list = placed.get(section) ?? [];
            list.push({
                id,
                lines: conflictBlock(id, chosen.block, chosen.block, options),
            });
            placed.set(section, list);
            continue;
        }
        const section = SECTION_FOR_STATUS[chosen.status] ?? chosen.section ?? 'Open';
        const list = placed.get(section) ?? [];
        list.push({id, lines: chosen.block});
        placed.set(section, list);
    }

    // Retired ledger keyed by id.
    const ledger = new Map<string, string[]>();
    const ledgerConflicts: string[] = [];
    const allLedgerIds = Array.from(
        new Set([
            ...ledgerBlocks(base.sections.get('Retired')).keys(),
            ...ledgerBlocks(ours.sections.get('Retired')).keys(),
            ...ledgerBlocks(theirs.sections.get('Retired')).keys(),
        ]),
    ).sort(compareIds);
    const baseLedger = ledgerBlocks(base.sections.get('Retired'));
    const oursLedger = ledgerBlocks(ours.sections.get('Retired'));
    const theirsLedger = ledgerBlocks(theirs.sections.get('Retired'));
    for (const id of allLedgerIds) {
        const b = baseLedger.get(id);
        const o = oursLedger.get(id);
        const t = theirsLedger.get(id);
        const bk = b?.join('\n');
        const ok = o?.join('\n');
        const tk = t?.join('\n');
        let chosen: string[] | undefined;
        if (ok === tk) chosen = o;
        else if (ok === bk) chosen = t;
        else if (tk === bk) chosen = o;
        else {
            conflicts.push(`retired ledger id ${id} has different fates on both sides`);
            conflictIds.push(id);
            ledgerConflicts.push(...conflictBlock(id, o, t, options));
            continue;
        }
        if (chosen) ledger.set(id, chosen);
    }

    // Manual items (user-owned).
    const manual = mergeManual(
        manualItems(base.sections.get('Manual')),
        manualItems(ours.sections.get('Manual')),
        manualItems(theirs.sections.get('Manual')),
        options,
    );
    conflicts.push(...manual.conflicts);

    const knownSections = KIND_SECTIONS[kind];
    const allSectionHeadings = [
        ...knownSections,
        ...[...base.sections.keys(), ...ours.sections.keys(), ...theirs.sections.keys()].filter(
            heading => !knownSections.includes(heading),
        ),
    ];
    const uniqueHeadings = Array.from(new Set(allSectionHeadings));

    const out: string[] = [...headerLines];

    const emitSection = (heading: string, body: string[], keepEmpty = false) => {
        while (body.length > 0 && body[0]!.trim() === '') body.shift();
        while (body.length > 0 && body[body.length - 1]!.trim() === '') body.pop();
        if (body.length === 0 && !keepEmpty) return;
        out.push('', `## ${heading}`);
        if (body.length > 0) out.push('', ...body);
    };

    for (const heading of uniqueHeadings) {
        const baseSection = base.sections.get(heading);
        const oursSection = ours.sections.get(heading);
        const theirsSection = theirs.sections.get(heading);
        const existsInAny = baseSection || oursSection || theirsSection;

        if (heading === 'Manual') {
            const body: string[] = [];
            for (const item of manual.items) {
                if (body.length > 0) body.push('');
                body.push(...item);
            }
            if (body.length > 0) emitSection(heading, body);
            continue;
        }

        if (heading === 'Retired') {
            const body: string[] = [];
            for (const id of Array.from(ledger.keys()).sort(compareIds)) {
                body.push(...ledger.get(id)!);
            }
            if (body.length > 0) body.push('');
            if (ledgerConflicts.length > 0) body.push(...ledgerConflicts, '');
            // Non-ledger lines in the section fall back to textual merge.
            const otherOf = (section: IMemorySection | undefined) =>
                (section?.other ?? []).filter(line => !ledgerIdOf(line) && !/^\s+\S/.test(line));
            const other = threeWayMergeLines(
                trimBlankEdgesMutable(otherOf(baseSection)),
                trimBlankEdgesMutable(otherOf(oursSection)),
                trimBlankEdgesMutable(otherOf(theirsSection)),
                options,
            );
            conflicts.push(...other.conflicts);
            body.push(...trimBlankEdges(other.lines));
            if (body.length > 0 || existsInAny) emitSection(heading, body, true);
            continue;
        }

        const body: string[] = [];
        // Non-entry lines in the section: unparsed content merges textually.
        const other = threeWayMergeLines(
            trimBlankEdgesMutable((baseSection?.other ?? []).slice()),
            trimBlankEdgesMutable((oursSection?.other ?? []).slice()),
            trimBlankEdgesMutable((theirsSection?.other ?? []).slice()),
            options,
        );
        conflicts.push(...other.conflicts);
        const otherLines = trimBlankEdges(other.lines);
        if (otherLines.length > 0) body.push(...otherLines, '');

        const entries = (placed.get(heading) ?? []).sort((a, b) => compareIds(a.id, b.id));
        for (const entry of entries) {
            if (body.length > 0) body.push('');
            body.push(...entry.lines);
        }
        emitSection(heading, body, Boolean(existsInAny));
    }

    return {
        lines: trimBlankEdges(out),
        conflicts: Array.from(new Set(conflicts)),
        conflictIds: Array.from(new Set(conflictIds)),
    };
}
