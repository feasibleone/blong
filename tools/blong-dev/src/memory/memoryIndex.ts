/**
 * Legacy generated-index handling.
 *
 * Memory files used to carry a generated index block (status totals and a bullet per entry)
 * between `<!-- memory:index -->` markers. Totals and the index are now derived views
 * (`memorySummary.ts`) and are never written into a file; the parser still recognises the
 * old markers so a checkout that pulls midway stays readable and `format`/`migrate` can
 * strip the block.
 */

import {INDEX_END, INDEX_START} from './memoryTypes.ts';

/** True when the line is a generated-index marker. */
export function isIndexMarker(line: string): boolean {
    return line.trim() === INDEX_START || line.trim() === INDEX_END;
}

/** The inclusive 0-based line range of a legacy index block, or `null`. */
export function indexRangeOf(lines: readonly string[]): [number, number] | null {
    const start = lines.findIndex(line => line.trim() === INDEX_START);
    if (start < 0) return null;
    const end = lines.findIndex((line, index) => index > start && line.trim() === INDEX_END);
    return end > start ? [start, end] : null;
}

/** Remove a legacy generated index block, returning a new array of lines. */
export function stripIndexBlock(lines: readonly string[]): string[] {
    const range = indexRangeOf(lines);
    if (!range) return [...lines];
    return [...lines.slice(0, range[0]), ...lines.slice(range[1] + 1)];
}

/** True when a file still carries a legacy generated index block. */
export function hasIndexBlock(lines: readonly string[]): boolean {
    return indexRangeOf(lines) !== null;
}
