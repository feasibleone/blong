/**
 * The rationale entry a plan's overview becomes.
 *
 * A plan starts from two paragraphs — the problem and what is being built — and those are the
 * reasoning a later reader searches for. `plan init` writes them into one `R-` entry in the
 * plan's primary package, leaves a linked reference in the overview, and marks the entry
 * implemented when the plan is released complete.
 */

import {writeFileSync} from 'node:fs';
import {join} from 'node:path';

import {addMemoryEntry} from '../memory/memoryAdd.ts';
import {bodyLines, entryLines, insertEntry, removeEntry, writeDoc} from '../memory/memoryEdit.ts';
import {ingestEntries} from '../memory/memoryIngest.ts';
import {parseDoc, readDoc} from '../memory/memoryParse.ts';
import {isKnownArea, isReservedArea, listMemoryFiles} from '../memory/memoryPaths.ts';
import {listEntries} from '../memory/memoryView.ts';
import {withImplementedDate} from '../memory/memoryRationale.ts';
import {MAX_TITLE_LENGTH, SECTION_FOR_STATUS} from '../memory/memoryTypes.ts';
import {originRepo} from './planGithub.ts';
import {entryHeading, entryLink, githubAnchor} from './planLinks.ts';
import {parseOverview, rationaleBlockLines, replaceOverviewRationale} from './planOverview.ts';
import {
    parsePlan,
    planTitle,
    readPlan,
    renderPlan,
    writeMeta,
    type IPlanDocument,
} from './planParse.ts';
import {planIssue, planSlug, provenanceLine, type IPlanIssueRef} from './planTasks.ts';
import {planFiles} from './planLink.ts';
import {planTicket, type IPlanTicketApi, type IPlanTicketRow, type ITicketMirrorRow} from './planTicket.ts';

/** The package that owns a plan's rationale, or why it cannot be resolved. */
export interface IPrimaryAreaResult {
    area?: string;
    problem?: string;
}

/** Resolve the plan's primary area from the option, the front matter, or the first package item. */
export function resolvePrimaryArea(
    root: string,
    plan: IPlanDocument,
    optionArea?: string,
): IPrimaryAreaResult {
    const check = (value: string, source: string): IPrimaryAreaResult => {
        const area = value.trim();
        if (isReservedArea(area)) {
            return {
                problem:
                    `${source} "${area}" is a reserved root area — a rationale belongs in a ` +
                    'package',
            };
        }
        if (!isKnownArea(root, area)) {
            return {problem: `${source} "${area}" is not a known package area`};
        }
        return {area};
    };
    const explicit = optionArea?.trim();
    if (explicit) return check(explicit, 'primary area');
    const fromMeta = plan.meta.primaryArea?.trim();
    if (fromMeta) return check(fromMeta, 'front matter primaryArea');
    for (const item of [...plan.tasks, ...plan.decisions]) {
        const area = item.area?.trim();
        if (!area || isReservedArea(area)) continue;
        return check(area, `${item.id ?? 'item'} area`);
    }
    return {
        problem:
            'no package area found for the rationale — set `primaryArea` in the front matter ' +
            'or pass `--rationale-area <package>`',
    };
}

/** What creating a rationale did, or would do. */
export interface ICreateRationaleResult {
    created: Array<{
        id: string;
        title: string;
        area: string;
        status: string;
        date?: string;
        path?: string;
    }>;
    skipped?: string;
    problems: string[];
    plan: IPlanDocument;
}

/** Create the rationale entry from the draft overview and replace the paragraphs with its link. */
export async function createPlanRationale(
    root: string,
    plan: IPlanDocument,
    options: {
        apply?: boolean;
        slug?: string;
        area?: string;
        date?: string;
        issue?: IPlanIssueRef;
    } = {},
): Promise<ICreateRationaleResult> {
    const slug = options.slug ?? plan.meta.slug ?? planSlug(plan.path);
    const issue = options.issue ?? planIssue(plan);
    const text = plan.lines.join('\n');
    const overview = parseOverview(text);
    if (!overview.present) {
        return {created: [], skipped: 'no Overview section', problems: [], plan};
    }
    if (overview.rationale) {
        return {
            created: [],
            skipped: `already linked to ${overview.rationale.id}`,
            problems: [],
            plan,
        };
    }
    const problems = [...overview.problems];
    if (!overview.problem) problems.push('the overview is missing "**The problem.**"');
    if (!overview.building) problems.push('the overview is missing "**What we are building.**"');
    const title = planTitle(plan).trim();
    if (!title) problems.push('the plan has no title for its rationale entry');
    if (title.length > MAX_TITLE_LENGTH) {
        problems.push(
            `the plan title is ${title.length} characters; keep it under ${MAX_TITLE_LENGTH} ` +
                'for the rationale entry',
        );
    }
    const resolved = resolvePrimaryArea(root, plan, options.area);
    if (!resolved.area) {
        problems.push(resolved.problem ?? 'no primary area could be resolved');
    }
    if (problems.length > 0 || !resolved.area) {
        return {created: [], problems, plan};
    }
    const body = bodyLines(
        [
            (overview.problem ?? []).join('\n'),
            '',
            (overview.building ?? []).join('\n'),
            '',
            provenanceLine(slug, issue),
        ].join('\n'),
    );
    const date = options.date ?? new Date().toISOString().slice(0, 10);
    if (!options.apply) {
        return {
            created: [{id: '(new)', title, area: resolved.area, status: 'planned', date}],
            problems: [],
            plan,
        };
    }
    const entry = await addMemoryEntry(root, {
        kind: 'rationale',
        title,
        area: resolved.area,
        body,
        status: 'planned',
        date,
    });
    const link = entryLink(root, plan.path, {id: entry.id, title, path: entry.path});
    const nextText = replaceOverviewRationale(
        text,
        rationaleBlockLines(entry.id, title, link),
    );
    writeFileSync(plan.path, nextText, 'utf8');
    const next = parsePlan(nextText, plan.path);
    return {
        created: [
            {id: entry.id, title, area: entry.area, status: entry.status, date, path: entry.path},
        ],
        problems: [],
        plan: next,
    };
}

/** Mark the plan's linked rationale implemented with the release date, when it has one. */
export async function markRationaleImplemented(
    root: string,
    plan: IPlanDocument,
    date: string,
): Promise<string | null> {
    const overview = parseOverview(plan.lines.join('\n'));
    const id = overview.rationale?.id;
    if (!id) return null;
    for (const file of listMemoryFiles(root)) {
        if (file.kind !== 'rationale') continue;
        const doc = readDoc(file.path, file.kind, file.scope);
        const entry = parseDoc(doc.lines).entries.find(candidate => candidate.id === id);
        if (!entry || !entry.meta) continue;
        if (entry.meta.status === 'implemented') return id;
        removeEntry(doc, entry);
        insertEntry(
            doc,
            SECTION_FOR_STATUS['implemented'] ?? 'Implemented',
            entryLines(
                entry.id,
                entry.title,
                {...entry.meta, status: 'implemented'},
                withImplementedDate(entry.body, date),
            ),
        );
        writeDoc(doc);
        await ingestEntries(root, [{doc, id}]);
        return id;
    }
    return null;
}


/** One rationale the backfill created, or would create. */
export interface IRationaleBackfillItem {
    ticketId: string;
    ticketTitle: string;
    slug: string;
    area: string;
    status: 'planned' | 'implemented';
    date: string;
    implementedDate?: string;
    entryId?: string;
    updatedPlan?: string;
}

export interface IRationaleBackfillResult {
    dryRun: boolean;
    created: IRationaleBackfillItem[];
    skipped: Array<{ticketId: string; ticketTitle: string; reason: string}>;
    errors: string[];
}

const asDate = (value: unknown): string | undefined => {
    if (typeof value !== 'string') return undefined;
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
    return match?.[1];
};

const slugOf = (title: string): string => {
    const slug = title
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40)
        .replace(/-$/, '');
    return slug || 'plan';
};

/** The GitHub blob link the ticket description carries for the rationale entry. */
function githubRationaleLink(
    repo: string,
    entry: {id: string; title: string; path: string},
): string {
    const anchor = githubAnchor(entryHeading(entry.id, entry.title));
    const path = entry.path.replace(/^\.?\//, '');
    return `https://github.com/${repo}/blob/HEAD/${path}#${anchor}`;
}

/**
 * Backfill the rationale entry for every GitHub-mirrored plan ticket.
 *
 * The ticket description is the source: its overview paragraphs become the `R-` entry, the
 * description is rewritten to link that entry through the GitHub mirror, and a matching local
 * plan file is updated with the relative link and `primaryArea`. A ticket already linked is
 * skipped, so a second run creates nothing.
 */
export async function backfillPlanRationale(
    root: string,
    options: {
        apply?: boolean;
        area?: string;
        server?: string;
        target?: string;
        api?: IPlanTicketApi;
    } = {},
): Promise<IRationaleBackfillResult> {
    const dryRun = !options.apply;
    const api = options.api ?? planTicket({server: options.server, target: options.target});
    const result: IRationaleBackfillResult = {dryRun, created: [], skipped: [], errors: []};
    const {tickets} = await api.ticketFind({ticketTypeId: 'plan'});
    let mirrors: ITicketMirrorRow[] = [];
    try {
        mirrors = (await api.ticketMirrorFind()).mirrors;
    } catch {
        // A deployment whose ticket gateway does not expose `ticket.mirror.find` still carries the
        // mirror id on every ticket row; the fallback below reads that id instead of failing the run.
        mirrors = [];
    }
    const mirrorById = new Map<string, ITicketMirrorRow>(
        mirrors.map(mirror => [mirror.mirrorId, mirror]),
    );
    const entries = new Map(listEntries(root).map(entry => [entry.id, entry]));

    const localByTicket = new Map<string, IPlanDocument>();
    for (const file of planFiles(root)) {
        try {
            const doc = readPlan(file);
            if (doc.meta.ticketId) localByTicket.set(String(doc.meta.ticketId), doc);
        } catch {
            // A plan file the parser refuses is not a source for the backfill.
        }
    }

    const primaryAreaOf = (
        ticket: IPlanTicketRow,
        local: IPlanDocument | undefined,
        description: string,
    ): string | undefined => {
        const validate = (value: string): string | undefined => {
            const area = value.trim();
            if (!area || isReservedArea(area) || !isKnownArea(root, area)) return undefined;
            return area;
        };
        const explicit = options.area?.trim();
        if (explicit) return validate(explicit);
        if (local?.meta.primaryArea) {
            const area = validate(String(local.meta.primaryArea));
            if (area) return area;
        }
        if (local) {
            const resolved = resolvePrimaryArea(root, local);
            if (resolved.area) return resolved.area;
        }
        for (const match of description.matchAll(/@@(?:T|D)-\d{3,}/g)) {
            const id = match[0].replace('@@', '');
            const entry = entries.get(id);
            if (!entry) continue;
            const area = validate(entry.area);
            if (area) return area;
        }
        return undefined;
    };

    for (const ticket of tickets) {
        const title = ticket.ticketTitle || '(untitled ticket)';
        const skip = (reason: string): void => {
            result.skipped.push({ticketId: ticket.ticketId, ticketTitle: title, reason});
        };
        const mirror = ticket.mirrorId ? mirrorById.get(ticket.mirrorId) : undefined;
        const mirrorKind = mirror?.mirrorKind ?? (ticket.mirrorId === 'github' ? 'github' : undefined);
        if (mirrorKind !== 'github') {
            skip('not mirrored to a github issue');
            continue;
        }
        if (!ticket.externalId && !ticket.externalUrl) {
            skip('mirror has no external id or URL');
            continue;
        }
        const description = ticket.ticketDescription;
        const overview = parseOverview(description);
        if (overview.rationale) {
            skip(`already linked to ${overview.rationale.id}`);
            continue;
        }
        if (!overview.present) {
            skip('description has no Overview section');
            continue;
        }
        if (!overview.problem || !overview.building || overview.problems.length > 0) {
            skip(overview.problems.join('; ') || 'description is missing an overview paragraph');
            continue;
        }
        if (title.length > MAX_TITLE_LENGTH) {
            skip(`title is ${title.length} characters (max ${MAX_TITLE_LENGTH})`);
            continue;
        }
        const local = localByTicket.get(ticket.ticketId);
        const area = primaryAreaOf(ticket, local, description);
        if (!area) {
            skip('no primary area could be resolved — pass --area <package>');
            continue;
        }
        const slug =
            (local?.meta.slug ? String(local.meta.slug) : undefined) ?? slugOf(title);
        const date =
            asDate(local?.meta.created) ?? asDate(ticket.createdAt) ?? new Date().toISOString().slice(0, 10);
        const implemented = ticket.stateId === 'done';
        let implementedDate: string | undefined;
        if (implemented) {
            try {
                const {events} = await api.ticketEventFind({ticketId: ticket.ticketId});
                const transition = [...events]
                    .reverse()
                    .find(event => event.eventKind === 'transition' && event.toStateId === 'done');
                implementedDate =
                    asDate(transition?.createdAt) ?? asDate(ticket.updatedAt) ?? date;
            } catch {
                implementedDate = asDate(ticket.updatedAt) ?? date;
            }
        }
        const repo = local?.meta.repo ?? mirror?.mirrorScope ?? originRepo(root) ?? '';
        if (!repo) {
            skip('no repository could be resolved for the rationale link');
            continue;
        }
        const issueNumber = /^\d+$/.test(ticket.externalId ?? '') ? Number(ticket.externalId) : undefined;
        const issueRef: IPlanIssueRef | undefined = ticket.externalUrl
            ? {
                  url: ticket.externalUrl,
                  ...(issueNumber === undefined ? {} : {number: issueNumber}),
              }
            : undefined;
        const parts: string[] = [];
        if (implemented && implementedDate) parts.push(`Implemented: ${implementedDate}`, '');
        parts.push(overview.problem.join('\n'), '', overview.building.join('\n'), '');
        parts.push(provenanceLine(slug, issueRef));
        const body = bodyLines(parts.join('\n'));

        if (dryRun) {
            result.created.push({
                ticketId: ticket.ticketId,
                ticketTitle: title,
                slug,
                area,
                status: implemented ? 'implemented' : 'planned',
                date,
                ...(implementedDate ? {implementedDate} : {}),
            });
            continue;
        }
        try {
            const entry = await addMemoryEntry(root, {
                kind: 'rationale',
                title,
                area,
                status: implemented ? 'implemented' : 'planned',
                date,
                body,
            });
            const entryView = {
                id: entry.id,
                title,
                path: entry.path,
            };
            const githubLink = githubRationaleLink(repo, entryView);
            const rewritten = replaceOverviewRationale(
                description,
                rationaleBlockLines(entry.id, title, githubLink),
            );
            await api.ticketEdit({ticketId: ticket.ticketId, patch: {ticketDescription: rewritten}});
            let updatedPlan: string | undefined;
            if (local) {
                const linked = replaceOverviewRationale(
                    local.lines.join('\n'),
                    rationaleBlockLines(
                        entry.id,
                        title,
                        entryLink(root, local.path, entryView),
                    ),
                );
                let next = parsePlan(linked, local.path);
                if (next.meta.primaryArea !== area) {
                    next = writeMeta(next, {primaryArea: area});
                }
                writeFileSync(next.path, renderPlan(next), 'utf8');
                updatedPlan = relativePath(root, next.path);
            }
            result.created.push({
                ticketId: ticket.ticketId,
                ticketTitle: title,
                slug,
                area,
                status: implemented ? 'implemented' : 'planned',
                date,
                ...(implementedDate ? {implementedDate} : {}),
                entryId: entry.id,
                ...(updatedPlan ? {updatedPlan} : {}),
            });
        } catch (error) {
            result.errors.push(
                `${ticket.ticketId} (${title}): ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }
    return result;
}

function relativePath(root: string, path: string): string {
    const prefix = root.endsWith('/') ? root : `${root}/`;
    return path.startsWith(prefix) ? path.slice(prefix.length) : path;
}
