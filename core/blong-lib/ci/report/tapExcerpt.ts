/**
 * The readable reason inside a raw TAP stream.
 *
 * `tap.raw.tap` is tap's own view of a run — the `ok`/`not ok` tree with its `# Subtest:`
 * nesting — and for some failures it is the only place the reason exists. A file whose
 * budget expired is recorded in `tap.json` as a suite that failed with a synthesised
 * `timeout!` child, and a file tap *killed* leaves its failures out of that report
 * altogether; the stream still carries the `not ok … - timeout!` line, the `expired:` name
 * and the coverage gates that failed with it (@@F-539).
 *
 * The excerpt is deliberately small: the failing line, the assertions before it (what the
 * test had already proved when it ran out of budget) and the diagnostics after it, with
 * tap's handle dump collapsed to a count — it runs to hundreds of lines of socket
 * bookkeeping and says nothing the type breakdown does not.
 */

/** File inside a package's `.ci-report/` holding the full TAP stream of the last run. */
export const RAW_TAP_FILE = 'tap.raw.tap';

export interface IExcerptOptions {
    /** Lines kept before the failing one, where the last passing assertions are. */
    before?: number;
    /** Lines kept after it, where the diagnostics are. */
    after?: number;
    /** Longest line kept; a single tap diagnostic can run to thousands of characters. */
    maxLineLength?: number;
}

const DEFAULTS = {before: 10, after: 12, maxLineLength: 160} as const;

/** A TAP failure line, in the form `not ok 3 - name`. */
const NOT_OK = /^\s*not ok \d+ - (.*)$/;

/**
 * A line that states the failure in prose: an assertion, the framework's step that failed, or the
 * `reason:` tap prints under either.
 *
 * A suite prints why it failed **when** it fails, and tap writes its summary at the *end* of the
 * stream, so the two are a stack apart. Build #749's excerpt began at the middle of the stack and
 * lost `step eachWorkerTakesADifferentTicket failed: …`, the only line naming the test that broke —
 * the window alone cannot reach it (@@F-930).
 */
const REASON_LINE = [
    /\b[A-Za-z_$][\w.$]*(?:Error|Exception)(?:\s*\[[^\]]*\])?:\s*\S/,
    /\bstep\s+\S+\s+failed:\s*\S/,
    /^\s*step:\s*\S/,
    /^\s*reason:\s*\S/,
];

/** How far above the window a failure's message is looked for. */
const MAX_REASON_SCAN = 120;

/** Lines of the message's own block kept — the log line, the structured `step:` and `reason:`, and
 * the assertion they belong to. */
const MAX_REASON_LINES = 5;

const isReason = (line: string): boolean => REASON_LINE.some(pattern => pattern.test(line));

/**
 * A line that opens a step's own failure block: the framework's `… step x failed:` log line, or
 * tap's `✖ x` marker for the step it just reported.
 */
const STEP_FAILED = /^\s*(?:✖\s+\S|.*\bstep\s+\S+\s+failed:)/;

/** A new log record, which ends the block a step's message belongs to. */
const TIMESTAMPED = /^\s*\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

/**
 * Whether an excerpt already names the failure in prose, rather than only the stack it died in.
 *
 * The published bundle carries a window of its own, generated when it was written; a bundle whose
 * window is the stack alone sends the reader nowhere, and the artifact can answer (`@@F-930`).
 */
export function hasFailureMessage(text: string): boolean {
    return text.split(/\r?\n/).some(line => isReason(line));
}

/** Leading indentation of a line, tabs counted as one column. */
function indentOf(line: string): number {
    return line.length - line.trimStart().length;
}

/** The test name a `not ok` line reports, or `undefined` for any other line. */
function failingName(line: string): string | undefined {
    return NOT_OK.exec(line)?.[1]?.trim();
}

/**
 * The line of the `not ok` entry that belongs to `name`.
 *
 * Matched from the most specific form to the least, because one failing test appears twice
 * in a stream: the synthesised `timeout!` case *and* the group whose budget expired. A
 * name the stream does not carry falls back to the last failure in it, which is what a
 * file-level expiry looks like — tap writes its report before its own verdict, so a killed
 * file has no named entry at all.
 */
function locate(lines: readonly string[], name: string): number | undefined {
    const failures = lines
        .map((line, index) => ({name: failingName(line), index}))
        .filter((entry): entry is {name: string; index: number} => entry.name !== undefined);
    if (failures.length === 0) return undefined;

    const segments = name
        .split('›')
        .map(segment => segment.trim())
        .filter(segment => segment !== '');
    const last = segments.at(-1) ?? name;
    const groups = segments.slice(0, -1);
    const matchers = [
        (text: string) => text === last,
        (text: string) => text.endsWith(last),
        (text: string) => groups.some(group => text === group),
        (text: string) => groups.some(group => text.includes(group)),
    ];
    for (const matches of matchers) {
        const hit = failures.find(entry => matches(entry.name));
        if (hit) return hit.index;
    }
    return failures.at(-1)?.index;
}

/**
 * Replace tap's handle dump with a count of what it listed.
 *
 * The dump is a YAML block under `handles:` — one entry per open server, socket and child
 * process, at least three lines each, and around ninety lines in the timeout that motivated
 * this module — and it is the longest part of a timeout's diagnostics. The count keeps the
 * one thing that reads as a cause, and collapsing it *before* the failing line is located
 * and the window is chosen is what keeps what follows it (the `expired:` name, the run's
 * totals) inside the excerpt.
 */
function collapseHandles(lines: readonly string[]): string[] {
    const kept: string[] = [];
    for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index]!;
        if (line.trim() !== 'handles:') {
            kept.push(line);
            continue;
        }
        const indent = indentOf(line);
        let entries = 0;
        let next = index + 1;
        for (; next < lines.length; next += 1) {
            const candidate = lines[next]!;
            if (candidate.trim() === '' || indentOf(candidate) <= indent) break;
            // One entry per `- type:`, not per list item: the `events:` list under each is
            // three to six lines of its own and would treble the count.
            if (/^\s*-\s+type:/.test(candidate)) entries += 1;
        }
        kept.push(line);
        kept.push(`${' '.repeat(indent + 2)}… ${entries} open handle(s) dropped`);
        index = next - 1;
    }
    return kept;
}

/**
 * Shift the excerpt so the failing line starts at column zero.
 *
 * The nesting above it is clipped rather than indented negative, which keeps the relative
 * depth of the diagnostics below it (where the reason is) while putting the line the reader
 * came for at the left edge.
 */
function rebase(lines: readonly string[], indent: number): string[] {
    if (indent === 0) return [...lines];
    return lines.map(line =>
        line.trim() === '' || indentOf(line) <= indent ? line.trimStart() : line.slice(indent),
    );
}

/** Cut a line to `max` characters, marking that it was cut. */
function truncate(line: string, max: number): string {
    return line.length <= max ? line : `${line.slice(0, max - 1)}…`;
}

/**
 * The failure's message, when it sits above the window about to be shown.
 *
 * Two shapes are looked for, nearest first:
 *
 * - a **step's own block** — the log line `… step x failed:`, the structured `step:` and `reason:`
 *   tap prints under it, and the group's `▶`/`✖` markers. It names the failing test, which the
 *   assertion alone never does;
 * - a plain **prose line** — `AssertionError: …`, `reason: …` — for a suite that printed no step.
 *
 * Blank lines are crossed while looking for a step block, because the run interleaves other
 * records with it; they end the search for a plain message, because that is where one test's
 * output stops and another's begins. When the message is further up than the window reaches, the
 * gap is stated rather than closed silently, so the excerpt never reads as if the parts were
 * adjacent.
 *
 * Exported because the captured stderr needs the same rule: `blong-dev ci` prefers it for a process
 * that exited without a report entry, and a tail of twenty lines is just as able to lose the line
 * that names the test (`@@F-930`).
 */
export function failureMessageAbove(
    lines: readonly string[],
    start: number,
    maxLineLength: number,
): string[] {
    const limit = Math.max(0, start - MAX_REASON_SCAN);
    for (let index = start - 1; index >= limit; index -= 1) {
        if (!STEP_FAILED.test(lines[index]!)) continue;
        const block: string[] = [];
        for (let next = index; next < start && block.length < MAX_REASON_LINES; next += 1) {
            const line = lines[next]!;
            if (next > index && (line.trim() === '' || TIMESTAMPED.test(line))) break;
            block.push(line);
        }
        const gap = start - (index + block.length);
        return [
            ...block.map(line => truncate(line.trimEnd(), maxLineLength)),
            ...(gap > 0 ? [`… ${gap} line(s) skipped`] : []),
        ];
    }
    for (let index = start - 1; index >= limit; index -= 1) {
        const line = lines[index]!;
        if (line.trim() === '') return [];
        if (!isReason(line)) continue;
        let first = index;
        while (
            first > 0 &&
            index - first + 1 < MAX_REASON_LINES &&
            lines[first - 1]!.trim() !== '' &&
            isReason(lines[first - 1]!)
        ) {
            first -= 1;
        }
        const gap = start - index - 1;
        return [
            ...lines.slice(first, index + 1).map(line => truncate(line.trimEnd(), maxLineLength)),
            ...(gap > 0 ? [`… ${gap} line(s) skipped`] : []),
        ];
    }
    return [];
}

/**
 * The excerpt around the failure named by `name`, or `undefined` when the stream is empty.
 *
 * `name` is the report's own name for the test (`group › test`), which the stream records
 * as the innermost `not ok` line, so the group path is what the fallbacks match on.
 */
export function tapExcerpt(
    raw: string,
    name: string,
    options: IExcerptOptions = {},
): string | undefined {
    const {before, after, maxLineLength} = {...DEFAULTS, ...options};
    // Collapsed first, so both the search and the window are measured in what is shown: a
    // dump of ninety lines costs one line of the budget, not ninety.
    const display = collapseHandles(raw.split(/\r?\n/));
    const index = locate(display, name);
    const from = Math.max(0, (index ?? display.length) - before);
    const to = index === undefined ? display.length : index + after + 1;
    const window = display.slice(from, to).map(line => truncate(line.trimEnd(), maxLineLength));
    // The message a suite printed when it failed is above the window tap's summary needs; keeping
    // it is what names the test that broke, and the marker says it is not adjacent (@@F-930).
    const reason = index === undefined ? [] : failureMessageAbove(display, from, maxLineLength);
    // The stream ends with the run's totals and coverage gates, and a blank line means
    // nothing at either end of an excerpt.
    while (window.length > 0 && window.at(-1)?.trim() === '') window.pop();
    while (window.length > 0 && window[0]?.trim() === '') window.shift();
    const rebased = rebase(window, index === undefined ? 0 : indentOf(display[index]!));
    const excerpt = [...reason, ...rebased];
    return excerpt.length > 0 ? excerpt.join('\n') : undefined;
}
