/**
 * `blong-dev plan` — the plan is the board, the memory is the detail, the issue is the
 * shared copy.
 *
 * A plan starts as prose with a work breakdown whose tasks carry their detail. This
 * command is the transition and the upkeep:
 *
 * - `check` reads the plan, refuses a task it could not create, and reports a task whose
 *   memory entry has gone missing or drifted.
 * - `tasks` turns each task into a memory todo and trims the plan to a board of titles
 *   with `@@T-` references. `--apply` is the write; a dry run is the default. The decisions
 *   listed under `### Decisions this plan takes` are created in the same run, because a
 *   planning decision is what the tasks rest on (@@D-861).
 * - `init` approves the plan: it creates the tasks, mirrors the plan into a GitHub issue,
 *   opens the plan's Slack channel, and records both in the plan's front matter.
 * - `sync` re-reads the memory and ticks the plan (and republishes the issue) — what a
 *   reader watches after work has moved.
 * - `status` answers "how far is this plan" without opening anything.
 * - `adopt` puts existing work under the plan: a memory task, a friction, a decision, or
 *   an issue a plan inherited.
 *
 * The plan file lives in `plans/<slug>/plan.md` and is local; the issue and the channel
 * are what the rest of the team sees. `blong-dev memory close` already ticks the plan as
 * a side effect, so `sync` is the repair and the publish, not the usual path.
 */

import {execFileSync} from 'node:child_process';
import {
    existsSync,
    mkdirSync,
    readFileSync,
    readdirSync,
    statSync,
    unlinkSync,
    writeFileSync,
} from 'node:fs';
import {join, relative, resolve} from 'node:path';

import {loadCallRc} from '../callRc.ts';
import {rewriteEntryBodies} from '../memory/memoryEdit.ts';
import {isKnownArea, isReservedArea, listMemoryFiles} from '../memory/memoryPaths.ts';
import {listEntries, type IMemoryEntryView} from '../memory/memoryView.ts';
import {
    draftBody,
    draftTitle,
    publishDraft,
    releaseDraft,
    releasedDraft,
    type IDraftRef,
} from '../plan/planDraft.ts';
import {
    claimLabelsApply,
    claimLabelsChange,
    commitOf,
    ghAvailable,
    ghLogin,
    issueBody,
    issueComment,
    issueCreate,
    issueEdit,
    issueFind,
    issueFrontMatter,
    issueTrack,
    issueView,
    labelEnsure,
    originRepo,
    stripIssueHeader,
    workspaceState,
} from '../plan/planGithub.ts';
import {planFromMemory} from '../plan/planFromMemory.ts';
import {planFiles, plansRoot, readActivePlan, writeActivePlan} from '../plan/planLink.ts';
import {entryLink, issueLinks} from '../plan/planLinks.ts';
import {parseOverview, rationaleBlockLines, replaceOverviewRationale} from '../plan/planOverview.ts';
import {
    backfillPlanRationale,
    createPlanRationale,
    markRationaleImplemented,
    resolvePrimaryArea,
} from '../plan/planRationale.ts';
import {
    CLAIM_FIELDS,
    CLAIM_LABEL,
    claimOf,
    claimPatch,
    isHostLabel,
    isMine,
    parseClaimMarker,
    thisHost,
    today,
    type IPlanClaim,
} from '../plan/planOwnership.ts';
import {
    blockIsRendered,
    bodyWithoutFrontMatter,
    frontMatterWithout,
    parsePlan,
    planText,
    planTitle,
    planTracker,
    positionalTitle,
    readPlan,
    renderDecisionBlock,
    renderPlan,
    renderTaskBlock,
    spaceOutPlan,
    writeMeta,
    type IPlanDocument,
    type IPlanMeta,
} from '../plan/planParse.ts';
import {
    PLAN_ENTRIES_HEADING,
    addPlanEntry,
    planEntryLine,
    refreshPlanEntries,
} from '../plan/planSections.ts';
import type {IAmbientChannel} from '../plan/planSlack.ts';
import {
    createPlanChannel,
    planChannelName,
    planChannelUrl,
    planSlugOfChannel,
    resolveAmbientChannel,
    updatePlanChannelTitle,
    updatePlanChannelTopic,
} from '../plan/planSlack.ts';
import type {IPlanIssueRef} from '../plan/planTasks.ts';
import {
    createPlanDecisions,
    createPlanTasks,
    planIssue,
    planSlug,
    provenanceLine,
} from '../plan/planTasks.ts';
import {planTicket, ticketFailure} from '../plan/planTicket.ts';
import {repoRoot} from '@feasibleone/blong-lib/ci/report/reportPaths';
import {usageHint} from '../usage.ts';
import {UsageError} from '../utils/usageError.ts';
import {executeCall} from './call.ts';
import {parseArgs} from './log.ts';

/** The verbs {@link usageHint} may name when a call fails. */
const PLAN_VERBS = new Set([
    'check',
    'tasks',
    'approve',
    'init',
    'sync',
    'status',
    'adopt',
    'claim',
    'release',
    'rationale',
    'from-memory',
]);

/** Flags that take no value, so the argument after them is not theirs. */
const BOOLEAN_FLAGS = new Set([
    'apply',
    'update',
    'json',
    'check',
    'comment',
    'topic',
    'draft',
    'dry-run',
    'no-issue',
    'no-slack',
    'no-tasks',
    'no-decisions',
    'no-claim',
    'no-commit',
    'force',
    'remove',
    'plain',
    'tickets',
]);

/** Rewrite a bare boolean flag as `--flag=true`, so the shared parser does not eat the next token. */
function guardBooleans(args: string[]): string[] {
    return args.map(arg =>
        arg.startsWith('--') && BOOLEAN_FLAGS.has(arg.slice(2)) ? `${arg}=true` : arg,
    );
}

/** A message a person can act on, printed rather than thrown. */
function fail(message: string): never {
    throw new UsageError(message);
}

/**
 * True when a boolean flag was given.
 *
 * `guardBooleans` rewrites a bare `--apply` as `--apply=true`, because the shared arg
 * parser reads the token after a bare flag as its value — so a boolean arrives in
 * `options` far more often than in `flags`, and both have to be read.
 */
function on(flags: Set<string>, options: Map<string, string>, name: string): boolean {
    return flags.has(name) || options.get(name) === 'true';
}

/**
 * The file a plan argument names, or `undefined` when it names nothing on this disk.
 *
 * The same three forms `resolvePlanFile` accepts, without the refusal: `plan claim` needs to know
 * whether an argument is a plan or an issue, and only the caller can say what to do when it is
 * neither.
 */
export function findPlanFile(root: string, argument: string | undefined): string | undefined {
    if (argument) {
        const direct = resolve(argument);
        if (existsSync(direct)) return statSync(direct).isDirectory() ? onlyPlanIn(direct) : direct;
        const inPlans = join(plansRoot(root), argument);
        if (existsSync(inPlans)) {
            return statSync(inPlans).isDirectory() ? onlyPlanIn(inPlans) : inPlans;
        }
        const withExtension = join(plansRoot(root), `${argument}.md`);
        return existsSync(withExtension) ? withExtension : undefined;
    }
    const files = planFiles(root);
    return files.length === 1 ? files[0] : undefined;
}

/** The file a plan argument names. */
export function resolvePlanFile(root: string, argument: string | undefined): string {
    const found = findPlanFile(root, argument);
    if (found !== undefined) return found;
    if (argument) {
        fail(`no plan at "${argument}" — it is a file, a folder under plans/, or a folder name`);
    }
    const files = planFiles(root);
    if (files.length === 0) fail('there is no plan under plans/ — name one');
    fail(`name a plan: ${files.map(file => relative(root, file)).join(', ')}`);
}

/**
 * The plan a verb works on: the argument, or the one the run's channel names (`@@D-1161`).
 *
 * The refusal is shared because the reason is the same whichever verb asked: nothing named a plan,
 * because the run is in no chat channel, and `plans/` does not hold exactly one plan that could be
 * taken instead. `only` is that plan when it is the fallback, so a caller can say so out loud.
 */
function namedPlan(
    root: string,
    given: string | undefined,
    ambient?: IAmbientChannel,
): {named?: string; derived?: string; only?: string} {
    const derived = planSlugOfChannel(ambient?.channelName);
    const named = given ?? derived;
    const plans = planFiles(root);
    if (named === undefined && plans.length !== 1) {
        fail(
            'name a plan — this run is in no chat channel to take the name from, and ' +
                `plans/ holds ${plans.length === 0 ? 'no plan' : `${plans.length} plans`} ` +
                'to take instead',
        );
    }
    return {
        ...(named !== undefined && {named}),
        ...(derived !== undefined && {derived}),
        ...(named === undefined && plans[0] !== undefined && {only: plans[0]}),
    };
}

/** The single markdown file of a plan folder, preferring `plan.md`. */
function onlyPlanIn(dir: string): string {
    for (const name of ['plan.md', 'PLAN.md']) {
        const path = join(dir, name);
        if (existsSync(path)) return path;
    }
    // A `plan.prompt.md` is not a plan: it is the request a plan answers, and it stays beside the
    // plan after a release removes the board (`planLink.planFiles` makes the same distinction).
    const markdown = readdirSync(dir)
        .filter(name => name.toLowerCase().endsWith('.md'))
        .filter(name => !name.toLowerCase().endsWith('.prompt.md'));
    if (markdown.length === 1) return join(dir, markdown[0]!);
    if (markdown.length === 0) fail(`${dir} holds no plan`);
    fail(`${dir} holds several plans: ${markdown.join(', ')}`);
}

/** The entry a reference names, or the reason there is none. */
function entryFor(
    entries: readonly IMemoryEntryView[],
    id: string,
): {entry?: IMemoryEntryView; problem?: string} {
    const hits = entries.filter(entry => entry.id === id);
    if (hits.length === 0) return {problem: `${id} has no memory entry`};
    if (hits.length > 1) {
        return {
            problem: `${id} is held by ${hits.map(hit => hit.path).join(', ')} — it is ambiguous`,
        };
    }
    return {entry: hits[0]};
}

/** Whether an entry is finished, for the plan's checkbox. */
function isDone(entry: IMemoryEntryView): boolean {
    return entry.status === 'done' || entry.status === 'resolved' || entry.status === 'superseded';
}

/** The decisions and frictions a plan names, resolved against the memory. */
function supportingEntries(
    plan: IPlanDocument,
    entries: readonly IMemoryEntryView[],
): Array<{id: string; entry?: IMemoryEntryView; problem?: string}> {
    const text = plan.lines.join('\n');
    const ids = [
        ...new Set(
            [...text.matchAll(/@@(?<id>(?:F|D|R)-\d{3,})/g)].map(match => match.groups?.['id'] ?? ''),
        ),
    ].filter(Boolean);
    return ids.map(id => ({id, ...entryFor(entries, id)}));
}

/**
 * The local plan a published issue number names.
 *
 * `plan claim <issue>` rebuilds a plan from its issue, so the two handles name one plan and only
 * the caller knows which one it was given: release accepts both, and after a claim the number is
 * the handle a person still has at hand.
 */
function findPlanByIssue(root: string, argument: string | undefined): string | undefined {
    const digits = argument?.trim().replace(/^#/, '');
    if (!digits || !/^\d+$/.test(digits)) return undefined;
    const number = Number(digits);
    return planFiles(root).find(file => readPlan(file).meta.issue === number);
}

/** Read a plan, refusing one the parser could not describe. */
function load(root: string, argument: string | undefined): IPlanDocument {
    return loadAt(resolvePlanFile(root, argument));
}

/** Read a plan by the file it lives in, refusing one the parser could not describe. */
function loadAt(path: string): IPlanDocument {
    const doc = readPlan(path);
    if (doc.problems.length > 0) {
        fail(`the plan has problems:\n${doc.problems.map(line => `  ${line}`).join('\n')}`);
    }
    return doc;
}

/** Read a plan as it is, problems and all, for the verbs whose job is to report them. */
function loadRaw(root: string, argument: string | undefined): IPlanDocument {
    return readPlan(resolvePlanFile(root, argument));
}

/** The host a run acts as: `--host` names it, for a test or a second checkout on one machine. */
/**
 * The Slack workspace a plan's account belongs to, asked once per run (`@@D-1252`).
 *
 * A channel link has to name the workspace or a person signed in to several lands in whichever one
 * their client used last, and the account row's `workspace` is this repository's record key rather
 * than the workspace's Slack name — so the answer comes from Slack, through the chat realm, which
 * caches it per process. A run that is offline keeps the unscoped link rather than failing: the plan
 * is the work, and the link is how it is found.
 */
let identityRunner: (args: string[]) => Promise<unknown> = executeCall;

/** Replace the runner, or restore the real one with no argument. */
export const setWorkspaceCallRunner = (runner?: (args: string[]) => Promise<unknown>): void => {
    identityRunner = runner ?? executeCall;
};

const identities = new Map<string, {teamId?: string; url?: string}>();

async function planIdentity(
    options: Map<string, string>,
    account?: string,
): Promise<{teamId?: string; url?: string}> {
    const key = account ?? '';
    const known = identities.get(key);
    if (known) return known;
    const args = ['chat.account.identity', JSON.stringify(account ? {accountAlias: account} : {})];
    if (options.get('server')) args.push('--server', options.get('server') as string);
    if (options.get('target')) args.push('--target', options.get('target') as string);
    let identity: {teamId?: string; url?: string} = {};
    try {
        const answer = (await identityRunner(args)) as
            | {identity?: {teamId?: unknown; url?: unknown}}
            | undefined;
        const teamId = String(answer?.identity?.teamId ?? '').trim();
        const url = String(answer?.identity?.url ?? '').trim();
        identity = {...(teamId && {teamId}), ...(url && {url})};
    } catch {
        identity = {};
    }
    identities.set(key, identity);
    return identity;
}

/**
 * The host a run acts as: `--host` names it, for a test or a second checkout on one machine.
 */
function hostOf(options: Map<string, string>): string {
    const named = options.get('host')?.trim();
    return named !== undefined && named !== '' ? named : thisHost();
}

/**
 * The worker this run claims for, taken from the session when the shell did not export it.
 *
 * A claim names a host, and the host that may work the ticket is the worker: the engine account
 * alias, not the realm pod whose name the next rollout changes (`@@D-1236`). A step engine's shell
 * inherits `BLONG_HOST` with the rest of the channel, but a native engine's command runs on the
 * runtime host and inherits that host's environment — the session's socket is what tells it, and
 * `thisHost()` is synchronous, so the answer is put where it reads.
 */
async function adoptAmbientHost(): Promise<void> {
    if (process.env['BLONG_HOST']?.trim()) return;
    const host = (await resolveAmbientChannel())?.host?.trim();
    if (host !== undefined && host !== '') process.env['BLONG_HOST'] = host;
}

/**
 * Refuse a plan another host holds, and say so when no host holds it at all.
 *
 * The claim exists because a plan is a local folder: two hosts working one plan edit two memory
 * trees that only agree by accident, and neither can see the other's `memory close`. A mutating
 * verb on a plan another host holds is therefore an error rather than a warning, and `--force` is
 * the sentence that says the operator knows (`@@D-967`).
 */
function assertOwned(
    root: string,
    plan: IPlanDocument,
    verb: string,
    options: Map<string, string>,
    flags: Set<string>,
): IPlanClaim | undefined {
    const host = hostOf(options);
    const claim = claimOf(plan.meta);
    if (claim && !isMine(claim, host)) {
        if (!on(flags, options, 'force')) {
            fail(
                `this plan is claimed by "${claim.host}"${claim.at ? ` since ${claim.at}` : ''} — ` +
                    `\`${verb}\` would edit the memory files that host is working. Release it ` +
                    'there (`blong-dev plan release <plan>`) before taking it, or pass --force.',
            );
        }
        process.stdout.write(`# --force: taking over a plan claimed by "${claim.host}"\n`);
    }
    if (!claim) {
        process.stdout.write(
            `# note: no host has claimed this plan — \`blong-dev plan claim ${planSlug(
                plan.path,
            )}\` records that it is being worked here\n`,
        );
    }
    return claim;
}

/** What a published issue says about the plan: its claim, and the labels it carries. */
function issueState(root: string, plan: IPlanDocument): {claim?: IPlanClaim; labels: string[]} {
    const number = plan.meta.issue;
    const empty: {claim?: IPlanClaim; labels: string[]} = {labels: []};
    if (!number || !ghAvailable()) return empty;
    const repo = plan.meta.repo ?? originRepo(root);
    if (!repo) return empty;
    const state = issueView(repo, number);
    if (!state) return empty;
    const claim = state.body ? parseClaimMarker(state.body) : undefined;
    return {labels: state.labels ?? [], ...(claim ? {claim} : {})};
}

/**
 * Point the entries a plan created at its issue.
 *
 * The provenance sentence is what an entry says to explain itself. While the plan is unpublished it
 * names the folder, which is the only record there is; once the issue exists it names the issue,
 * because that is what any reader can open and what says whether a local copy still exists — the
 * same reason a release rewrites the sentence when it removes the file (`@@D-967`). Only that exact
 * sentence is replaced: an entry that mentions the plan in prose keeps its words.
 */
async function rewriteProvenance(
    root: string,
    slug: string,
    issue: IPlanIssueRef | undefined,
): Promise<number> {
    const sentence = provenanceLine(slug);
    const replacement = issue
        ? provenanceLine(slug, issue)
        : 'Planned in a plan folder whose `plan.md` has since been removed.';
    return rewriteEntryBodies(root, sentence, replacement);
}

/** Print the plan's progress without opening the file. */
function status(
    root: string,
    plan: IPlanDocument,
    flags: Set<string>,
    options: Map<string, string>,
): void {
    const entries = listEntries(root);
    const tasks = plan.tasks.map(task => {
        const found = task.id ? entryFor(entries, task.id) : {};
        const done = found.entry ? isDone(found.entry) : task.checked;
        return {
            id: task.id,
            title: task.title,
            area: task.area ?? found.entry?.area,
            done,
            missing: task.id !== undefined && found.entry === undefined,
        };
    });
    const done = tasks.filter(task => task.done).length;
    const open = tasks.length - done;
    const supporting = supportingEntries(plan, entries);
    const areas = new Map<string, {done: number; open: number}>();
    for (const task of tasks) {
        const area = task.area ?? '(unknown)';
        const bucket = areas.get(area) ?? {done: 0, open: 0};
        if (task.done) bucket.done += 1;
        else bucket.open += 1;
        areas.set(area, bucket);
    }

    if (on(flags, options, 'json')) {
        process.stdout.write(
            `${JSON.stringify(
                {
                    plan: relative(root, plan.path),
                    title: planTitle(plan),
                    done,
                    open,
                    meta: plan.meta,
                    tasks,
                    decisions: supporting.map(item => ({id: item.id, ...item.entry})),
                    rationale: (() => {
                        const ref = parseOverview(plan.lines.join('\n')).rationale;
                        if (!ref) return null;
                        const found = entryFor(entries, ref.id);
                        return {id: ref.id, ...found.entry};
                    })(),
                },
                null,
                2,
            )}\n`,
        );
        return;
    }
    process.stdout.write(`# ${planTitle(plan)}\n`);
    process.stdout.write(`# ${relative(root, plan.path)}\n`);
    process.stdout.write(`# status: ${plan.meta.status ?? 'unapproved'}\n`);
    const claim = claimOf(plan.meta);
    process.stdout.write(
        claim
            ? `# claimed: ${claim.host}${claim.by ? ` (${claim.by})` : ''} since ${claim.at || 'an unrecorded day'}${isMine(claim, hostOf(options)) ? '' : ' — not this host'}\n`
            : '# claimed: nobody\n',
    );
    // The tracker's record, printed without a network call: a ticket plan shows its ticket where an
    // issue plan shows its issue (`@@doc:patterns/planning#where-a-plan-is-published`).
    if (plan.meta.ticketId || plan.meta.ticketUrl) {
        process.stdout.write(`# ticket: ${plan.meta.ticketUrl || plan.meta.ticketId}\n`);
    } else if (plan.meta.issueUrl) {
        process.stdout.write(`# issue: ${plan.meta.issueUrl}\n`);
    }
    if (plan.meta.conversationId) {
        process.stdout.write(
            `# channel: ${plan.meta.channelName ?? '?'} (${plan.meta.conversationId})\n`,
        );
        const url =
            plan.meta.channelUrl ??
            planChannelUrl({
                platform: plan.meta.platform,
                conversationId: plan.meta.conversationId,
            });
        if (url) process.stdout.write(`# channel link: ${url}\n`);
    }
    process.stdout.write(`# progress: ${done}/${tasks.length} done, ${open} open\n`);
    const overview = parseOverview(plan.lines.join('\n'));
    if (overview.rationale) {
        const found = entryFor(entries, overview.rationale.id);
        if (found.entry) {
            process.stdout.write(
                `# rationale: ${overview.rationale.id} ${found.entry.status} — ${found.entry.title}\n`,
            );
            if (
                plan.meta.status === 'approved' &&
                open === 0 &&
                found.entry.status === 'planned'
            ) {
                process.stdout.write(
                    `# rationale ${overview.rationale.id} is still planned — release the plan to ` +
                        'mark it implemented\n',
                );
            }
        } else {
            process.stdout.write(
                `# rationale: ${overview.rationale.id} missing — ${found.problem}\n`,
            );
        }
    }
    const decisions = supporting.filter(item => item.id.startsWith('D-'));
    const frictions = supporting.filter(item => item.id.startsWith('F-'));
    if (decisions.length > 0) {
        process.stdout.write(`# decisions: ${decisions.map(item => item.id).join(', ')}\n`);
    }
    if (frictions.length > 0) {
        process.stdout.write(`# frictions: ${frictions.map(item => item.id).join(', ')}\n`);
    }
    for (const item of supporting) {
        if (item.entry) {
            process.stdout.write(`#   ${item.id} ${item.entry.status} — ${item.entry.title}\n`);
        } else {
            process.stdout.write(`#   ${item.id} missing — ${item.problem}\n`);
        }
    }
    for (const [area, bucket] of [...areas].sort(([a], [b]) => a.localeCompare(b))) {
        process.stdout.write(`#   ${area}: ${bucket.done}/${bucket.done + bucket.open}\n`);
    }
    const missing = tasks.filter(task => task.missing);
    if (missing.length > 0) {
        process.stdout.write(`# ${missing.length} task(s) name an entry that is gone\n`);
    }
}

/** Refuse a plan whose tasks cannot be created, and report what is merely odd. */
function check(
    root: string,
    plan: IPlanDocument,
    flags: Set<string>,
    options: Map<string, string>,
): void {
    const entries = listEntries(root);
    const problems: string[] = [...plan.problems];
    const notes: string[] = [];
    const draft = plan.meta.status === 'draft';
    // The tracker decides where the plan is published, so a value nobody implements is refused here
    // rather than discovered by `init` later (`@@doc:patterns/planning#where-a-plan-is-published`).
    const tracker = planTracker(plan);
    if (tracker !== 'github' && tracker !== 'blong-ticket') {
        problems.push(`front matter: tracker "${tracker}" is not one of github, blong-ticket`);
    }
    // A plan that publishes to a ticket and has none was never published: the entries it created
    // name the plan folder, and `plan init` is what gives them a record a reader can open
    // (`@@doc:patterns/planning#where-a-plan-is-published`).
    if (tracker === 'blong-ticket' && !plan.meta.ticketId) {
        problems.push(
            'front matter: tracker is blong-ticket but the plan has no ticketId — run `plan init`',
        );
    }
    const tasks = plan.tasks.map(task => {
        if (!task.id) {
            if (draft) {
                notes.push(
                    `line ${task.line + 1}: "${task.title}" will be created by plan init`,
                );
            }
            return {id: null, title: task.title, area: task.area ?? null, state: 'uncreated'};
        }
        const found = entryFor(entries, task.id);
        if (found.problem) problems.push(`line ${task.line + 1}: ${found.problem}`);
        if (found.entry && found.entry.title !== task.title) {
            problems.push(
                `line ${task.line + 1}: "${task.title}" and its entry say different things ` +
                    `("${found.entry.title}") — run \`plan sync\``,
            );
        }
        // The link is what makes the board navigable, so a task that names its entry without
        // one — or with a link that no longer reaches it — is drift `sync` repairs.
        if (found.entry) {
            const link = entryLink(root, plan.path, found.entry);
            if (task.link !== link) {
                problems.push(
                    `line ${task.line + 1}: "${task.title}" links to ` +
                        `${task.link ? `"${task.link}"` : 'nothing'} — run \`plan sync\``,
                );
            }
        }
        return {
            id: task.id,
            title: task.title,
            area: task.area ?? found.entry?.area ?? null,
            state: found.entry ? found.entry.status : 'missing',
        };
    });
    // A decision the plan takes is created with the tasks, so an uncreated one is the same problem a
    // task without an id is: the plan is not published yet. Drift is reported the way a task's is,
    // because `sync` repairs both (@@D-861).
    const decisions = plan.decisions.map(decision => {
        if (!decision.id) {
            if (draft) {
                notes.push(
                    `line ${decision.line + 1}: decision "${decision.title}" will be created ` +
                        'by plan init',
                );
            } else {
                problems.push(
                    `line ${decision.line + 1}: decision "${decision.title}" has no @@D- id — ` +
                        'run `plan init`',
                );
            }
            return {id: null, title: decision.title, state: 'uncreated'};
        }
        const found = entryFor(entries, decision.id);
        if (found.problem) {
            problems.push(`line ${decision.line + 1}: ${found.problem}`);
            return {id: decision.id, title: decision.title, state: 'missing'};
        }
        if (found.entry && found.entry.title !== decision.title) {
            problems.push(
                `line ${decision.line + 1}: decision "${decision.title}" and its entry say ` +
                    `different things ("${found.entry.title}") — run \`plan sync\``,
            );
        }
        if (found.entry) {
            const link = entryLink(root, plan.path, found.entry);
            if (decision.link !== link) {
                problems.push(
                    `line ${decision.line + 1}: decision "${decision.title}" links to ` +
                        `${decision.link ? `"${decision.link}"` : 'nothing'} — run \`plan sync\``,
                );
            }
        }
        return {
            id: decision.id,
            title: decision.title,
            state: found.entry ? found.entry.status : 'missing',
        };
    });
    // A decision or friction the plan cites is part of its record; a citation that resolves to
    // nothing is the broken promise `memory refs --dangling` reports tree-wide, said here where the
    // author is looking.
    for (const item of supportingEntries(plan, entries)) {
        if (!item.entry) problems.push(`${item.id} is cited but ${item.problem}`);
    }

    const primaryArea = plan.meta.primaryArea?.trim();
    if (primaryArea) {
        if (isReservedArea(primaryArea) || !isKnownArea(root, primaryArea)) {
            problems.push(
                `front matter: primaryArea "${primaryArea}" is not a known package area`,
            );
        }
    }
    const overview = parseOverview(plan.lines.join('\n'));
    for (const problem of overview.problems) problems.push(`overview: ${problem}`);
    if (overview.rationale) {
        const {id, title, link} = overview.rationale;
        const found = entryFor(entries, id);
        if (found.problem) {
            problems.push(`overview: rationale ${id}: ${found.problem}`);
        } else if (found.entry && found.entry.kind !== 'rationale') {
            problems.push(
                `overview: ${id} is a ${found.entry.kind} entry, not a rationale`,
            );
        } else if (found.entry) {
            if (title !== '' && title !== found.entry.title) {
                problems.push(
                    `overview: rationale "${title}" and its entry say different things ` +
                        `("${found.entry.title}") — run \`plan sync\``,
                );
            }
            const expected = entryLink(root, plan.path, found.entry);
            if (link !== expected) {
                problems.push(
                    `overview: rationale ${id} links to ` +
                        `${link ? `"${link}"` : 'nothing'} — run \`plan sync\``,
                );
            }
        }
        if (!primaryArea) {
            problems.push('front matter: primaryArea is missing for the plan rationale');
        }
    } else if (
        overview.present &&
        overview.problem &&
        overview.building &&
        plan.meta.status === 'approved'
    ) {
        problems.push(
            'overview: the rationale link is missing — run `plan init` for this plan',
        );
    }

    // A title is the handle the entry is found by, so it has to survive being read on its own: a
    // positional one says nothing two plans apart, and one that repeats an existing entry's title
    // leaves two entries nobody can tell apart. Both are reported rather than refused — the plan is
    // still executable, and an old plan is not worth rewriting for a name (@@D-863).
    const held = claimOf(plan.meta);
    if (held && !isMine(held, hostOf(options))) {
        notes.push(
            `this plan is claimed by "${held.host}" — work it there, or release it before taking it`,
        );
    }
    const items = [
        ...plan.tasks.map(task => ({title: task.title, line: task.line, id: task.id})),
        ...plan.decisions.map(decision => ({
            title: decision.title,
            line: decision.line,
            id: decision.id,
        })),
    ];
    for (const item of items) {
        const positional = positionalTitle(item.title);
        if (positional) {
            notes.push(
                `line ${item.line + 1}: "${item.title}" ${positional} — name what it proves, ` +
                    'e.g. "Verify a mismatched content type answers 415"',
            );
        }
        if (item.id) continue;
        const clash = entries.find(entry => entry.title === item.title);
        if (clash) {
            notes.push(
                `line ${item.line + 1}: "${item.title}" is already ${clash.id}'s title ` +
                    `(${clash.path}) — the two entries cannot be told apart`,
            );
        }
    }

    if (on(flags, options, 'json')) {
        process.stdout.write(
            `${JSON.stringify({plan: relative(root, plan.path), tasks, decisions, problems, notes}, null, 2)}\n`,
        );
    } else {
        for (const task of tasks) {
            process.stdout.write(
                `# ${task.id ?? '(uncreated)'} ${task.title} · ${task.area ?? '(no area)'} · ${task.state}\n`,
            );
        }
        for (const decision of decisions) {
            process.stdout.write(
                `# ${decision.id ?? '(uncreated)'} ${decision.title} · decision · ${decision.state}\n`,
            );
        }
        for (const note of notes) process.stdout.write(`# note: ${note}\n`);
        for (const problem of problems) process.stderr.write(`blong-dev: ${problem}\n`);
        // Whichever record the front matter holds: a plan published as a ticket names `ticketUrl`
        // and has no `issueUrl`, and saying "no issue yet" about a plan that is published is a
        // reader's question answered wrong (`@@T-927`).
        const published =
            plan.meta.ticketId || plan.meta.ticketUrl
                ? 'ticket linked'
                : plan.meta.issueUrl
                  ? 'issue linked'
                  : 'no issue yet';
        process.stdout.write(
            `# ${tasks.length} task(s), ${decisions.length} decision(s), ` +
                `${problems.length} problem(s)` +
                `${notes.length > 0 ? `, ${notes.length} note(s)` : ''} — ` +
                `${published}` +
                `${plan.meta.conversationId ? `, channel ${plan.meta.channelName}` : ', no channel'}\n`,
        );
    }
    if (problems.length > 0) process.exitCode = 1;
}

/** Create the memory entries and trim the plan. */
async function tasks(
    root: string,
    plan: IPlanDocument,
    options: Map<string, string>,
    flags: Set<string>,
): Promise<void> {
    const apply = on(flags, options, 'apply');
    if (apply) assertOwned(root, plan, 'plan tasks --apply', options, flags);
    const result = await createPlanTasks(root, plan, {
        apply,
        update: on(flags, options, 'update'),
        area: options.get('area'),
        slug: options.get('slug'),
    });
    for (const created of result.created) {
        process.stdout.write(
            `# ${apply ? created.id : '(new)'} ${created.task.title} · ${created.task.area}\n`,
        );
    }
    for (const updated of result.updated) {
        process.stdout.write(`# ${updated.id} updated from the plan\n`);
    }
    if (result.skipped > 0) {
        process.stdout.write(`# ${result.skipped} task(s) already carry an id\n`);
    }

    // The decisions the plan takes are entries for the same reason the tasks are: a decision is what
    // a later task, comment or doc cites, and prose cannot be cited (@@D-861).
    let current = result.plan;
    if (!on(flags, options, 'no-decisions')) {
        const decisions = await createPlanDecisions(root, current, {
            apply,
            update: on(flags, options, 'update'),
            area: options.get('area'),
            slug: options.get('slug'),
        });
        current = decisions.plan;
        for (const created of decisions.created) {
            process.stdout.write(
                `# ${apply ? created.id : '(new)'} ${created.decision.title} · ` +
                    `${created.decision.area}\n`,
            );
        }
        for (const updated of decisions.updated) {
            process.stdout.write(`# ${updated.id} updated from the plan\n`);
        }
        if (decisions.skipped > 0) {
            process.stdout.write(`# ${decisions.skipped} decision(s) already carry an id\n`);
        }
    }

    if (!apply) {
        process.stdout.write('# dry run — pass --apply to create the entries and trim the plan\n');
    } else {
        process.stdout.write(
            `# ${relative(root, current.path)} trimmed to ${current.tasks.length} task(s), ` +
                `${current.decisions.length} decision(s)\n`,
        );
    }
}

/** The repo an issue belongs in. */
function repoOf(root: string, options: Map<string, string>): string {
    const repo = options.get('repo')?.trim() || originRepo(root);
    if (!repo) {
        fail('no repository — pass --repo <owner/name> or give this checkout an origin remote');
    }
    return repo;
}

/** Parse `123` or an issue URL into a number. */
export function issueNumberOf(value: string | undefined): number | undefined {
    if (!value) return undefined;
    const trimmed = value.trim();
    let end = trimmed.length;
    if (end > 0 && trimmed[end - 1] === '/') end -= 1;
    let start = end;
    while (start > 0 && trimmed[start - 1]! >= '0' && trimmed[start - 1]! <= '9') start -= 1;
    return start === end ? undefined : Number(trimmed.slice(start, end));
}

/** Re-apply a plan channel's readable title for the state the work is in. */
async function refreshPlanTitle(
    input: {
        platform?: string;
        account?: string;
        conversationId?: string;
        title: string;
        ticketState?: string;
        sessionStatus?: string;
        server?: string;
        target?: string;
        plain?: boolean;
        dryRun?: boolean;
    },
): Promise<void> {
    if (!input.conversationId) return;
    const answer = await updatePlanChannelTitle({
        platform: input.platform,
        account: input.account,
        conversationId: input.conversationId,
        title: input.title,
        ...(input.ticketState && {ticketState: input.ticketState}),
        ...(input.sessionStatus && {sessionStatus: input.sessionStatus}),
        ...(input.server && {server: input.server}),
        ...(input.target && {target: input.target}),
        ...(input.plain !== undefined && {plain: input.plain}),
        ...(input.dryRun !== undefined && {dryRun: input.dryRun}),
    });
    if (answer) process.stdout.write(`# channel title \`${answer.purpose}\`\n`);
}

/** Publish the plan to its issue, creating it when there is none. */

/** The draft a plan records, when it has one published for review (`@@D-1163`). */
function draftOf(plan: IPlanDocument): IDraftRef | undefined {
    const number = Number(plan.meta.draft);
    if (!Number.isFinite(number) || number <= 0) return undefined;
    return {number, url: String(plan.meta.draftUrl ?? '')};
}

/**
 * Release the draft this plan holds, so the next plan may take it over.
 *
 * Called when the plan is approved and when it is released: either way the review is over, and a
 * draft kept claimed by a finished plan is one the next plan has to create a second issue for. A
 * failure is reported and never fatal — the plan itself has already been published, and a stale claim
 * on an issue is a smaller problem than an approval that half-happened (`@@D-1163`).
 */
function releasePlanDraft(
    root: string,
    plan: IPlanDocument,
    options: Map<string, string>,
    flags: Set<string>,
): void {
    // A ticket-tracked plan drafts on its ticket, not in a GitHub draft issue, so there is nothing
    // for `gh` to release (`@@D-1367`).
    if (planTracker(plan) === 'blong-ticket') return;
    const draft = draftOf(plan);
    if (!draft || on(flags, options, 'no-issue')) return;
    const repo = options.get('repo')?.trim() || String(plan.meta.repo ?? '') || originRepo(root);
    if (!repo || !ghAvailable()) {
        process.stderr.write(
            'blong-dev: the review draft was not released — this checkout cannot reach GitHub\n',
        );
        return;
    }
    try {
        releaseDraft(repo, draft, claimOf(plan.meta));
        process.stdout.write(`# draft ${draft.number} released — the next plan takes it over\n`);
    } catch (error) {
        process.stderr.write(
            `blong-dev: the review draft was not released — ${(error as Error).message}\n`,
        );
    }
}

/**
 * The issue a plan is published to, kept in step with the plan file.
 *
 * The claim travels twice: as the marker in the body, which a host reads back, and as the labels,
 * which is what the issue list shows. Both are applied here rather than in `plan claim` alone, because
 * `plan init` publishes a claimed plan — the first publication was the path that skipped the labels,
 * and an issue whose body says claimed while every list says otherwise is the one state the list
 * cannot show (`@@D-967`).
 */
function publishIssue(
    root: string,
    plan: IPlanDocument,
    options: Map<string, string>,
    flags: Set<string>,
): {number: number; url: string; repo: string} | undefined {
    if (on(flags, options, 'no-issue')) return undefined;
    if (!ghAvailable()) {
        process.stderr.write('blong-dev: `gh` is not installed — the issue was not published\n');
        return undefined;
    }
    const repo = repoOf(root, options);
    const title = planTitle(plan);
    if (!title) fail('the plan has no title — add a `title:` in its front matter or an H1');
    const slug = plan.meta.slug ?? planSlug(plan.path);
    const claim = claimOf(plan.meta);
    const body = issueBody(issueLinks(bodyWithoutFrontMatter(plan), repo), slug, {
        ...(claim ? {claim} : {}),
        ...(typeof plan.meta.localRemovedAt === 'string'
            ? {removedAt: plan.meta.localRemovedAt}
            : {}),
        // What a rebuild cannot invent: the approval and close dates, the Slack channel, a summary.
        // The claim and the removal date are left out because the header already says both.
        frontMatter: frontMatterWithout(plan, [...CLAIM_FIELDS, 'localRemovedAt']),
    });
    const label = options.get('label')?.trim() || 'plan';

    const existing =
        (plan.meta.issue ? {number: plan.meta.issue, url: plan.meta.issueUrl ?? ''} : undefined) ??
        issueFind(repo, title);
    if (existing && existing.number > 0) {
        issueEdit({repo, issue: existing.number, body, title});
        if (claim) {
            const view = issueView(repo, existing.number);
            const present = view?.labels ?? [];
            const change = claimLabelsChange(claim, present);
            if (!change.holds) claimLabelsApply(repo, existing.number, claim, present);
            // The labels are the claim a list shows, and the assignee is the person the work is
            // done as: a release takes it off while the labels stay, so a publication that skipped
            // it here would leave a claimed issue with nobody's name on it (`@@D-967`).
            else if (change.assignee && !(view?.assignees ?? []).includes(change.assignee))
                issueTrack(repo, existing.number, {assignee: change.assignee});
        }
        const url =
            existing.url ||
            issueFind(repo, title)?.url ||
            `https://github.com/${repo}/issues/${existing.number}`;
        return {number: existing.number, url, repo};
    }
    if (on(flags, options, 'dry-run')) {
        process.stdout.write(`# would create issue "${title}" in ${repo} with label ${label}\n`);
        return undefined;
    }
    labelEnsure(repo, label);
    const created = issueCreate({repo, title, body, labels: [label]});
    // The label goes on at creation, in a second call rather than in this one, so a claim the
    // repository has never seen is created with its description and colour instead of being added
    // by name and left bare.
    if (claim && created.number > 0) claimLabelsApply(repo, created.number, claim, []);
    return {number: created.number, url: created.url, repo};
}

/**
 * Where the plan is published (`@@doc:patterns/planning#where-a-plan-is-published`).
 *
 * A flag wins over the front matter, which wins over the rc, which defaults to `github` — the system
 * every plan used before a tracker existed. A value nobody implements is refused here rather than
 * discovered by a failing call.
 */
function trackerOf(plan: IPlanDocument, options: Map<string, string>): string {
    const tracker =
        options.get('tracker')?.trim() ||
        String(plan.meta.tracker ?? '').trim() ||
        String(loadCallRc()?.config.plan?.tracker ?? '').trim() ||
        'github';
    if (tracker !== 'github' && tracker !== 'blong-ticket')
        fail(`tracker "${tracker}" is not one of github, blong-ticket`);
    return tracker;
}

/**
 * Whether a ticket-backed plan is mirrored to GitHub.
 *
 * `--no-mirror` wins, then the rc's `plan.mirror`, and the default is unchanged: a plan ticket is
 * mirrored like every ticket created before the setting existed. An isolated run sets it false so a
 * ticket lives only in its database (`@@D-1367`).
 */
function mirrorOf(plan: IPlanDocument, options: Map<string, string>, flags: Set<string>): boolean {
    if (on(flags, options, 'no-mirror')) return false;
    const named = options.get('mirror')?.trim();
    if (named !== undefined) return !/^(false|0|no|off)$/i.test(named);
    const fromRc = loadCallRc()?.config.plan?.mirror;
    if (fromRc === false) return false;
    const fromPlan = plan.meta.mirror;
    if (fromPlan !== undefined && /^(false|0|no|off)$/i.test(String(fromPlan))) return false;
    return true;
}

/**
 * The ticket a `blong-ticket` plan is published as (`@@doc:patterns/planning#where-a-plan-is-published`).
 *
 * The plan body becomes the ticket's description — the mirror renders it on GitHub, so the same
 * `issueLinks` conversion applies — and the ticket names `plan` as its type, workflow and tag so the
 * worker's claim filter finds it. A plan that already has a ticket is edited instead of created, the
 * way an existing issue is.
 */
async function publishTicket(
    root: string,
    plan: IPlanDocument,
    options: Map<string, string>,
    flags: Set<string>,
    channel?: {platform: string; account: string; channelName: string; conversationId: string},
): Promise<{url: string; ticketId: string; stateId?: string; repo?: string} | undefined> {
    if (on(flags, options, 'no-issue')) return undefined;
    // A ticket-backed plan no longer depends on a GitHub remote: the ticket is local when the plan
    // is unmirrored, and the repository only rewrites relative links for a mirror that exists.
    const repo =
        options.get('repo')?.trim() || String(plan.meta.repo ?? '').trim() || originRepo(root);
    const title = planTitle(plan);
    if (!title) fail('the plan has no title — add a `title:` in its front matter or an H1');
    const body = issueBody(
        repo ? issueLinks(bodyWithoutFrontMatter(plan), repo) : bodyWithoutFrontMatter(plan),
        planSlug(plan.path),
        {},
    );
    if (on(flags, options, 'dry-run')) {
        process.stdout.write(`# would publish "${title}" as a blong-ticket ticket\n`);
        return undefined;
    }
    const mirror = mirrorOf(plan, options, flags);
    const mirrorId = mirror ? 'github' : null;
    const ticket = planTicket({server: options.get('server'), target: options.get('target')});
    // The claim the plan file carries is the one the ticket must show: a plan whose front matter says
    // this host holds it, beside a ticket labelled `plan` and nothing else, is a board that disagrees
    // with the folder it mirrors (`@@D-1162`).
    const claim = claimOf(plan.meta);
    // A plan may name its own turn budget, which is what makes a limit testable from the plan rather
    // than from the deployment (`@@D-1134`). Absent, the session takes the deployment's.
    const budget = Number(plan.meta.maxTurns);
    const maxTurns = Number.isFinite(budget) && budget > 0 ? {maxTurns: budget} : {};
    // The channel the ticket carries is the plan's: a session working the ticket asks in the same
    // conversation the plan was discussed in (`@@D-1136`). The channel named by this run wins over
    // the one already recorded because `init` has just resolved or created it.
    const platformName = channel?.platform ?? plan.meta.platform;
    const accountAlias = channel?.account ?? plan.meta.account;
    const conversationId = channel?.conversationId ?? plan.meta.conversationId;
    const channelFields = {
        ...(platformName ? {platformName} : {}),
        ...(accountAlias ? {accountAlias} : {}),
        ...(conversationId ? {conversationId} : {}),
    };
    try {
        if (plan.meta.ticketId) {
            // A plan that already has a ticket is edited, the way an existing issue is: the first
            // publication created it, and this one makes it say what the plan says now.
            const edited = await ticket.ticketEdit({
                ticketId: plan.meta.ticketId,
                patch: {
                    ticketTitle: title,
                    ticketDescription: body,
                    ...maxTurns,
                    ...channelFields,
                    ...(!mirror && {mirrorId: null}),
                },
            });
            // A ticket still in the backlog is one no host has taken; a plan that is now claimed
            // takes it here, which is also how a publication made with `--no-claim` converges when
            // the plan is approved again. A ticket past the backlog is somebody's work in flight and
            // is left where it is (`@@D-1162`).
            const claimed = Boolean(claim && edited.stateId === 'backlog');
            if (claim && claimed) {
                await ticket.ticketClaim({
                    ticketId: edited.ticketId,
                    host: claim.host,
                    stateId: 'todo',
                    ...(claim.by ? {login: claim.by} : {}),
                });
            }
            return {
                url: edited.ticketUrl || plan.meta.ticketUrl || '',
                ticketId: edited.ticketId,
                stateId: claimed ? 'todo' : edited.stateId,
                ...(repo && {repo}),
            };
        }
        const created = await ticket.ticketCreate({
            ticket: {
                ticketTitle: title,
                ticketDescription: body,
                ticketTypeId: 'plan',
                workflowId: 'plan',
                mirrorId,
                // Named rather than taken from the workflow row: a plan published without a claim is
                // a record for a person to read and decide on, and it waits in `backlog`; `todo` is
                // the pool state, so a plan that landed there would be worked without anyone having
                // chosen to start it. A claimed plan is created here and moved to `todo` by the
                // claim below, which keeps a failed claim in the backlog rather than in the pool
                // (`@@D-1162`).
                stateId: 'backlog',
                ...maxTurns,
                ...channelFields,
            },
            tag: [{tagName: 'plan'}],
        });
        if (claim) {
            // The ticket is recorded before it is claimed: the claim is a second call, and a plan
            // whose file never learned its ticket would create a second one on the next run. A
            // failed claim then leaves a ticket in the backlog that a re-run claims, because the
            // edit path above takes a backlog ticket whose plan is claimed.
            const recorded = writeMeta(plan, {
                ticketId: created.ticketId,
                ...(created.ticketUrl && {ticketUrl: created.ticketUrl}),
            });
            writeFileSync(recorded.path, renderPlan(recorded), 'utf8');
            // The claim is two facts a label cannot hold: the host that may take the ticket and the
            // login the work is done as. `plan claim` writes both, and a publication that claims
            // writes the same pair rather than a `todo` ticket any host may pick up (`@@D-1162`).
            await ticket.ticketClaim({
                ticketId: created.ticketId,
                host: claim.host,
                stateId: 'todo',
                ...(claim.by ? {login: claim.by} : {}),
            });
        }
        return {
            url: created.ticketUrl,
            ticketId: created.ticketId,
            stateId: claim ? 'todo' : 'backlog',
            ...(repo && {repo}),
        };
    } catch (error) {
        fail(ticketFailure(error));
    }
}

/**
 * Publish the plan as a draft a person can review from anywhere (`@@D-1163`).
 *
 * The reviewer has no access to this host, so the plan file is copied to a GitHub issue — whole, with
 * the detail `plan init` later moves into memory — and the review happens in its comments. The draft
 * is claimed by this host so a second host drafting at the same time cannot take it, and it is
 * released when the plan is approved, which is what lets the next plan reuse the issue instead of
 * leaving a trail of them.
 */
async function draft(
    root: string,
    plan: IPlanDocument,
    options: Map<string, string>,
    flags: Set<string>,
    channelId: string,
    ambient?: IAmbientChannel,
): Promise<void> {
    const title = planTitle(plan);
    if (!title) fail('the plan has no title — add a `title:` in its front matter or an H1');
    // A draft describes the tree it was written from, so a checkout that is dirty, on another branch or
    // behind the base is a plan over work nobody has explained — and one whose entry numbers come from
    // a memory tree the base branch does not have. The instruction to ask is the skill's; this is the
    // command's, and a caller that has asked says `--force` (`@@D-1211`).
    const workspace = workspaceState(root);
    if (!workspace.ready && !on(flags, options, 'force')) {
        const behind = workspace.behind !== undefined && workspace.behind > 0;
        fail(
            `this checkout is not a tree to plan from: ${workspace.because}.` +
                (behind && workspace.changes.length === 0
                    ? ` Nothing here is uncommitted, so \`git pull --ff-only\` needs no answer — then ` +
                      'run the draft again.'
                    : ' Ask the person, then rerun with --force.'),
        );
    }
    // What the plan was written against, so a reader can tell a plan from an old tree (`@@D-1211`).
    const baseCommit = commitOf(root);
    if (trackerOf(plan, options) === 'blong-ticket') {
        await draftTicket(root, plan, options, flags, {title, baseCommit, channelId, ambient});
        return;
    }
    if (!ghAvailable()) {
        process.stderr.write('blong-dev: `gh` is not installed — the draft was not published\n');
        return;
    }
    const repo = repoOf(root, options);
    const login = await githubLoginOf(options);
    const claim: IPlanClaim = {host: hostOf(options), at: today(), ...(login ? {by: login} : {})};
    if (on(flags, options, 'dry-run')) {
        process.stdout.write(`# would publish a draft of "${title}" in ${repo}\n`);
        return;
    }
    const mine = draftOf(plan);
    // The issue this plan already drafts into, else one another plan has finished with, else none.
    const existing = mine ?? releasedDraft(repo);
    let published: {draft: IDraftRef; reused: boolean};
    try {
        published = publishDraft({
            repo,
            title: draftTitle(title),
            body: draftBody({
                slug: plan.meta.slug ?? planSlug(plan.path),
                planBody: bodyWithoutFrontMatter(plan),
                claim,
                channelId,
            }),
            claim,
            ...(existing && {existing}),
        });
    } catch (error) {
        // A draft the plan records may have been deleted, renamed or made unreachable; the failure is
        // the answer, not a stack trace over a link the caller was about to offer (`@@D-1163`).
        fail(`the draft was not published — ${(error as Error).message}`);
    }
    // Recorded before anything is said about it: a link a reviewer is given must be one the plan can
    // later release, and the file is what `plan init` reads at approval time.
    const recorded = writeMeta(plan, {
        draft: published.draft.number,
        draftUrl: published.draft.url,
        ...(baseCommit ? {baseCommit} : {}),
    });
    writeFileSync(recorded.path, renderPlan(recorded), 'utf8');
    if (published.reused)
        process.stdout.write(
            mine
                ? `# draft ${published.draft.number} updated — it is the one this plan already has\n`
                : `# draft ${published.draft.number} was released by another plan — reused\n`,
        );
    // The one line a caller needs: the link that goes into the review request.
    process.stdout.write(`# draft ${published.draft.url}\n`);
    // The transcript this run is answering in can now name the plan: the draft exists, so the row a
    // reader sees beside the conversation links to it (`agent.session.link`).
    await linkSession(options, {
        slug: plan.meta.slug ?? planSlug(plan.path),
        url: published.draft.url,
    });
    // The channel says what it carries from the moment there is something to read: a reviewer who
    // opens it finds the draft where the plan used to say nothing, and the same repair moves the
    // topic to the issue on approval (`@@D-812`).
    if (channelId) {
        try {
            const topic = await updatePlanChannelTopic({
                platform: plan.meta.platform,
                account: plan.meta.account,
                conversationId: channelId,
                title,
                issueUrl: published.draft.url,
                stage: 'draft',
                server: options.get('server'),
                target: options.get('target'),
                plain: on(flags, options, 'plain'),
            });
            process.stdout.write(`# channel topic \`${topic.topic}\`\n`);
        } catch (error) {
            process.stderr.write(
                `blong-dev: the channel topic was not updated: ${(error as Error).message}\n`,
            );
        }
        await refreshPlanTitle({
            platform: plan.meta.platform,
            account: plan.meta.account,
            conversationId: channelId,
            title,
            ticketState: 'draft',
            server: options.get('server'),
            target: options.get('target'),
            plain: on(flags, options, 'plain'),
        });
    }
}

/**
 * Publish a ticket-tracked plan's draft onto its local ticket (`@@D-1367`).
 *
 * The ticket is the review artefact when GitHub is not involved: one ticket in `backlog` carries
 * the whole plan, its channel fields and the plan tag; a later draft edits the same ticket instead
 * of creating a second. No `gh` command and no repository lookup runs on this path.
 */
async function draftTicket(
    root: string,
    plan: IPlanDocument,
    options: Map<string, string>,
    flags: Set<string>,
    input: {title: string; baseCommit?: string; channelId: string; ambient?: IAmbientChannel},
): Promise<void> {
    const {title, baseCommit, channelId, ambient} = input;
    const slug = plan.meta.slug ?? planSlug(plan.path);
    // No `gh` fallback here: the login is the caller's or the session's, and an unauthenticated
    // checkout simply records no assignee (`@@D-1367`).
    const login =
        options.get('login')?.trim() || ambient?.githubLogin?.trim() || undefined;
    const claim: IPlanClaim = {host: hostOf(options), at: today(), ...(login ? {by: login} : {})};
    if (on(flags, options, 'dry-run')) {
        process.stdout.write(
            `# would publish a draft of "${title}" as a blong-ticket ticket\n`,
        );
        return;
    }
    const mirror = mirrorOf(plan, options, flags);
    const mirrorId = mirror ? 'github' : null;
    const conversationId = channelId || String(plan.meta.conversationId ?? '').trim() || undefined;
    const platform =
        options.get('platform')?.trim() ||
        String(ambient?.platform ?? plan.meta.platform ?? '').trim() ||
        undefined;
    const account =
        options.get('account')?.trim() ||
        String(ambient?.account ?? plan.meta.account ?? '').trim() ||
        undefined;
    const channelName =
        options.get('channel-name')?.trim() ||
        String(ambient?.channelName ?? plan.meta.channelName ?? '').trim() ||
        (conversationId ? planChannelName(slug) : undefined);
    const channelFields = {
        ...(platform && {platformName: platform}),
        ...(account && {accountAlias: account}),
        ...(conversationId && {conversationId}),
    };
    const channelMeta = {
        ...(platform && {platform}),
        ...(account && {account}),
        ...(channelName && {channelName}),
        ...(conversationId && {conversationId}),
    };
    const body = draftBody({
        slug,
        planBody: bodyWithoutFrontMatter(plan),
        claim,
        ...(conversationId && {channelId: conversationId}),
        kind: 'ticket',
    });
    const api = planTicket({server: options.get('server'), target: options.get('target')});
    let ticket: {ticketId: string; ticketUrl: string};
    try {
        if (plan.meta.ticketId) {
            const edited = await api.ticketEdit({
                ticketId: String(plan.meta.ticketId),
                patch: {
                    ticketTitle: title,
                    ticketDescription: body,
                    mirrorId,
                    ...channelFields,
                },
            });
            ticket = {ticketId: edited.ticketId, ticketUrl: edited.ticketUrl};
        } else {
            const created = await api.ticketCreate({
                ticket: {
                    ticketTitle: title,
                    ticketDescription: body,
                    ticketTypeId: 'plan',
                    workflowId: 'plan',
                    mirrorId,
                    stateId: 'backlog',
                    ...channelFields,
                },
                tag: [{tagName: 'plan'}],
            });
            ticket = {ticketId: created.ticketId, ticketUrl: created.ticketUrl};
        }
    } catch (error) {
        fail(ticketFailure(error));
    }
    if (!ticket.ticketId) fail('the ticket was not created — the realm answered no ticket id');
    // Recorded before anything is said about it: the ticket id is what `plan init` edits and what
    // the front matter fallback prints when the ticket has no external URL.
    const recorded = writeMeta(plan, {
        tracker: 'blong-ticket',
        ticketId: ticket.ticketId,
        ...(ticket.ticketUrl && {ticketUrl: ticket.ticketUrl}),
        ...channelMeta,
        ...(baseCommit ? {baseCommit} : {}),
    });
    writeFileSync(recorded.path, renderPlan(recorded), 'utf8');
    const label = ticket.ticketUrl || ticket.ticketId;
    process.stdout.write(`# ticket ${label}\n`);
    process.stdout.write(`# draft ${label}\n`);
    await linkSession(options, {
        slug,
        ticketId: ticket.ticketId,
        url: label,
    });
    if (conversationId && !on(flags, options, 'no-slack')) {
        try {
            const topic = await updatePlanChannelTopic({
                platform: platform ?? plan.meta.platform,
                account: account ?? plan.meta.account,
                conversationId,
                title,
                issueUrl: label,
                stage: 'draft',
                server: options.get('server'),
                target: options.get('target'),
                plain: on(flags, options, 'plain'),
            });
            process.stdout.write(`# channel topic \`${topic.topic}\`\n`);
        } catch (error) {
            process.stderr.write(
                `blong-dev: the channel topic was not updated: ${(error as Error).message}\n`,
            );
        }
        await refreshPlanTitle({
            platform: platform ?? plan.meta.platform,
            account: account ?? plan.meta.account,
            conversationId,
            title,
            ticketState: 'draft',
            server: options.get('server'),
            target: options.get('target'),
            plain: on(flags, options, 'plain'),
        });
    }
}

/** What `plan approve` commits: the memory files the plan wrote and dictionary changes. */
const APPROVAL_TRAILER =
    'Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>';

/** Snapshot the memory files and the dictionary before the init writes. */
function approvalSnapshot(root: string): Map<string, string> {
    const files = new Map<string, string>();
    for (const file of listMemoryFiles(root)) {
        files.set(file.path, readFileSync(file.path, 'utf8'));
    }
    const cspell = join(root, 'cspell.config.yaml');
    if (existsSync(cspell)) files.set(cspell, readFileSync(cspell, 'utf8'));
    return files;
}

/** The paths this approval changed, relative to the repository root. */
function approvalChanges(
    root: string,
    before: Map<string, string>,
    after: Map<string, string>,
): string[] {
    const changed: string[] = [];
    for (const [path, content] of after) {
        if (before.get(path) !== content) changed.push(relative(root, path));
    }
    for (const path of before.keys()) {
        if (!after.has(path)) changed.push(relative(root, path));
    }
    return changed.sort();
}

/** The commit subject an approval writes: `plan: <slug> #<issue-or-ticket>`. */
function approvalSubject(slug: string, plan: IPlanDocument): string {
    const issue =
        plan.meta.issue ??
        issueNumberOf(plan.meta.issueUrl) ??
        issueNumberOf(plan.meta.ticketUrl);
    const identifier = issue ?? plan.meta.ticketId;
    return identifier ? `plan: ${slug} #${identifier}` : `plan: ${slug}`;
}

/** Run git in the repository root and answer its trimmed output. */
function gitIn(root: string, args: string[]): string {
    try {
        return execFileSync('git', args, {
            cwd: root,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
        }).trim();
    } catch (error) {
        const stderr = (error as {stderr?: string}).stderr?.trim();
        throw new Error(stderr || (error as Error).message);
    }
}

/**
 * Confirm a draft: run the init flow and commit only what the plan wrote.
 *
 * The plan's memory entries are the detail a reviewer approved, so they are committed with the
 * plan; a dirty tree outside them is never swept in (`@@D-1543`).
 */
async function approve(
    root: string,
    plan: IPlanDocument,
    options: Map<string, string>,
    flags: Set<string>,
    ambient?: IAmbientChannel,
): Promise<void> {
    const dryRun = on(flags, options, 'dry-run');
    if (dryRun) {
        process.stdout.write(
            `# dry run — would commit "${approvalSubject(planSlug(plan.path), plan)}"\n`,
        );
        process.stdout.write('# dry run — nothing was written\n');
        return;
    }
    const noCommit = on(flags, options, 'no-commit');
    const before = noCommit ? undefined : approvalSnapshot(root);
    const initFlags = new Set(flags);
    const initOptions = new Map(options);
    if (ambient?.conversationId) {
        initFlags.add('no-claim');
        initOptions.set('no-claim', 'true');
    }
    await init(root, plan, initOptions, initFlags, ambient);
    if (noCommit) return;
    const after = approvalSnapshot(root);
    const changed = approvalChanges(root, before!, after);
    if (changed.length === 0) {
        process.stdout.write('# nothing changed — nothing to commit\n');
        return;
    }
    const updated = readPlan(plan.path);
    const slug = updated.meta.slug ?? planSlug(updated.path);
    const subject = approvalSubject(slug, updated);
    gitIn(root, ['add', '--', ...changed]);
    gitIn(root, ['commit', '-m', subject, '-m', APPROVAL_TRAILER, '--', ...changed]);
    const hash = gitIn(root, ['rev-parse', '--short', 'HEAD']);
    process.stdout.write(`# committed ${hash} ${subject} (${changed.length} file(s))\n`);
}

/** Approve the plan: tasks, issue and channel, recorded in the front matter. */
async function init(
    root: string,
    plan: IPlanDocument,
    options: Map<string, string>,
    flags: Set<string>,
    /** The channel the run answers in, resolved once: it names the plan and is recorded on it. */
    ambient?: IAmbientChannel,
): Promise<void> {
    const dryRun = on(flags, options, 'dry-run');
    let current = plan;
    const areaOption =
        options.get('rationale-area')?.trim() ?? options.get('primary-area')?.trim();
    const resolvedArea = resolvePrimaryArea(root, current, areaOption);

    if (!on(flags, options, 'no-tasks')) {
        const result = await createPlanTasks(root, current, {
            apply: !dryRun,
            area: options.get('area'),
            slug: options.get('slug') ?? planSlug(current.path),
        });
        current = result.plan;
        process.stdout.write(
            `# ${result.created.length} task(s) ${dryRun ? 'would be' : ''} created\n`,
        );
    }

    if (!on(flags, options, 'no-decisions')) {
        const result = await createPlanDecisions(root, current, {
            apply: !dryRun,
            area: options.get('area'),
            slug: options.get('slug') ?? planSlug(current.path),
        });
        current = result.plan;
        process.stdout.write(
            `# ${result.created.length} decision(s) ${dryRun ? 'would be' : ''} created\n`,
        );
    }

    if (resolvedArea.area) {
        current = writeMeta(current, {primaryArea: resolvedArea.area});
    }
    if (!on(flags, options, 'no-rationale')) {
        const rationale = await createPlanRationale(root, current, {
            apply: !dryRun,
            slug: options.get('slug') ?? planSlug(current.path),
            area: resolvedArea.area,
        });
        if (rationale.problems.length > 0) {
            fail(
                `the plan's rationale cannot be created:\n` +
                    rationale.problems.map(line => `  ${line}`).join('\n'),
            );
        }
        for (const created of rationale.created) {
            process.stdout.write(
                `# ${created.id} ${created.title} · ${created.area} (rationale)\n`,
            );
        }
        current = rationale.plan;
    }

    // A plan is claimed by the host that publishes it: from here on the local folder is the source
    // and no other host may edit the memory it drives. The claim goes into the document before the
    // issue is published, so the body carries its marker in the same write (`@@D-967`).
    let claim: IPlanClaim | undefined;
    if (!on(flags, options, 'no-claim')) {
        // The login is only asked for when there is an issue to publish to: a run that skips the
        // issue must not wait on a network call to record a claim.
        const by = on(flags, options, 'no-issue') ? undefined : await githubLoginOf(options);
        claim = {host: hostOf(options), at: today(), ...(by ? {by} : {})};
        current = writeMeta(current, claimPatch(claim));
    }

    const slug = current.meta.slug ?? planSlug(current.path);
    const title = planTitle(current);
    let channel:
        | {platform: string; account: string; channelName: string; conversationId: string}
        | undefined;
    // The runtime gives every command the conversation the agent answers in (`BLONG_CHANNEL_*`), or
    // serves it on a socket when the command runs on the runtime's own host, so a plan started from a
    // chat does not depend on the model remembering `--channel` (`@@D-1159`, `@@D-1160`).
    const recorded = options.get('channel')?.trim() ?? ambient?.conversationId;
    if (recorded) {
        // A channel made outside this command — by a deployment that cannot open one, or by a
        // person — is recorded so the plan still has its address.
        channel = {
            platform:
                options.get('platform')?.trim() ??
                current.meta.platform ??
                ambient?.platform ??
                'slack',
            account:
                options.get('account')?.trim() ??
                current.meta.account ??
                ambient?.account ??
                'blong-bot',
            channelName:
                options.get('channel-name')?.trim() ??
                current.meta.channelName ??
                ambient?.channelName ??
                planChannelName(slug),
            conversationId: recorded,
        };
        process.stdout.write(
            `# channel ${channel.channelName} (${recorded}) recorded for ${channel.platform}/${channel.account}\n`,
        );
    } else if (!on(flags, options, 'no-slack') && !current.meta.conversationId) {
        const invite = (options.get('invite') ?? '')
            .split(',')
            .map(value => value.trim())
            .filter(Boolean);
        // The id is a fact about the person, not about the plan, so the file may carry it once
        // (`plan.invite`) and every plan afterwards inherits it instead of forgetting it.
        const fromRc = invite.length === 0 ? (loadCallRc()?.config.plan?.invite ?? []) : [];
        const invited = invite.length > 0 ? invite : fromRc;
        // A private channel invites nobody unless it is told who, and nobody means the owner cannot
        // see the conversation the plan asks its questions in. Slack answers `name_taken` for the
        // name afterwards and the chat realm has no route that invites into an existing channel, so
        // this is the only moment the invitation can be made — say so rather than creating a channel
        // nobody can open.
        if (invited.length === 0 && !dryRun) {
            process.stderr.write(
                'blong-dev: the channel will be created with no invite — a private channel nobody ' +
                    'is invited to is invisible to the owner, and the name cannot be re-created ' +
                    'afterwards. Pass --invite <slackUserId,...> (the member id, not the email).\n',
            );
        }
        try {
            channel = await createPlanChannel({
                slug,
                title,
                issueUrl: current.meta.ticketUrl ?? current.meta.issueUrl,
                platform: options.get('platform'),
                account: options.get('account'),
                invite: invited,
                server: options.get('server'),
                target: options.get('target'),
                plain: on(flags, options, 'plain'),
                dryRun,
            });
            process.stdout.write(
                `# channel ${channel.channelName} (${channel.conversationId}) on ${channel.platform}/${channel.account}\n`,
            );
        } catch (error) {
            process.stderr.write(
                `blong-dev: the Slack channel was not created: ${(error as Error).message}\n`,
            );
        }
    } else if (current.meta.conversationId) {
        process.stdout.write(
            `# channel ${current.meta.channelName ?? '?'} (${current.meta.conversationId}) is already recorded\n`,
        );
    }

    // The tracker decides where the plan is published: a ticket in `blong-ticket`, or an issue
    // through `gh` (`@@doc:patterns/planning#where-a-plan-is-published`). The rest of this function reads one shape either way.
    const tracker = trackerOf(current, options);
    const published =
        tracker === 'blong-ticket'
            ? await publishTicket(root, current, options, flags, channel)
            : publishIssue(root, current, options, flags);
    const issueNumber =
        published && 'number' in published ? (published.number as number) : undefined;
    const ticketId =
        published && 'ticketId' in published
            ? (published as {ticketId: string}).ticketId
            : undefined;
    if (published) {
        process.stdout.write(
            ticketId
                ? `# ticket ${published.url || ticketId}\n`
                : `# ${published.repo}#${issueNumber} ${published.url}\n`,
        );
        // The state the ticket actually ended in says where the work is: a claimed plan is in the
        // pool for this host, and one published without a claim is a record a person promotes — a
        // line that always said "backlog" left a claimed ticket reading as unclaimed (`@@D-1162`).
        if (ticketId) {
            const stateId = (published as {stateId?: string}).stateId;
            if (stateId === 'todo' && claim)
                process.stdout.write(
                    `# ticket is queued for plan-host:${claim.host}` +
                        `${claim.by ? `, assigned to ${claim.by}` : ''}\n`,
                );
            else if (stateId === 'backlog')
                process.stdout.write(
                    '# ticket is in the backlog — move it to To Do when a host should work it\n',
                );
            else if (stateId)
                process.stdout.write(
                    `# ticket is in ${stateId} — this publication left it there\n`,
                );
        }
        // The transcript that published it now names it: the status bar opens the ticket, or the
        // issue when the plan is issue-backed (`agent.session.link`).
        await linkSession(options, {
            slug,
            ...(ticketId && {ticketId}),
            ...((published.url || ticketId) && {url: published.url || ticketId}),
        });
    }
    // The review is over as soon as the plan is approved: the draft goes back to the pool for the next
    // plan rather than staying claimed by a plan nobody is reviewing any more (`@@D-1163`).
    if (!dryRun) releasePlanDraft(root, current, options, flags);
    // The entries created above name the plan file, because that was the only record when they were
    // written; now the plan has a ticket or an issue, and that is what any reader can open
    // (`@@D-967`).
    if (published) {
        const publishedRecord = published.url || ticketId;
        const rewritten = publishedRecord
            ? await rewriteProvenance(
                  root,
                  slug,
                  issueNumber
                      ? {number: issueNumber, url: published.url}
                      : {url: publishedRecord},
              )
            : 0;
        if (rewritten > 0) {
            process.stdout.write(`# ${rewritten} memory file(s) now name the plan\n`);
        }
    }

    if (dryRun) {
        process.stdout.write('# dry run — nothing was written\n');
        return;
    }

    const approved = !on(flags, options, 'draft');
    const titleTicketState =
        tracker === 'blong-ticket'
            ? ((published && 'stateId' in published ? (published as {stateId?: string}).stateId : undefined) ??
              (claim ? 'todo' : 'backlog'))
            : approved
              ? 'todo'
              : 'draft';
    // The workspace is asked for only when this run writes a link: a plan with no channel is not
    // paying for a call to learn one (`@@D-1252`).
    const channelId = channel?.conversationId ?? current.meta.conversationId;
    const identity =
        channelId === undefined
            ? {}
            : await planIdentity(options, channel?.account ?? current.meta.account);
    const channelUrl = channel
        ? planChannelUrl({
              platform: channel.platform,
              conversationId: channel.conversationId,
              ...identity,
          })
        : (current.meta.channelUrl ??
          planChannelUrl({
              platform: current.meta.platform,
              conversationId: current.meta.conversationId,
              ...identity,
          }));
    const patched = writeMeta(current, {
        slug,
        title,
        status: approved ? 'approved' : 'draft',
        repo: published?.repo ?? current.meta.repo,
        tracker,
        ...(published
            ? ticketId
                ? {ticketId, ...(published.url && {ticketUrl: published.url})}
                : {issue: issueNumber, issueUrl: published.url}
            : {}),
        ...(channel
            ? {
                  platform: channel.platform,
                  account: channel.account,
                  channelName: channel.channelName,
                  conversationId: channel.conversationId,
                  ...(channelUrl ? {channelUrl} : {}),
              }
            : channelUrl
              ? {channelUrl}
              : {}),
        created: current.meta.created ?? new Date().toISOString().slice(0, 10),
        ...(approved ? {approved: new Date().toISOString().slice(0, 10)} : {}),
        ...(tracker === 'blong-ticket' ? {ticketState: titleTicketState} : {}),
    });
    writeFileSync(patched.path, renderPlan(patched), 'utf8');
    // The plan being executed is a fact on disk from here on: a decision or a friction the work
    // produces must say whether it belongs to this plan, and `memory add` refuses to guess
    // (@@D-916). A draft is not recorded, and neither is a plan nobody claimed — nothing is being
    // executed until a host holds it (`@@D-967`).
    if (approved && claim) writeActivePlan(root, {slug, path: relative(root, patched.path)});
    process.stdout.write(
        `# ${relative(root, patched.path)} ${approved ? 'approved' : 'drafted'}\n`,
    );
    if (claim && approved) {
        process.stdout.write(
            `# claimed by ${claim.host}${claim.by ? ` (${claim.by})` : ''} on ${claim.at}\n`,
        );
    }
    // The channel says what it carries once the plan has an address: a reader who opens it sees the
    // ticket link in the topic rather than a name that says nothing (`@@D-812`). It is the same
    // repair as `plan sync --topic`, run here because approval is the moment the issue first exists —
    // and the only moment both halves are in hand.
    const topicConversation = channel?.conversationId ?? patched.meta.conversationId;
    if (topicConversation && !on(flags, options, 'no-slack')) {
        try {
            const topic = await updatePlanChannelTopic({
                platform: channel?.platform ?? patched.meta.platform,
                account: channel?.account ?? patched.meta.account,
                conversationId: topicConversation,
                title,
                issueUrl:
                    published?.url ||
                    patched.meta.ticketUrl ||
                    patched.meta.issueUrl ||
                    ticketId ||
                    patched.meta.ticketId,
                server: options.get('server'),
                target: options.get('target'),
                plain: on(flags, options, 'plain'),
            });
            process.stdout.write(`# channel topic \`${topic.topic}\`\n`);
        } catch (error) {
            process.stderr.write(
                `blong-dev: the channel topic was not updated: ${(error as Error).message}\n`,
            );
        }
        await refreshPlanTitle({
            platform: channel?.platform ?? patched.meta.platform,
            account: channel?.account ?? patched.meta.account,
            conversationId: topicConversation,
            title,
            ticketState: titleTicketState,
            server: options.get('server'),
            target: options.get('target'),
            plain: on(flags, options, 'plain'),
        });
    }
}

/**
 * The GitHub login the work is done as.
 *
 * The deployment names it on the engine account (`agent.engine.accounts.<alias>.githubLogin`), and the
 * session's channel context carries it here; the owner of whatever `gh` token the checkout holds is
 * only the fallback, because a person's token and the account the work is done as are not always the
 * same identity — a plan meant for the deployment's own bot was assigned to a person's login
 * (`@@D-1197`).
 */
async function githubLoginOf(options: Map<string, string>): Promise<string | undefined> {
    const named = options.get('login')?.trim();
    if (named) return named;
    const ambient = await resolveAmbientChannel();
    if (ambient?.githubLogin) return ambient.githubLogin;
    return ghLogin();
}

/**
 * The runner the session link goes through, replaceable so a test can read the call it makes.
 *
 * A plan published from a chat has to be reachable from the transcript it was published in, and the
 * payload is the part worth pinning — the session it names and the plan it records (`@@D-1197`).
 */
let linkRunner: (args: string[]) => Promise<unknown> = executeCall;

/** Replace the runner, or restore the real one with no argument. */
export const setLinkCallRunner = (runner?: (args: string[]) => Promise<unknown>): void => {
    linkRunner = runner ?? executeCall;
};

/**
 * Record the plan this run published on the session it is running in.
 *
 * A run outside a chat has no session to link — the person is at the machine and the plan file is the
 * review — and a link that failed is a warning rather than a failed publication: the issue exists by
 * then, and nobody's plan should be reported as unpublished because a read-back did not land.
 */
async function linkSession(
    options: Map<string, string>,
    link: {slug: string; ticketId?: string; url?: string},
): Promise<void> {
    const ambient = await resolveAmbientChannel();
    const sessionId = ambient?.sessionId?.trim();
    if (!sessionId) return;
    const args = [
        'agent.session.link',
        JSON.stringify({
            sessionId,
            planSlug: link.slug,
            ...(link.ticketId && {planTicketId: link.ticketId}),
            ...(link.url && {planUrl: link.url}),
        }),
    ];
    if (options.get('server')) args.push('--server', options.get('server') as string);
    if (options.get('target')) args.push('--target', options.get('target') as string);
    try {
        await linkRunner(args);
        process.stdout.write(`# session linked to the plan ${link.slug}\n`);
    } catch (error) {
        process.stderr.write(
            `blong-dev: the session was not linked to the plan: ${(error as Error).message}\n`,
        );
    }
}

/** Re-read the memory and make the plan (and its issue) say what the entries say. */
async function sync(
    root: string,
    plan: IPlanDocument,
    options: Map<string, string>,
    flags: Set<string>,
): Promise<void> {
    assertOwned(root, plan, 'plan sync', options, flags);
    const entries = listEntries(root);
    const lines = [...plan.lines];
    let ticked = 0;
    let unticked = 0;
    let retitled = 0;
    let relinked = 0;
    let missing = 0;
    let decisionsAligned = 0;
    /** Every item whose block has to be rewritten, collected first and applied bottom-up. */
    const edits: Array<{
        item: {line: number; end: number; body: string[]; title: string};
        rendered: string[];
        decision: boolean;
    }> = [];

    for (const task of plan.tasks) {
        if (!task.id) continue;
        const found = entryFor(entries, task.id);
        if (!found.entry) {
            missing += 1;
            process.stderr.write(`blong-dev: line ${task.line + 1}: ${found.problem}\n`);
            continue;
        }
        const done = isDone(found.entry);
        if (done !== task.checked) {
            if (done) ticked += 1;
            else unticked += 1;
        }
        if (found.entry.title !== task.title) retitled += 1;
        // The link carries the entry's own title, so a retitled entry needs a new anchor as
        // well as a new label; rewriting the whole line keeps the two in one place.
        const link = entryLink(root, plan.path, found.entry);
        if (task.link !== link) relinked += 1;
        edits.push({
            item: task,
            rendered: renderTaskBlock({checked: done, id: task.id, title: found.entry.title}, link),
            decision: false,
        });
    }

    // A decision's line is its link and its title, so a retitled or re-anchored entry is re-rendered
    // here exactly as a task's is — the plan is the board for both (@@D-861).
    for (const decision of plan.decisions) {
        if (!decision.id) continue;
        const found = entryFor(entries, decision.id);
        if (!found.entry) {
            missing += 1;
            process.stderr.write(`blong-dev: line ${decision.line + 1}: ${found.problem}\n`);
            continue;
        }
        edits.push({
            item: decision,
            rendered: renderDecisionBlock(
                {id: decision.id, title: found.entry.title},
                entryLink(root, plan.path, found.entry),
            ),
            decision: true,
        });
    }

    // Bottom-up: a block written as two lines where one was before moves every line below it, so the
    // indexes a forward walk holds would go stale.
    for (const edit of [...edits].sort((a, b) => b.item.line - a.item.line)) {
        const {item, rendered, decision} = edit;
        const already =
            item.body.length === 0 &&
            blockIsRendered(lines.slice(item.line, item.end + 1), rendered);
        if (already) continue;
        // A block is replaced whole rather than line by line: an earlier render can leave a
        // repetition of the title under the link, and rewriting only the first line would keep it
        // forever (@@F-768). The blank after the block belongs to a heading, not to an item, so
        // consecutive tasks stay tight and render as one list.
        const next = lines[item.end + 1];
        const heading = next !== undefined && /^#{1,6}\s/.test(next);
        lines.splice(item.line, item.end - item.line + 1, ...rendered, ...(heading ? [''] : []));
        if (decision) decisionsAligned += 1;
    }

    let updated: IPlanDocument = {...plan, lines: spaceOutPlan(lines)};
    let rationaleAligned = 0;
    const overview = parseOverview(updated.lines.join('\n'));
    if (overview.rationale) {
        const found = entryFor(entries, overview.rationale.id);
        if (!found.entry) {
            missing += 1;
            process.stderr.write(
                `blong-dev: overview rationale ${overview.rationale.id}: ${found.problem}\n`,
            );
        } else if (found.entry.kind !== 'rationale') {
            missing += 1;
            process.stderr.write(
                `blong-dev: overview ${overview.rationale.id} is a ${found.entry.kind} entry, not a rationale\n`,
            );
        } else {
            const rendered = replaceOverviewRationale(
                updated.lines.join('\n'),
                rationaleBlockLines(
                    found.entry.id,
                    found.entry.title,
                    entryLink(root, updated.path, found.entry),
                ),
            );
            if (rendered !== updated.lines.join('\n')) {
                rationaleAligned += 1;
                const reparsed = parsePlan(rendered, updated.path);
                updated = {
                    ...updated,
                    lines: reparsed.lines,
                    tasks: reparsed.tasks,
                    decisions: reparsed.decisions,
                };
            }
        }
    }
    if (!updated.meta.primaryArea) {
        const resolved = resolvePrimaryArea(root, updated);
        if (resolved.area) updated = writeMeta(updated, {primaryArea: resolved.area});
    }
    // Refreshed on every sync: a plan re-approved after a rename, or one resumed after another was
    // finished, is the active one — and `memory add` reads this rather than scanning (@@D-916). Only
    // a plan this host claims is being executed (`@@D-967`).
    if (updated.meta.status === 'approved' && claimOf(updated.meta)?.host === hostOf(options)) {
        writeActivePlan(root, {slug: updated.meta.slug ?? '', path: relative(root, plan.path)});
    }
    // A plan approved before the link was recorded gets it on the next sync, so the front
    // matter answers "where do I open the channel" without a second `plan init` (`@@D-813`).
    const channelUrl =
        updated.meta.channelUrl ??
        planChannelUrl({
            platform: updated.meta.platform,
            conversationId: updated.meta.conversationId,
        });
    const withMeta =
        channelUrl && channelUrl !== updated.meta.channelUrl
            ? writeMeta(updated, {channelUrl})
            : updated;
    // The decisions and frictions the plan lists were written when they were taken; the entry is
    // the record, so a retitled or closed one is re-rendered here (`@@D-815`).
    const section = refreshPlanEntries(
        withMeta,
        root,
        new Map(entries.map(entry => [entry.id, entry])),
    );
    for (const id of section.missing) {
        process.stderr.write(`blong-dev: ${id} is listed in the plan but has no memory entry\n`);
    }
    let current = section.doc;
    const changed = current.lines.some((line, index) => line !== plan.lines[index]);
    process.stdout.write(
        `# ${ticked} ticked, ${unticked} unticked, ${retitled} title(s) aligned` +
            `${relinked > 0 ? `, ${relinked} link(s) written` : ''}` +
            `${decisionsAligned > 0 ? `, ${decisionsAligned} decision(s) aligned` : ''}` +
            `${rationaleAligned > 0 ? `, ${rationaleAligned} rationale(s) aligned` : ''}` +
            `${
                section.refreshed.length > 0
                    ? `, ${section.refreshed.length} entry line(s) refreshed`
                    : ''
            }` +
            `${
                missing + section.missing.length > 0
                    ? `, ${missing + section.missing.length} missing`
                    : ''
            }\n`,
    );
    if (on(flags, options, 'check')) {
        if (changed || missing > 0 || section.missing.length > 0) process.exitCode = 1;
        return;
    }
    if (changed) writeFileSync(current.path, renderPlan(current), 'utf8');

    // A tracker-ticket plan is kept in step through the ticket, not through `gh`: one edit carrying
    // the rendered body, which the mirror turns into the issue (`@@doc:patterns/planning#where-a-plan-is-published`). An issue-backed plan
    // keeps the publication it always had.
    if (!on(flags, options, 'no-issue') && planTracker(current) === 'blong-ticket') {
        if (current.meta.ticketId) {
            const ticket = await publishTicket(root, current, options, flags);
            if (ticket)
                process.stdout.write(`# ticket updated ${ticket.url || ticket.ticketId}\n`);
            const nextState = ticket?.stateId;
            if (nextState && nextState !== current.meta.ticketState) {
                current = writeMeta(current, {ticketState: nextState});
                writeFileSync(current.path, renderPlan(current), 'utf8');
                if (current.meta.conversationId && !on(flags, options, 'no-slack')) {
                    await refreshPlanTitle({
                        platform: current.meta.platform,
                        account: current.meta.account,
                        conversationId: current.meta.conversationId,
                        title: planTitle(current),
                        ticketState: nextState,
                        server: options.get('server'),
                        target: options.get('target'),
                        plain: on(flags, options, 'plain'),
                        dryRun: on(flags, options, 'dry-run'),
                    });
                }
            }
        } else {
            process.stderr.write(
                'blong-dev: this plan names blong-ticket but has no ticket — run `plan init`\n',
            );
        }
    } else if (!on(flags, options, 'no-issue') && current.meta.issue) {
        const issue = publishIssue(root, current, options, flags);
        if (issue) process.stdout.write(`# issue updated ${issue.url}\n`);
    }
    // An entry that still names the plan file is rewritten to name the record that survives: the
    // plan may be released at any time (`@@D-967`).
    const publishedUrl =
        current.meta.ticketUrl || current.meta.issueUrl || current.meta.ticketId
            ? current.meta.ticketUrl || current.meta.issueUrl || current.meta.ticketId
            : undefined;
    if (!on(flags, options, 'check') && publishedUrl) {
        const changed = await rewriteProvenance(
            root,
            current.meta.slug ?? planSlug(current.path),
            current.meta.issue ? planIssue(current) : {url: publishedUrl},
        );
        if (changed > 0)
            process.stdout.write(
                `# ${changed} memory file(s) now name the ${current.meta.issue ? 'issue' : 'plan'}\n`,
            );
    }
    // A channel opened before its issue existed carries a topic with no link in it, and a
    // channel opened for a plan that was retitled carries the old title. The create is spent
    // (`name_taken`), so the topic is what this repairs (`@@D-812`).
    //
    // The flag is `--topic` and not `--channel`: `--channel <conversationId>` takes a value on
    // `init` and `draft`, and the guard that rewrites bare booleans turned the valued form into
    // `--channel=true` (`@@F-941`). A dry run composes the topic and prints it without calling
    // Slack, which is also what lets a test reach the branch.
    if (on(flags, options, 'topic') && current.meta.conversationId) {
        try {
            const topic = await updatePlanChannelTopic({
                platform: current.meta.platform,
                account: current.meta.account,
                conversationId: current.meta.conversationId,
                title: planTitle(current),
                issueUrl:
                    current.meta.issueUrl ||
                    current.meta.ticketUrl ||
                    current.meta.ticketId,
                server: options.get('server'),
                target: options.get('target'),
                plain: on(flags, options, 'plain'),
                dryRun: on(flags, options, 'dry-run'),
            });
            process.stdout.write(`# channel topic \`${topic.topic}\`\n`);
        } catch (error) {
            process.stderr.write(
                `blong-dev: the channel topic was not updated: ${(error as Error).message}\n`,
            );
        }
    }
    if (on(flags, options, 'comment') && current.meta.issue) {
        const repo = current.meta.repo ?? repoOf(root, options);
        const done = current.tasks.filter(
            task => task.id && entries.some(entry => entry.id === task.id && isDone(entry)),
        ).length;
        try {
            issueComment(
                repo,
                current.meta.issue,
                `Progress: ${done}/${current.tasks.length} tasks done — ` +
                    '`blong-dev plan sync` after the next close.',
            );
        } catch (error) {
            process.stderr.write(
                `blong-dev: the progress comment failed: ${(error as Error).message}\n`,
            );
        }
    }
}

/** Put existing work under the plan. */
function adopt(
    root: string,
    plan: IPlanDocument,
    ids: string[],
    options: Map<string, string>,
    flags: Set<string>,
): void {
    const issueValue = options.get('issue');
    if (ids.length === 0 && !issueValue) fail('plan adopt needs at least one id, or --issue <url>');
    assertOwned(root, plan, 'plan adopt', options, flags);

    let current = plan;
    if (issueValue) {
        const number = issueNumberOf(issueValue);
        if (!number) fail(`"${issueValue}" is not an issue number or URL`);
        const repo = options.get('repo')?.trim() || current.meta.repo || originRepo(root);
        const url = /^https?:\/\//.test(issueValue)
            ? issueValue
            : `https://github.com/${repo}/issues/${number}`;
        current = writeMeta(current, {issue: number, issueUrl: url, repo});
        process.stdout.write(`# adopted issue ${url}\n`);
    }

    const entries = listEntries(root);
    const lines = [...current.lines];
    const added: string[] = [];
    const listed: Array<{id: string; line: string}> = [];
    const already = new Set(current.tasks.map(task => task.id).filter(Boolean));
    for (const raw of ids) {
        const id = raw.trim().toUpperCase();
        if (!/^(?:F|T|D|R)-\d{3,}$/.test(id)) fail(`"${raw}" is not a memory id`);
        if (already.has(id)) {
            process.stdout.write(`# ${id} is already in the plan\n`);
            continue;
        }
        const found = entryFor(entries, id);
        if (!found.entry) fail(found.problem ?? `no entry with id ${id}`);
        const entry = found.entry;
        if (entry.kind === 'todo') {
            added.push(
                ...renderTaskBlock(
                    {checked: isDone(entry), id, title: entry.title},
                    entryLink(root, current.path, entry),
                ),
            );
        } else {
            // A decision or a friction is not work to tick: it belongs in the section the memory
            // tool maintains, where its status is kept in step with the entry (`@@D-815`).
            listed.push({id, line: planEntryLine(root, current.path, entry)});
        }
    }

    if (added.length > 0) {
        const lastTask = [...current.tasks].sort((a, b) => b.end - a.end)[0];
        if (lastTask) {
            const at = lastTask.end + 1;
            lines.splice(at, 0, ...added);
        } else {
            // No task yet: the lines belong under the work-breakdown heading, which keeps them
            // inside the section a reader looks at instead of after the considerations.
            const heading = lines.findIndex(line => /^##\s+.*work breakdown/i.test(line));
            if (heading === -1) {
                if (lines[lines.length - 1]?.trim() !== '') lines.push('');
                lines.push('## Adopted work', '', ...added, '');
            } else {
                let at = lines.length;
                for (let index = heading + 1; index < lines.length; index += 1) {
                    if (/^##\s/.test(lines[index] ?? '')) {
                        at = index;
                        break;
                    }
                }
                while (at - 1 > heading && (lines[at - 1] ?? '').trim() === '') at -= 1;
                // Replace the blank run that separated the section from the next heading, so the
                // inserted block does not leave two blank lines behind.
                let end = at;
                while (end < lines.length && (lines[end] ?? '').trim() === '') end += 1;
                lines.splice(at, end - at, '', ...added, '');
            }
        }
        current = {...current, lines};
        process.stdout.write(`${added.map(line => `# ${line.replace(/^- /, '')}`).join('\n')}\n`);
    }
    for (const item of listed) {
        current = addPlanEntry(current, item.id, item.line);
        process.stdout.write(`# ${item.id} listed under ${PLAN_ENTRIES_HEADING}\n`);
    }
    writeFileSync(current.path, renderPlan(current), 'utf8');
    process.stdout.write(`# ${relative(root, current.path)} updated\n`);
}

/**
 * Take the plan for this host, so no other one edits the memory it drives.
 *
 * The plan is a local folder and the folder is gitignored, so a claim recorded in the front matter
 * is only a copy: the issue is where two hosts can see each other, and a claim already published
 * there wins over this checkout's front matter. A stale copy must never take a plan somebody else is
 * working, which is why the refusal comes from the marker and not from the file.
 */
/** The GitHub issue an argument names, with the repository it lives in. */
export function parseIssueArgument(
    root: string,
    argument: string | undefined,
    options: Map<string, string>,
): {repo: string; number: number} | undefined {
    const text = (argument ?? '').trim();
    const url =
        /^https?:\/\/github\.com\/(?<owner>[^/]+)\/(?<name>[^/]+)\/issues\/(?<number>\d+)\/?$/.exec(
            text,
        );
    if (url?.groups) {
        return {
            repo: `${url.groups['owner']}/${url.groups['name']}`,
            number: Number(url.groups['number']),
        };
    }
    const bare = /^#?(?<number>\d+)$/.exec(text);
    if (!bare?.groups) return undefined;
    const repo = options.get('repo')?.trim() || originRepo(root);
    return repo === undefined ? undefined : {repo, number: Number(bare.groups['number'])};
}

/**
 * The ticket an argument names: a ULID, or the portal address that ends in one.
 *
 * A plan published as a ticket stores its `ticketUrl` from the ticket's `externalUrl`, which for a
 * mirrored ticket is the GitHub issue address — so the ticket branch is chosen from the argument's
 * shape and from the front matter, never from a URL that looks like an issue's (`@@T-917`).
 */
export function parseTicketArgument(argument: string | undefined): string | undefined {
    const text = (argument ?? '').trim();
    const url = /\/ticket\/ticket\/open\/(?<id>[0-9a-z]{26})\/?$/i.exec(text);
    if (url?.groups?.['id'] && isTicketId(url.groups['id'])) return url.groups['id'];
    return isTicketId(text) ? text : undefined;
}

/**
 * Whether a string is a ticket id: twenty-six characters of a ULID's alphabet.
 *
 * ULIDs leave out four letters because they read like digits in a printout. The test is written as
 * "letters and digits, none of those four", and the four are named with `cspell:ignore` beside the
 * line that spells them, because a bare run of four letters is a word to every spell checker.
 */
// cspell:ignore ilou
const isTicketId = (text: string): boolean => /^[0-9a-z]{26}$/i.test(text) && !/[ilou]/i.test(text);

/**
 * Rebuild a plan from its ticket and claim it (`@@T-917`).
 *
 * The ticket is the source of record for a plan published as one, so claiming it is the same act as
 * claiming an issue: read the record, write the folder, take the claim. What is different is the
 * ticket's own half — the host's tag, the state, and the login the work is done as — because a
 * ticket has a workflow and an assignee where an issue has labels and an assignee.
 *
 * A ticket another host already tagged is refused unless `--force`, and a ticket this host tagged is
 * claimed rather than refused: that is what makes an assignment made in the portal the same act as
 * one made on GitHub.
 */
async function claimFromTicket(
    root: string,
    argument: string | undefined,
    options: Map<string, string>,
    flags: Set<string>,
): Promise<void> {
    if (!argument) fail('name a plan, the issue it is published in, or the ticket');
    const ticketId = parseTicketArgument(argument);
    if (!ticketId) {
        fail(
            `"${argument}" is neither a plan on this disk, a GitHub issue, nor a ticket — pass a ` +
                'ticket id or .../ticket/ticket/open/<id> (a bare number needs --repo)',
        );
    }
    const ticket = planTicket({server: options.get('server'), target: options.get('target')});
    let current: {ticket: Record<string, unknown>; tags: string[]};
    try {
        const read = await ticket.ticketRead({ticketId});
        current = {ticket: read.ticket as Record<string, unknown>, tags: read.tags};
    } catch (error) {
        fail(ticketFailure(error));
    }
    const title = String(current.ticket.ticketTitle ?? `Ticket ${ticketId}`);
    const body = String(current.ticket.ticketDescription ?? '');
    if (body.trim() === '') fail(`ticket ${ticketId} carries no plan body to rebuild from`);
    const host = hostOf(options);
    const foreign = current.tags.find(
        tag => tag.startsWith('plan-host:') && tag !== `plan-host:${host}`,
    );
    if (foreign && !on(flags, options, 'force')) {
        fail(
            `the ticket is assigned to "${foreign.slice('plan-host:'.length)}" — release it there, ` +
                'or pass --force to take it here',
        );
    }
    const slug = options.get('slug')?.trim() || slugFromTitle(title);
    const path = join(plansRoot(root), slug, 'plan.md');
    if (existsSync(path)) {
        fail(`plans/${slug}/plan.md already exists — pass --slug <name> to rebuild it elsewhere`);
    }
    const meta: IPlanMeta = {
        slug,
        title,
        status: 'approved',
        tracker: 'blong-ticket',
        ticketId,
        ...(current.ticket.externalUrl ? {ticketUrl: String(current.ticket.externalUrl)} : {}),
        ...(current.ticket.platformName ? {platform: String(current.ticket.platformName)} : {}),
        ...(current.ticket.accountAlias ? {account: String(current.ticket.accountAlias)} : {}),
        ...(current.ticket.conversationId
            ? {conversationId: String(current.ticket.conversationId)}
            : {}),
        recoveredAt: today(),
    };
    mkdirSync(join(plansRoot(root), slug), {recursive: true});
    writeFileSync(path, planText(meta, body), 'utf8');
    process.stdout.write(`# ${relative(root, path)} rebuilt from ticket ${ticketId}\n`);
    await claim(root, readPlan(path), options, flags);
    process.stdout.write(`# ticket ${ticketId} is in progress\n`);
}

/**
 * The folder name a plan's title suggests.
 *
 * A recovered plan has no folder name to take: the issue carries a title and nothing else. The part
 * before the first dash or colon is what a plan is usually named after (`blong-chat — …`), so that
 * is the guess; `--slug` is there for the titles the guess gets wrong.
 */
export function slugFromTitle(title: string): string {
    let head = title;
    for (let index = 0; index < title.length; index += 1) {
        const char = title[index]!;
        if (char === ':' && index + 1 < title.length && /\s/.test(title[index + 1]!)) {
            head = title.slice(0, index);
            break;
        }
        if (
            (char === '—' || char === '–' || char === '-') &&
            index > 0 &&
            index + 1 < title.length &&
            /\s/.test(title[index - 1]!) &&
            /\s/.test(title[index + 1]!)
        ) {
            let start = index - 1;
            while (start > 0 && /\s/.test(title[start - 1]!)) start -= 1;
            head = title.slice(0, start);
            break;
        }
    }
    const slug = head
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40)
        .replace(/-$/, '');
    return slug === '' ? 'plan' : slug;
}

/**
 * Rebuild a plan from its published issue and claim it.
 *
 * A plan's folder lives on the host that created it, so a second host has the issue and nothing else.
 * The issue body is the plan without its front matter, behind the sentences that say where the plan
 * is worked — so taking the plan over is: read the issue, strip the header, write the folder under a
 * slug the title suggests, and then claim the file the way any other claim does. The front matter
 * comes back from the comment the issue carries, because the issue is the source of record and the
 * approval date, the Slack channel and a `closed` status are nowhere else (@@T-761); an issue
 * published before that comment existed rebuilds from defaults, and the run says so. What does not
 * travel is said rather than assumed: the support files beside the plan (`plan.prompt.md`,
 * `model.md`) are not in the issue, and a body GitHub truncated comes back partial (`@@T-759`).
 */
async function claimFromIssue(
    root: string,
    argument: string | undefined,
    options: Map<string, string>,
    flags: Set<string>,
): Promise<void> {
    if (!argument) {
        fail('name a plan, or the issue a plan is published in');
    }
    const target = parseIssueArgument(root, argument, options);
    if (!target) {
        fail(
            `"${argument}" is neither a plan on this disk nor a GitHub issue — pass a plan, or ` +
                'https://github.com/<owner>/<name>/issues/<n> (a bare number needs --repo)',
        );
    }
    if (!ghAvailable()) {
        fail('`gh` is not installed — an issue cannot be read without it');
    }
    const issue = issueView(target.repo, target.number);
    if (!issue || typeof issue.body !== 'string') {
        fail(`issue ${target.repo}#${target.number} could not be read`);
    }
    const body = stripIssueHeader(issue.body!);
    if (body.trim() === '') {
        fail(`issue ${target.repo}#${target.number} carries no plan body to rebuild from`);
    }
    if (/Truncated at GitHub's issue-body limit/.test(body)) {
        process.stderr.write(
            'blong-dev: the issue body was truncated at GitHub’s limit — the recovered plan is ' +
                'partial\n',
        );
    }
    const title = issue.title?.trim() || `Plan ${target.repo}#${target.number}`;
    const slug = options.get('slug')?.trim() || slugFromTitle(title);
    const path = join(plansRoot(root), slug, 'plan.md');
    if (existsSync(path)) {
        fail(`plans/${slug}/plan.md already exists — pass --slug <name> to rebuild it elsewhere`);
    }
    const url = issue.url ?? `https://github.com/${target.repo}/issues/${target.number}`;
    const published = issueFrontMatter(issue.body!);
    if (published === undefined) {
        process.stderr.write(
            'blong-dev: the issue carries no front matter — the rebuild uses defaults ' +
                '(status: approved, today as the recovered date)\n',
        );
    }
    // The issue's own coordinates and the claim are decided here, not carried over: a rebuild names
    // the folder it writes and starts unclaimed, and the claim that follows is what records a host.
    const meta: IPlanMeta = published ? parsePlan(`---\n${published}\n---\n`).meta : {};
    for (const key of [...CLAIM_FIELDS, 'localRemovedAt']) delete meta[key];
    meta.slug = slug;
    meta.title = meta.title ?? title;
    meta.status = meta.status ?? 'approved';
    meta.repo = target.repo;
    meta.issue = target.number;
    meta.issueUrl = url;
    meta.recoveredAt = today();
    mkdirSync(join(plansRoot(root), slug), {recursive: true});
    writeFileSync(path, planText(meta, body), 'utf8');
    process.stdout.write(`# ${relative(root, path)} rebuilt from ${url}\n`);
    await claim(root, readPlan(path), options, flags);
}

async function claim(
    root: string,
    plan: IPlanDocument,
    options: Map<string, string>,
    flags: Set<string>,
): Promise<void> {
    const host = hostOf(options);
    const force = on(flags, options, 'force');
    const remote = issueState(root, plan);
    const local = claimOf(plan.meta);
    const held =
        remote.claim && !isMine(remote.claim, host)
            ? remote.claim
            : local && !isMine(local, host)
              ? local
              : undefined;
    if (held && !force) {
        fail(
            `this plan is claimed by "${held.host}"${held.at ? ` since ${held.at}` : ''} — ` +
                'release it there (`blong-dev plan release <plan>`) before taking it, or pass ' +
                '--force.',
        );
    }
    if (held) process.stdout.write(`# --force: taking over a plan claimed by "${held.host}"\n`);

    const number = plan.meta.issue;
    const ticketId = plan.meta.ticketId;
    // The login only matters where it is published: a local-only plan must not wait on a network
    // call to record a claim. A ticket-backed plan is published too, and release needs the login to
    // clear the assignee it sets (`@@D-1368`).
    const by =
        (number || ticketId) && !on(flags, options, 'no-issue')
            ? await githubLoginOf(options)
            : undefined;
    const taken: IPlanClaim = {host, at: today(), ...(by ? {by} : {})};
    const patched = writeMeta(plan, claimPatch(taken));
    writeFileSync(patched.path, renderPlan(patched), 'utf8');
    // Only a plan being executed is the active one, so a claim on an approved plan is what
    // `memory add` reads when it asks which plan a decision belongs to (`@@D-916`).
    if (patched.meta.status === 'approved') {
        writeActivePlan(root, {
            slug: patched.meta.slug ?? planSlug(patched.path),
            path: relative(root, patched.path),
        });
    }
    process.stdout.write(`# claimed by ${host}${by ? ` (${by})` : ''} on ${taken.at}\n`);

    // A ticket-backed plan's claim is the ticket's own: the host tag, the state and the login the
    // work is done as, written in one edit that keeps the tags and assignees it found (`@@D-1113`).
    const claimedTicketId = patched.meta.ticketId;
    if (claimedTicketId && !on(flags, options, 'no-issue')) {
        // The login is the account's when a caller names it — the prompt an agent is given does —
        // and otherwise the one the token belongs to; an unauthenticated checkout assigns nobody.
        const login = by;
        const ticket = planTicket({
            server: options.get('server'),
            target: options.get('target'),
        });
        try {
            const read = await ticket.ticketRead({ticketId: claimedTicketId});
            const foreign = read.tags.find(
                tag => tag.startsWith('plan-host:') && tag !== `plan-host:${host}`,
            );
            if (foreign && !force) {
                fail(
                    `the ticket is assigned to "${foreign.slice('plan-host:'.length)}" — ` +
                        'release it there, or pass --force to take it here',
                );
            }
            await ticket.ticketClaim({
                ticketId: claimedTicketId,
                host,
                stateId: 'inProgress',
                ...(login ? {login} : {}),
            });
        } catch (error) {
            if (error instanceof UsageError) throw error;
            fail(ticketFailure(error));
        }
        process.stdout.write(
            `# ticket ${claimedTicketId} is in progress with plan-host:${host}${login ? `, assigned to ${login}` : ''}\n`,
        );
        const stateUpdated = writeMeta(patched, {ticketState: 'inProgress'});
        writeFileSync(stateUpdated.path, renderPlan(stateUpdated), 'utf8');
    }
    if (patched.meta.conversationId && !on(flags, options, 'no-slack')) {
        await refreshPlanTitle({
            platform: patched.meta.platform,
            account: patched.meta.account,
            conversationId: patched.meta.conversationId,
            title: planTitle(patched),
            ticketState: 'inProgress',
            server: options.get('server'),
            target: options.get('target'),
            plain: on(flags, options, 'plain'),
        });
    }

    const repo = patched.meta.repo ?? originRepo(root);
    if (number && !on(flags, options, 'no-issue')) {
        if (!repo || !ghAvailable()) {
            process.stderr.write(
                'blong-dev: the issue was not updated — the claim holds on this checkout only\n',
            );
        } else {
            claimLabelsApply(repo, number, taken, remote.labels);
            publishIssue(root, patched, options, flags);
        }
    }
}

/**
 * Let the plan go, and optionally take the local `plan.md` with it.
 *
 * Releasing is the other half of a claim: a finished or suspended plan is nobody's, so another host
 * may take it and the checkout that wrote it may drop the board. `--remove` deletes the plan file;
 * entries it created already name the issue once the plan has one, and any that still name the file
 * are rewritten as the file goes. The folder itself stays, with whatever support files it holds.
 */
async function release(
    root: string,
    plan: IPlanDocument,
    options: Map<string, string>,
    flags: Set<string>,
): Promise<void> {
    const host = hostOf(options);
    const force = on(flags, options, 'force');
    const claim = claimOf(plan.meta);
    if (claim && !isMine(claim, host) && !force) {
        fail(
            `this plan is claimed by "${claim.host}"${claim.at ? ` since ${claim.at}` : ''} — ` +
                'only that host releases it, or pass --force.',
        );
    }
    const remove = on(flags, options, 'remove');
    const number = plan.meta.issue;
    const repo = plan.meta.repo ?? originRepo(root);
    if (remove && !number && !force) {
        fail(
            '--remove deletes the local plan, and without a published issue nothing of it would ' +
                'be left — publish it first (`plan init`), or pass --force.',
        );
    }
    // A ticket-backed plan hands the work over by moving the ticket: `review` when the plan is
    // finished, `inProgress` when a session gives it back early. A plan whose tasks are open is not
    // in review, so that release is refused unless `--force` says it is the early kind
    // (`@@D-1113`). Written before the local file changes, so a refused call leaves the plan whole.
    const ticketId = plan.meta.ticketId;
    const open = plan.tasks.filter(task => !task.checked).length;
    if (ticketId && !on(flags, options, 'no-issue')) {
        if (open > 0 && !force) {
            fail(
                `the plan has ${open} open task(s) — a release hands a finished plan to review; ` +
                    'close them (`blong-dev memory close`) or pass --force to give it back as in ' +
                    'progress',
            );
        }
        try {
            await planTicket({
                server: options.get('server'),
                target: options.get('target'),
            }).ticketRelease({
                ticketId,
                stateId: force ? 'inProgress' : 'review',
                ...(claim?.by ? {login: claim.by} : {}),
            });
        } catch (error) {
            fail(ticketFailure(error));
        }
        process.stdout.write(`# ticket ${ticketId} is ${force ? 'in progress' : 'in review'}\n`);
    }
    if (open === 0 && !force) {
        const marked = await markRationaleImplemented(root, plan, today());
        if (marked) process.stdout.write(`# rationale ${marked} marked implemented\n`);
    }

    const slug = plan.meta.slug ?? planSlug(plan.path);
    const active = readActivePlan(root);
    const releaseState = force ? 'inProgress' : 'review';
    const released = writeMeta(
        plan,
        ticketId && !on(flags, options, 'no-issue') ? {ticketState: releaseState} : {},
        CLAIM_FIELDS,
    );
    let published = released;
    if (remove) {
        const rewritten = await rewriteProvenance(root, slug, planIssue(plan));
        published = writeMeta(released, {localRemovedAt: today()});
        unlinkSync(released.path);
        process.stdout.write(
            `# ${relative(root, released.path)} removed — ${rewritten} memory file(s) now name ` +
                'the issue\n',
        );
    } else {
        writeFileSync(released.path, renderPlan(released), 'utf8');
    }
    if (active && (active.slug === slug || active.path === relative(root, plan.path))) {
        writeActivePlan(root, undefined);
    }
    process.stdout.write(`# released${claim ? ` (was claimed by ${claim.host})` : ''}\n`);

    if (number && !on(flags, options, 'no-issue')) {
        if (!repo || !ghAvailable()) {
            process.stderr.write(
                'blong-dev: the issue was not updated — this checkout no longer claims the plan\n',
            );
        } else {
            issueTrack(repo, number, {
                // The claim label and whichever host label the issue carries: a release must not
                // leave a host named on a plan nobody holds.
                removeLabels: [CLAIM_LABEL, ...issueState(root, plan).labels.filter(isHostLabel)],
                ...(claim?.by ? {unassign: claim.by} : {}),
            });
            publishIssue(root, published, options, flags);
        }
    }
    if (released.meta.conversationId && !on(flags, options, 'no-slack')) {
        await refreshPlanTitle({
            platform: released.meta.platform,
            account: released.meta.account,
            conversationId: released.meta.conversationId,
            title: planTitle(released),
            ticketState: releaseState,
            server: options.get('server'),
            target: options.get('target'),
            plain: on(flags, options, 'plain'),
        });
    }
    // A plan released before its approval hands the review back too, so the draft is not held by a plan
    // nobody is writing (`@@D-1163`).
    releasePlanDraft(root, published, options, flags);
}

/** Scaffold a draft plan that links selected memory entries. */
function fromMemory(
    root: string,
    positionals: string[],
    options: Map<string, string>,
    flags: Set<string>,
): void {
    const [slug, ...ids] = positionals;
    if (!slug) fail('plan from-memory needs <slug> and one or more memory ids');
    const result = planFromMemory(root, {
        slug,
        ids,
        title: options.get('title'),
        primaryArea: options.get('primary-area'),
        force: on(flags, options, 'force'),
    });
    process.stdout.write(
        `# ${relative(root, result.path)} · ${result.title} · ${result.primaryArea} · ` +
            `${result.tasks} task(s), ${result.context} context ${result.context === 1 ? 'entry' : 'entries'}\n`,
    );
}

/** Backfill rationale entries from the GitHub-mirrored plan tickets. */
async function rationaleTickets(
    root: string,
    options: Map<string, string>,
    flags: Set<string>,
): Promise<void> {
    if (!on(flags, options, 'tickets')) {
        fail('plan rationale needs --tickets — the backfill reads plan tickets and their mirrors');
    }
    const apply = on(flags, options, 'apply') && !on(flags, options, 'dry-run');
    const result = await backfillPlanRationale(root, {
        apply,
        area: options.get('area'),
        server: options.get('server'),
        target: options.get('target'),
    });
    for (const item of result.created) {
        const id = item.entryId ?? '(new)';
        process.stdout.write(
            `# ${id} ${item.ticketId} ${item.slug} · ${item.area} · ${item.status} · ${item.date}` +
                `${item.implementedDate ? ` · implemented ${item.implementedDate}` : ''}\n`,
        );
    }
    for (const skipped of result.skipped) {
        process.stdout.write(
            `# skipped ${skipped.ticketId} — ${skipped.reason} (${skipped.ticketTitle})\n`,
        );
    }
    for (const error of result.errors) {
        process.stderr.write(`blong-dev: ${error}\n`);
    }
    process.stdout.write(
        `# plan rationale: ${result.created.length} ${result.dryRun ? 'would be created' : 'created'}, ` +
            `${result.skipped.length} skipped` +
            `${result.errors.length > 0 ? `, ${result.errors.length} failed` : ''}\n`,
    );
    if (result.dryRun) {
        process.stdout.write('# dry run — pass --apply to write the entries and update the tickets\n');
    }
    if (result.errors.length > 0) process.exitCode = 1;
}

export async function plan(args: string[]): Promise<void> {
    const parsed = parseArgs(guardBooleans(args));
    const root = repoRoot(process.cwd());
    const [verb, ...rest] = parsed.positionals;
    const {options, flags} = parsed;

    try {
        // Before the switch, because every verb that names a host reads it through `thisHost()`
        // (`@@D-1236`).
        await adoptAmbientHost();
        switch (verb) {
            case 'check': {
                const doc = loadRaw(root, rest[0]);
                check(root, doc, flags, options);
                return;
            }
            case 'status': {
                const doc = loadRaw(root, rest[0]);
                status(root, doc, flags, options);
                return;
            }
            case 'tasks': {
                const doc = load(root, rest[0]);
                await tasks(root, doc, options, flags);
                return;
            }
            case 'approve': {
                const ambient = await resolveAmbientChannel();
                const {named, derived, only} = namedPlan(root, rest[0], ambient);
                if (rest[0] === undefined && derived !== undefined) {
                    process.stdout.write(
                        `# plan: ${derived} — named by the channel ${ambient?.channelName}\n`,
                    );
                }
                if (rest[0] === undefined && derived === undefined && only !== undefined) {
                    process.stdout.write(
                        `# plan: ${planSlug(only)} — the only plan under plans/, ` +
                            'no channel named it\n',
                    );
                }
                const doc = load(root, named);
                await approve(root, doc, options, flags, ambient);
                return;
            }
            case 'init': {
                // A plan started from its own channel names itself: the channel is `plan-<slug>` and
                // the folder is the same word without the prefix, so the argument is an override
                // rather than the way in (`@@D-1159`). The run says which of the two happened, because
                // that line is how an agent that was not told it is in a channel finds out.
                const ambient = await resolveAmbientChannel();
                const {named, derived, only} = namedPlan(root, rest[0], ambient);
                if (rest[0] === undefined && derived !== undefined) {
                    process.stdout.write(
                        `# plan: ${derived} — named by the channel ${ambient?.channelName}\n`,
                    );
                }
                if (rest[0] === undefined && derived === undefined && only !== undefined) {
                    // Said out loud because silence reads as "the channel named it": an agent that
                    // was not told it is in a channel learns it here, and one that was can see the
                    // channel did not name this plan (`@@D-1161`).
                    process.stdout.write(
                        `# plan: ${planSlug(only)} — the only plan under plans/, ` +
                            'no channel named it\n',
                    );
                }
                const doc = load(root, named);
                await init(root, doc, options, flags, ambient);
                return;
            }
            case 'draft': {
                // No channel, no remote review: the person is at this machine, and the plan file is
                // what they read. Nothing is published and nothing is printed, so the caller has no
                // link to offer (`@@D-1163`).
                const ambient = await resolveAmbientChannel();
                const channelId = options.get('channel')?.trim() ?? ambient?.conversationId;
                if (!channelId) {
                    process.stderr.write(
                        'blong-dev: this run has no chat channel — the draft was not published\n',
                    );
                    return;
                }
                const {named} = namedPlan(root, rest[0], ambient);
                await draft(root, load(root, named), options, flags, channelId, ambient);
                return;
            }
            case 'sync': {
                const doc = load(root, rest[0]);
                await sync(root, doc, options, flags);
                return;
            }
            case 'adopt': {
                const doc = load(root, rest[0]);
                adopt(root, doc, rest.slice(1), options, flags);
                return;
            }
            case 'from-memory': {
                fromMemory(root, rest, options, flags);
                return;
            }
            case 'rationale': {
                await rationaleTickets(root, options, flags);
                return;
            }
            case 'claim': {
                const local = findPlanFile(root, rest[0]);
                if (local !== undefined) {
                    await claim(root, readPlan(local), options, flags);
                } else if (parseTicketArgument(rest[0]) !== undefined) {
                    await claimFromTicket(root, rest[0], options, flags);
                } else {
                    await claimFromIssue(root, rest[0], options, flags);
                }
                return;
            }
            case 'release': {
                const local = findPlanFile(root, rest[0]) ?? findPlanByIssue(root, rest[0]);
                if (local === undefined) {
                    fail(
                        `no plan at "${rest[0] ?? ''}" — it is a file, a folder under plans/, or a ` +
                            'published issue number',
                    );
                }
                await release(root, loadAt(local), options, flags);
                return;
            }
            default:
                fail(`unknown plan verb "${verb ?? ''}"`);
        }
    } catch (error) {
        if (error instanceof UsageError) {
            const hintVerb = verb !== undefined && PLAN_VERBS.has(verb) ? verb : undefined;
            process.stderr.write(
                `blong-dev plan: ${error.message}\n${usageHint('plan', hintVerb)}\n`,
            );
            process.exitCode = 1;
            return;
        }
        throw error;
    }
}
