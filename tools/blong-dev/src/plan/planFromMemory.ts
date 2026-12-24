/**
 * Scaffolding a draft plan from selected memory entries.
 *
 * The entries already exist — a group found by `memory group` — and the plan links them rather
 * than copying them. Todos become checkbox task lines (checked when done), and the decisions,
 * frictions and rationales become linked context under `Decisions and frictions`.
 */

import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {join, relative} from 'node:path';

import {isKnownArea, isReservedArea} from '../memory/memoryPaths.ts';
import {listEntries, type IMemoryEntryView} from '../memory/memoryView.ts';
import {MAX_TITLE_LENGTH} from '../memory/memoryTypes.ts';
import {UsageError} from '../utils/usageError.ts';
import {entryLink} from './planLinks.ts';
import {parsePlan, renderPlan, type IPlanDocument, type IPlanMeta} from './planParse.ts';
import {planEntryLine} from './planSections.ts';

export interface IFromMemoryOptions {
    slug: string;
    ids: readonly string[];
    title?: string;
    primaryArea?: string;
    force?: boolean;
    date?: string;
}

export interface IFromMemoryResult {
    path: string;
    title: string;
    primaryArea: string;
    tasks: number;
    context: number;
    plan: IPlanDocument;
}

const capitalise = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

function defaultTitle(slug: string): string {
    return slug
        .split(/[-_]+/)
        .filter(Boolean)
        .map(capitalise)
        .join(' ');
}

/**
 * Write a check-clean draft plan that links the selected entries.
 *
 * Unknown ids fail before anything is written, and an existing plan file is refused unless
 * `--force` says to replace it.
 */
export function planFromMemory(root: string, options: IFromMemoryOptions): IFromMemoryResult {
    const slug = options.slug.trim();
    if (!slug) throw new UsageError('plan from-memory needs a <slug>');
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(slug)) {
        throw new UsageError(`slug "${slug}" is not a safe plan folder name`);
    }
    if (options.ids.length === 0) {
        throw new UsageError('plan from-memory needs at least one memory id');
    }
    const byId = new Map(listEntries(root).map(entry => [entry.id.toUpperCase(), entry]));
    const selected: IMemoryEntryView[] = [];
    const unknown: string[] = [];
    for (const raw of options.ids) {
        const id = raw.trim().toUpperCase();
        const entry = byId.get(id);
        if (!entry) unknown.push(id);
        else if (!selected.includes(entry)) selected.push(entry);
    }
    if (unknown.length > 0) {
        throw new UsageError(`unknown memory id(s): ${unknown.join(', ')}`);
    }

    const title = (options.title ?? defaultTitle(slug)).trim();
    if (!title) throw new UsageError('plan from-memory needs a title');
    if (title.length > MAX_TITLE_LENGTH) {
        throw new UsageError(
            `title is ${title.length} characters; keep it under ${MAX_TITLE_LENGTH}`,
        );
    }

    const areaProblem = (value: string): string | undefined =>
        !value || isReservedArea(value) || !isKnownArea(root, value)
            ? `primary area "${value}" is not a known package area`
            : undefined;
    let primaryArea = options.primaryArea?.trim();
    if (primaryArea) {
        const problem = areaProblem(primaryArea);
        if (problem) throw new UsageError(problem);
    } else {
        primaryArea = selected
            .map(entry => entry.area)
            .find(area => area && !isReservedArea(area) && isKnownArea(root, area));
        if (!primaryArea) {
            throw new UsageError(
                'no package area among the selected entries — pass --primary-area <package>',
            );
        }
    }

    const planDir = join(root, 'plans', slug);
    const path = join(planDir, 'plan.md');
    if (existsSync(path) && !options.force) {
        throw new UsageError(
            `${relative(root, path)} already exists — pass --force to replace it, or choose another slug`,
        );
    }

    const todos = selected.filter(entry => entry.kind === 'todo');
    const context = selected.filter(entry => entry.kind !== 'todo');
    const created = options.date ?? new Date().toISOString().slice(0, 10);
    const meta: IPlanMeta = {
        slug,
        title,
        status: 'draft',
        created,
        primaryArea,
    };
    const lines: string[] = [
        '---',
        `slug: ${slug}`,
        `title: ${JSON.stringify(title)}`,
        'status: draft',
        `created: ${created}`,
        `primaryArea: ${primaryArea}`,
        '---',
        '',
        `# ${title} — implementation plan`,
        '',
        '<!-- Write one paragraph saying what this plan builds and the decisions it rests on. -->',
        '',
        '**Status: draft.** <!-- what approval needs to settle -->',
        '',
        '## 1. Overview',
        '',
        '**The problem.**',
        '',
        '**What we are building.**',
        '',
        '**Done means.**',
        '',
        '- <!-- a verifiable sentence -->',
        '',
        '## 2. Technical approach',
        '',
        '### Where the capability lands',
        '',
        '- <!-- the package or layer this changes -->',
        '',
        '## 3. Work breakdown',
        '',
        '### Group 1: The selected work',
        '',
    ];
    if (todos.length === 0) {
        lines.push('<!-- no todo entries were selected -->', '');
    } else {
        lines.push('<!-- prettier-ignore -->');
        for (const entry of todos) {
            const checked = entry.status === 'done' ? 'x' : ' ';
            const link = entryLink(root, path, entry);
            lines.push(`- [${checked}] [@@${entry.id} ${entry.title}](${link})`);
        }
        lines.push('');
    }
    lines.push('## 4. Tracking', '', 'This plan was scaffolded by `plan from-memory`.', '');
    if (context.length > 0) {
        lines.push('## Decisions and frictions', '');
        for (const entry of context) {
            lines.push(planEntryLine(root, path, entry));
        }
        lines.push('');
    }
    lines.push(
        '## 5. Considerations',
        '',
        '**Assumptions.** <!-- what this plan takes as given -->',
        '',
        '**Risks.** <!-- what could make it fail -->',
        '',
        '**Not included.** <!-- what was deliberately deferred -->',
        '',
    );

    mkdirSync(planDir, {recursive: true});
    const text = lines.join('\n');
    writeFileSync(path, text, 'utf8');
    const plan = parsePlan(text, path);
    if (meta.primaryArea === undefined) throw new UsageError('no primary area');
    return {
        path,
        title,
        primaryArea,
        tasks: todos.length,
        context: context.length,
        plan,
    };
}

export type {IPlanDocument};
