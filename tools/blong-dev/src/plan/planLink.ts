/**
 * The link from a memory entry back to the plan task line that created it.
 *
 * The plan is the visible progress board and the memory entry is the detail, so the two
 * are kept in step at the one moment that matters: `blong-dev memory close` ticks the
 * plan's checkbox, and `blong-dev memory reopen` unticks it. Nothing is stored in the
 * memory file to make that work — the `@@T-531` token in the plan already *is* the link,
 * and scanning a handful of small files is cheaper than a second index that could drift
 * from the token a reader follows.
 *
 * A task adopted into more than one plan ticks in every plan that names it, because that
 * is what the reader of each plan expects. Only a line whose checkbox opens a task is
 * touched: prose that mentions the id is left alone.
 */

import {existsSync, readFileSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import {join, relative} from 'node:path';

import {thisHost} from './planOwnership.ts';
import {readPlan, type IPlanTask} from './planParse.ts';

/**
 * A task line whose reference may be a bare token or a link to the memory entry.
 *
 * The link form is what `plan tasks` writes; the bare form is what an older plan holds,
 * and both have to be ticked by `memory close`, so the brackets and the target between
 * them are optional here rather than a second pattern.
 *
 * Only the fallback reader uses it now: the tick goes through the plan parser, whose item
 * already joins a link the formatter wrapped onto a second line (`@@F-891`).
 */
const TASK_WITH_ID = /^(- \[)(?<mark>[ xX])(\]\s+\[?@@(?<id>(?:F|T|D|R)-\d{3,})\b)/;

/**
 * The tasks a plan states, as the parser reads them.
 *
 * `plan status` counts from the same reading, so a close that ticks through it cannot disagree with
 * the board — which is what happened when both sides matched a bullet on one line and the formatter
 * had put the link's id on the next (`@@F-891`). A file the parser refuses falls back to the line
 * scan, so a malformed plan is still ticked where the bullet and the id are on one line.
 */
const planTasksOf = (file: string): IPlanTask[] => {
    try {
        return readPlan(file).tasks;
    } catch {
        // A plan the parser refuses is still ticked where the bullet and the id share a line: the
        // fallback is the older reading, kept for exactly that case.
        const lines = readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split('\n');
        const tasks: IPlanTask[] = [];
        for (const [index, line] of lines.entries()) {
            const match = TASK_WITH_ID.exec(line);
            const id = match?.groups?.['id'];
            if (!id) continue;
            tasks.push({
                line: index,
                end: index,
                id,
                title: '',
                body: [],
                checked: (match.groups?.['mark'] ?? ' ').toLowerCase() === 'x',
            });
        }
        return tasks;
    }
};

/** Where a plan names a task. */
export interface IPlanTaskSite {
    /** Repository-relative path of the plan. */
    path: string;
    /** 1-based line number. */
    line: number;
    checked: boolean;
}

/** The `plans/` folder, when this checkout has one. */
export function plansRoot(root: string): string {
    return join(root, 'plans');
}

/**
 * Every plan file under `plans/`.
 *
 * The folder is gitignored and shallow by rule (one folder per plan), so a recursive
 * walk stays cheap; a file is a plan when its name is `plan.md`, case-insensitively, or
 * when a folder has no `plan.md` and holds one markdown file. The second rule is what
 * makes `plans/memory-prose/PLAN.md` and its siblings work without a rename — and a
 * `plan.prompt.md` is not one, so a folder whose `plan.md` was removed on release does
 * not come back as a plan made of its own request.
 */
export function planFiles(root: string): string[] {
    const base = plansRoot(root);
    if (!existsSync(base)) return [];
    const found: string[] = [];
    const walk = (dir: string, depth: number): void => {
        if (depth > 2) return;
        let names: string[];
        try {
            names = readdirSync(dir);
        } catch {
            return;
        }
        const markdown = names
            .filter(name => name.toLowerCase().endsWith('.md'))
            .filter(name => !name.toLowerCase().endsWith('.prompt.md'));
        const named = markdown.filter(name => name.toLowerCase() === 'plan.md');
        for (const name of named) found.push(join(dir, name));
        if (named.length === 0 && markdown.length === 1) found.push(join(dir, markdown[0]!));
        for (const name of names) {
            const path = join(dir, name);
            try {
                if (statSync(path).isDirectory()) walk(path, depth + 1);
            } catch {
                // A directory that vanished between the listing and the stat is not a plan.
            }
        }
    };
    walk(base, 1);
    return found.sort();
}

/** The plans that name an id, with the line that does. */
export function planTaskSites(root: string, id: string, plan?: string): IPlanTaskSite[] {
    const wanted = id.trim().toUpperCase();
    const files = plan ? [plan.startsWith(root) ? plan : join(root, plan)] : planFiles(root);
    const sites: IPlanTaskSite[] = [];
    for (const file of files) {
        if (!existsSync(file)) continue;
        for (const task of planTasksOf(file)) {
            if ((task.id ?? '').toUpperCase() !== wanted) continue;
            sites.push({
                path: relative(root, file),
                line: task.line + 1,
                checked: task.checked,
            });
        }
    }
    return sites;
}

/**
 * Set the checkbox of every task line that names an id.
 *
 * Returns the sites it changed, so a caller can report them and a test can assert that
 * nothing else in the file moved. A site already in the wanted state is not a change.
 */
export function setPlanTaskChecked(
    root: string,
    id: string,
    checked: boolean,
    plan?: string,
): {changed: IPlanTaskSite[]; seen: IPlanTaskSite[]} {
    const wanted = id.trim().toUpperCase();
    const mark = checked ? 'x' : ' ';
    const files = plan ? [plan.startsWith(root) ? plan : join(root, plan)] : planFiles(root);
    const changed: IPlanTaskSite[] = [];
    const seen: IPlanTaskSite[] = [];

    for (const file of files) {
        if (!existsSync(file)) continue;
        const tasks = planTasksOf(file);
        if (tasks.length === 0) continue;
        const lines = readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split('\n');
        let touched = false;
        for (const task of tasks) {
            if ((task.id ?? '').toUpperCase() !== wanted) continue;
            const site = {path: relative(root, file), line: task.line + 1, checked: task.checked};
            seen.push(site);
            if (task.checked === checked) continue;
            // The bullet opens the item's block whatever the formatter did to the rest of it, so
            // the mark is the one character beside the bracket.
            lines[task.line] = (lines[task.line] ?? '').replace(
                /^(- \[)[ xX](\])/,
                (_match, open: string, close: string) => `${open}${mark}${close}`,
            );
            touched = true;
            changed.push({...site, checked});
        }
        if (touched) writeFileSync(file, lines.join('\n'), 'utf8');
    }
    return {changed, seen};
}

/**
 * The plan being executed, as the memory commands have to know it.
 *
 * A decision or a friction taken while a plan is being executed belongs on that plan's board, and
 * forgetting to say so is silent: the entry is written, the plan never mentions it, and the reader of
 * the board cannot tell the difference between "nothing was decided" and "nobody remembered the flag".
 * So the answer to "is a plan active" is a fact on disk rather than a habit — `plan init` and `plan
 * sync` write the pointer, and `memory add` refuses a decision or a friction that does not say which
 * side it is on (@@D-916).
 *
 * The pointer is `plans/active.json`: inside the gitignored folder, beside the plans it names, so a
 * checkout that has no plans has no pointer either.
 */
export interface IActivePlan {
    /** The plan's slug — the folder name under `plans/`, and what `--plan` accepts. */
    slug: string;
    /** Repository-relative path of the plan file. */
    path: string;
}

/** The pointer file, which records the plan being executed. */
export function activePlanFile(root: string): string {
    return join(plansRoot(root), 'active.json');
}

/** Record the plan being executed, or forget it when `plan` is undefined. */
export function writeActivePlan(root: string, plan: IActivePlan | undefined): void {
    const path = activePlanFile(root);
    if (plan === undefined) {
        if (existsSync(path)) writeFileSync(path, '{}\n');
        return;
    }
    writeFileSync(path, `${JSON.stringify(plan, null, 4)}\n`);
}

/**
 * The plan being executed, or `undefined` when nothing is.
 *
 * The pointer is checked against the file it names and against the plan's own front matter: a plan
 * that was deleted, or one whose `status` is no longer `approved`, is not active however the pointer
 * reads. When the pointer is absent or stale, the newest approved plan is the answer — a checkout
 * that predates the pointer still gets the protection.
 *
 * An **empty** pointer is different from an absent one: `{}` is what `writeActivePlan(root, undefined)`
 * writes to forget a plan, so it means "nothing is being executed" and the answer is `undefined`
 * rather than a guess. Without that distinction the forgetting was a no-op — the very next read
 * replaced it with the newest approved plan, and a repository whose remaining plans were finished
 * long ago kept naming one of them at every `memory add` (@@D-922).
 */
export function readActivePlan(root: string): IActivePlan | undefined {
    const host = thisHost();
    const pointer = activePlanFile(root);
    if (existsSync(pointer)) {
        let parsed: Partial<IActivePlan> | undefined;
        try {
            parsed = JSON.parse(readFileSync(pointer, 'utf8')) as Partial<IActivePlan>;
        } catch {
            // A file written by something else is not a pointer; the fallback below still answers.
            parsed = undefined;
        }
        const named =
            typeof parsed?.slug === 'string' && typeof parsed.path === 'string'
                ? {slug: parsed.slug, path: parsed.path}
                : undefined;
        // Present and naming a plan: that plan, if it is still approved and this host claims it.
        if (named) {
            const found = approvedPlans(root).find(
                plan => plan.path === named.path || plan.slug === named.slug,
            );
            return found && found.claimed === host ? found : undefined;
        } else if (parsed !== undefined && Object.keys(parsed).length === 0) {
            // Present and empty: somebody said there is nothing to execute, and that stands.
            return undefined;
        }
    }
    // Nothing named: the plan this host claimed is the one being executed. An approved plan no
    // host holds is not being worked, so `memory add` does not demand a `--plan` for it — that is
    // what the claim is for (`planOwnership.ts`).
    return approvedPlans(root).find(plan => plan.claimed === host);
}

/** Every plan whose front matter says `status: approved`, newest first. */
function approvedPlans(root: string): Array<IActivePlan & {claimed?: string}> {
    const found: Array<IActivePlan & {approved: string; touched: number; claimed?: string}> = [];
    for (const path of planFiles(root)) {
        let text: string;
        try {
            text = readFileSync(path, 'utf8');
        } catch {
            continue;
        }
        const meta = /^---\n(?<body>[\s\S]*?)\n---/.exec(text)?.groups?.['body'] ?? '';
        if (!/^\s*status:\s*approved\s*$/m.test(meta)) continue;
        const slug =
            /^\s*slug:\s*(\S+)\s*$/m.exec(meta)?.[1] ??
            path.slice(plansRoot(root).length + 1).split(/[\\/]/)[0] ??
            '';
        const approved = /^\s*approved:\s*(\S+)\s*$/m.exec(meta)?.[1] ?? '';
        const claimed = /^\s*claimed:\s*(?<host>\S+)\s*$/m.exec(meta)?.groups?.['host'];
        let touched = 0;
        try {
            touched = statSync(path).mtimeMs;
        } catch {
            // A file that vanished between the listing and the stat is not the active plan.
        }
        found.push({
            slug,
            path: relative(root, path),
            approved,
            touched,
            ...(claimed ? {claimed} : {}),
        });
    }
    return found
        .sort((a, b) =>
            a.approved === b.approved ? b.touched - a.touched : a.approved < b.approved ? 1 : -1,
        )
        .map(({slug, path, claimed}) => ({slug, path, ...(claimed ? {claimed} : {})}));
}
