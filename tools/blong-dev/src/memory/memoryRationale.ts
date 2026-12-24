/**
 * The dated state line of a rationale entry.
 *
 * A rationale is `planned` from the day it is written and `implemented` once the work it
 * describes has landed. The meta line keeps the planned date, and the implemented date lives in
 * a single body line so the original date is never overwritten.
 */

const IMPLEMENTED_LINE = /^Implemented\s*:/;
const IMPLEMENTED_DATE = /^Implemented:\s*(\d{4}-\d{2}-\d{2})$/;

/** True when a line is the rationale's implemented date line, valid or malformed. */
export function isImplementedLine(line: string): boolean {
    return IMPLEMENTED_LINE.test(line.trim());
}

/** Every implemented date line in a body, in order. */
export function implementedLines(body: readonly string[]): string[] {
    return body.filter(isImplementedLine);
}

/** The date carried by an implemented line, or `null` when the line is malformed. */
export function implementedDate(line: string): string | null {
    return IMPLEMENTED_DATE.exec(line.trim())?.[1] ?? null;
}

/** A body with every implemented date line removed, leading blank lines cleaned up. */
export function withoutImplementedDate(body: readonly string[]): string[] {
    const kept = body.filter(line => !isImplementedLine(line));
    while (kept.length > 0 && kept[0]!.trim() === '') kept.shift();
    return kept;
}

/** A body whose first line is `Implemented: <date>`, replacing any earlier date line. */
export function withImplementedDate(body: readonly string[], date: string): string[] {
    const rest = withoutImplementedDate(body);
    return rest.length === 0 ? [`Implemented: ${date}`] : [`Implemented: ${date}`, '', ...rest];
}
