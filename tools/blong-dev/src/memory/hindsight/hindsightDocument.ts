/**
 * Turning a memory entry into the document Hindsight stores.
 *
 * One entry is one document, keyed by the entry id: Hindsight replaces a document
 * whose id already exists, so re-ingesting an edited entry is an upsert and never
 * leaves the previous text behind, while an unrelated entry in the same file is
 * untouched. That is why an `edit` re-ingests one entry rather than a whole file.
 *
 * The fields worth filtering on later go into `tags`, not `metadata`: recall can
 * filter by tags and by nothing else. Metadata carries the same dimensions along
 * for the server-side UI, which is where a human reads them.
 */

import {relative} from 'node:path';

import {parseDoc} from '../memoryParse.ts';
import type {IMemoryDoc, IMemoryEntry, MemoryKind} from '../memoryTypes.ts';

/** A document ready to be retained. */
export interface IHindsightDocument {
    /** The entry id (`F-316`) — also the upsert key. */
    documentId: string;
    /** The entry exactly as it stands in the file, heading and meta line included. */
    content: string;
    /** What the entry is, for the extractor's benefit. */
    context: string;
    /** Filterable dimensions; recall matches on these. */
    tags: string[];
    /** The same dimensions as plain metadata, for the server's own UI. */
    metadata: Record<string, string>;
    /** The entry's date as an ISO timestamp, when it has one. */
    timestamp?: string;
    observationScopes: string[][];
    /** Optional explicit entities attached when `HINDSIGHT_ENTITIES=1`. */
    entities?: IHindsightEntity[];
}

/** One entity attached to a retained document. */
export interface IHindsightEntity {
    text: string;
    type: string;
}

/** Every memory document carries this tag, so a search can exclude foreign ones. */
export const MEMORY_TAG = 'memory';

/** Tag for an entry's kind (`kind:friction`). */
export function kindTag(kind: MemoryKind): string {
    return `kind:${kind}`;
}

/** Tag for an entry's area (`area:core/blong-browser`). */
export function areaTag(area: string): string {
    return `area:${area}`;
}

/** Tag for an entry's status (`status:open`). */
export function statusTag(status: string): string {
    return `status:${status}`;
}

/** Statuses that still describe open work, whichever kind carries them. */
const OPEN_STATUSES = new Set(['open', 'planned', 'active']);

/** The lifecycle tag that scopes observations: `work:open` or `work:closed`. */
export function workTag(status: string | undefined): string {
    return status && !OPEN_STATUSES.has(status) ? 'work:closed' : 'work:open';
}

/** Tag for an entry's id (`id:F-316`). */
export function idTag(id: string): string {
    return `id:${id}`;
}

/** Tag for an entry's file (`path:.github/memory/friction.md`). */
export function pathTag(path: string): string {
    return `path:${path}`;
}

/**
 * The value of a prefixed tag, or `null` when the entry does not carry it.
 *
 * Tags are a flat list, so `id:F-316` is the only place an entry's id survives the
 * round trip through the server unless `document_id` is also read.
 */
export function tagValue(tags: readonly string[], prefix: string): string | null {
    const head = `${prefix}:`;
    const found = tags.find(tag => tag.startsWith(head));
    return found ? found.slice(head.length) : null;
}

/** `2026-09-30` becomes `2026-09-30T00:00:00Z`; anything else is passed through. */
export function isoDate(date: string | undefined): string | undefined {
    if (!date) return undefined;
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T00:00:00Z` : date;
}

/** Paths a body mentions that name a package or realm. */
const BODY_PATH = /\b(?:core|realm|suite|demo|test|tools|ext)\/(?:blong-)?[a-z0-9][a-z0-9-]*\b/g;

/** Cited memory entries in a body. */
const CITED_ENTRY = /\b(?:F|T|D|R)-\d{3,}\b/g;

/** True when explicit entities are switched on for this process. */
export function entitiesEnabled(env: Record<string, string | undefined> = process.env): boolean {
    const value = (env['HINDSIGHT_ENTITIES'] ?? '').trim().toLowerCase();
    return value === '1' || value === 'true' || value === 'yes' || value === 'on';
}

/**
 * The entities a retained entry supplies when the pilot earns them.
 *
 * They are explicit names, never extracted: `chunks` mode calls no LLM and `entity_labels`
 * only guides LLM extraction, so a literal list on the retain item is the only way to carry
 * the package and cited entries into the graph.
 */
export function entryEntities(entry: IMemoryEntry): IHindsightEntity[] {
    const found: IHindsightEntity[] = [];
    const seen = new Set<string>();
    const add = (text: string, type: string): void => {
        const clean = text.trim();
        if (!clean) return;
        const key = `${type}:${clean}`;
        if (seen.has(key)) return;
        seen.add(key);
        found.push({text: clean, type});
    };
    const addAll = (entities: readonly IHindsightEntity[]): void => {
        for (const entity of entities) {
            if (entity.type === 'ENTRY' && entity.text === entry.id) continue;
            add(entity.text, entity.type);
        }
    };
    if (entry.meta?.area) add(entry.meta.area, 'PACKAGE');
    addAll(textEntities(entry.body.join('\n')));
    return found;
}

/**
 * Package paths and cited entry ids a body mentions, as explicit entities.
 *
 * The page documents use the same extractor: a documentation page that names a
 * package links its observations to that package's observations in the topic
 * tree, and a skill names the packages it drives.
 */
export function textEntities(text: string): IHindsightEntity[] {
    const found: IHindsightEntity[] = [];
    const seen = new Set<string>();
    const add = (value: string, type: string): void => {
        const clean = value.trim();
        if (!clean) return;
        const key = `${type}:${clean}`;
        if (seen.has(key)) return;
        seen.add(key);
        found.push({text: clean, type});
    };
    for (const match of text.matchAll(BODY_PATH)) add(match[0], 'PACKAGE');
    for (const match of text.matchAll(CITED_ENTRY)) add(match[0], 'ENTRY');
    return found;
}

/** Build the document for one entry. */
export function entryDocument(
    root: string,
    doc: IMemoryDoc,
    entry: IMemoryEntry,
    options: {entities?: boolean} = {},
): IHindsightDocument {
    const path = relative(root, doc.path);
    const tags = [MEMORY_TAG, kindTag(doc.kind), idTag(entry.id), pathTag(path)];

    const {area, status, date} = entry.meta ?? {};
    if (area) {
        tags.push(areaTag(area));
    }
    if (status) {
        tags.push(statusTag(status));
    }
    const lifecycle = workTag(status);
    tags.push(lifecycle);
    const observationScopes = [[MEMORY_TAG, lifecycle]];
    const metadata: Record<string, string> = {id: entry.id, kind: doc.kind, path};
    if (area) metadata['area'] = area;
    if (status) metadata['status'] = status;
    if (date) metadata['date'] = date;

    const document: IHindsightDocument = {
        documentId: entry.id,
        // The digest is metadata, not body text the embedding should carry.
        content: doc.lines
            .slice(entry.start, entry.end + 1)
            .map(line => line.replace(/ · sha256:[0-9a-f]+(_?)$/, '$1'))
            .join('\n'),
        context: `${doc.kind} entry ${entry.id} in ${path}`,
        tags,
        metadata,
        observationScopes,
    };
    if (options.entities ?? entitiesEnabled()) {
        const entities = entryEntities(entry);
        if (entities.length > 0) document.entities = entities;
    }

    const timestamp = isoDate(date);
    if (timestamp) document.timestamp = timestamp;
    return document;
}

/**
 * Every entry of every document, as retainable documents.
 *
 * The root todo file's `## Manual` section is skipped for free: its items are plain
 * list lines, not `### <id>` entries, so the parser never yields them — which is
 * right, since they are the user's own list rather than something to index.
 */
export function entryDocuments(
    root: string,
    docs: readonly IMemoryDoc[],
    options: {entities?: boolean} = {},
): IHindsightDocument[] {
    return docs.flatMap(doc =>
        parseDoc(doc.lines).entries.map(entry => entryDocument(root, doc, entry, options)),
    );
}
