/**
 * Vocabulary of the agent memory files.
 *
 * A memory file holds entries — `### <ID> — <title>`, a `date · area · status`
 * meta line and a body — inside status sections, with a generated index block at
 * the top. Everything the CLI writes goes through these constants, so the format
 * is defined in exactly one place.
 *
 * Two scopes exist: the repository root (`.github/memory/`, cross-cutting
 * entries only) and a package (`<pkg>/.github/memory/`). The scope is the
 * directory, never the entry: root entries carry their own area in the meta line.
 */

/** The kinds, one file each per scope. */
export type MemoryKind = 'friction' | 'todo' | 'decision' | 'faq' | 'rationale';

/** File name inside `.github/memory/`, per kind. */
export const KIND_FILE: Record<MemoryKind, string> = {
    friction: 'friction.md',
    todo: 'todo.md',
    decision: 'decision.md',
    faq: 'faq.md',
    rationale: 'rationale.md',
};

/** Id prefix per kind: `F-001`, `T-001`, `D-001`, `Q-001`. */
export const KIND_PREFIX: Record<MemoryKind, string> = {
    friction: 'F',
    todo: 'T',
    decision: 'D',
    faq: 'Q',
    rationale: 'R',
};

export const MEMORY_KINDS: readonly MemoryKind[] = [
    'friction',
    'todo',
    'decision',
    'faq',
    'rationale',
];

/**
 * The id prefixes, as one character class: every kind's prefix, in kind order.
 *
 * Every pattern that recognises an id — anywhere in the tree, in prose or in the
 * ledger — is built from this, so a new kind reaches the parser, the scanner and the
 * linter at once instead of being relearned in six places.
 */
export const ID_PREFIXES = Object.values(KIND_PREFIX).join('');

/** Statuses a kind may use, in the order an index lists them. */
export const KIND_STATUSES: Record<MemoryKind, readonly string[]> = {
    friction: ['open', 'resolved'],
    todo: ['open', 'done'],
    decision: ['active', 'superseded'],
    faq: ['open', 'answered'],
    rationale: ['planned', 'implemented'],
};

/**
 * The section that records a closed or pruned id so its number is never reused.
 *
 * A `## Retired` bullet (`- F-101 — superseded by F-090 (2026-08-01)`) keeps the id
 * resolvable after its entry is gone: a stale reference is a warning that names its
 * successor, not a mystery. Ids are allocated from the highest number in the entries
 * _and_ the ledger, so a closed entry's number does not come back.
 */
export const RETIRED_SECTION = 'Retired';

/** A `## Retired` ledger line: `- F-101 — superseded by F-090 (2026-08-01)`. */
export const LEDGER_LINE = new RegExp(String.raw`^-\s*(?<id>[${ID_PREFIXES}]-\d{3,})\s*—\s*\S`);

/** The id a ledger line records, or `null` when the line is not one. */
export function ledgerIdOf(line: string): string | null {
    return LEDGER_LINE.exec(line.trim())?.groups?.['id'] ?? null;
}

/** `renumbered to D-1004 (2026-11-24)`, optionally naming several successors. */
const RENUMBER_FATE = new RegExp(
    String.raw`^renumbered to (?<to>[${ID_PREFIXES}]-\d{3,}(?:, [${ID_PREFIXES}]-\d{3,})*)(?: \((?<date>[^)]*)\))?$`,
);

/**
 * Fold a second `renumbered to X (date)` fate into the ledger line that already holds one.
 *
 * A ledger line says where a number went, so an id that left more than once - a first
 * successor that was itself renumbered away - keeps one line listing every successor
 * rather than repeating the id, which `check` refuses. Only renumber fates merge:
 * `retired` and `superseded by` describe a single event, so they return `undefined` and
 * the caller writes a line of its own.
 */
export function mergeRenumberFate(line: string, fate: string): string | undefined {
    const suffix = RENUMBER_FATE.exec(fate.trim());
    const at = line.indexOf('—');
    if (!suffix || at < 0) return undefined;
    const current = RENUMBER_FATE.exec(line.slice(at + 1).trim());
    if (!current) return undefined;
    const successors = [
        ...new Set([
            ...(current.groups?.['to'] ?? '').split(', '),
            ...(suffix.groups?.['to'] ?? '').split(', '),
        ]),
    ];
    const date = suffix.groups?.['date'] ?? current.groups?.['date'];
    return `${line.slice(0, at)}— renumbered to ${successors.join(', ')}${
        date ? ` (${date})` : ''
    }`;
}

/** Sections a kind may use, in file order. */
export const KIND_SECTIONS: Record<MemoryKind, readonly string[]> = {
    friction: ['Open', 'Resolved', RETIRED_SECTION],
    todo: ['Manual', 'Open', 'Done', RETIRED_SECTION],
    decision: ['Active', 'Superseded', RETIRED_SECTION],
    faq: ['Open', 'Answered', RETIRED_SECTION],
    rationale: ['Planned', 'Implemented', RETIRED_SECTION],
};

/** Sections a freshly created file starts with. */
export const SKELETON_SECTIONS: Record<MemoryKind, readonly string[]> = {
    friction: ['Open', 'Resolved'],
    todo: ['Open'],
    decision: ['Active', 'Superseded'],
    faq: ['Open', 'Answered'],
    rationale: ['Planned', 'Implemented'],
};

/** The section a status belongs in. */
export const SECTION_FOR_STATUS: Record<string, string> = {
    open: 'Open',
    resolved: 'Resolved',
    done: 'Done',
    active: 'Active',
    superseded: 'Superseded',
    answered: 'Answered',
    planned: 'Planned',
    implemented: 'Implemented',
};

/** The status a section implies. */
export const STATUS_FOR_SECTION: Record<string, string> = {
    Open: 'open',
    Resolved: 'resolved',
    Done: 'done',
    Active: 'active',
    Superseded: 'superseded',
    Answered: 'answered',
    Planned: 'planned',
    Implemented: 'implemented',
};

/** The default status a new entry gets. */
export const DEFAULT_STATUS: Record<MemoryKind, string> = {
    friction: 'open',
    todo: 'open',
    decision: 'active',
    faq: 'open',
    rationale: 'planned',
};

/** H1 of a scope's file, per kind. */
export const KIND_TITLE: Record<MemoryKind, string> = {
    friction: 'Frictions',
    todo: 'Todo',
    decision: 'Decisions',
    faq: 'FAQ',
    rationale: 'Rationale',
};

/** The sentence that opens a fresh file. */
export const KIND_PURPOSE: Record<MemoryKind, string> = {
    friction:
        'Things that took unexpected effort to implement or fix, and the lesson that came out of them.',
    todo: 'Work that is deferred, unfinished, or spotted and not done yet.',
    decision: 'Decisions that were taken, with the reasoning the code does not show.',
    faq: 'Questions asked of the semantic index, the answer found and the evidence behind it.',
    rationale:
        'The problem a plan starts from and the design intent behind it, kept after the plan is released.',
};

/** Cross-cutting areas that live in the root files. */
export const RESERVED_AREAS: readonly string[] = ['cross-cutting', 'ci', 'docs', 'skills'];

/** Prose is hard-wrapped here, matching the repository's prettier `printWidth`. */
export const MAX_LINE_LENGTH = 100;

/**
 * Entry titles stay on one line, so they have a budget — the same one prose has.
 *
 * The title is the handle every reader and every search has, so it is allowed the full line: 80 was
 * short enough that a title naming its own subject and its own verb had to be abbreviated into
 * something generic, which is the opposite of what the line is for (@@D-863).
 */
export const MAX_TITLE_LENGTH = 100;

/** Legacy generated-index markers, kept so old files parse and can be stripped. */
export const INDEX_START = '<!-- memory:index -->';
export const INDEX_END = '<!-- /memory:index -->';

/** Parse an entry heading: `### F-014 — realm add is not idempotent`, or `null`. */
export function parseEntryHeading(line: string): {id: string; title: string} | null {
    if (!line.startsWith('###')) return null;
    let index = 3;
    const whitespaceStart = index;
    const isWhitespace = (char: string): boolean => /\s/.test(char);
    while (index < line.length && isWhitespace(line[index]!)) index += 1;
    if (index === whitespaceStart || index >= line.length) return null;
    const letter = line[index]!;
    if (letter < 'A' || letter > 'Z') return null;
    if (line[index + 1] !== '-') return null;
    const letterIndex = index;
    index += 2;
    const digitsStart = index;
    while (index < line.length && line[index]! >= '0' && line[index]! <= '9') index += 1;
    if (index - digitsStart < 3) return null;
    const id = line.slice(letterIndex, index);
    while (index < line.length && isWhitespace(line[index]!)) index += 1;
    if (line[index] === '—' || line[index] === '-') index += 1;
    while (index < line.length && isWhitespace(line[index]!)) index += 1;
    return {id, title: line.slice(index)};
}

/** Parse a section heading: `## Open` into `Open`, or `null`. */
export function parseSectionHeading(line: string): string | null {
    if (!line.startsWith('##')) return null;
    const isWhitespace = (char: string): boolean => /\s/.test(char);
    let index = 2;
    const whitespaceStart = index;
    while (index < line.length && isWhitespace(line[index]!)) index += 1;
    const whitespaceCount = index - whitespaceStart;
    if (whitespaceCount === 0) return null;
    if (index >= line.length) return whitespaceCount >= 2 ? '' : null;
    let end = line.length;
    while (end > index && isWhitespace(line[end - 1]!)) end -= 1;
    return line.slice(index, end);
}

/** Id prefix → kind, for ids found in prose. */
export const KIND_BY_PREFIX: Record<string, MemoryKind> = {
    F: 'friction',
    T: 'todo',
    D: 'decision',
    Q: 'faq',
    R: 'rationale',
};

/** Any memory id mentioned in prose. */
export const ID_REFERENCE = new RegExp(String.raw`\b[${ID_PREFIXES}]-\d{3,}\b`, 'g');

/**
 * A cross-reference token written outside a memory file: `@@F-014`, an entry id;
 * `@@doc:patterns/memory#anchor`, a documentation page and section; `@@skill:blong-realm#layers`,
 * an agent skill and section. One grammar for all three corpora, so one resolver, one linter and
 * one editor provider cover them.
 *
 * memory-refs: example — every token above is the grammar, not a citation.
 *
 * The token is deliberately plain: `@@` cannot appear in TypeScript, YAML, shell or markdown
 * syntax, so it needs no escaping and is greppable as text (`grep -rF '@@T-'`). The scope qualifier
 * (`@@F-014@root`) is not part of a reference — that form is the CLI's own addressing; an id that
 * two files hold is an error a `memory renumber` fixes.
 */
export const REFERENCE = new RegExp(
    String.raw`@@(?:(?<id>[${ID_PREFIXES}]-\d{3,})|doc:(?<docTier>[a-z0-9-]+)\/(?<docName>[a-z0-9.-]+)(?:#(?<docAnchor>[a-z0-9-]+))?|skill:(?<skillName>[a-z0-9-]+)(?:#(?<skillAnchor>[a-z0-9-]+))?)`,
    'g',
);

/** A line-number reference to a memory file — forbidden, they rot. */
export const LINE_REFERENCE = /\b(?:friction|todo|decision|faq|rationale)\.md\s+(?:line\s+)?L\d+\b/i;

/** An entry as stored in a file. */
export interface IMemoryEntry {
    /** `F-014`. */
    id: string;
    title: string;
    /** Parsed meta line, or `null` when it is missing or malformed. */
    meta: IMemoryMeta | null;
    /** Body lines, without the trailing blank separator. */
    body: string[];
    /** 0-based index of the `### ` line. */
    start: number;
    /** 0-based index of the last body line (inclusive). */
    end: number;
    /** Heading of the section the entry sits in. */
    section: string;
}

/** The `date · area · status` line, optionally carrying the entry digest. */
export interface IMemoryMeta {
    date: string;
    area: string;
    status: string;
    /** `sha256:<hex>` over the entry's canonical fields; absent on legacy entries. */
    digest?: string;
}

/** A `## Heading` and its content. */
export interface IMemorySection {
    heading: string;
    /** 0-based index of the `## ` line. */
    start: number;
    /** 0-based index of the last line of the section (inclusive). */
    end: number;
    entries: IMemoryEntry[];
    /** Lines in the section that are not part of an entry, kept verbatim. */
    other: string[];
}

/** The structure of one memory file. */
export interface IMemoryStructure {
    /** H1 text without the `# `. */
    title: string | null;
    /** Inclusive 0-based line range of the index block, markers included. */
    indexRange: [number, number] | null;
    sections: IMemorySection[];
    /** Every entry in file order. */
    entries: IMemoryEntry[];
}

/** A memory file: its path plus its raw lines. Edits are line splices, so
 * nothing outside the edit can be lost or reformatted by accident. */
export interface IMemoryDoc {
    path: string;
    kind: MemoryKind;
    /** `root` or a package's `projectFolder`. */
    scope: string;
    lines: string[];
}
