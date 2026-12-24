/**
 * The plan overview: the problem and design paragraphs a plan starts from, and the rationale
 * entry they move into when the plan is initialised.
 *
 * The parser works on both an `IPlanDocument` and a plain markdown ticket description, because
 * the two carry the same body. The renderer replaces the two labelled paragraphs with a single
 * linked rationale line and leaves the rest of the section in place.
 */

const OVERVIEW_HEADING = /^##\s+(?:\d+\.\s+)?Overview\s*$/i;
const ANY_H2 = /^##\s/;
const PROBLEM_LABEL = /^\*\*The problem\.\*\*/i;
const BUILDING_LABEL = /^\*\*What we are building\.\*\*/i;
const RATIONALE_LABEL = /^\*\*Rationale\.\*\*/i;

const LINKED_RATIONALE =
    /\[@@(?<id>R-\d{3,})(?:\s+(?<title>[^\]]*))?\]\((?<link>[^)]*)\)/;
const BARE_RATIONALE = /@@(?<id>R-\d{3,})(?:\s+(?<title>[^*\n]*))?/;

/** The rationale reference an overview carries, if any. */
export interface IOverviewRationale {
    id: string;
    title: string;
    link?: string;
}

/** What the overview says, and the problems a reader has to fix. */
export interface IPlanOverview {
    /** True when the plan has an `## Overview` section at all. */
    present: boolean;
    /** The labelled problem paragraph, label included, line by line. */
    problem?: string[];
    /** The labelled design paragraph, label included, line by line. */
    building?: string[];
    rationale?: IOverviewRationale;
    problems: string[];
}

function linesOf(text: string): {lines: string[]; trailing: boolean} {
    const normalised = text.replace(/\r\n/g, '\n');
    const lines = normalised.split('\n');
    const trailing = lines.length > 0 && lines[lines.length - 1] === '';
    if (trailing) lines.pop();
    return {lines, trailing};
}

/** Find the overview section bounds. */
function overviewBounds(lines: readonly string[]): {heading: number; end: number} | null {
    const heading = lines.findIndex(line => OVERVIEW_HEADING.test(line.trim()));
    if (heading === -1) return null;
    let end = lines.length;
    for (let index = heading + 1; index < lines.length; index += 1) {
        if (ANY_H2.test(lines[index] ?? '')) {
            end = index;
            break;
        }
    }
    return {heading, end};
}

interface ILabelledBlock {
    key: 'problem' | 'building' | 'rationale';
    start: number;
    /** End exclusive, blank separator excluded. */
    end: number;
    lines: string[];
}

function labelledBlocks(body: readonly string[]): ILabelledBlock[] {
    const blocks: ILabelledBlock[] = [];
    for (let index = 0; index < body.length; index += 1) {
        const line = body[index] ?? '';
        const key = PROBLEM_LABEL.test(line)
            ? 'problem'
            : BUILDING_LABEL.test(line)
              ? 'building'
              : RATIONALE_LABEL.test(line)
                ? 'rationale'
                : null;
        if (!key) continue;
        let end = index + 1;
        while (end < body.length && (body[end] ?? '').trim() !== '') end += 1;
        blocks.push({key, start: index, end, lines: body.slice(index, end)});
        index = end - 1;
    }
    return blocks;
}

/** Parse the overview section of a plan or ticket description. */
export function parseOverview(text: string): IPlanOverview {
    const {lines} = linesOf(text);
    const bounds = overviewBounds(lines);
    if (!bounds) return {present: false, problems: []};
    const body = lines.slice(bounds.heading + 1, bounds.end);
    const blocks = labelledBlocks(body);
    const overview: IPlanOverview = {present: true, problems: []};
    for (const block of blocks) {
        if (block.key === 'problem') overview.problem = block.lines;
        else if (block.key === 'building') overview.building = block.lines;
        else {
            const textOf = block.lines.join(' ').trim();
            const link = LINKED_RATIONALE.exec(textOf);
            if (link?.groups?.['id']) {
                const id = link.groups['id'];
                const title = (link.groups['title'] ?? '').trim();
                const target = link.groups['link'] ?? '';
                overview.rationale = {
                    id,
                    title,
                    ...(target !== '' ? {link: target} : {}),
                };
            } else {
                const bare = BARE_RATIONALE.exec(textOf);
                if (bare?.groups?.['id']) {
                    overview.rationale = {
                        id: bare.groups['id'],
                        title: (bare.groups['title'] ?? '').trim(),
                    };
                } else {
                    overview.problems.push(
                        'the overview rationale line is malformed — expected ' +
                            '`**Rationale.** [@@R-…](…)`',
                    );
                }
            }
        }
    }
    if (!overview.rationale) {
        const missing = [
            ...(overview.problem ? [] : ['**The problem.**']),
            ...(overview.building ? [] : ['**What we are building.**']),
        ];
        // An overview that carries neither paragraph is a hand-written one, not a draft this
        // tooling produced; the two labels are the contract of a plan draft.
        if (missing.length === 1 && (overview.problem || overview.building)) {
            overview.problems.push(`the overview is missing ${missing[0]} — both paragraphs are needed`);
        }
    }
    return overview;
}

/** The line(s) that replace the overview paragraphs with a linked rationale reference. */
export function rationaleBlockLines(id: string, title: string, link?: string): string[] {
    if (!link) return ['**Rationale.**', `@@${id} ${title}`.trim()];
    return ['**Rationale.**', `[@@${id} ${title}](${link})`];
}

/** Replace the overview's labelled paragraphs with a rationale block. */
export function replaceOverviewRationale(text: string, block: readonly string[]): string {
    const {lines, trailing} = linesOf(text);
    const bounds = overviewBounds(lines);
    if (!bounds) return text;
    const body = lines.slice(bounds.heading + 1, bounds.end);
    const blocks = labelledBlocks(body);
    const skip = new Set<number>();
    let first = body.length;
    for (const item of blocks) {
        first = Math.min(first, item.start);
        for (let index = item.start; index < item.end; index += 1) skip.add(index);
        if (item.end < body.length && (body[item.end] ?? '').trim() === '') skip.add(item.end);
    }
    const kept: string[] = [];
    let insertAt: number | null = null;
    for (let index = 0; index < body.length; index += 1) {
        if (index === first && insertAt === null) insertAt = kept.length;
        if (skip.has(index)) continue;
        kept.push(body[index] ?? '');
    }
    if (insertAt === null) insertAt = kept.findIndex(line => line.trim() !== '');
    if (insertAt === -1) insertAt = kept.length;
    kept.splice(insertAt, 0, ...block);
    const ordered = [...lines.slice(0, bounds.heading + 1), ...kept, ...lines.slice(bounds.end)];
    const collapsed: string[] = [];
    let inOverview = false;
    for (let index = 0; index < ordered.length; index += 1) {
        const line = ordered[index] ?? '';
        if (index === bounds.heading + 1) inOverview = true;
        if (inOverview && index === bounds.end) inOverview = false;
        if (
            inOverview &&
            line.trim() === '' &&
            (collapsed[collapsed.length - 1] ?? '').trim() === ''
        )
            continue;
        collapsed.push(line);
    }
    // Ensure a blank line between the heading and the block, and between the block and what
    // follows it.
    const headingAt = collapsed.findIndex(line => OVERVIEW_HEADING.test(line.trim()));
    if (headingAt >= 0) {
        if ((collapsed[headingAt + 1] ?? '').trim() !== '') collapsed.splice(headingAt + 1, 0, '');
        const blockEnd = headingAt + 1 + (collapsed[headingAt + 1]?.trim() === '' ? 1 : 0) + block.length;
        if (blockEnd < collapsed.length && (collapsed[blockEnd] ?? '').trim() !== '')
            collapsed.splice(blockEnd, 0, '');
    }
    return `${collapsed.join('\n')}${trailing ? '\n' : ''}`;
}
