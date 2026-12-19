/**
 * Markdown formatting rules for memory files.
 *
 * `blong-dev lint` runs cspell and eslint but not markdownlint, so markdown
 * formatting problems were only ever visible in the editor. These are the rules
 * this file format can actually break — not the whole of markdownlint — checked
 * here so the CLI (and CI) can see them too.
 *
 * The wrapper used to break three of them itself: it wrapped inside an emphasis
 * span (MD037), started a continuation line with a token markdown reads as block
 * syntax — a colour literal, a numbered option (MD018, MD031/MD032) — and left a
 * body's `*asterisk emphasis*` as it arrived (MD049). The wrapper no longer
 * produces them, and they are checked here because a body can still arrive with
 * one, and because a hand edit can reintroduce them.
 *
 * The rules the format deliberately does *not* follow are settled in the
 * repository's `.markdownlint.json` (line length 100, to match prettier).
 */

import type {} from './memoryTypes.ts';

export interface IMarkdownProblem {
    /** 1-based line number. */
    line: number;
    rule: string;
    message: string;
}

const FENCE = /^\s*(?:```|~~~)/;
const HEADING = /^(#{1,6})\s/;
const BULLET = /^\s*[-*+]\s/;
const ORDERED = /^\s*\d+[.)]\s/;
const TABLE = /^\s*\|/;
/**
 * A line that belongs to the list or table above it rather than following it.
 *
 * A wrapped item continues on an indented line — the wrapper every memory body goes through produces
 * exactly that — and markdown reads it as part of the same item, so a list needs no blank line
 * between its own item and that item's second line. This checker used to read it as content after the
 * list and report MD031 on a file that markdownlint accepts, while the blank line it then asked for
 * was MD012 to markdownlint: no ending satisfied both (F-709).
 */
const CONTINUATION = /^\s{2,}\S/;
/** Whether a line contains an HTML-looking tag, scanned without quadratic backtracking. */
function hasHtmlTag(line: string): boolean {
    const lastClose = line.lastIndexOf('>');
    if (lastClose < 0) return false;
    for (let i = 0; i < lastClose; i += 1) {
        if (line[i] !== '<') continue;
        let next = i + 1;
        if (line[next] === '/') next += 1;
        const first = line[next];
        if (
            first !== undefined &&
            ((first >= 'a' && first <= 'z') || (first >= 'A' && first <= 'Z'))
        ) {
            return true;
        }
    }
    return false;
}

const EMPHASIS_ONLY = /^\s*(?:\*\*[^*]+\*\*|_[^_]+_|\*[^*]+\*)\s*$/;
const CODE_SPAN = /`[^`]*`/g;
/** `#fff` at the start of a line is a heading with no space after the hash. */
const ATX_NO_SPACE = /^#{1,6}[^#\s]/;
/** A real asterisk emphasis span (at most a phrase), not `**bold**` and not a glob. */
const ASTERISK_EMPHASIS = /(?<![\w*])\*[^\s*_]+(?:\s+[^\s*_]+){0,5}\*(?![\w*])/;
/** `* spaced *` — markdownlint's MD037 shape, scanned linearly. */
function hasSpacedEmphasis(line: string): boolean {
    for (let i = 0; i < line.length; i += 1) {
        const char = line[i]!;
        if (char !== '*' && char !== '_') continue;
        if (i > 0 && !/\s/.test(line[i - 1]!)) continue;
        let j = i + 1;
        while (j < line.length && /\s/.test(line[j]!)) j += 1;
        if (j === i + 1) continue;
        if (j - (i + 1) < 2) continue;
        while (j < line.length && line[j] !== '*' && line[j] !== '_') j += 1;
        if (j >= line.length) continue;
        if (!/\s/.test(line[j - 1]!)) continue;
        if (j + 1 < line.length && !/\s/.test(line[j + 1]!)) continue;
        return true;
    }
    return false;
}

/**
 * Check the markdown shape of a document's lines.
 *
 * `exempt` holds 0-based line indices the format owns: the generated index block
 * and the user's own manual items, which are kept exactly as they were written.
 */
export function checkMarkdown(
    lines: readonly string[],
    exempt: ReadonlySet<number> = new Set(),
): IMarkdownProblem[] {
    const problems: IMarkdownProblem[] = [];
    const headings = new Map<string, number>();
    const report = (index: number, rule: string, message: string): void => {
        problems.push({line: index + 1, rule, message});
    };
    const exemptAt = (index: number): boolean => {
        if (exempt.has(index)) return true;
        // Also exempt the fence-free blank run that separates exempt regions.
        return exempt.has(index - 1) || exempt.has(index + 1);
    };

    let inFence = false;
    let previousLevel = 0;
    lines.forEach((line, index) => {
        const next = lines[index + 1] ?? '';
        const before = index === 0 ? '' : (lines[index - 1] ?? '');
        const blank = line.trim() === '';
        const fenced = inFence || FENCE.test(line);
        // An exempt line is one the format owns: the user's own items are kept as
        // they were written, so their indented fences and trailing spaces are not
        // ours to complain about. The fence state still has to be tracked.
        const owned = exemptAt(index);

        if (!owned) {
            if (line !== line.trimEnd()) report(index, 'MD009', 'trailing whitespace');
            if (/^\t/.test(line)) report(index, 'MD010', 'hard tab used for indentation');
        }
        if (!fenced && !owned) {
            if (hasHtmlTag(line) && !line.includes('`')) {
                report(index, 'MD033', 'inline HTML reads as an element; wrap it in backticks');
            }
            if (EMPHASIS_ONLY.test(line))
                report(index, 'MD036', 'emphasis used instead of a heading');

            // The four shapes a wrapped body produced and neither this checker nor
            // `lint` reported (T-175). Code spans are removed before the emphasis
            // rules, so `git log --abbrev=12` is never read as emphasis.
            if (ATX_NO_SPACE.test(line)) {
                report(
                    index,
                    'MD018',
                    'no space after hash on atx style heading — backtick the token (`#ccc`)',
                );
            }
            for (const span of line.match(CODE_SPAN) ?? []) {
                if (span.slice(1, -1) !== span.slice(1, -1).trim())
                    report(index, 'MD038', 'spaces inside a code span');
            }
            const bare = line.replace(CODE_SPAN, '');
            if (ASTERISK_EMPHASIS.test(bare))
                report(index, 'MD049', 'emphasis style: use underscores, not asterisks');
            if (hasSpacedEmphasis(line))
                report(index, 'MD037', 'spaces inside emphasis markers');

            const heading = HEADING.exec(line);
            if (heading) {
                const level = heading[1]?.length ?? 0;
                if (previousLevel !== 0 && level > previousLevel + 1) {
                    report(index, 'MD001', `heading jumps from h${previousLevel} to h${level}`);
                }
                previousLevel = level;
                const title = line.replace(HEADING, '').trim();
                const seen = headings.get(title);
                if (seen !== undefined)
                    report(index, 'MD024', `duplicate heading (also on line ${seen})`);
                else headings.set(title, index + 1);
                if (before.trim() !== '') report(index, 'MD022', 'no blank line above the heading');
                if (next.trim() !== '') report(index, 'MD022', 'no blank line below the heading');
            }
        }

        // Lists, fences and tables need air around them, but only when they are
        // the first or last line of their block. A wrapped item's continuation is
        // part of the block, so it neither ends the list above nor begins a new
        // item below (F-709).
        if (!fenced && !owned) {
            const blockStart =
                (BULLET.test(line) || ORDERED.test(line) || TABLE.test(line)) &&
                !BULLET.test(before) &&
                !ORDERED.test(before) &&
                !TABLE.test(before) &&
                !CONTINUATION.test(before);
            const blockEnd =
                (BULLET.test(line) || ORDERED.test(line) || TABLE.test(line)) &&
                !BULLET.test(next) &&
                !ORDERED.test(next) &&
                !TABLE.test(next) &&
                !CONTINUATION.test(next);
            if (blockStart && before.trim() !== '')
                report(index, 'MD032', 'list or table needs a blank line above it');
            if (blockEnd && next.trim() !== '')
                report(index, 'MD031', 'list or table needs a blank line below it');
        }

        if (FENCE.test(line)) {
            if (!inFence && !owned) {
                if (line.replace(FENCE, '').trim() === '')
                    report(index, 'MD040', 'fenced code block has no language');
                if (before.trim() !== '')
                    report(index, 'MD031', 'code fence needs a blank line above it');
            }
            inFence = !inFence;
            if (!inFence && !owned && next.trim() !== '')
                report(index, 'MD031', 'code fence needs a blank line below it');
        }

        if (!owned) {
            if (blank && before.trim() === '' && index > 0)
                report(index, 'MD012', 'more than one blank line');
            if (blank && !inFence && /^\s{4,}\S/.test(next))
                report(index + 1, 'MD046', 'indented code block; use a fence');
        }
    });

    if (inFence) report(lines.length - 1, 'MD031', 'unclosed code fence');
    return problems;
}
