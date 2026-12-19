/**
 * Writing memory files: skeletons, entries, ids and the small set of edits the
 * CLI performs (insert, close, reopen, move).
 *
 * Every edit is a line splice on the parsed document, so an entry that is not
 * being touched keeps its bytes. Files are written through `renderLines`, which
 * normalises blank runs and guarantees exactly one trailing newline.
 */

import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';

import {formatLines, renderLines, trimBlankRuns, wrapText} from './memoryFormat.ts';
import {allocateMemoryIds} from './memoryCounter.ts';
import {signMeta} from './memoryDigest.ts';
import {stripIndexBlock} from './memoryIndex.ts';
import {ingestEntries} from './memoryIngest.ts';
import {parseDoc, parseMeta, readDoc, renderMeta} from './memoryParse.ts';
import {
    listMemoryFiles,
    memoryFile,
    scopeDir,
    scopeOf,
    type IMemoryFileRef,
} from './memoryPaths.ts';
import {
    KIND_BY_PREFIX,
    KIND_FILE,
    KIND_PREFIX,
    KIND_PURPOSE,
    KIND_SECTIONS,
    KIND_TITLE,
    MAX_LINE_LENGTH,
    RETIRED_SECTION,
    SECTION_FOR_STATUS,
    SKELETON_SECTIONS,
    ledgerIdOf,
    mergeRenumberFate,
    type IMemoryDoc,
    type IMemoryEntry,
    type IMemoryMeta,
    type IMemorySection,
    type IMemoryStructure,
    type MemoryKind,
} from './memoryTypes.ts';

/** The header lines of a fresh file, index block excluded. */
export function skeleton(kind: MemoryKind, scope: string): string[] {
    const heading = scope === 'root' ? `# ${KIND_TITLE[kind]}` : `# ${KIND_TITLE[kind]} — ${scope}`;
    const purpose =
        scope === 'root'
            ? `${KIND_PURPOSE[kind]} Cross-cutting entries only: anything specific to one package belongs in that package's \`.github/memory/${KIND_FILE[kind]}\`.`
            : `${KIND_PURPOSE[kind]} Entries here concern \`${scope}\`; anything cross-cutting belongs in the repository-root memory.`;
    const lines: string[] = [heading, '', ...wrapText(purpose), ''];
    for (const section of SKELETON_SECTIONS[kind]) lines.push(`## ${section}`, '');
    return trimBlankRuns(lines);
}

/** `### F-014 — realm add is not idempotent` plus meta and body. */
export function entryLines(
    id: string,
    title: string,
    meta: IMemoryMeta,
    body: readonly string[],
): string[] {
    // The digest belongs to this entry, so every writer that renders an entry signs it.
    const signed = signMeta(id, title, meta, body);
    // A blank line under the heading is what markdownlint's MD022 asks for.
    return [`### ${id} — ${title}`, '', renderMeta(signed), '', ...body];
}

/**
 * Rewrite an entry's meta line in place.
 *
 * Used when only the area changes and the entry stays exactly where it is — a
 * move between two root areas, for instance, which live in the same file.
 */
export function replaceMeta(doc: IMemoryDoc, entry: IMemoryEntry, meta: IMemoryMeta): void {
    for (let line = entry.start + 1; line <= entry.end; line += 1) {
        if (parseMeta(doc.lines[line] ?? '') !== null) {
            doc.lines[line] = renderMeta(signMeta(entry.id, entry.title, meta, entry.body));
            return;
        }
    }
    doc.lines.splice(
        entry.start + 1,
        0,
        renderMeta(signMeta(entry.id, entry.title, meta, entry.body)),
    );
}

/** Append an empty section at the end of the file. */
export function appendSection(lines: readonly string[], heading: string): string[] {
    const next = [...lines];
    while (next.length > 0 && next[next.length - 1]?.trim() === '') next.pop();
    next.push('', `## ${heading}`, '');
    return next;
}

/** Insert a block at the end of a section, creating the section when missing. */
export function insertEntry(doc: IMemoryDoc, heading: string, block: readonly string[]): void {
    let structure = parseDoc(doc.lines);
    let section = structure.sections.find(candidate => candidate.heading === heading);
    if (!section) {
        doc.lines = insertSection(doc.lines, doc.kind, heading);
        structure = parseDoc(doc.lines);
        section = structure.sections.find(candidate => candidate.heading === heading)!;
    }
    const at = section.end + 1;
    const before = doc.lines[at - 1];
    const lead = before !== undefined && before.trim() !== '' ? [''] : [];
    doc.lines.splice(at, 0, ...lead, ...block, '');
}

/**
 * Add a missing section at its canonical position.
 *
 * `KIND_SECTIONS` fixes the order a kind's sections appear in, so a section appended
 * at the end can contradict it — the first restored entry wrote `## Done` below
 * `## Retired`, where the format wants it above. The section is placed before the
 * first existing one that ranks after it, and appended only when nothing does;
 * `appendSection` stays for `## Retired`, which is last in every kind.
 */
function insertSection(lines: readonly string[], kind: MemoryKind, heading: string): string[] {
    const order = KIND_SECTIONS[kind];
    const wanted = order.indexOf(heading);
    const next = [...lines];
    // A heading the kind does not declare has no canonical place, so it is appended
    // as before; `check` warns about it separately, which is where that belongs.
    const before =
        wanted === -1
            ? undefined
            : parseDoc(next).sections.find(candidate => order.indexOf(candidate.heading) > wanted);
    if (!before) return appendSection(next, heading);
    next.splice(before.start, 0, `## ${heading}`, '');
    return next;
}

/** Remove an entry, leaving the surrounding blank lines to `renderLines`. */
export function removeEntry(doc: IMemoryDoc, entry: IMemoryEntry): void {
    doc.lines.splice(entry.start, entry.end - entry.start + 1);
}

/**
 * Replace an exact sentence inside the bodies of entries that hold it, re-signing each one.
 *
 * Only entries whose body contains the sentence are re-rendered; every other entry keeps its
 * bytes. Returns the number of files rewritten.
 */
export async function rewriteEntryBodies(
    root: string,
    sentence: string,
    replacement: string,
): Promise<number> {
    if (sentence === replacement) return 0;
    let files = 0;
    for (const file of listMemoryFiles(root)) {
        const doc = readDoc(file.path, file.kind, file.scope);
        const structure = parseDoc(doc.lines);
        const touched: string[] = [];
        // Backwards: re-rendering an entry moves the lines of the ones after it.
        for (const entry of [...structure.entries].reverse()) {
            if (entry.id === undefined || entry.meta === null) continue;
            if (!entry.body.some(line => line.includes(sentence))) continue;
            const body = entry.body.map(line => line.split(sentence).join(replacement));
            doc.lines.splice(
                entry.start,
                entry.end - entry.start + 1,
                ...entryLines(entry.id, entry.title, entry.meta, body),
            );
            touched.push(entry.id);
        }
        if (touched.length === 0) continue;
        writeDoc(doc);
        files += 1;
        await ingestEntries(
            root,
            touched.map(id => ({doc, id})),
        );
    }
    return files;
}

/**
 * Record a retired id in the `## Retired` ledger.
 *
 * The entry's text is gone; the id, its fate and its successor are not. Because
 * `highestId` reads the ledger too, the number is never reused, so a reference that
 * outlived its entry is diagnosed (a warning naming the successor) instead of
 * silently pointing at a later entry that took the number.
 */
export function retireEntry(doc: IMemoryDoc, id: string, fate: string): void {
    // One ledger line per id: `check` refuses a ledger that records an id twice, because the line
    // says where the number went rather than logging every move. An id that leaves more than once -
    // a number whose first successor was itself renumbered away - therefore extends the line it
    // already has instead of writing a second one.
    const existing = doc.lines.findIndex(line => ledgerIdOf(line) === id.toUpperCase());
    if (existing >= 0) {
        const merged = mergeRenumberFate(doc.lines[existing]!, fate);
        if (merged) {
            // Each successor makes the line longer, so a number that moved twice is where the wrap
            // first matters.
            doc.lines.splice(existing, 1, ...ledgerLine(merged));
            return;
        }
    }
    let structure = parseDoc(doc.lines);
    let section = structure.sections.find(candidate => candidate.heading === RETIRED_SECTION);
    if (!section) {
        doc.lines = appendSection(doc.lines, RETIRED_SECTION);
        structure = parseDoc(doc.lines);
        section = structure.sections.find(candidate => candidate.heading === RETIRED_SECTION)!;
    }
    const at = section.end + 1;
    doc.lines.splice(at, 0, ...ledgerLine(`- ${id} — ${fate}`));
    spaceSectionHeadings(doc.lines);
}

/**
 * One ledger line, wrapped the way the formatter wraps a list item.
 *
 * `retire --reason` is free text, and a line written unwrapped over the repository's width makes
 * the command succeed and `check` fail on the line it has just written — a round trip through
 * `memory format` for something the writer already knew. The marker stays on the first line and the
 * continuation is indented two spaces, which is the shape `formatLines` gives the same line, so a
 * later format pass is a no-op (`@@F-890`).
 */
function ledgerLine(text: string): string[] {
    return wrapText(text, '', '  ');
}

/**
 * Drop a retired id's ledger line, so the id can hold an entry again.
 *
 * `check` rejects an id that is both an entry and a retired id — a number either
 * belongs to an entry or it does not — so putting an entry back under a retired
 * number has to take the ledger line with it. Returns the fate the line recorded,
 * so a caller can say what it replaced, or `undefined` when the id held no line.
 */
export function clearRetired(doc: IMemoryDoc, id: string): string | undefined {
    const wanted = id.toUpperCase();
    let fate: string | undefined;
    doc.lines = doc.lines.filter(line => {
        if (ledgerIdOf(line) !== wanted) return true;
        fate = line.trim().split('—').slice(1).join('—').trim();
        return false;
    });
    return fate || undefined;
}

/** The section an entry with this status belongs in. */
export function sectionForStatus(status: string): string {
    return SECTION_FOR_STATUS[status] ?? 'Open';
}
/** The paragraph lines of a body supplied as text. */
export function bodyLines(text: string): string[] {
    if (text.trim() === '') return [];
    return formatLines(text.replace(/\r\n/g, '\n').split('\n'), MAX_LINE_LENGTH);
}

/** Read a memory file, creating it from the skeleton when it does not exist. */
export function ensureDoc(root: string, area: string, kind: MemoryKind): IMemoryDoc {
    const path = memoryFile(root, area, kind);
    const scope = scopeOf(area);
    if (existsSync(path)) return readDoc(path, kind, scope);

    mkdirSync(scopeDir(root, scope), {recursive: true});
    const doc: IMemoryDoc = {path, kind, scope, lines: skeleton(kind, scope)};
    writeDoc(doc);
    return doc;
}

/** Strip any legacy generated index block from a document. */
export function stripLegacyIndex(doc: IMemoryDoc): void {
    doc.lines = stripIndexBlock(doc.lines);
}

/** @deprecated index blocks are no longer written; this only strips a legacy block. */
export function refreshIndex(doc: IMemoryDoc): void {
    stripLegacyIndex(doc);
}

/**
 * Put the blank line the format wants below every `## ` heading (MD022).
 *
 * Entries are re-rendered from their parts, but a section's own lines are not: the `## Retired`
 * ledger and the `## Manual` items are kept verbatim, so a section an older version created can sit
 * under its heading with no blank line — and `check` then reports MD022/MD032 on a file this CLI
 * wrote itself.
 */
function spaceSectionHeadings(lines: string[]): void {
    for (let index = lines.length - 1; index >= 0; index -= 1) {
        if (!/^##\s/.test(lines[index] ?? '')) continue;
        const next = lines[index + 1];
        if (next !== undefined && next.trim() !== '') lines.splice(index + 1, 0, '');
    }
}

/**
 * Re-render every entry from its parsed parts.
 *
 * The entry format belongs to the CLI, so a change to it (the meta line becoming
 * a blockquote, a blank line under the heading) has to reach files that were
 * written by an older version — otherwise the repository keeps two shapes of the
 * same format and markdownlint keeps complaining about the old one.
 */
export function canonicalise(doc: IMemoryDoc): void {
    stripLegacyIndex(doc);
    const structure = parseDoc(doc.lines);
    // Backwards: re-rendering an entry moves the lines of the ones after it.
    for (const entry of [...structure.entries].reverse()) {
        if (entry.id === undefined || entry.meta === null) continue;
        const body = formatLines(entry.body, MAX_LINE_LENGTH);
        doc.lines.splice(
            entry.start,
            entry.end - entry.start + 1,
            ...entryLines(entry.id, entry.title, entry.meta, body),
        );
    }
    spaceSectionHeadings(doc.lines);
    sortEntries(doc);
    orderSections(doc);
}

/** Numeric order of an entry id: `F-999` before `F-1000`. */
function idSortKey(id: string): [string, number, string] {
    const match = /^([A-Z])-(\d+)$/.exec(id);
    return match ? [match[1] ?? '', Number(match[2] ?? 0), id] : [id, 0, id];
}

function compareIds(left: string, right: string): number {
    const a = idSortKey(left);
    const b = idSortKey(right);
    if (a[0] !== b[0]) return a[0].localeCompare(b[0]);
    if (a[1] !== b[1]) return a[1] - b[1];
    return a[2].localeCompare(b[2]);
}

/** Sort entries by numeric id inside each section, keeping `other` lines in place. */
export function sortEntries(doc: IMemoryDoc): void {
    const structure = parseDoc(doc.lines);
    for (const section of structure.sections) {
        if (section.entries.length < 2) continue;
        const sorted = [...section.entries].sort((a, b) => compareIds(a.id, b.id));
        if (sorted.every((entry, position) => entry === section.entries[position])) continue;
        const first = Math.min(...section.entries.map(entry => entry.start));
        const last = Math.max(...section.entries.map(entry => entry.end));
        const blocks = sorted.map(entry => doc.lines.slice(entry.start, entry.end + 1));
        doc.lines.splice(
            first,
            last - first + 1,
            ...blocks.flatMap((block, position) => (position === 0 ? block : ['', ...block])),
        );
    }
}

/**
 * Put the sections in the order the kind declares.
 *
 * `KIND_SECTIONS` is the file order — `Done` above `Retired` for a todo — and a
 * section an older version appended at the end can sit out of it. Only whole section
 * blocks move; the title and the index above them stay where they are.
 */
function orderSections(doc: IMemoryDoc): void {
    const structure = parseDoc(doc.lines);
    if (structure.sections.length < 2) return;
    const order = KIND_SECTIONS[doc.kind];
    const rank = (heading: string): number => {
        const at = order.indexOf(heading);
        return at === -1 ? order.length : at;
    };
    const ranked = structure.sections.map(section => ({
        heading: section.heading,
        rank: rank(section.heading),
    }));
    if (ranked.every((item, at) => item.rank >= (ranked[at - 1]?.rank ?? -1))) return;

    const first = structure.sections[0]!.start;
    const last = structure.sections[structure.sections.length - 1]!.end;
    const blocks = [...structure.sections]
        .sort((a, b) => rank(a.heading) - rank(b.heading))
        .map(section => doc.lines.slice(section.start, section.end + 1));
    doc.lines = [
        ...doc.lines.slice(0, first),
        ...blocks.flatMap(block => [...block, '']),
        ...doc.lines.slice(last + 1),
    ];
}

/**
 * Find or create the `## Manual` section, just below the index block.
 *
 * The section is looked up *after* the refresh: the refresh can move it (the
 * index block has to sit above the first section), and a line range taken before
 * that is stale — using it would splice the items into the index block, where the
 * next refresh deletes them.
 */
export function ensureManualSection(doc: IMemoryDoc): IMemorySection {
    let structure = parseDoc(doc.lines);
    const existing = structure.sections.find(candidate => candidate.heading === 'Manual');
    if (existing) return existing;
    const at = structure.sections[0]?.start ?? doc.lines.length;
    doc.lines.splice(at, 0, '## Manual', '', '');
    structure = parseDoc(doc.lines);
    return structure.sections.find(candidate => candidate.heading === 'Manual')!;
}

/**
 * Normalise a manual item into a checkbox bullet: `- [ ] text`.
 *
 * A manual item may carry more than one line (a fenced example under the item),
 * so only the first line is rewritten; the rest is kept verbatim.
 */
export function manualItem(text: string): string {
    const [first = '', ...rest] = text.replace(/\r\n/g, '\n').split('\n');
    const clean = first
        .replace(/^[-*]\s*/, '')
        .replace(/^\[\s*\]\s*/, '')
        .replace(/\s+/g, ' ')
        .trim();
    const tail = rest.join('\n').replace(/\s+$/, '');
    return tail === '' ? `- [ ] ${clean}` : `- [ ] ${clean}\n${tail}`;
}

/** Append manual items to a document's manual section, wrapping long prose. */
export function addManualItems(doc: IMemoryDoc, items: readonly string[]): void {
    if (items.length === 0) return;
    const block: string[] = [];
    for (const item of items) {
        if (block.length > 0) block.push('');
        block.push(...formatLines(manualItem(item).split('\n'), MAX_LINE_LENGTH));
    }
    const section = ensureManualSection(doc);
    // A blank line between the heading and the list, and one after it.
    const at = section.end + 1;
    if ((doc.lines[at] ?? '').trim() !== '') block.unshift('');
    doc.lines.splice(at, 0, ...block, '');
}

/** One entry of an authored batch. */
export interface IBatchEntry {
    title: string;
    body: string;
    area: string;
    status: string;
    date: string;
}

/** What a batch produced, in the order it was authored. */
export interface IBatchResult {
    id: string;
    path: string;
    area: string;
    title: string;
}

/**
 * Write a batch of authored entries, ids allocated in batch order.
 *
 * The batch is grouped by *target file*, not by area: every root area
 * (`cross-cutting`, `ci`, …) lives in the same document, so a per-area write
 * would rebuild that document and lose the entries written before it.
 */
export async function applyEntries(
    root: string,
    kind: MemoryKind,
    entries: readonly IBatchEntry[],
    manual: readonly string[] = [],
): Promise<IBatchResult[]> {
    const byFile = new Map<string, {area: string; entries: IBatchEntry[]}>();
    for (const entry of entries) {
        const file = memoryFile(root, entry.area, kind);
        const bucket = byFile.get(file) ?? {area: entry.area, entries: []};
        bucket.entries.push(entry);
        byFile.set(file, bucket);
    }

    // A batch may carry nothing but the user's own items.
    if (byFile.size === 0) {
        if (kind !== 'todo' || manual.length === 0) return [];
        const doc = ensureDoc(root, 'cross-cutting', kind);
        addManualItems(doc, manual);
        writeDoc(doc);
        return [];
    }
    // The range is reserved before the first file is touched (`D-1245`).
    const range = await allocateMemoryIds(root, kind, {
        count: entries.length,
        atLeast: highestId(root, kind),
    });
    let next = range.first;
    const applied: IBatchResult[] = [];
    for (const [, bucket] of byFile) {
        const doc = ensureDoc(root, bucket.area, kind);
        for (const entry of bucket.entries) {
            const id = formatId(kind, next);
            next += 1;
            insertEntry(
                doc,
                sectionForStatus(entry.status),
                entryLines(
                    id,
                    entry.title,
                    {date: entry.date, area: entry.area, status: entry.status},
                    bodyLines(entry.body),
                ),
            );
            applied.push({id, path: doc.path, area: entry.area, title: entry.title});
        }
        writeDoc(doc);
    }

    // The user's own list always belongs to the root document, whatever the batch
    // was about. Re-read it when the loop above already wrote it.
    if (kind === 'todo' && manual.length > 0) {
        const doc = ensureDoc(root, 'cross-cutting', kind);
        addManualItems(doc, manual);
        writeDoc(doc);
    }
    return applied;
}

/** One place an id is held: an entry or a retired ledger line in a memory file. */
export interface IIdHolder {
    file: IMemoryFileRef;
    kind: 'entry' | 'retired';
    /** The entry's title when it is an entry. */
    title?: string;
}

/**
 * Every place a memory file of the id's kind holds the number.
 *
 * Unlike `findEntry`, which resolves which entry a caller meant, this answers
 * "is the number taken anywhere" (`D-1244`): entries and `## Retired` lines in
 * every memory file of that kind.
 */
export function idInUse(root: string, id: string): IIdHolder[] {
    const wanted = id.trim().toUpperCase();
    const prefix = wanted.split('-')[0] ?? '';
    const kind = KIND_BY_PREFIX[prefix];
    if (!kind) return [];
    const holders: IIdHolder[] = [];
    for (const file of listMemoryFiles(root)) {
        if (file.kind !== kind) continue;
        const doc = readDoc(file.path, file.kind, file.scope);
        for (const entry of parseDoc(doc.lines).entries) {
            if (entry.id === wanted) {
                holders.push({file, kind: 'entry', title: entry.title});
            }
        }
        for (const line of doc.lines) {
            if (ledgerIdOf(line) === wanted) holders.push({file, kind: 'retired'});
        }
    }
    return holders;
}

/** Write a document to disk with the canonical line endings and trailing newline. */
export function writeDoc(doc: IMemoryDoc): void {
    mkdirSync(dirname(doc.path), {recursive: true});
    writeFileSync(doc.path, renderLines(doc.lines));
}

/** Id for a kind and a number: `F-014`. */
export function formatId(kind: MemoryKind, value: number): string {
    return `${KIND_PREFIX[kind]}-${String(value).padStart(3, '0')}`;
}

/** Highest id number already in use for a kind, across every memory file. */
export function highestId(root: string, kind: MemoryKind): number {
    const prefix = KIND_PREFIX[kind];
    // Entries (`### F-014`) and retired ids (`- F-101 — …`): a number that outlived its
    // entry stays allocated, so it is never handed to a later entry.
    const pattern = new RegExp(`^(?:###\\s+|-\\s*)(${prefix}-\\d{3,})\\b`, 'gm');
    let highest = 0;
    for (const file of listMemoryFiles(root)) {
        if (file.kind !== kind) continue;
        for (const match of readFileSync(file.path, 'utf8').matchAll(pattern)) {
            const value = Number(match[1]?.split('-')[1] ?? 0);
            if (Number.isFinite(value)) highest = Math.max(highest, value);
        }
    }
    return highest;
}

/** Next free id for a kind, scanning every memory file in the workspace. */
export function nextId(root: string, kind: MemoryKind): string {
    return formatId(kind, highestId(root, kind) + 1);
}

/** Structure of a document, for callers that need both. */
export function parseDocOf(doc: IMemoryDoc): IMemoryStructure {
    return parseDoc(doc.lines);
}
