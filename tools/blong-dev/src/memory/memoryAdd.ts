/**
 * Writing a new memory entry, shared by `blong-dev memory add` and
 * `blong-dev plan tasks`.
 *
 * The two commands differ only in where the title, area and body come from; the id
 * allocation, the section, the formatting and the index refresh are the format's, so
 * they live here once. Callers validate their own arguments first and print their own
 * usage — this module throws {@link UsageError} with a message that is worth showing.
 */

import {existsSync, readFileSync} from 'node:fs';
import {relative, resolve} from 'node:path';

import {UsageError} from '../utils/usageError.ts';
import {
    bodyLines,
    clearRetired,
    ensureDoc,
    entryLines,
    formatId,
    highestId,
    idInUse,
    insertEntry,
    stripLegacyIndex,
    removeEntry,
    writeDoc,
} from './memoryEdit.ts';
import {allocateMemoryIds} from './memoryCounter.ts';
import {ingestEntries} from './memoryIngest.ts';
import {parseDoc, readDoc} from './memoryParse.ts';
import {isImplementedLine, withImplementedDate} from './memoryRationale.ts';
import {isKnownArea, listMemoryFiles, memoryFile} from './memoryPaths.ts';
import {
    DEFAULT_STATUS,
    KIND_SECTIONS,
    KIND_STATUSES,
    MAX_TITLE_LENGTH,
    SECTION_FOR_STATUS,
    type IMemoryDoc,
    type MemoryKind,
} from './memoryTypes.ts';

/** What a caller asks for. */
export interface IAddMemoryInput {
    kind: MemoryKind;
    title: string;
    /** A package folder, or one of the reserved root areas; `cross-cutting` by default. */
    area?: string;
    /** Body lines, already formatted by `bodyLines`; the caller owns the formatting. */
    body?: readonly string[];
    /** A status the kind allows; the kind's default otherwise. */
    status?: string;
    /** An id to reuse — only for taking one back from the ledger. */
    id?: string;
    /** The id was reserved by the counter for a batch, not chosen by the caller. */
    reserved?: boolean;
    /** The entry's date, as `YYYY-MM-DD`; today otherwise. */
    date?: string;
}

/** What was written. */
export interface IAddMemoryResult {
    id: string;
    /** Repository-relative path of the file it landed in. */
    path: string;
    area: string;
    status: string;
}

/**
 * The reason a file cannot be edited by the CLI, or `null` when it can.
 *
 * Every file in the memory format carries a generated index; a file without one still
 * holds the legacy shape, where an inserted entry would land next to prose the parser
 * cannot describe. `check` is the diagnostic for those files, so it is deliberately not
 * guarded.
 */
export function migrationProblem(doc: IMemoryDoc): string | null {
    const structure = parseDoc(doc.lines);
    // An old file carries the legacy index block, or has none of this kind's sections.
    if (structure.indexRange) return null;
    if (
        KIND_SECTIONS[doc.kind].some(heading =>
            structure.sections.some(section => section.heading === heading),
        )
    ) {
        return null;
    }
    // A header-only empty file has no sections or entries yet, but it is already in
    // the format; a legacy file carries bullets, headings or entry prose.
    const legacyShape = doc.lines.some(line => /^-\s/.test(line) || /^#{2,3}\s/.test(line));
    if (!legacyShape) return null;
    return (
        `${doc.path} is not in the memory format yet — ` + 'migrate it before a write can touch it'
    );
}

/** Today as `YYYY-MM-DD`. */
export function today(): string {
    return new Date().toISOString().slice(0, 10);
}

/** Format a body supplied as one string, the way `--body` does. */
export function formatBody(text: string): string[] {
    return bodyLines(text);
}

/**
 * Add one entry and hand it to the semantic index.
 *
 * `root` is the repository root, because ids are allocated across every memory file and
 * the area names the package whose file receives the entry.
 */
export async function addMemoryEntry(
    root: string,
    input: IAddMemoryInput,
): Promise<IAddMemoryResult> {
    const {kind} = input;
    const title = input.title.trim();
    if (!title) throw new UsageError('an entry needs a title');
    if (title.length > MAX_TITLE_LENGTH) {
        throw new UsageError(
            `title is ${title.length} characters; keep it under ${MAX_TITLE_LENGTH}`,
        );
    }

    const area = (input.area ?? 'cross-cutting').trim();
    if (!isKnownArea(root, area)) {
        throw new UsageError(
            `unknown area "${area}" — use a package folder or cross-cutting, ci, docs, skills`,
        );
    }

    const status = (input.status ?? DEFAULT_STATUS[kind]).trim();
    if (!KIND_STATUSES[kind].includes(status)) {
        throw new UsageError(`status "${status}" is not one of ${KIND_STATUSES[kind].join(', ')}`);
    }

    const pinned = Boolean(input.id) && !input.reserved;
    const targetPath = memoryFile(root, area, kind);
    let id: string;
    if (input.id) {
        id = input.id.toUpperCase();
        if (pinned) {
            // A pinned id may take back a retired line in the target document, which
            // `clearRetired` below does; every other holder — an entry anywhere, or a
            // retired line in another file — is refused (`D-1244`).
            const blocking = idInUse(root, id).filter(
                holder => !(holder.kind === 'retired' && holder.file.path === targetPath),
            );
            if (blocking.length > 0) {
                throw new UsageError(
                    `${id} is already in use — ${blocking
                        .map(holder => `${relative(root, holder.file.path)} (${holder.kind})`)
                        .join(', ')}`,
                );
            }
        }
    } else {
        const range = await allocateMemoryIds(root, kind, {
            count: 1,
            atLeast: highestId(root, kind),
        });
        id = formatId(kind, range.first);
    }
    const date = (input.date ?? today()).trim();
    let body = [...(input.body ?? [])];
    if (kind === 'rationale') {
        const dated = body.filter(isImplementedLine);
        if (status === 'planned' && dated.length > 0) {
            throw new UsageError(
                'a planned rationale body must not carry an `Implemented:` date line — ' +
                    'it is added when the rationale is implemented',
            );
        }
        if (status === 'implemented' && dated.length === 0) {
            body = withImplementedDate(body, today());
        }
    }

    const doc = ensureDoc(root, area, kind);
    const problem = migrationProblem(doc);
    if (problem) throw new UsageError(problem);

    // An explicit id may be one the ledger holds as retired — an entry a `close`
    // reduced to a ledger line, being put back with a body recovered from elsewhere.
    // `check` rejects an id that is both an entry and a retired id, so the line goes
    // with it; the fate it recorded is reported so the caller sees what it replaced.
    // A reserved batch id is not a take-back and does not inherit that policy.
    if (pinned) {
        const previous = clearRetired(doc, id);
        if (previous) process.stdout.write(`# ${id} taken back from the ledger — ${previous}\n`);
    }
    insertEntry(
        doc,
        SECTION_FOR_STATUS[status] ?? 'Open',
        entryLines(id, title, {date, area, status}, body),
    );
    stripLegacyIndex(doc);
    writeDoc(doc);

    await ingestEntries(root, [{doc, id}]);
    return {id, path: relative(root, doc.path), area, status};
}

/** Resolve a path a caller typed, relative to the working directory. */
export function bodyFileLines(file: string): string[] {
    const path = resolve(file.trim());
    if (!existsSync(path)) throw new UsageError(`no such body file: ${path}`);
    return bodyLines(readFileSync(path, 'utf8'));
}

/** Where an entry lives, for a caller that already holds its id. */
interface IEntryLocation {
    doc: IMemoryDoc;
    entry: ReturnType<typeof parseDoc>['entries'][number];
}

/** Every document that holds an id, refusing an ambiguous one. */
function locate(root: string, id: string): IEntryLocation {
    const wanted = id.trim().toUpperCase();
    const hits: IEntryLocation[] = [];
    for (const file of listMemoryFiles(root)) {
        const doc = readDoc(file.path, file.kind, file.scope);
        for (const entry of parseDoc(doc.lines).entries) {
            if (entry.id === wanted) hits.push({doc, entry});
        }
    }
    if (hits.length === 0) throw new UsageError(`no entry with id ${wanted}`);
    if (hits.length > 1) {
        throw new UsageError(
            `${wanted} is held by ${hits.map(hit => relative(root, hit.doc.path)).join(', ')} — ` +
                'qualify it with the scope or renumber it',
        );
    }
    return hits[0]!;
}

/**
 * Rewrite an entry's title and body, keeping its id, meta and section.
 *
 * The plan's `--update` pass re-reads a detail that was edited in the plan, so the
 * entry is re-rendered from the parsed parts rather than edited line by line.
 */
export async function replaceMemoryEntry(
    root: string,
    id: string,
    input: {title?: string; body?: readonly string[]},
): Promise<void> {
    const {doc, entry} = locate(root, id);
    const problem = migrationProblem(doc);
    if (problem) throw new UsageError(problem);

    const title = (input.title ?? entry.title).trim();
    if (title.length > MAX_TITLE_LENGTH) {
        throw new UsageError(
            `title is ${title.length} characters; keep it under ${MAX_TITLE_LENGTH}`,
        );
    }
    const body = input.body ? [...input.body] : entry.body;
    if (input.body && body.length === 0 && entry.body.length > 0) {
        throw new UsageError('the new body is empty — pass text, or drop --update');
    }

    removeEntry(doc, entry);
    insertEntry(
        doc,
        entry.section,
        entryLines(entry.id, title, {...entry.meta!, status: entry.meta?.status ?? 'open'}, body),
    );
    stripLegacyIndex(doc);
    writeDoc(doc);
    await ingestEntries(root, [{doc, id: entry.id}]);
}
