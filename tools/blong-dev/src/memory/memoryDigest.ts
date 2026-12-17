/**
 * Per-entry integrity digest.
 *
 * The digest lives in the entry's meta line and covers the canonical form of the
 * entry's identity, heading, meta and body — everything except the digest field
 * itself. It is a short SHA-256 prefix; `check` fails when an entry was hand-edited
 * without the CLI re-signing it, and `memory sign <id>` refreshes it.
 */

import {createHash} from 'node:crypto';

import type {IMemoryEntry, IMemoryMeta} from './memoryTypes.ts';

/** Prefix written in the meta line. */
export const DIGEST_PREFIX = 'sha256:';

/** How many hex characters of the SHA-256 the meta line carries. */
export const DIGEST_HEX_LENGTH = 12;

/** Normalise line endings and strip a trailing newline from a body. */
export function normaliseBodyLines(body: readonly string[]): string[] {
    const joined = body.join('\n').replace(/\r\n?/g, '\n');
    const lines = joined.split('\n');
    while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
    return lines;
}

/** The canonical bytes hashed for an entry. */
export function canonicalEntryBytes(input: {
    id: string;
    title: string;
    meta: Pick<IMemoryMeta, 'date' | 'area' | 'status'>;
    body: readonly string[];
}): string {
    const body = normaliseBodyLines(input.body);
    return [
        `id:${input.id}`,
        `title:${input.title.trim()}`,
        `date:${input.meta.date}`,
        `area:${input.meta.area}`,
        `status:${input.meta.status}`,
        '',
        ...body,
    ].join('\n');
}

/** `sha256:<12 hex>` over an entry's canonical bytes. */
export function computeEntryDigest(input: {
    id: string;
    title: string;
    meta: Pick<IMemoryMeta, 'date' | 'area' | 'status'>;
    body: readonly string[];
}): string {
    const hash = createHash('sha256');
    hash.update(canonicalEntryBytes(input), 'utf8');
    return `${DIGEST_PREFIX}${hash.digest('hex').slice(0, DIGEST_HEX_LENGTH)}`;
}

/** The meta line with a freshly computed digest. */
export function signMeta(
    id: string,
    title: string,
    meta: IMemoryMeta,
    body: readonly string[],
): IMemoryMeta {
    return {...meta, digest: computeEntryDigest({id, title, meta, body})};
}

/** True when an entry's meta carries a digest that matches its content. */
export function entryDigestMatches(entry: IMemoryEntry): boolean {
    const meta = entry.meta;
    if (!meta?.digest) return false;
    return (
        meta.digest ===
        computeEntryDigest({
            id: entry.id,
            title: entry.title,
            meta,
            body: entry.body,
        })
    );
}

/** True when an entry's meta carries a syntactically valid digest at all. */
export function hasDigest(entry: IMemoryEntry): boolean {
    return Boolean(entry.meta?.digest);
}
