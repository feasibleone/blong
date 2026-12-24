/**
 * `blong-dev memory` — the writer and validator of the agent memory files.
 *
 * Agents never hand-edit these files: the command owns the ids, the section an
 * entry belongs in, the wrapping and the generated index, so the format stays
 * consistent without anyone remembering it. `check` is the gate (also wired into
 * the staged-file lint), `list --json` and `show` are how an agent reads them
 * without loading a whole file.
 *
 * Every write also pushes the entry it touched into a Hindsight bank, which is what
 * `search` reads, and `prune` takes the entry out again. The markdown stays the
 * source of truth — the index is derived and disposable — so an unreachable
 * server costs a warning and nothing else, and `index --semantic` rebuilds.
 *
 * Ids are allocated per file, so a bare id can name an entry in the repository root
 * and a different one in a package. A bare id held by several files resolves to the
 * package the command is run from; anywhere else it is refused with the list of
 * files that hold it, and qualifying the id (`id@<scope>`, a project folder or
 * `root`) names one of them. See `memoryResolve.ts` for why the root scope is not a
 * fallback.
 *
 * Usage:
 *   blong-dev memory add <friction|todo|decision|faq> --title <title> [--area <area>]
 *                        [--body <text> | --body-file <file>] [--status <status>] [--id <id>]
 *                        [--plan <file|slug> | --no-plan]
 *                        (ids are reserved from the shared `core.counter.next` route in
 *                        `.blong_callrc`; a workspace whose file cannot resolve the route
 *                        refuses the write instead of minting a local id)
 *   blong-dev memory list [--kind <kind>] [--area <area>] [--status <status>] [--search <text>] [--json]
 *   blong-dev memory show <id|id@scope> [--json]
 *   blong-dev memory close <id|id@scope> [--note <text>] [--by <id>] [--reason <text>]
 *                        [--plan <file>] [--no-plan]
 *   blong-dev memory retire <id|id@scope> [--reason <text>] [--purge]
 *   blong-dev memory reopen <id|id@scope>
 *   blong-dev memory move <id|id@scope>[,<id>…] --area <area>
 *   blong-dev memory index [--check] [--files a.md,b.md] [--semantic] [--dry-run]
 *                        [--sources entry,docs,skill] [--ids <id,…>|--plan <slug>]
 *                        [--missing] [--stats] [--prune]
 *   blong-dev memory search <query> [--source entry|docs|skill] [--kind <kind>] [--area <area>]
 *                             [--status <status>] [--limit <n>] [--no-record] [--json]
 *   blong-dev memory answer <id|id@scope> --answer <text>|--answer-file <file> --certainty <n|low|medium|high>
 *                             [--note <text>] [--confirmed [<what checked it>]]
 *   blong-dev memory confirm <id|id@scope> [--note <what confirmed it>]
 *   blong-dev memory merge <keep> <id|id@scope>[,<id>…] [--reason <text>]
 *   blong-dev memory format [--check] [--files a.md,b.md]
 *   blong-dev memory check [--files a.md,b.md] [--json] [--no-spell]
 *   blong-dev memory manual <list|add <text>|done <n|text>>
 *   blong-dev memory audit [--json]
 *   blong-dev memory migrate <file> --kind <kind> [--drop <file>] [--apply]
 *   blong-dev memory prune <id|id@scope,id|id@scope> --reason "<why>"
 */

import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, relative, resolve} from 'node:path';

import {
    areaTag,
    entryDocuments,
    kindTag,
    statusTag,
    tagValue,
    type IHindsightDocument,
} from '../memory/hindsight/hindsightDocument.ts';
import {formatSearchResults} from '../memory/hindsight/hindsightOutput.ts';
import {pageDocuments, type IPageSource} from '../memory/hindsight/hindsightPage.ts';
import {resolveHindsight} from '../memory/hindsight/hindsightRuntime.ts';
import {
    SOURCE_TAG,
    discoverPages,
    pageSourceOf,
    parseSources,
    sourceTags,
    type MemorySource,
} from '../memory/hindsight/hindsightSources.ts';
import {
    BACKFILL_BATCH_SIZE,
    BACKFILL_TIMEOUT_MS,
    type IHindsightDocumentRef,
    type IHindsightHit,
    type IHindsightStore,
    type TagGroup,
} from '../memory/hindsight/hindsightStore.ts';
import {addMemoryEntry, migrationProblem} from '../memory/memoryAdd.ts';
import {allocateMemoryIds} from '../memory/memoryCounter.ts';
import {
    checkDoc,
    describeProblem,
    type ICheckContext,
    type IProblem,
} from '../memory/memoryCheck.ts';
import {
    addManualItems,
    applyEntries,
    bodyLines,
    canonicalise,
    ensureDoc,
    ensureManualSection,
    entryLines,
    formatId,
    highestId,
    idInUse,
    insertEntry,
    manualItem,
    stripLegacyIndex,
    removeEntry,
    replaceMeta,
    retireEntry,
    sectionForStatus,
    skeleton,
    writeDoc,
} from '../memory/memoryEdit.ts';
import {
    DUPLICATE_SIMILARITY,
    MAX_EVIDENCE,
    answerQuestion,
    confirmQuestion,
    mergeFaqEntries,
    paragraphsOf,
    parseFaqBody,
    questionBody,
    questionSimilarity,
    recordQuestion,
    type IEntryLocation,
    type IRecordedQuestion,
} from '../memory/memoryFaq.ts';
import {computeEntryDigest, signMeta} from '../memory/memoryDigest.ts';
import {formatLines, renderLines, wrapText} from '../memory/memoryFormat.ts';
import {duplicateEntries, mergePlans, parseImport} from '../memory/memoryImport.ts';
import {
    forgetEntries as forget,
    ingestEntries as ingest,
    warnIndex,
} from '../memory/memoryIngest.ts';
import {migrateLegacy, parseBlameDates, parseDropList} from '../memory/memoryMigrate.ts';
import {mergeMemoryFile} from '../memory/memoryMerge.ts';
import {parseDoc, readDoc, renderMeta, splitLines} from '../memory/memoryParse.ts';
import {
    isImplementedLine,
    withImplementedDate,
    withoutImplementedDate,
} from '../memory/memoryRationale.ts';
import {
    aggregateSummaryLines,
    buildIndexLines,
    manualCountOf,
    summaryLines,
    summaryOfStructure,
} from '../memory/memorySummary.ts';
import {
    describeFile,
    isKnownArea,
    isReservedArea,
    listMemoryFiles,
    memoryFile,
    packageAreas,
    projectFolderForName,
    scopeOf,
    type IMemoryFileRef,
} from '../memory/memoryPaths.ts';
import {
    buildReferenceIndex,
    nearestAnchor,
    referenceSites,
    scanSites,
    trackedFiles,
    type ReferenceTarget,
} from '../memory/memoryReference.ts';
import {parseId, resolveId, scopeForCwd, type IIdHit} from '../memory/memoryResolve.ts';
import {
    ID_PREFIXES,
    ID_REFERENCE,
    KIND_PREFIX,
    KIND_STATUSES,
    LEDGER_LINE,
    MAX_TITLE_LENGTH,
    parseEntryHeading,
    SECTION_FOR_STATUS,
    type IMemoryDoc,
    type IMemoryEntry,
    type MemoryKind,
} from '../memory/memoryTypes.ts';
import {listEntries, type IMemoryEntryView} from '../memory/memoryView.ts';
import {planFiles, readActivePlan, setPlanTaskChecked} from '../plan/planLink.ts';
import {parseOverview} from '../plan/planOverview.ts';
import {readPlan, renderPlan} from '../plan/planParse.ts';
import {addPlanEntry, planEntryLine, refreshPlanEntries} from '../plan/planSections.ts';
import {repoRoot} from '@feasibleone/blong-lib/ci/report/reportPaths';
import {findUp} from '@feasibleone/blong-lib/ci/utils/findConfig';
import {runTool} from '@feasibleone/blong-lib/ci/utils/runTool';
import {toolEnv} from '../utils/toolPath.ts';
import {parseArgs} from './log.ts';
import {resolvePlanFile} from './plan.ts';

/** The verbs {@link usageHint} may name when a call fails. */
const MEMORY_VERBS = new Set([
    'add',
    'list',
    'show',
    'edit',
    'close',
    'retire',
    'reopen',
    'renumber',
    'comply',
    'move',
    'index',
    'search',
    'group',
    'answer',
    'confirm',
    'merge',
    'sign',
    'summary',
    'format',
    'check',
    'manual',
    'audit',
    'refs',
    'export',
    'migrate',
    'import',
    'prune',
]);

const USAGE = [
    'blong-dev memory add <friction|todo|decision|faq> --title <title> [--area <area>] [--body <text>]',
    '                        [--plan <file|slug> | --no-plan]  (a decision or a friction must say',
    '                        which: --plan lists it on that plan, --no-plan records it as not part of one)',
    'blong-dev memory list [--kind <kind>] [--area <area>] [--status <status>] [--search <text>] [--json]',
    'blong-dev memory show <id|id@scope> [--json]',
    'blong-dev memory edit <id|id@scope> [--title <title>] [--body <text>|--body-file <file>] [--status <status>]',
    'blong-dev memory close <id|id@scope> [--note <text>] [--by <id>] [--reason <text>] [--plan <file>] [--no-plan]',
    'blong-dev memory retire <id|id@scope> [--reason <text>] [--purge]',
    'blong-dev memory renumber <id|id@scope> [--to <id>] [--force]',
    '                        (no --to takes the next shared id; --to reserves the target and refuses',
    '                        one at or below the shared mark unless --force; an unresolvable route refuses)',
    'blong-dev memory comply [--since <ref>] [--json]',
    'blong-dev memory reopen <id|id@scope>',
    'blong-dev memory move <id> --area <area>',
    'blong-dev memory index|format|check [--files a.md,b.md]',
    'blong-dev memory index --semantic [--sources entry,docs,skill] [--dry-run] [--stats] [--prune]',
    'blong-dev memory index --semantic --ids <id,…>|--plan <slug> [--missing] [--dry-run]',
    '                        (a repair: sends only those entries, and with --missing only the',
    '                        ones the bank does not already hold)',
    'blong-dev memory search <query> [--source entry|docs|skill] [--kind <kind>] [--area <area>] [--limit <n>] [--no-record] [--json]',
    'blong-dev memory group [<query>] [--kind todo,friction,…] [--status open,planned] [--area <area>] [--max-tokens <n>] [--size <10-20>] [--from-observations] [--json]',
    'blong-dev memory answer <id|id@scope> --answer <text> [--answer-file <file>] [--certainty <n|low|medium|high>] [--note <text>] [--confirmed [<what checked it>]]',
    'blong-dev memory confirm <id|id@scope> [--note <what confirmed it>]',
    'blong-dev memory merge <keep> <id|id@scope>[,<id>…] [--reason <text>]',
    'blong-dev memory merge <base> <ours> <theirs> [--output <path>]',
    'blong-dev memory sign <id|id@scope>',
    'blong-dev memory summary [--files a.md,b.md] [--kind <kind>] [--area <area>] [--json]',
    'blong-dev memory manual <list|add <text>|done <n|text>>',
    'blong-dev memory audit [--json]',
    'blong-dev memory refs [<id|doc:page|skill:name>…] [--dangling] [--sites] [--changed] [--fix-anchors] [--fix-superseded] [--summary] [--json]',
    'blong-dev memory export [--out <file>]',
    'blong-dev memory migrate <file> --kind <kind> [--default-area <area>] [--drop <file>] [--apply]',
    'blong-dev memory import <file.json> [...] [--kind <kind>] [--apply] [--force]',
    'blong-dev memory prune <id,id> --reason "<why>" [--force] [--purge]',
].join('\n');

/** Results a search prints unless `--limit` says otherwise. */
const DEFAULT_SEARCH_LIMIT = 8;

const KIND_ALIAS: Record<string, MemoryKind> = {
    f: 'friction',
    friction: 'friction',
    t: 'todo',
    todo: 'todo',
    d: 'decision',
    decision: 'decision',
    q: 'faq',
    faq: 'faq',
    r: 'rationale',
    rationale: 'rationale',
};

/** Legacy topic prefixes that name a reserved area or a package, not a title. */
const TOPIC_AREAS: Record<string, string> = {
    ci: 'ci',
    'ci report': 'ci',
    docs: 'docs',
    'kukum docs': 'docs',
    skills: 'skills',
    'blong-theme skill': 'skills',
    'wood theme design-match': 'core/blong-browser',
    'wood theme: bevel, buttons, typography': 'core/blong-browser',
    'blong-browser theme switcher': 'core/blong-browser',
    'commander polish': 'realm/blong-commander',
    'commander bug-fix pass': 'realm/blong-commander',
    primereact: 'core/blong-browser',
    'prime react': 'core/blong-browser',
    'wood theme': 'core/blong-browser',
};

type Options = Map<string, string>;

/** Resolve a kind from a CLI word, or `null`. */
function kindOf(value: string | undefined): MemoryKind | null {
    return value ? (KIND_ALIAS[value.toLowerCase()] ?? null) : null;
}

/** Today as YYYY-MM-DD. */
function today(): string {
    return new Date().toISOString().slice(0, 10);
}

/** Thrown by {@link fail} so the command stops without a stack trace. */
import {usageHint} from '../usage.ts';
import {UsageError} from '../utils/usageError.ts';

/** Report a usage error and stop the command. */
function fail(message: string): never {
    throw new UsageError(message);
}

/**
 * Refuse to edit a file that has not been migrated to the memory format yet.
 *
 * Every file in the format carries a generated index; a file without one still
 * holds the legacy shape, where an inserted entry would land next to prose the
 * parser cannot describe. `check` is the diagnostic for those files, so it is
 * deliberately not guarded.
 */
function assertMigrated(doc: IMemoryDoc): void {
    const problem = migrationProblem(doc);
    if (problem) fail(problem);
}

/** The files a command works on, honouring `--files`, `--kind` and `--area`. */
function docsOf(root: string, options: Options): IMemoryDoc[] {
    const explicit = options.get('files');
    if (explicit) {
        return explicit
            .split(',')
            .map(entry => resolve(entry.trim()))
            .filter(path => existsSync(path))
            .map(path => {
                const described = describeFile(root, path);
                return described ? readDoc(path, described.kind, described.scope) : null;
            })
            .filter((doc): doc is IMemoryDoc => doc !== null);
    }

    const kind = options.get('kind') ? kindOf(options.get('kind')) : null;
    const area = options.get('area')?.trim();
    const scope =
        options.get('scope')?.trim() ?? (area && !isReservedArea(area) ? area : undefined);
    const references: IMemoryFileRef[] = listMemoryFiles(root).filter(file => {
        if (kind && file.kind !== kind) return false;
        if (scope && file.scope !== scope) return false;
        return true;
    });
    return references.map(file => readDoc(file.path, file.kind, file.scope));
}

/** An id's place, with the document it was read from. */
interface IEntryHit extends IIdHit {
    doc: IMemoryDoc;
}

/** Every place an id is written, in search order (root scope first). */
function entriesWithId(root: string, wanted: string): IEntryHit[] {
    const hits: IEntryHit[] = [];
    for (const file of listMemoryFiles(root)) {
        const doc = readDoc(file.path, file.kind, file.scope);
        for (const entry of parseDoc(doc.lines).entries) {
            if (entry.id === wanted) hits.push({file, entry, doc});
        }
    }
    return hits;
}

/** One line of an ambiguity report: the file that holds the id and the entry's title. */
function describeHit(root: string, hit: IIdHit): string {
    return `${relative(root, hit.file.path)} — ${hit.entry.title}`;
}

/**
 * Find an entry by id across every memory file, refusing an ambiguous answer.
 *
 * A bare id can be held by several files, because the counter runs per file. The
 * package the command is run from wins; anything else is refused with the list of
 * files that hold the id, so the caller qualifies it (`<id>@<scope>`) instead of an
 * edit landing on whichever file came first.
 */
function findEntry(root: string, id: string): {doc: IMemoryDoc; entry: IMemoryEntry} | null {
    const parsed = parseId(id);
    const resolution = resolveId(
        parsed,
        entriesWithId(root, parsed.id),
        scopeForCwd(process.cwd(), root, ['root', ...packageAreas(root)]),
    );
    if (resolution.how === 'missing') return null;
    if (resolution.how === 'scope-miss') {
        const where =
            resolution.hits.length === 0
                ? 'no file holds it'
                : `it is in ${resolution.hits
                      .map(hit => `${hit.file.scope} (${relative(root, hit.file.path)})`)
                      .join(', ')}`;
        fail(`no entry with id ${parsed.id} in scope ${resolution.scope} — ${where}`);
    }
    if (resolution.how === 'ambiguous') {
        fail(
            `${id} names ${resolution.hits.length} entries — qualify it with the scope: ` +
                resolution.hits
                    .map(hit => `${parsed.id}@${hit.file.scope} (${describeHit(root, hit)})`)
                    .join(', '),
        );
    }
    const hit = resolution.hit as IEntryHit;
    return {doc: hit.doc, entry: hit.entry};
}

/** Replace the status of an entry and move it to the matching section. */
function setStatus(
    doc: IMemoryDoc,
    entry: IMemoryEntry,
    status: string,
    body: readonly string[],
): void {
    removeEntry(doc, entry);
    insertEntry(
        doc,
        SECTION_FOR_STATUS[status] ?? 'Open',
        entryLines(entry.id, entry.title, {...entry.meta!, status}, body),
    );
    stripLegacyIndex(doc);
    writeDoc(doc);
}

/**
 * Append paragraphs to a body, each separated by a blank line.
 *
 * Without the blank line markdown treats the appended text as a continuation of
 * the previous paragraph, which is not what "resolved: …" is.
 */
function appendParagraphs(
    body: readonly string[],
    additions: ReadonlyArray<readonly string[]>,
): string[] {
    const out = [...body];
    for (const addition of additions) {
        if (addition.length === 0) continue;
        if (out.length > 0) out.push('');
        out.push(...addition);
    }
    return out;
}

/** Body lines supplied through `--body` or `--body-file`. */
function bodyFromOptions(options: Options): string[] {
    const file = options.get('body-file');
    if (file) {
        const path = resolve(file.trim());
        if (!existsSync(path)) fail(`no such body file: ${path}`);
        return bodyLines(readFileSync(path, 'utf8'));
    }
    const inline = options.get('body');
    return inline ? bodyLines(inline) : [];
}

/**
 * Keep the plan's `## Decisions and frictions` line in step with an entry.
 *
 * The section is how a decision taken during the work becomes visible to a reader of the plan, so a
 * closed friction says `resolved` there without anyone running `plan sync`. Only the lines that
 * name an entry are touched; the heading and any prose around it are the author's.
 */
function refreshPlanLine(
    root: string,
    entry: Pick<IMemoryEntryView, 'id' | 'title' | 'status' | 'path'>,
    plan?: string,
): void {
    const files = plan ? [plan.startsWith(root) ? plan : join(root, plan)] : planFiles(root);
    for (const path of files) {
        if (!existsSync(path)) continue;
        const doc = readPlan(path);
        const result = refreshPlanEntries(doc, root, new Map([[entry.id, entry]]));
        if (result.refreshed.length === 0) continue;
        writeFileSync(result.doc.path, renderPlan(result.doc), 'utf8');
        process.stdout.write(`# ${entry.id} listed in ${relative(root, path)}\n`);
    }
}

/**
 * List a decision or friction on the plan it was taken under.
 *
 * `--plan` is what makes the section appear: the plan is the board a reader watches, and a decision
 * taken while executing it is invisible until someone opens the memory files (`@@D-815`). The
 * argument is a file, a folder under `plans/`, or the folder name — the same three forms `plan`
 * itself takes.
 */
function listOnPlan(
    root: string,
    planArgument: string,
    entry: Pick<IMemoryEntryView, 'id' | 'title' | 'status' | 'path'>,
): void {
    const path = resolvePlanFile(root, planArgument);
    const doc = readPlan(path);
    const updated = addPlanEntry(doc, entry.id, planEntryLine(root, path, entry));
    writeFileSync(updated.path, renderPlan(updated), 'utf8');
    process.stdout.write(`# ${entry.id} listed in ${relative(root, path)}\n`);
}

/**
 * Tick or untick the plan task line that names an entry.
 *
 * A plan is the visible board and the memory entry is the detail, so the two are kept
 * in step here rather than in a second command the person has to remember. `--plan`
 * narrows the search to one file; `--no-plan` skips it for an entry that a plan happens
 * to mention without owning it.
 */
function tickPlan(root: string, id: string, checked: boolean, plan?: string): void {
    // The argument takes the same three forms `plan` itself does — a file, a folder under `plans/`,
    // or the slug — and it used to be joined to the root as if it were a path: `--plan blong-ticket`
    // looked for `<root>/blong-ticket`, found nothing, and the close printed "no plan task names"
    // while `plan status` counted the entry (`@@F-891`).
    const file = plan ? resolvePlanFile(root, plan) : undefined;
    const {changed, seen} = setPlanTaskChecked(root, id, checked, file);
    for (const site of changed) {
        process.stdout.write(
            `# ${id} ${checked ? 'ticked' : 'unticked'} in ${site.path}:${site.line}\n`,
        );
    }
    if (plan && seen.length === 0) {
        process.stderr.write(`blong-dev: no plan task names ${id} in ${plan}\n`);
    }
    // A plan with an issue is republished by `plan sync`, not by this command: the tick is local
    // and the issue is a network write, so the close says which command finishes the job.
    for (const path of new Set(changed.map(site => join(root, site.path)))) {
        try {
            const doc = readPlan(path);
            if (doc.meta.issue) {
                process.stdout.write(
                    `# issue #${doc.meta.issue} is stale — run \`blong-dev plan sync ${dirname(relative(root, path)).split('/').pop()}\`\n`,
                );
            }
        } catch {
            // A plan that vanished between the flip and the read is not worth failing a close for.
        }
    }
}

async function add(
    root: string,
    args: string[],
    options: Options,
    flags: Set<string>,
): Promise<void> {
    const kind = kindOf(args[0]);
    if (!kind) fail('memory add needs a kind: friction, todo, decision, faq or rationale');
    const planArgument = options.get('plan')?.trim();
    // The work breakdown is where a todo belongs, and `plan tasks`/`plan adopt` are what write one
    // there; a todo listed beside the decisions would be work the board does not tick. A question is
    // not work at all, so it belongs on no plan either.
    if (planArgument && kind === 'todo') {
        fail('a todo is not listed on a plan — put it in the work breakdown (`plan adopt`)');
    }
    if (planArgument && kind === 'faq') {
        fail('a question is not listed on a plan — only a decision or a friction is');
    }
    // A decision or a friction taken while a plan is being executed belongs on that plan's board.
    // Saying nothing is what used to happen, and it is silent: the entry is written and the board
    // never mentions it, so a reader cannot tell "nothing was decided" from "nobody remembered the
    // flag". The call has to say which side it is on (@@D-916).
    if (!planArgument && (kind === 'decision' || kind === 'friction') && !flags.has('no-plan')) {
        const active = readActivePlan(root);
        if (active) {
            fail(
                `there is an active plan "${active.slug}" (${active.path}) — pass ` +
                    `--plan ${active.slug} to list this on its board, or --no-plan to record it as ` +
                    'not part of the plan',
            );
        }
    }

    const title = (options.get('title') ?? args.slice(1).join(' ')).trim();
    if (!title) fail('memory add needs --title <title>');
    const date = options.get('date')?.trim() || today();
    const supplied = bodyFromOptions(options);
    // A question is asked, not authored: an faq entry gets the recorded shape, so the
    // file never holds two shapes of the same entry and `check` accepts what `add` wrote.
    const body = supplied.length > 0 || kind !== 'faq' ? supplied : questionBody(title, date);
    const result = await addMemoryEntry(root, {
        kind,
        title,
        area: options.get('area'),
        status: options.get('status'),
        id: options.get('id'),
        date,
        body,
    });
    process.stdout.write(`# ${result.id} ${result.status} · ${result.area}\n`);
    process.stdout.write(`# ${result.path}\n`);
    if (kind === 'faq' && result.status === 'open') {
        process.stdout.write(
            `# answer it with: blong-dev memory answer ${result.id} --answer "…" --certainty 0.7\n`,
        );
    }
    if (planArgument) {
        listOnPlan(root, planArgument, {
            id: result.id,
            title,
            status: result.status,
            path: result.path,
        });
    }
}

/**
 * Correct an entry that is already written.
 *
 * The body is the part that usually needs fixing (a checker finding, a wording
 * that reads badly), and rewriting it by hand would break the format the CLI
 * owns, so the entry is re-rendered from its parsed parts.
 */
async function edit(root: string, id: string | undefined, options: Options): Promise<void> {
    if (!id)
        fail(
            'memory edit <id> [--title <title>] [--body <text>|--body-file <file>] [--status <status>]',
        );
    const found = findEntry(root, id);
    if (!found) fail(`no entry with id ${id}`);
    const {doc, entry} = found;
    assertMigrated(doc);

    const meta = entry.meta!;
    const title = (options.get('title') ?? entry.title).trim();
    if (title.length > MAX_TITLE_LENGTH) {
        fail(`title is ${title.length} characters; keep it under ${MAX_TITLE_LENGTH}`);
    }
    const status = (options.get('status') ?? meta.status).trim();
    if (!KIND_STATUSES[doc.kind].includes(status)) {
        fail(`status "${status}" is not one of ${KIND_STATUSES[doc.kind].join(', ')}`);
    }
    const hasBody = options.has('body') || options.has('body-file');
    let body = hasBody ? bodyFromOptions(options) : entry.body;
    if (hasBody && body.length === 0 && entry.body.length > 0) {
        // An empty `--body-file` is nearly always a broken extraction, and it would
        // quietly erase the entry's text.
        fail('the new body is empty — pass --body with text, or fix the body file');
    }
    if (doc.kind === 'rationale') {
        if (status !== meta.status) {
            if (status === 'implemented') body = withImplementedDate(body, today());
            else if (status === 'planned') body = withoutImplementedDate(body);
        } else if (status === 'planned' && body.some(isImplementedLine)) {
            fail('a planned rationale must not carry an `Implemented:` date line');
        } else if (status === 'implemented' && !body.some(isImplementedLine)) {
            body = withImplementedDate(body, today());
        }
    }

    removeEntry(doc, entry);
    insertEntry(
        doc,
        SECTION_FOR_STATUS[status] ?? 'Open',
        entryLines(entry.id, title, {...meta, status}, body),
    );
    stripLegacyIndex(doc);
    writeDoc(doc);
    process.stdout.write(`# ${entry.id} edited · ${title}\n# ${relative(root, doc.path)}\n`);
    await ingest(root, [{doc, id: entry.id}]);
}

function list(root: string, options: Options, flags: Set<string>): void {
    const status = options.get('status')?.trim();
    const area = options.get('area')?.trim();
    const search = options.get('search')?.toLowerCase();

    const found = docsOf(root, options).flatMap(doc =>
        parseDoc(doc.lines).entries.map(entry => ({doc, entry})),
    );
    const selected = found.filter(({entry}) => {
        if (status && entry.meta?.status !== status) return false;
        if (area && entry.meta?.area !== area) return false;
        if (search) {
            const haystack = `${entry.title} ${entry.body.join(' ')}`.toLowerCase();
            if (!haystack.includes(search)) return false;
        }
        return true;
    });

    if (flags.has('json')) {
        process.stdout.write(
            `${JSON.stringify(
                selected.map(({doc, entry}) => ({
                    id: entry.id,
                    kind: doc.kind,
                    scope: doc.scope,
                    path: relative(root, doc.path),
                    ...entry.meta,
                    title: entry.title,
                })),
                null,
                2,
            )}\n`,
        );
        return;
    }

    // The grouped index bullets, derived on demand from the entries themselves.
    const byDoc = new Map<IMemoryDoc, IMemoryEntry[]>();
    for (const {doc, entry} of selected) {
        const list = byDoc.get(doc) ?? [];
        list.push(entry);
        byDoc.set(doc, list);
    }
    if (byDoc.size === 0) {
        process.stdout.write('# no entries match\n');
    }
    for (const [doc, entries] of byDoc) {
        const structure = parseDoc(doc.lines);
        const manual = structure.sections.find(section => section.heading === 'Manual');
        process.stdout.write(`# ${relative(root, doc.path)}\n`);
        for (const line of buildIndexLines(doc.kind, entries, manualCountOf(manual))) {
            process.stdout.write(`${line}\n`);
        }
    }
    process.stdout.write(`# ${selected.length} entry(ies) of ${found.length} in scope\n`);
}

/** Re-sign one or more entries after a reviewed manual edit. */
function sign(root: string, id: string | undefined): void {
    const ids = (id ?? '')
        .split(',')
        .map(value => value.trim())
        .filter(Boolean);
    if (ids.length === 0) fail('memory sign <id|id@scope>');
    for (const wanted of ids) {
        const found = findEntry(root, wanted);
        if (!found) fail(`no entry with id ${wanted}`);
        const {doc, entry} = found;
        assertMigrated(doc);
        const meta = entry.meta;
        if (!meta) fail(`${entry.id} has no meta line to sign`);
        const signed = signMeta(entry.id, entry.title, meta, entry.body);
        replaceMeta(doc, entry, signed);
        writeDoc(doc);
        process.stdout.write(`# ${entry.id} signed · ${signed.digest}\n`);
    }
}

/** Print the derived status totals, per file and overall. */
function summary(root: string, options: Options, flags: Set<string>): void {
    const docs = docsOf(root, options);
    const inputs: Array<{kind: IMemoryDoc['kind']; entries: IMemoryEntry[]}> = [];
    const perFile: Array<{
        path: string;
        kind: IMemoryDoc['kind'];
        scope: string;
        entries: IMemoryEntry[];
        manualCount: number;
    }> = [];
    for (const doc of docs) {
        const structure = parseDoc(doc.lines);
        const manual = structure.sections.find(section => section.heading === 'Manual');
        perFile.push({
            path: relative(root, doc.path),
            kind: doc.kind,
            scope: doc.scope,
            entries: structure.entries,
            manualCount: manualCountOf(manual),
        });
        inputs.push({kind: doc.kind, entries: structure.entries});
    }
    if (flags.has('json')) {
        process.stdout.write(
            `${JSON.stringify(
                perFile.map(file => ({
                    path: file.path,
                    kind: file.kind,
                    scope: file.scope,
                    rows: summaryOfStructure(
                        {
                            title: null,
                            indexRange: null,
                            sections: [],
                            entries: file.entries,
                        },
                        file.kind,
                    ).rows,
                    entries: file.entries.length,
                })),
                null,
                2,
            )}\n`,
        );
        return;
    }
    for (const file of perFile) {
        process.stdout.write(`# ${file.path}\n`);
        for (const line of summaryLines(file.kind, file.entries, file.manualCount)) {
            process.stdout.write(`  ${line}\n`);
        }
    }
    const total = aggregateSummaryLines(inputs);
    if (total.length > 0) {
        process.stdout.write('# total\n');
        for (const line of total) process.stdout.write(`  ${line}\n`);
    }
}

function show(root: string, id: string | undefined, flags: Set<string>): void {
    if (!id) fail('memory show needs an id');
    const found = findEntry(root, id);
    if (!found) fail(`no entry with id ${id}`);
    const {doc, entry} = found;
    if (flags.has('json')) {
        process.stdout.write(
            `${JSON.stringify({...entry, kind: doc.kind, scope: doc.scope, path: relative(root, doc.path)}, null, 2)}\n`,
        );
        return;
    }
    process.stdout.write(`${relative(root, doc.path)}\n`);
    const meta = entry.meta ?? {date: '?', area: '?', status: '?'};
    // The digest is metadata: display omits it so readers see the authored entry.
    const displayMeta = {
        date: meta.date,
        area: meta.area,
        status: meta.status,
    };
    const block = [
        `### ${entry.id} — ${entry.title}`,
        '',
        renderMeta(displayMeta),
        '',
        ...entry.body,
    ];
    process.stdout.write(`${block.join('\n')}\n`);
}

/**
 * Give an entry its terminal status, keeping it.
 *
 * The reasoning outlives the status, so the entry stays: a friction is `resolved`, a
 * todo is `done`, a decision is `superseded` by the `--by`/`--reason` it names, and
 * `--note` says what the outcome was. An entry that should not be in the files at all
 * is `retire`d instead, which removes it and leaves only its id in the ledger.
 */
async function close(
    root: string,
    id: string | undefined,
    options: Options,
    flags: Set<string>,
): Promise<void> {
    if (!id) fail('memory close needs an id');
    const found = findEntry(root, id);
    if (!found) fail(`no entry with id ${id}`);
    const {doc, entry} = found;
    const note = options.get('note');
    assertMigrated(doc);
    if (doc.kind === 'faq') {
        // A question has two ends and neither is "done": it is `answered` with the prose and
        // certainty the command asks for, or `retired` when it will not be answered.
        fail(
            'a question is closed by `memory answer <id> --answer <text> --certainty <n>` — ' +
                'or retired with `memory retire <id>` when it will not be answered',
        );
    }

    const additions: Array<readonly string[]> = [];
    let status = doc.kind === 'friction' ? 'resolved' : 'done';
    if (doc.kind === 'decision') {
        const by = options.get('by')?.toUpperCase();
        const reason = options.get('reason');
        if (!by && !reason) fail('closing a decision needs --by <id> or --reason <text>');
        status = 'superseded';
        if (reason) additions.push(bodyLines(reason));
        if (by) additions.push(bodyLines(`Superseded by \`${by}\`.`));
    }
    if (note) additions.push(bodyLines(note));

    let body = entry.body;
    if (doc.kind === 'rationale') {
        status = 'implemented';
        body = withImplementedDate(entry.body, today());
    }
    setStatus(doc, entry, status, appendParagraphs(body, additions));
    process.stdout.write(`# ${entry.id} ${status}\n# ${entry.title}\n`);
    // The plan is the board a reader watches, so a closed task is ticked there too, and a decision
    // or friction that the plan lists says what it became. A `--no-plan` is for an entry a plan
    // mentions without owning it.
    if (!flags.has('no-plan')) {
        tickPlan(root, entry.id, true, options.get('plan'));
        refreshPlanLine(
            root,
            {id: entry.id, title: entry.title, status, path: relative(root, doc.path)},
            options.get('plan'),
        );
    }
    await ingest(root, [{doc, id: entry.id}]);
}

/**
 * Take an entry out of the files, leaving its id in the ledger.
 *
 * Where `close` keeps the entry under its terminal status, retiring removes it: the
 * entry never belonged — a duplicate, a mis-filing, work that was cancelled — so there
 * is no record worth keeping. The number is not freed: the `## Retired` line keeps it,
 * so a reference that outlives the entry is a warning naming its fate rather than a
 * dangling mystery or a silent pointer at a later entry that took the number. `--purge`
 * drops the local ledger line too, for something that never belonged in a reviewable form
 * at all; it does not free the number globally, because the shared counter only moves up
 * (`D-1243`).
 */
async function retire(
    root: string,
    id: string | undefined,
    options: Options,
    flags: Set<string>,
): Promise<void> {
    if (!id) fail('memory retire needs an id');
    const found = findEntry(root, id);
    if (!found) fail(`no entry with id ${id}`);
    const {doc, entry} = found;
    assertMigrated(doc);
    const reason = options.get('reason')?.trim();
    const fate = `retired ${today()}${reason ? ` — ${reason}` : ''}`;

    removeEntry(doc, entry);
    if (flags.has('purge')) {
        process.stdout.write(
            `# ${entry.id} retired and purged — the local ledger line is gone; the shared counter ` +
                'keeps the number allocated\n',
        );
    } else {
        retireEntry(doc, entry.id, fate);
        process.stdout.write(`# ${entry.id} retired — ${fate}\n`);
    }
    stripLegacyIndex(doc);
    writeDoc(doc);
    process.stdout.write(`# ${entry.title}\n`);
    await forget([entry.id]);
}

/** The paragraph `close` writes when a decision is superseded by another. */
const SUPERSEDED_BY = /^Superseded by `[A-Z]-\d{3,}`\.$/;

/**
 * Drop the machine-written supersession line from a body.
 *
 * Reopening a decision used to leave `Superseded by ...` behind, so an active entry
 * kept pointing at a choice that no longer replaced it. Only the line `close` writes
 * itself is removed: everything else in a body is prose an author wrote, and deleting
 * that silently would lose more than it fixes — a `--note` about a fix that later
 * regressed is worth keeping.
 */
function withoutSupersession(body: readonly string[]): string[] {
    const kept: string[] = [];
    for (const line of body) {
        if (SUPERSEDED_BY.test(line.trim())) {
            // The line arrived as its own paragraph, so its blank separator goes too.
            if (kept.length > 0 && kept[kept.length - 1]!.trim() === '') kept.pop();
            continue;
        }
        kept.push(line);
    }
    return kept;
}

async function reopen(root: string, id: string | undefined): Promise<void> {
    if (!id) fail('memory reopen needs an id');
    const found = findEntry(root, id);
    if (!found) fail(`no entry with id ${id}`);
    const {doc, entry} = found;
    assertMigrated(doc);
    const status =
        doc.kind === 'decision'
            ? 'active'
            : doc.kind === 'rationale'
              ? 'planned'
              : 'open';
    const body =
        doc.kind === 'rationale'
            ? withoutImplementedDate(entry.body)
            : withoutSupersession(entry.body);
    setStatus(doc, entry, status, body);
    process.stdout.write(`# ${entry.id} ${status}\n`);
    if (body.length !== entry.body.length) {
        process.stdout.write(`# ${entry.id} no longer claims a successor\n`);
    }
    // Reopening the work unticks the board, or the plan would show a done task beside an
    // open entry, and a listed decision or friction goes back to saying it is open.
    tickPlan(root, entry.id, false);
    refreshPlanLine(root, {
        id: entry.id,
        title: entry.title,
        status,
        path: relative(root, doc.path),
    });
    await ingest(root, [{doc, id: entry.id}]);
}

/**
 * Move entries to the area that owns them.
 *
 * The ids are a comma list, because misfiled entries arrive as a batch far more often than one at a
 * time: a plan imported into the root scope leaves twenty there, and a package that grew out of the
 * root is named fifty times. One id that does not resolve is reported and the rest still move, so a
 * partial move is visible rather than an all-or-nothing run that stops on the first typo; the exit
 * code is non-zero when any of them failed.
 */
async function move(root: string, id: string | undefined, options: Options): Promise<void> {
    const ids = (id ?? '')
        .split(',')
        .map(value => value.trim())
        .filter(Boolean);
    if (!ids.length) fail('memory move needs an id');
    const area = options.get('area')?.trim();
    if (!area) fail('memory move needs --area <area>');
    if (!isKnownArea(root, area)) fail(`unknown area "${area}"`);
    const failures: string[] = [];
    for (const one of ids) {
        const failure = await moveOne(root, one, area);
        if (failure !== undefined) failures.push(failure);
    }
    if (failures.length > 0) {
        process.stderr.write(`${failures.map(line => `blong-dev: ${line}`).join('\n')}\n`);
        process.exitCode = 1;
    }
}

/** One entry moved, or the reason it could not be. */
async function moveOne(root: string, id: string, area: string): Promise<string | undefined> {
    const found = findEntry(root, id);
    if (!found) return `no entry with id ${id}`;
    const {doc, entry} = found;
    assertMigrated(doc);
    if (entry.meta?.area === area) {
        process.stdout.write(`# ${entry.id} already in ${area}\n`);
        return undefined;
    }

    const target = ensureDoc(root, area, doc.kind);
    if (target.path === doc.path) {
        // Both areas live in the root scope, so the entry only changes address.
        replaceMeta(doc, entry, {...entry.meta!, area});
        stripLegacyIndex(doc);
        writeDoc(doc);
        process.stdout.write(`# ${entry.id} area ${area}\n`);
        await ingest(root, [{doc, id: entry.id}]);
        return undefined;
    }

    insertEntry(
        target,
        SECTION_FOR_STATUS[entry.meta!.status] ?? 'Open',
        entryLines(entry.id, entry.title, {...entry.meta!, area}, entry.body),
    );
    stripLegacyIndex(target);
    writeDoc(target);

    removeEntry(doc, entry);
    stripLegacyIndex(doc);
    writeDoc(doc);

    process.stdout.write(`# ${entry.id} moved to ${relative(root, target.path)}\n`);
    await ingest(root, [{doc: target, id: entry.id}]);
    return undefined;
}

/** The switches and the selection a `memory index` run was given. */
interface IIndexFlags {
    /** Report the generated index drift only; write nothing. */
    check: boolean;
    /** Also push the selected documents into the bank. */
    semantic: boolean;
    /** Report what a semantic run would send, touching nothing. */
    dryRun: boolean;
    /** List the bank documents the tree no longer holds. */
    stats: boolean;
    /** Delete the bank documents the tree no longer holds. */
    prune: boolean;
    /** Send only the selected documents the bank does not already hold. */
    missing: boolean;
    /**
     * The entries the run was narrowed to, empty when it covers the whole tree.
     *
     * A narrowed run is a repair: a publish that could not reach the bank leaves a
     * known set of entries out of it, and re-sending the files they live in would
     * re-embed every neighbour beside them.
     */
    ids: string[];
    /** The plan the ids were read from, when `--plan` named them. */
    plan?: string;
    /** The streams this run owns. */
    sources: MemorySource[];
    /**
     * The page files those streams hold.
     *
     * Discovered once, because the run both counts them and then re-reads them:
     * two walks of the tree could disagree if anything changed in between.
     */
    pages: IPageSource[];
}

/**
 * True when a valueless flag was given.
 *
 * `parseArgs` takes the token after `--flag` as its value whenever that token is
 * not another flag, so `index --prune friction.md` arrives as an option rather
 * than a flag — and a prune that silently does not happen is worse than one that
 * refuses the argument.
 */
function flagOn(flags: Set<string>, options: Options, name: string): boolean {
    return flags.has(name) || options.has(name);
}

/**
 * The page files a run owns.
 *
 * Normally the whole tree under the selected sources. A caller that names files
 * with `--files` gets exactly those, but only when the run is page-only: with
 * `entry` selected the same flag has always meant memory files, and one flag
 * cannot mean two things at once.
 */
function pagesOf(root: string, sources: readonly MemorySource[], options: Options): IPageSource[] {
    const discovered = discoverPages(root, sources);
    const named = options.get('files');
    if (!named || sources.includes('entry')) return discovered;

    const pages = named
        .split(',')
        .map(file => resolve(file.trim()))
        .map(file => pageSourceOf(root, file))
        .filter((page): page is IPageSource => page !== null);
    if (pages.length === 0) {
        fail('none of the named files is a documentation page or a skill — nothing to ingest');
    }
    return pages;
}

/**
 * The entries a semantic run was narrowed to, from `--ids` or `--plan`.
 *
 * A publish that could not reach the bank leaves a known set of entries out of it,
 * and the repair has to name them. Re-sending the files they live in re-embeds
 * every entry beside them and queues a consolidation for each, which is a bill
 * nobody asked for — so the selection is by entry, not by file. A plan is the list
 * when the entries are its own: its tasks and decisions carry the ids.
 */
function selectionOf(root: string, options: Options): {ids: string[]; plan?: string} {
    const named = options.get('ids');
    const plan = options.get('plan')?.trim();
    if (named && plan) fail('--ids and --plan name the same selection; pass one');
    const ids: string[] = [];
    if (named) {
        for (const part of named.split(',')) {
            const id = part.trim();
            if (id === '') continue;
            if (!/^[A-Z]-\d+$/.test(id)) fail(`--ids takes entry ids like T-945, not "${id}"`);
            if (!ids.includes(id)) ids.push(id);
        }
        if (ids.length === 0) fail('--ids names no entry');
        return {ids};
    }
    if (!plan) return {ids};
    const path = join(root, 'plans', plan, 'plan.md');
    if (!existsSync(path)) {
        fail(`no plans/${plan}/plan.md — pass --ids, or run blong-dev plan claim`);
    }
    const parsed = readPlan(path);
    for (const item of [...parsed.tasks, ...parsed.decisions]) {
        if (item.id && !ids.includes(item.id)) ids.push(item.id);
    }
    const rationale = parseOverview(parsed.lines.join('\n')).rationale;
    if (rationale && !ids.includes(rationale.id)) ids.push(rationale.id);
    if (ids.length === 0) fail(`plans/${plan}/plan.md names no entry — is it approved?`);
    return {ids, plan};
}

/** The memory files that hold the named entries, read once each. */
function docsHolding(root: string, ids: readonly string[]): IMemoryDoc[] {
    const docs: IMemoryDoc[] = [];
    const unknown: string[] = [];
    for (const id of ids) {
        const hits = entriesWithId(root, id);
        if (hits.length === 0) unknown.push(id);
        for (const hit of hits) {
            if (!docs.some(doc => doc.path === hit.doc.path)) docs.push(hit.doc);
        }
    }
    if (unknown.length > 0) fail(`no entry ${unknown.join(', ')} in the memory tree`);
    return docs;
}

async function index(root: string, options: Options, flags: Set<string>): Promise<void> {
    const wanted = parseSources(options.get('sources') ?? 'entry');
    for (const problem of wanted.problems) fail(problem);
    const selection = selectionOf(root, options);

    const run: IIndexFlags = {
        check: flagOn(flags, options, 'check'),
        semantic: flagOn(flags, options, 'semantic'),
        dryRun: flagOn(flags, options, 'dry-run'),
        stats: flagOn(flags, options, 'stats'),
        prune: flagOn(flags, options, 'prune'),
        missing: flagOn(flags, options, 'missing'),
        ids: selection.ids,
        plan: selection.plan,
        sources: wanted.sources,
        pages: pagesOf(root, wanted.sources, options),
    };
    if (run.ids.length > 0) {
        if (run.sources.some(source => source !== 'entry')) {
            fail('--ids and --plan select memory entries; drop the page sources');
        }
        if (run.prune) fail('--prune compares the whole tree; drop --ids or --plan');
        if (!run.semantic) fail('--ids and --plan narrow a --semantic run');
    }
    const docs = run.ids.length > 0 ? docsHolding(root, run.ids) : docsOf(root, options);
    // Memory files no longer carry a tracked index block; the only index left is the
    // semantic one. A legacy block is stripped on the way through, and `--check`
    // reports how many files still carried one.
    let legacy = 0;
    for (const doc of docs) {
        assertMigrated(doc);
        const before = renderLines(doc.lines);
        stripLegacyIndex(doc);
        const after = renderLines(doc.lines);
        if (before !== after) legacy += 1;
        if (!run.check && before !== after) writeDoc(doc);
    }
    if (!run.semantic) {
        process.stdout.write(
            run.check
                ? `# memory index: ${legacy} of ${docs.length} file(s) still carry a legacy index block\n`
                : `# memory index: ${docs.length} file(s), ${legacy} legacy block(s) stripped\n`,
        );
        if (run.check && legacy > 0) process.exitCode = 1;
        return;
    }
    if (run.semantic) await backfill(root, docs, run);
}

/**
 * Push the selected entries into the semantic index, in batches.
 *
 * This is the repair path as much as the first-time one: documents are keyed by
 * entry id, so a second run replaces what is there rather than doubling it, and
 * anything a write could not reach earlier is picked up now. `--dry-run` reports
 * the size of the job without touching the server, and a run over the whole tree
 * finishes by comparing the bank with it (see {@link reconcile}).
 *
 * A narrowed run (`--ids`, `--plan`) compares nothing and prunes nothing: its whole
 * point is a subset of the tree, and the bank holds the rest beside it.
 */
async function backfill(
    root: string,
    docs: readonly IMemoryDoc[],
    run: IIndexFlags,
): Promise<void> {
    const entries = run.sources.includes('entry') ? entryDocuments(root, docs) : [];
    const selected = [...entries, ...pageDocuments(root, run.pages)];
    const narrowed =
        run.ids.length > 0
            ? selected.filter(document => run.ids.includes(document.documentId))
            : selected;
    const scope = run.plan ? ` of plan ${run.plan}` : '';

    const report = (documents: readonly IHindsightDocument[], what: string): void => {
        process.stdout.write(
            `# memory index --semantic: would ingest ${documents.length} document(s)${scope} — ` +
                `${what}\n`,
        );
    };

    if (run.dryRun && !run.missing) {
        report(narrowed, breakdownOf(narrowed, run));
        return;
    }

    const {config, store} = resolveHindsight();
    if (!store) {
        process.stderr.write(
            '# memory index --semantic: the semantic index is switched off (HINDSIGHT_DISABLED)\n',
        );
        process.exitCode = 1;
        return;
    }

    const documents = run.missing ? await dropIndexed(store, narrowed, run) : narrowed;
    if (documents.length === 0) {
        process.stdout.write(
            `# memory index --semantic: nothing to index${scope} — the bank holds it\n`,
        );
        return;
    }
    if (run.dryRun) {
        report(documents, breakdownOf(documents, run));
        return;
    }

    let ingested = 0;
    for (let start = 0; start < documents.length; start += BACKFILL_BATCH_SIZE) {
        const batch = documents.slice(start, start + BACKFILL_BATCH_SIZE);
        // Waiting is the point of a backfill: the coverage check that follows reads
        // the bank, and a queued batch would not be in it yet.
        const outcome = await store.retain(batch, {
            wait: true,
            timeoutMs: BACKFILL_TIMEOUT_MS,
        });
        if (!outcome.ok) {
            warnIndex(store, outcome.reason);
            break;
        }
        ingested += batch.length;
        process.stdout.write(`# indexed ${ingested}/${documents.length}\n`);
    }

    const missed = documents.length - ingested;
    process.stdout.write(
        `# memory index --semantic: ${ingested} of ${documents.length} document(s) ingested, ` +
            `${missed} not — bank ${config.bank} at ${config.url}\n`,
    );
    if (missed > 0) process.exitCode = 1;

    if (run.ids.length === 0) await reconcile(store, documents, run);
}

/**
 * The selected documents the bank does not already hold.
 *
 * A retain re-embeds what it is given and queues a consolidation for it, so sending
 * an entry the bank already has is work nobody asked for. `--missing` is therefore
 * both the cheapest repair and the check that a publish landed. A listing that
 * cannot be read is not a reason to skip the repair — the selection is already
 * bounded — so the run warns and sends all of it.
 */
async function dropIndexed(
    store: IHindsightStore,
    documents: readonly IHindsightDocument[],
    run: IIndexFlags,
): Promise<IHindsightDocument[]> {
    const listing = await store.list();
    if (!listing.ok) {
        warnIndex(store, listing.reason);
        return [...documents];
    }
    const held = new Set(listing.documents.map(document => document.id));
    const indexed = documents.filter(document => held.has(document.documentId)).length;
    const scope = run.plan ? ` of plan ${run.plan}` : '';
    process.stdout.write(
        `# memory index --semantic: ${indexed} of ${documents.length} document(s)${scope} ` +
            'already in the bank\n',
    );
    return documents.filter(document => !held.has(document.documentId));
}

/** What a run is about to send, by stream, counted from the documents themselves. */
function breakdownOf(documents: readonly IHindsightDocument[], run: IIndexFlags): string {
    const count = (source: MemorySource): number =>
        documents.filter(document => document.tags.includes(SOURCE_TAG[source])).length;
    return [
        ...(run.sources.includes('entry') ? [`${count('entry')} entries`] : []),
        ...(run.sources.includes('docs') ? [`${count('docs')} documentation pages`] : []),
        ...(run.sources.includes('skill') ? [`${count('skill')} skills`] : []),
    ].join(', ');
}

/**
 * Compare the bank with the tree, and optionally repair the difference.
 *
 * What the backfill sent says nothing about what the bank holds: an index covering
 * a fraction of the tree looks exactly like a complete one, and the observation
 * that produced this step was a bank reporting 54 documents while the tree held
 * 591. Reading the bank's own listing closes that gap and is the only way to notice
 * a document whose entry vanished — a hand edit, a checkout of an older branch, a
 * file deleted wholesale — because nothing calls `forget` for those.
 */
async function reconcile(
    store: IHindsightStore,
    documents: readonly IHindsightDocument[],
    run: IIndexFlags,
): Promise<void> {
    const listing = await store.list();
    if (!listing.ok) {
        warnIndex(store, listing.reason);
        // A repair the caller asked for and did not get is a failure; a count that
        // could not be read is only a report, and the ingest line already stands.
        if (run.prune) process.exitCode = 1;
        return;
    }

    const tags = sourceTags(run.sources);
    const owned = listing.documents.filter(candidate =>
        candidate.tags.some(tag => tags.includes(tag)),
    );
    const wanted = new Set(documents.map(document => document.documentId));
    const orphaned = owned.filter(candidate => !wanted.has(candidate.id));
    const present = new Set(owned.map(candidate => candidate.id));
    const missing = documents.filter(document => !present.has(document.documentId));

    const drift: string[] = [];
    if (orphaned.length > 0) drift.push(`${orphaned.length} in the bank but not the tree`);
    if (missing.length > 0) drift.push(`${missing.length} in the tree but not the bank`);
    process.stdout.write(
        `# memory index --semantic: bank holds ${owned.length} document(s) of this source, ` +
            `tree holds ${documents.length}` +
            (drift.length > 0 ? ` — ${drift.join(', ')}\n` : '\n'),
    );

    if (run.stats) {
        printIds(
            'stale',
            orphaned.map(orphan => describeOrphan(orphan)),
        );
        printIds(
            'not in the bank',
            missing.map(document => document.documentId),
        );
    }

    if (!run.prune) return;

    if (orphaned.length === 0) {
        process.stdout.write('# memory index --semantic: nothing to prune\n');
        return;
    }

    const outcome = await store.remove(orphaned.map(orphan => orphan.id));
    if (!outcome.ok) {
        warnIndex(store, outcome.reason);
        process.exitCode = 1;
        return;
    }
    for (const orphan of orphaned) process.stdout.write(`# pruned ${describeOrphan(orphan)}\n`);
    process.stdout.write(`# memory index --semantic: ${orphaned.length} document(s) removed\n`);
}

/** Ids a `--stats` line names before it summarises the rest. */
const STATS_SAMPLE = 20;

/** Print a list of document ids, naming at most {@link STATS_SAMPLE} of them. */
function printIds(label: string, ids: readonly string[]): void {
    if (ids.length === 0) return;
    const shown = ids.slice(0, STATS_SAMPLE).join(', ');
    const rest = ids.length > STATS_SAMPLE ? ` … and ${ids.length - STATS_SAMPLE} more` : '';
    process.stdout.write(`# ${label}: ${shown}${rest}\n`);
}

/** `F-101 (2026-09-15, friction)` — enough to tell which document is meant. */
function describeOrphan(orphan: IHindsightDocumentRef): string {
    const kind = tagValue(orphan.tags, 'kind');
    const date = orphan.updatedAt?.slice(0, 10);
    const details = [date, kind].filter((part): part is string => Boolean(part));
    return details.length > 0 ? `${orphan.id} (${details.join(', ')})` : orphan.id;
}

/**
 * Ask the semantic index what the repository already knows.
 *
 * This is a read the caller explicitly asked for, so unlike the write hook it
 * fails loudly: an unreachable server is an error naming the URL and how to start
 * it, never an empty result set that reads as "nothing matched".
 */
async function search(
    root: string,
    args: string[],
    options: Options,
    flags: Set<string>,
): Promise<void> {
    const query = args.join(' ').trim();
    if (!query) {
        fail(
            'memory search <query> [--kind <kind>] [--area <area>] [--status <status>] [--limit <n>] [--json]',
        );
    }

    const {config, store} = resolveHindsight();
    if (!store) {
        process.stderr.write(
            'blong-dev: the semantic index is switched off (HINDSIGHT_DISABLED)\n',
        );
        process.exitCode = 1;
        return;
    }

    const wanted = parseSources(options.get('source') ?? 'entry');
    for (const problem of wanted.problems) fail(problem);

    const kindWords = (options.get('kind') ?? '')
        .split(',')
        .map(value => value.trim())
        .filter(Boolean);
    const kinds: MemoryKind[] = [];
    for (const word of kindWords) {
        const kind = kindOf(word);
        if (!kind) fail(`unknown kind "${word}"`);
        if (!kinds.includes(kind)) kinds.push(kind);
    }
    const area = options.get('area')?.trim();
    const statuses = Array.from(
        new Set(
            (options.get('status') ?? '')
                .split(',')
                .map(value => value.trim())
                .filter(Boolean),
        ),
    );
    const knownStatuses = new Set(Object.values(KIND_STATUSES).flat());
    for (const status of statuses) {
        if (!knownStatuses.has(status)) fail(`unknown status "${status}"`);
    }

    // Kind, area and status are dimensions of an entry. Asking for them beside a
    // page source would silently exclude every page, whose tags do not carry them,
    // so the combination is refused rather than answered with an empty set.
    if (
        wanted.sources.some(source => source !== 'entry') &&
        (kinds.length > 0 || area || statuses.length > 0)
    ) {
        fail(
            '--kind, --area and --status describe entries — drop them, or search the entries ' +
                'with the default --source entry',
        );
    }

    const dimensions = [
        ...kinds.map(kindTag),
        ...(area ? [areaTag(area)] : []),
        ...statuses.map(statusTag),
    ];

    // One source and one value per dimension keeps the flat form, which is what the
    // server has always been given. Several sources, kinds or statuses need a group
    // tree: their tags are alternatives, and a flat list is an AND — which would
    // match nothing at all.
    let filter: {tags?: string[]; tagGroups?: TagGroup[]};
    if (wanted.sources.length === 1 && kinds.length <= 1 && statuses.length <= 1) {
        filter = {tags: [SOURCE_TAG[wanted.sources[0]!], ...dimensions]};
    } else {
        const groups: TagGroup[] = [];
        groups.push(
            wanted.sources.length === 1
                ? {tags: [SOURCE_TAG[wanted.sources[0]!]]}
                : {or: wanted.sources.map(source => ({tags: [SOURCE_TAG[source]]}))},
        );
        if (kinds.length === 1) groups.push({tags: [kindTag(kinds[0]!)]});
        else if (kinds.length > 1) {
            groups.push({or: kinds.map(kind => ({tags: [kindTag(kind)]}))});
        }
        if (area) groups.push({tags: [areaTag(area)]});
        if (statuses.length === 1) groups.push({tags: [statusTag(statuses[0]!)]});
        else if (statuses.length > 1) {
            groups.push({or: statuses.map(status => ({tags: [statusTag(status)]}))});
        }
        filter = {tagGroups: groups};
    }

    const rawLimit = options.get('limit')?.trim();
    const limit = rawLimit === undefined ? DEFAULT_SEARCH_LIMIT : Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1) {
        fail(`--limit must be a positive integer, not "${rawLimit}"`);
    }
    const rawBudget = options.get('max-tokens')?.trim() ?? options.get('budget')?.trim();
    let maxTokens = config.maxTokens;
    if (rawBudget !== undefined) {
        const parsed = Number(rawBudget);
        if (!Number.isInteger(parsed) || parsed < 1) {
            fail(`--max-tokens must be a positive integer, not "${rawBudget}"`);
        }
        maxTokens = parsed;
    }

    const outcome = await store.recall(query, {...filter, limit, maxTokens});
    if (!outcome.ok) {
        process.stderr.write(
            `blong-dev: cannot reach the Hindsight index at ${config.url} — ${outcome.reason}\n` +
                'blong-dev: start it with plans/memory-index/hindsight.sh\n',
        );
        process.exitCode = 1;
        return;
    }

    // A search is a question, and the answer to it is the expensive part: recording it means
    // the next reader finds what the bank returned here, and the answer written against it.
    const recorded = flags.has('no-record')
        ? null
        : await recordSearch(root, store, query, outcome.hits, options.get('area'));

    if (flags.has('json')) {
        process.stdout.write(
            `${JSON.stringify(
                {
                    query,
                    bank: config.bank,
                    url: config.url,
                    question: recorded,
                    results: outcome.hits,
                },
                null,
                2,
            )}\n`,
        );
        return;
    }

    const lines = formatSearchResults(outcome.hits, query, {
        bank: config.bank,
        url: config.url,
    });
    process.stdout.write(`${lines.join('\n')}\n`);
    if (recorded) process.stdout.write(recordedQuestionLines(recorded));
}

/** One entry a memory group reports. */
interface IGroupEntry {
    id: string;
    title: string;
    status: string;
    kind: string;
    area?: string;
}

interface IMemoryGroup {
    theme?: string;
    query?: string;
    entries: IGroupEntry[];
}

function parseGroupKinds(value: string | undefined): MemoryKind[] {
    const words = (value ?? '')
        .split(',')
        .map(word => word.trim())
        .filter(Boolean);
    const kinds: MemoryKind[] = [];
    for (const word of words) {
        const kind = kindOf(word);
        if (!kind) fail(`unknown kind "${word}"`);
        if (!kinds.includes(kind)) kinds.push(kind);
    }
    return kinds.length > 0 ? kinds : ['todo', 'friction'];
}

function parseGroupStatuses(value: string | undefined, kinds: readonly MemoryKind[]): string[] {
    const words = (value ?? '')
        .split(',')
        .map(word => word.trim())
        .filter(Boolean);
    if (words.length > 0) {
        const known = new Set(kinds.flatMap(kind => [...KIND_STATUSES[kind]]));
        for (const status of words) {
            if (!known.has(status)) fail(`unknown status "${status}" for ${kinds.join(', ')}`);
        }
        return Array.from(new Set(words));
    }
    return Array.from(new Set(kinds.map(kind => KIND_STATUSES[kind][0]!)));
}

function groupFilter(kinds: readonly MemoryKind[], statuses: readonly string[], area?: string): TagGroup[] {
    const groups: TagGroup[] = [{tags: ['memory']}];
    if (kinds.length === 1) groups.push({tags: [kindTag(kinds[0]!)]});
    else groups.push({or: kinds.map(kind => ({tags: [kindTag(kind)]}))});
    if (statuses.length === 1) groups.push({tags: [statusTag(statuses[0]!)]});
    else if (statuses.length > 1) {
        groups.push({or: statuses.map(status => ({tags: [statusTag(status)]}))});
    }
    if (area) groups.push({tags: [areaTag(area)]});
    return groups;
}

function groupEntryOf(root: string, id: string, entries: Map<string, IMemoryEntryView>): IGroupEntry {
    const found = entries.get(id);
    if (found) {
        return {
            id: found.id,
            title: found.title,
            status: found.status,
            kind: found.kind,
            area: found.area,
        };
    }
    return {id, title: '(not in the memory tree)', status: '?', kind: '?'};
}

/** Group related open entries, from Hindsight observations or a budgeted recall. */
async function group(
    root: string,
    args: string[],
    options: Options,
    flags: Set<string>,
): Promise<void> {
    const kinds = parseGroupKinds(options.get('kind'));
    const statuses = parseGroupStatuses(options.get('status'), kinds);
    const area = options.get('area')?.trim();
    const rawSize = options.get('size')?.trim();
    const size = rawSize === undefined ? 15 : Number(rawSize);
    if (!Number.isInteger(size) || size < 10 || size > 20) {
        fail(`--size must be an integer between 10 and 20, not "${rawSize}"`);
    }
    const {config, store} = resolveHindsight();
    if (!store) {
        process.stderr.write('blong-dev: the semantic index is switched off (HINDSIGHT_DISABLED)\n');
        process.exitCode = 1;
        return;
    }
    const rawBudget = options.get('max-tokens')?.trim() ?? options.get('budget')?.trim();
    let maxTokens = config.maxTokens;
    if (rawBudget !== undefined) {
        const parsed = Number(rawBudget);
        if (!Number.isInteger(parsed) || parsed < 1) {
            fail(`--max-tokens must be a positive integer, not "${rawBudget}"`);
        }
        maxTokens = parsed;
    }

    const entries = new Map(listEntries(root).map(entry => [entry.id, entry]));
    const words = args.map(value => value.trim()).filter(Boolean);
    const seedIds = words.length > 0 && words.every(word => /^(?:F|D|R|T|Q)-\d{3,}$/i.test(word));
    let query = seedIds ? '' : words.join(' ').trim();
    if (seedIds) {
        const titles: string[] = [];
        for (const raw of words) {
            const id = raw.toUpperCase();
            const entry = entries.get(id);
            if (!entry) fail(`no entry with id ${id}`);
            titles.push(entry.title);
        }
        query = titles.join(' ');
    }

    const fromObservations = flags.has('from-observations') || (!query && !seedIds);
    const groups: IMemoryGroup[] = [];

    if (fromObservations) {
        if (!store.listObservationScopes || !store.listObservations) {
            fail('this Hindsight store cannot list observations — use a query instead');
        }
        const scopes = await store.listObservationScopes();
        if (!scopes.ok) {
            process.stderr.write(
                `blong-dev: cannot read observation scopes at ${config.url} — ${scopes.reason}\n`,
            );
            process.exitCode = 1;
            return;
        }
        const nonEmpty = scopes.scopes.filter(scope => scope.count > 0);
        if (nonEmpty.length === 0) {
            const fallback =
                'the bank holds no observations yet — ask a query instead: ' +
                '`blong-dev memory group "<query>"`';
            if (flags.has('json')) {
                process.stdout.write(`${JSON.stringify({groups: [], fallback}, null, 2)}\n`);
            } else {
                process.stdout.write(`# memory group: ${fallback}\n`);
                process.stdout.write(`# bank ${config.bank} at ${config.url}\n`);
            }
            return;
        }
        for (const scope of nonEmpty) {
            const listed = await store.listObservations(scope.tags);
            if (!listed.ok) {
                process.stderr.write(
                    `blong-dev: cannot read observations for ${scope.tags.join(', ') || '(global)'} ` +
                        `— ${listed.reason}\n`,
                );
                continue;
            }
            for (const observation of listed.observations) {
                const mapped = observation.entryIds
                    .slice(0, size)
                    .map(id => groupEntryOf(root, id, entries));
                groups.push({
                    theme: observation.text,
                    entries: mapped,
                });
            }
        }
    } else {
        const outcome = await store.recall(query, {
            tagGroups: groupFilter(kinds, statuses, area),
            limit: size,
            maxTokens,
        });
        if (!outcome.ok) {
            process.stderr.write(
                `blong-dev: cannot reach the Hindsight index at ${config.url} — ${outcome.reason}\n`,
            );
            process.exitCode = 1;
            return;
        }
        const ids: string[] = [];
        for (const hit of outcome.hits) {
            const id = tagValue(hit.tags, 'id') ?? hit.documentId ?? '';
            if (id && /^(?:F|D|R|T|Q)-\d{3,}$/i.test(id) && !ids.includes(id.toUpperCase())) {
                ids.push(id.toUpperCase());
            }
        }
        groups.push({
            query,
            entries: ids.slice(0, size).map(id => groupEntryOf(root, id, entries)),
        });
    }

    if (flags.has('json')) {
        process.stdout.write(`${JSON.stringify({groups}, null, 2)}\n`);
        return;
    }
    if (groups.length === 0) {
        process.stdout.write('# memory group: no groups found\n');
        process.stdout.write(`# bank ${config.bank} at ${config.url}\n`);
        return;
    }
    groups.forEach((item, position) => {
        process.stdout.write(
            `# group ${position + 1}${item.theme ? `: ${item.theme}` : item.query ? `: ${item.query}` : ''}\n`,
        );
        for (const entry of item.entries) {
            process.stdout.write(`#   ${entry.id} ${entry.status} — ${entry.title}\n`);
        }
    });
    const total = groups.reduce((sum, item) => sum + item.entries.length, 0);
    process.stdout.write(`# memory group: ${groups.length} group(s), ${total} entry(ies)\n`);
    process.stdout.write(`# bank ${config.bank} at ${config.url}\n`);
}

/**
 * Record the question a search asked, without letting the record fail the search.
 *
 * The recall already succeeded, so the results are printed whatever happens here; a
 * question that could not be written says why on stderr, which is the same rule the
 * semantic write hook follows.
 */
async function recordSearch(
    root: string,
    store: IHindsightStore,
    query: string,
    hits: readonly IHindsightHit[],
    area: string | undefined,
): Promise<IRecordedQuestion | null> {
    try {
        return await recordQuestion(root, {
            query,
            hits,
            questionHits: await questionHitsOf(store, query),
            ...(area ? {area} : {}),
            date: today(),
        });
    } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        process.stderr.write(`blong-dev: the question was not recorded — ${reason}\n`);
        return null;
    }
}

/**
 * A paragraph as comment lines, so an answer fits the `#` block a search prints.
 *
 * The answer is shown rather than pointed at: the search was the question, and a reader who is told
 * "read it with `memory show`" has to ask again to be answered (`@@F-840`).
 */
function commentBlock(text: string, indent = ''): string[] {
    return wrapText(text, `# ${indent}`, `# ${indent}`).map(line => line.trimEnd());
}

/** What an answered question says, with how much it is worth. */
function answerLines(
    answer: readonly string[],
    certainty: number | null | undefined,
    confirmed: boolean | null | undefined,
): string[] {
    const score = certainty === null || certainty === undefined ? '' : ` ${certainty.toFixed(2)}`;
    const checked =
        confirmed === true ? 'confirmed' : confirmed === false ? 'not confirmed' : 'unconfirmed';
    const lines = [`# it is answered (${checked}${score}):`];
    for (const paragraph of answer) lines.push(...commentBlock(paragraph, '  '));
    return lines;
}

/**
 * The same query asked of the questions alone.
 *
 * The recording step needs the questions the query matched, and the unfiltered search returns a
 * fixed number of results that prose fills: whether the entry which answers a question is among them
 * depends on how much else the query touched, so it is asked separately (`@@F-840`). A bank that
 * cannot answer this leaves the fold to the unfiltered hits rather than failing the search.
 */
async function questionHitsOf(
    store: IHindsightStore,
    query: string,
): Promise<IHindsightHit[] | undefined> {
    const outcome = await store.recall(query, {
        tags: [SOURCE_TAG.entry, kindTag('faq')],
        limit: MAX_EVIDENCE,
    });
    return outcome.ok ? [...outcome.hits] : undefined;
}

/** What a search recorded, in the form the next command can be copied from. */
function recordedQuestionLines(question: IRecordedQuestion): string {
    const what = question.created
        ? `recorded in ${question.path}`
        : `already asked ${question.asked} times — evidence refreshed`;
    const lines = [`# question ${question.id} · ${question.area} — ${what}`];

    if (!question.created && question.status === 'answered' && (question.answer ?? []).length > 0) {
        // The question it is a repeat of, then what that question says: a reader who rephrased it
        // gets the wording on file and the answer in one place (`@@D-1012`).
        if (question.title !== undefined) lines.push(...commentBlock(question.title, '  '));
        lines.push(...answerLines(question.answer ?? [], question.certainty, question.confirmed));
        lines.push(`# the whole entry: blong-dev memory show ${question.id}\n`);
        return lines.join('\n');
    }
    lines.push(
        question.status === 'open'
            ? `# answer it with: blong-dev memory answer ${question.id} --answer "…" --certainty 0.7`
            : `# it is ${question.status} — read it with: blong-dev memory show ${question.id}`,
    );

    // A question already on file that this search matched: shown with its answer, and the one
    // command that folds the two together (`@@D-1012`).
    for (const candidate of question.candidates ?? []) {
        lines.push(
            `# already on file: ${candidate.id} · ${candidate.area} — ${candidate.status}` +
                (candidate.similarity === null
                    ? ''
                    : ` (match ${candidate.similarity.toFixed(3)})`),
        );
        lines.push(...commentBlock(candidate.title, '  '));
        if (candidate.answer.length > 0)
            lines.push(...answerLines(candidate.answer, candidate.certainty, candidate.confirmed));
        if (question.created && question.status === 'open') {
            lines.push(
                `# same question? fold this one in: blong-dev memory merge ${candidate.id} ` +
                    `${question.id}`,
            );
        }
    }
    lines.push('');
    return lines.join('\n');
}

/** A certainty word as the score it stands for, or `null` when the value is neither. */
function certaintyOf(value: string | undefined): number | null {
    if (!value?.trim()) return null;
    const words: Record<string, number> = {low: 0.3, medium: 0.6, high: 0.85};
    const word = words[value.trim().toLowerCase()];
    if (word !== undefined) return word;
    const score = Number(value);
    return Number.isFinite(score) && score >= 0 && score <= 1 ? score : null;
}

/** Where a located entry lives, for the FAQ module, which re-reads it from disk. */
function locationOf(found: {doc: IMemoryDoc; entry: IMemoryEntry}): IEntryLocation {
    return {path: found.doc.path, kind: found.doc.kind, scope: found.doc.scope, id: found.entry.id};
}

/**
 * Set the answer of a recorded question.
 *
 * The answer is a pointer, not a copy: it names the entries and pages that hold the
 * reasoning, and says how much certainty the reader should place in it. `--certainty`
 * takes a number between 0 and 1, or `low`/`medium`/`high` for the three scores most
 * answers actually are; `--note` is what the score rests on.
 *
 * The answer is written **unconfirmed** unless `--confirmed` says the follow-up work has
 * already happened. A conclusion read out of a result set is a lead, so the entry says so until
 * something checks it — `memory confirm` records that, with what did the checking.
 */
async function answer(
    root: string,
    id: string | undefined,
    options: Options,
    flags: Set<string>,
): Promise<void> {
    if (!id) {
        fail(
            'memory answer <id> --answer <text>|--answer-file <file> ' +
                '--certainty <0..1|low|medium|high>',
        );
    }
    const found = findEntry(root, id);
    if (!found) fail(`no entry with id ${id}`);
    if (found.doc.kind !== 'faq') {
        fail(`${found.entry.id} is a ${found.doc.kind} entry — only a question is answered`);
    }

    const file = options.get('answer-file');
    const text = file ? readFileSync(resolve(file.trim()), 'utf8') : options.get('answer');
    if (!text?.trim()) fail('memory answer needs --answer <text> or --answer-file <file>');
    const certainty = certaintyOf(options.get('certainty'));
    if (certainty === null) {
        fail('memory answer needs --certainty <0..1>, or low, medium, high');
    }

    // `--confirmed` alone says the answer was checked; `--confirmed "what checked it"` also records
    // the method, which is the part a later reader can weigh.
    const confirmedBy = options.get('confirmed');
    const confirmed = flags.has('confirmed') || confirmedBy !== undefined;

    const result = await answerQuestion(root, locationOf(found), {
        // Paragraphs, not lines: the entry's writer wraps each paragraph, and a wrapped line handed
        // back to it became a paragraph of its own (`@@F-839`).
        answer: paragraphsOf(text),
        certainty,
        rationale: paragraphsOf(options.get('note') ?? ''),
        confirmed,
        ...(confirmedBy ? {confirmation: paragraphsOf(confirmedBy)} : {}),
    });
    process.stdout.write(
        `# ${result.id} answered · certainty ${certainty.toFixed(2)} · ` +
            `${result.confirmed ? 'confirmed' : 'not confirmed'} · ${result.path}\n`,
    );
    if (result.citations === 0) {
        process.stdout.write(
            '# the answer cites nothing — point it at the entry or page that holds the reasoning\n',
        );
    }
    if (!result.confirmed) {
        process.stdout.write(
            '# it is a lead until something checks it — read the evidence or run it, then:\n' +
                `#   blong-dev memory confirm ${result.id} --note "what confirmed it"\n`,
        );
    }
}

/**
 * Record that follow-up work confirmed an answer.
 *
 * An answer is a lead, and the entry says `Confirmed: no` until something checks it — the cited
 * entry read, the code grepped, the test run. This is that record, and `--note` is what did the
 * checking: "confirmed" with no method is one more claim nobody can weigh.
 */
async function confirm(root: string, id: string | undefined, options: Options): Promise<void> {
    if (!id) fail('memory confirm <Q-id> [--note <what confirmed it>]');
    const found = findEntry(root, id);
    if (!found) fail(`no entry with id ${id}`);
    if (found.doc.kind !== 'faq') {
        fail(`${found.entry.id} is a ${found.doc.kind} entry — only a question is confirmed`);
    }

    const result = await confirmQuestion(
        root,
        locationOf(found),
        bodyLines(options.get('note') ?? ''),
    );
    process.stdout.write(
        result.already
            ? `# ${result.id} was already confirmed · ${result.path}\n`
            : `# ${result.id} confirmed · ${result.path}\n`,
    );
}

/**
 * Fold duplicate questions into one entry.
 *
 * Duplicates arrive from two directions: the same person asking in different words, and
 * an agent rephrasing a question it did not see an entry for. `audit` names the pairs it
 * suspects; this is what acts on them, keeping one entry and leaving the others' ids in
 * the ledger pointing at it.
 */
async function merge(
    root: string,
    args: string[],
    options: Options,
    flags: Set<string>,
): Promise<void> {
    // Git merge-driver mode: three existing files plus an optional marker size, or
    // `--output`. FAQ duplicate folding uses ids, which are never existing paths.
    const fileArgs = args.filter(arg => !/^\d+$/.test(arg));
    const mergeFiles =
        Boolean(options.get('output')) ||
        (fileArgs.length >= 3 && fileArgs.slice(0, 3).every(arg => existsSync(resolve(arg))));
    if (mergeFiles) {
        if (fileArgs.length < 3) {
            fail('memory merge <base> <ours> <theirs> [--output <path>]');
        }
        const [baseArg, oursArg, theirsArg] = fileArgs;
        const basePath = resolve(baseArg!);
        const oursPath = resolve(oursArg!);
        const theirsPath = resolve(theirsArg!);
        for (const [label, path] of [
            ['base', basePath],
            ['ours', oursPath],
            ['theirs', theirsPath],
        ] as const) {
            if (!existsSync(path)) fail(`no ${label} file: ${path}`);
        }
        const described = describeFile(root, oursPath);
        const markerSize = args.find(arg => /^\d+$/.test(arg));
        const result = mergeMemoryFile(
            splitLines(readFileSync(basePath, 'utf8')),
            splitLines(readFileSync(oursPath, 'utf8')),
            splitLines(readFileSync(theirsPath, 'utf8')),
            {
                ...(described ? {kind: described.kind} : {}),
                ...(markerSize ? {markerSize: Number(markerSize)} : {}),
            },
        );
        const output = options.get('output') ? resolve(options.get('output')!) : oursPath;
        writeFileSync(
            output,
            `${result.lines.join('\n')}${result.lines.length ? '\n' : ''}`,
            'utf8',
        );
        for (const conflict of result.conflicts) {
            process.stderr.write(`blong-dev: memory merge conflict: ${conflict}\n`);
        }
        if (result.conflicts.length > 0) {
            process.exitCode = 1;
            return;
        }
        if (!flags.has('quiet')) {
            process.stdout.write(`# memory merge: ${output}\n`);
        }
        return;
    }

    const keepId = args[0];
    const others = args
        .slice(1)
        .flatMap(value => value.split(','))
        .map(value => value.trim())
        .filter(Boolean);
    if (!keepId || others.length === 0) fail('memory merge <keep> <id|id@scope>[,<id>…]');
    const keep = findEntry(root, keepId);
    if (!keep) fail(`no entry with id ${keepId}`);
    const duplicates = others.map(value => {
        const found = findEntry(root, value);
        if (!found) fail(`no entry with id ${value}`);
        return found;
    });

    const result = await mergeFaqEntries(root, locationOf(keep), duplicates.map(locationOf), {
        date: today(),
        ...(options.get('reason') ? {reason: options.get('reason')!} : {}),
    });
    process.stdout.write(
        `# ${result.merged.join(', ')} merged into ${result.keepId} · ${result.path}\n`,
    );
}

function format(root: string, options: Options, flags: Set<string>): void {
    const docs = docsOf(root, options);
    let changed = 0;
    for (const doc of docs) {
        assertMigrated(doc);
        const before = renderLines(doc.lines);
        doc.lines = formatLines(doc.lines);
        canonicalise(doc);
        const after = renderLines(doc.lines);
        if (before === after) continue;
        changed += 1;
        if (!flags.has('check')) writeDoc(doc);
    }
    process.stdout.write(
        flags.has('check')
            ? `# memory format: ${changed} of ${docs.length} file(s) would change\n`
            : `# memory format: ${changed} of ${docs.length} file(s) reformatted\n`,
    );
    if (flags.has('check') && changed > 0) process.exitCode = 1;
}

/** cspell over the selected files, reported as a single problem when it fails. */
async function spellProblems(root: string, docs: IMemoryDoc[]): Promise<IProblem[]> {
    if (docs.length === 0) return [];
    const config = findUp(root, 'cspell.config.yaml');
    if (!config) return [];
    try {
        const code = await runTool(
            'cspell',
            [
                '--no-progress',
                '--no-summary',
                '--no-must-find-files',
                '--config',
                config,
                ...docs.map(doc => relative(root, doc.path)),
            ],
            {cwd: root, env: toolEnv(root)},
        );
        return code === 0
            ? []
            : [
                  {
                      file: config,
                      line: 0,
                      message: 'cspell found unknown words (see above)',
                      severity: 'error',
                  },
              ];
    } catch (error) {
        // A missing cspell is an environment gap, not a memory-file defect.
        return [
            {
                file: config,
                line: 0,
                message: `cspell could not run: ${(error as Error).message}`,
                severity: 'warning',
            },
        ];
    }
}

async function check(root: string, options: Options, flags: Set<string>): Promise<void> {
    const docs = docsOf(root, options);
    const ids = new Map<string, string>();
    for (const file of listMemoryFiles(root)) {
        const doc = readDoc(file.path, file.kind, file.scope);
        for (const entry of parseDoc(doc.lines).entries) {
            if (!ids.has(entry.id)) ids.set(entry.id, file.path);
        }
    }
    const context: ICheckContext = {ids, packages: new Set(packageAreas(root))};

    const problems: IProblem[] = docs.flatMap(doc => checkDoc(doc, context));
    if (flagOn(flags, options, 'refs')) problems.push(...referenceProblems(root, options));
    if (!flags.has('no-spell')) problems.push(...(await spellProblems(root, docs)));

    const errors = problems.filter(problem => problem.severity === 'error');
    const warnings = problems.filter(problem => problem.severity === 'warning');

    if (flags.has('json')) {
        process.stdout.write(`${JSON.stringify(problems, null, 2)}\n`);
    } else {
        for (const problem of problems) {
            const stream = problem.severity === 'error' ? process.stderr : process.stdout;
            stream.write(`${describeProblem(problem)}\n`);
        }
    }
    process.stdout.write(
        `# memory check: ${errors.length} error(s), ${warnings.length} warning(s) in ${docs.length} file(s)\n`,
    );
    if (errors.length > 0) process.exitCode = 1;
}

/** The root todo's `## Manual` section, created on demand just below the index. */
function manualSection(root: string): {doc: IMemoryDoc; lines: string[]} {
    const doc = ensureDoc(root, 'cross-cutting', 'todo');
    assertMigrated(doc);
    const existed = parseDoc(doc.lines).sections.some(candidate => candidate.heading === 'Manual');
    const section = ensureManualSection(doc);
    if (!existed) writeDoc(doc);
    const lines: string[] = [];
    for (let line = section.start + 1; line <= section.end; line += 1) {
        const text = doc.lines[line];
        if (text !== undefined && text.trim() !== '') lines.push(text);
    }
    return {doc, lines};
}

function manual(root: string, args: string[], flags: Set<string>): void {
    const verb = args[0] ?? 'list';
    const {doc, lines} = manualSection(root);

    if (verb === 'list') {
        if (flags.has('json')) {
            process.stdout.write(
                `${JSON.stringify(
                    lines.map(line => line.replace(/^-\s*\[.\]\s*/, '')),
                    null,
                    2,
                )}\n`,
            );
            return;
        }
        lines.forEach((line, position) =>
            process.stdout.write(`# ${position + 1}. ${line.replace(/^-\s*\[.\]\s*/, '')}\n`),
        );
        process.stdout.write(
            `# ${lines.length} manual item(s) — yours, agents leave these alone\n`,
        );
        return;
    }

    if (verb === 'add') {
        const text = args.slice(1).join(' ').trim();
        if (!text) fail('memory manual add needs the item text');
        const structure = parseDoc(doc.lines);
        const section = structure.sections.find(candidate => candidate.heading === 'Manual')!;
        doc.lines.splice(section.end + 1, 0, ...wrapText(manualItem(text), '', '  '));
        stripLegacyIndex(doc);
        writeDoc(doc);
        process.stdout.write(`# manual: ${text}\n`);
        return;
    }

    if (verb === 'done') {
        const wanted = args.slice(1).join(' ').trim();
        if (!wanted) fail('memory manual done needs an item number or text');
        const position = Number(wanted);
        const index =
            Number.isInteger(position) && position > 0
                ? position - 1
                : lines.findIndex(line => line.toLowerCase().includes(wanted.toLowerCase()));
        if (index < 0 || index >= lines.length) fail(`no manual item matches "${wanted}"`);
        const target = lines[index]!;
        doc.lines.splice(doc.lines.indexOf(target), 1);
        stripLegacyIndex(doc);
        writeDoc(doc);
        process.stdout.write(`# manual: done — ${target}\n`);
        return;
    }

    fail(`unknown manual verb "${verb}"`);
}

/** Days between an ISO date and today. */
function daysSince(date: string): number {
    const then = Date.parse(`${date}T00:00:00Z`);
    return Number.isFinite(then) ? Math.round((Date.now() - then) / 86_400_000) : 0;
}

/**
 * Create a batch of authored entries from JSON files.
 *
 * The batch is authored outside the CLI (by a person or an agent) but written by
 * it, so the format, the ids and the generated index stay the CLI's business.
 * Nothing is written unless every entry is valid, and nothing is written at all
 * without `--apply` — a batch is reviewed before it lands.
 */
async function importBatch(
    root: string,
    files: readonly string[],
    options: Options,
    flags: Set<string>,
): Promise<void> {
    if (files.length === 0) fail('memory import <file.json> [<file2.json> ...] [--apply]');

    const kind = options.get('kind') ? (kindOf(options.get('kind')!) ?? undefined) : undefined;
    if (options.get('kind') && !kind) fail(`unknown kind "${options.get('kind')}"`);

    const plans = files.map(file => {
        const path = resolve(file.trim());
        if (!existsSync(path)) fail(`no such batch file: ${path}`);
        return parseImport(relative(root, path), readFileSync(path, 'utf8'), {
            kind,
            defaultArea: options.get('area')?.trim(),
            defaultStatus: options.get('status')?.trim(),
            today: today(),
            source: relative(root, path),
        });
    });
    const plan = mergePlans(plans);

    for (const note of plan.notes) process.stdout.write(`# note: ${note}\n`);
    for (const problem of plan.problems) process.stderr.write(`blong-dev: ${problem}\n`);
    if (plan.problems.length > 0) {
        const noun = plan.entries.length === 1 ? 'entry' : 'entries';
        process.stdout.write(
            `\n# import: ${plan.problems.length} problem(s); ${plan.entries.length} valid ${noun} — nothing written\n`,
        );
        process.exitCode = 1;
        return;
    }

    const areas = new Set(plan.entries.map(entry => entry.area));
    const unknown = [...areas].filter(area => !isKnownArea(root, area));
    if (unknown.length > 0) {
        for (const area of unknown) {
            process.stderr.write(
                `blong-dev: unknown area "${area}" — use a package folder or a reserved area\n`,
            );
        }
        process.exitCode = 1;
        return;
    }

    const files_ = new Set(plan.entries.map(entry => memoryFile(root, entry.area, plan.kind)));
    const noun = plan.entries.length === 1 ? 'entry' : 'entries';

    // Refuse a batch that is already written: applying one twice duplicates every
    // entry it holds, and only `memory audit` notices afterwards.
    if (!flags.has('force')) {
        const existing = [...files_].flatMap(file => {
            if (!existsSync(file)) return [];
            const {kind, scope} = describeFile(root, file)!;
            return parseDoc(readDoc(file, kind, scope).lines).entries.map(entry => ({
                id: entry.id,
                title: entry.title,
                body: entry.body.join(' '),
            }));
        });
        const duplicates = duplicateEntries(plan.entries, existing);
        for (const duplicate of duplicates) process.stderr.write(`blong-dev: ${duplicate}\n`);
        if (duplicates.length > 0) {
            process.stdout.write(
                `\n# import: ${duplicates.length} ${duplicates.length === 1 ? 'entry is' : 'entries are'} ` +
                    `already written — pass --force to import anyway\n`,
            );
            process.exitCode = 1;
            return;
        }
    }

    if (!flags.has('apply')) {
        for (const entry of plan.entries) {
            process.stdout.write(
                `# ${entry.date} ${entry.status.padEnd(10)} ${entry.area}  ${entry.title}\n`,
            );
        }
        process.stdout.write(
            `\n# import: ${plan.entries.length} ${plan.kind} ${noun} → ${files_.size} file(s), ` +
                `${plan.manual.length} manual item(s)\n# dry run — pass --apply to write\n`,
        );
        return;
    }

    const applied = await applyEntries(root, plan.kind, plan.entries, plan.manual);
    for (const entry of applied) {
        process.stdout.write(`# ${entry.id.padEnd(6)} ${entry.area}  ${entry.title}\n`);
    }
    if (plan.manual.length > 0 && plan.kind === 'todo')
        files_.add(memoryFile(root, 'cross-cutting', 'todo'));
    process.stdout.write(
        `# import: ${applied.length} ${plan.kind} ${noun} → ${files_.size} file(s), ` +
            `${plan.manual.length} manual item(s) written\n`,
    );
}

/**
 * Author date per line of a file, from git blame.
 *
 * Legacy entries carry no date, and stamping them all with the migration date
 * would lose the history the stale-entry audit depends on. A file outside a
 * checkout simply yields no dates.
 */
function blameDates(root: string, path: string): Map<number, string> {
    try {
        const text = execFileSync(
            'git',
            ['blame', '--date=short', '--line-porcelain', '--', relative(root, path)],
            {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']},
        );
        return parseBlameDates(text);
    } catch {
        return new Map();
    }
}

/**
 * Convert a legacy file into entries.
 *
 * Prints the plan by default; `--apply` writes it. This is the one command
 * allowed to write a file that is not in the memory format yet, because
 * converting those files is exactly its job — and `--drop <file>` takes the
 * reviewed prune list so deletions stay a deliberate act.
 */
async function migrate(
    root: string,
    args: string[],
    options: Options,
    flags: Set<string>,
): Promise<void> {
    const source = args[0];
    if (!source) {
        // Repository migration: strip legacy index blocks, canonicalise order and
        // sign every entry. A dry run reports how many files would change.
        const docs = docsOf(root, options);
        let changed = 0;
        for (const doc of docs) {
            const before = renderLines(doc.lines);
            doc.lines = formatLines(doc.lines);
            canonicalise(doc);
            const after = renderLines(doc.lines);
            if (before === after) continue;
            changed += 1;
            if (flags.has('apply')) writeDoc(doc);
        }
        process.stdout.write(
            flags.has('apply')
                ? `# memory migrate: ${changed} of ${docs.length} file(s) migrated\n`
                : `# memory migrate: ${changed} of ${docs.length} file(s) would change — pass --apply to write\n`,
        );
        return;
    }
    const path = resolve(source);
    if (!existsSync(path)) fail(`no such file: ${path}`);
    const kind = options.get('kind') ? kindOf(options.get('kind')) : null;
    if (!kind) fail('memory migrate needs --kind friction|todo|decision');
    if (kind === 'faq') {
        fail('faq entries are recorded by `memory search` — there is no legacy shape to migrate');
    }

    const described = describeFile(root, path);
    const scope = described?.scope ?? 'root';
    const dropFile = options.get('drop');
    const dropped = dropFile
        ? parseDropList(readFileSync(resolve(dropFile), 'utf8'))
        : new Set<number>();

    const result = migrateLegacy(splitLines(readFileSync(path, 'utf8')), {
        kind,
        defaultArea: options.get('default-area') ?? (scope === 'root' ? 'cross-cutting' : scope),
        defaultDate: options.get('date') ?? today(),
        drop: dropped,
        dates: flags.has('no-blame') ? undefined : blameDates(root, path),
        resolvePackage: name => projectFolderForName(root, name),
        resolveArea: candidate =>
            isKnownArea(root, candidate)
                ? candidate
                : projectFolderForName(root, candidate.split('/').pop() ?? candidate),
        resolveTopic: topic => {
            const text = topic.toLowerCase();
            // Longest key first, so `wood theme design-match` wins over `wood theme`.
            for (const key of Object.keys(TOPIC_AREAS).sort((a, b) => b.length - a.length)) {
                if (text.includes(key)) return TOPIC_AREAS[key] ?? null;
            }
            return projectFolderForName(root, text.split(' ').pop() ?? text);
        },
    });

    if (flags.has('json')) {
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else {
        let area = '';
        for (const entry of result.entries) {
            if (entry.area !== area) {
                area = entry.area;
                process.stdout.write(`\n# ${area}\n`);
            }
            process.stdout.write(
                `# ${String(entry.from).padStart(4)}-${String(entry.to).padEnd(4)} ${entry.status.padEnd(10)} ` +
                    `${entry.date}  ${entry.title}  [${entry.areaSource}]\n`,
            );
        }
        for (const item of result.dropped) {
            process.stdout.write(`\n# dropped ${item.from}-${item.to}  ${item.title}\n`);
        }
        const areas = new Set(result.entries.map(entry => entry.area));
        process.stdout.write(
            `\n# migrate: ${result.entries.length} entries → ${areas.size} file(s), ` +
                `${result.dropped.length} dropped, ${result.manual.length} manual item(s)\n`,
        );
        for (const note of result.notes) process.stdout.write(`# note: ${note}\n`);
    }

    if (!flags.has('apply')) {
        process.stdout.write('# dry run — pass --apply to write\n');
        return;
    }

    // Group by target FILE, not by area: several areas can share one file — every
    // root area (`cross-cutting`, `ci`, …) lives in the same root document, so
    // writing per area would overwrite the previous batch.
    const byFile = new Map<
        string,
        {area: string; scope: string; rewritesSource: boolean; entries: typeof result.entries}
    >();
    for (const entry of result.entries) {
        const file = memoryFile(root, entry.area, kind);
        const bucket = byFile.get(file) ?? {
            area: entry.area,
            scope: scopeOf(entry.area),
            rewritesSource: file === path,
            entries: [],
        };
        bucket.entries.push(entry);
        byFile.set(file, bucket);
    }

    const range =
        result.entries.length > 0
            ? await allocateMemoryIds(root, kind, {
                  count: result.entries.length,
                  atLeast: highestId(root, kind),
              })
            : undefined;
    let next = range?.first ?? 0;
    const written: string[] = [];
    for (const [file, bucket] of byFile) {
        const doc: IMemoryDoc = bucket.rewritesSource
            ? {path: file, kind, scope: bucket.scope, lines: skeleton(kind, bucket.scope)}
            : ensureDoc(root, bucket.area, kind);
        if (!bucket.rewritesSource) assertMigrated(doc);
        for (const entry of bucket.entries) {
            insertEntry(
                doc,
                sectionForStatus(entry.status),
                entryLines(
                    formatId(kind, next),
                    entry.title,
                    {date: entry.date, area: entry.area, status: entry.status},
                    formatLines(entry.body),
                ),
            );
            next += 1;
        }
        if (bucket.rewritesSource) addManualItems(doc, result.manual);
        canonicalise(doc);
        writeDoc(doc);
        written.push(`${relative(root, doc.path)} (${bucket.entries.length})`);
    }
    process.stdout.write(`# migrated ${written.join(', ')}\n`);
    if (
        result.manual.length > 0 &&
        !written.some(entry => entry.startsWith(relative(root, path)))
    ) {
        process.stdout.write(
            `# ${result.manual.length} manual item(s) were not written: pass them with \`memory manual add\`\n`,
        );
    }
}

/**
 * Give an entry a new id, and record the old one as retired.
 *
 * This is the repair for a collision — two files holding the same id — and for a note
 * filed under the wrong kind. The old number stays in the ledger pointing at the new
 * entry, so a reference that used it becomes a warning that names the successor,
 * instead of a dangling id or, worse, a later entry that took the number.
 */
async function renumber(
    root: string,
    id: string | undefined,
    options: Options,
    flags: Set<string>,
): Promise<void> {
    if (!id) fail('memory renumber <id|id@scope> [--to <id>] [--force]');
    const requested = options.get('to')?.trim().toUpperCase();
    if (requested && !new RegExp(String.raw`^[${ID_PREFIXES}]-\d{3,}$`).test(requested)) {
        fail('memory renumber --to needs an <F-000>-style id');
    }
    const found = findEntry(root, id);
    if (!found) fail(`no entry with id ${id}`);
    const {doc, entry} = found;
    assertMigrated(doc);
    const kind = doc.kind;
    let to = requested;

    if (to) {
        if (entry.id === to) {
            process.stdout.write(`# ${entry.id} already has that id\n`);
            return;
        }
        if (!to.startsWith(KIND_PREFIX[kind])) {
            fail(`--to ${to} must share the kind prefix ${KIND_PREFIX[kind]}-`);
        }
        const holders = idInUse(root, to);
        if (holders.length > 0) {
            fail(
                `${to} is already in use — ${holders
                    .map(holder => `${relative(root, holder.file.path)} (${holder.kind})`)
                    .join(', ')}`,
            );
        }
        const number = Number(to.split('-')[1]);
        const range = await allocateMemoryIds(root, kind, {count: 1, atLeast: number - 1});
        if (range.first !== number) {
            if (!flags.has('force')) {
                fail(
                    `${to} is at or below the shared counter mark (the counter answered ` +
                        `${formatId(kind, range.first)}) — omit --to to take the next id, or pass ` +
                        `--force to write ${to} anyway`,
                );
            }
            process.stdout.write(
                `# ${to} accepted with --force — the counter answered ${formatId(kind, range.first)}\n`,
            );
        }
    } else {
        const range = await allocateMemoryIds(root, kind, {
            count: 1,
            atLeast: highestId(root, kind),
        });
        to = formatId(kind, range.first);
        const holders = idInUse(root, to);
        if (holders.length > 0) {
            fail(
                `${to} is already in use — ${holders
                    .map(holder => `${relative(root, holder.file.path)} (${holder.kind})`)
                    .join(', ')}`,
            );
        }
    }

    removeEntry(doc, entry);
    insertEntry(
        doc,
        SECTION_FOR_STATUS[entry.meta!.status] ?? 'Open',
        entryLines(to, entry.title, entry.meta!, entry.body),
    );
    retireEntry(doc, entry.id, `renumbered to ${to} (${today()})`);
    stripLegacyIndex(doc);
    writeDoc(doc);
    process.stdout.write(`# ${entry.id} renumbered to ${to}\n# ${relative(root, doc.path)}\n`);
    await forget([entry.id]);
    await ingest(root, [{doc, id: to}]);
}

/** Remove entries by id, for a reviewed prune. */
async function prune(
    root: string,
    args: string[],
    options: Options,
    flags: Set<string>,
): Promise<void> {
    const reason = options.get('reason');
    if (!reason)
        fail('memory prune <id,id,...> --reason "<why>" (the reason is recorded nowhere else)');
    const ids = args
        .flatMap(arg => arg.split(','))
        .map(id => id.trim().toUpperCase())
        .filter(Boolean);
    if (ids.length === 0) fail('memory prune needs at least one id');

    const sites = referenceSites(root, trackedFiles(root));
    const removed: string[] = [];
    for (const id of ids) {
        const found = findEntry(root, id);
        if (!found) fail(`no entry with id ${id}`);
        assertMigrated(found.doc);
        const cited = sites.filter(site => site.target.kind === 'entry' && site.target.id === id);
        if (cited.length > 0 && !flags.has('force')) {
            fail(
                `${id} is cited by ${cited.length} site(s) — ${cited
                    .slice(0, 5)
                    .map(site => `${site.file}:${site.line}`)
                    .join(', ')} — retarget them, or pass --force to retire it anyway`,
            );
        }
        for (const site of cited) {
            process.stdout.write(`# retarget ${site.file}:${site.line} ${site.raw}\n`);
        }
        removeEntry(found.doc, found.entry);
        if (!flags.has('purge')) {
            retireEntry(found.doc, id, `pruned ${today()} — ${reason}`);
        }
        stripLegacyIndex(found.doc);
        writeDoc(found.doc);
        removed.push(`${id} ${found.entry.title}`);
    }

    // The entries are gone from disk, so they must be gone from the index too:
    // a search that still returns a pruned entry is worse than one that misses it.
    await forget(ids);

    if (flags.has('json')) {
        process.stdout.write(`${JSON.stringify({reason, removed}, null, 2)}\n`);
        return;
    }
    for (const item of removed) process.stdout.write(`# pruned ${item}\n`);
    process.stdout.write(`# ${removed.length} entries pruned — ${reason}\n`);
}

/** The string a `refs <target>` argument matches against. */
function targetKey(target: ReferenceTarget): string {
    if (target.kind === 'entry') return target.id;
    if (target.kind === 'doc') {
        return `doc:${target.page}${target.anchor ? `#${target.anchor}` : ''}`;
    }
    return `skill:${target.name}${target.anchor ? `#${target.anchor}` : ''}`;
}

/**
 * True when a reference must fail the gate rather than be reported.
 *
 * A superseded decision counts as an error when it names its successor, because the fix is one
 * command (`refs --fix-superseded`); when it names none, only a reader can settle it, so it stays a
 * warning. A retired id and a resolved friction are the history the code embodies and always do.
 */
function isErrorCode(code: string, successor?: string): boolean {
    return (
        code === 'unknown' || code === 'ambiguous' || (code === 'superseded' && Boolean(successor))
    );
}

/** The package folder a scanned file belongs to, for the `--summary` ledger. */
function packageOf(file: string): string {
    const parts = file.split('/');
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : (parts[0] ?? file);
}

/**
 * How `--sites` marks a citation a reader should look at, by the state of the entry it names.
 *
 * The audit view exists because resolution is not correctness, so it shows what the resolver knows:
 * a retired id names its fate, a superseded decision names the successor its reasoning moved to (or
 * says that none is recorded), and a resolved friction or done todo is marked as the record it is.
 */
function statusNote(row: {code: string; status: string; successor?: string}): string {
    if (row.code === 'retired') return '  (retired)';
    if (row.code === 'superseded') {
        return `  (superseded${row.successor ? ` → ${row.successor}` : ', no successor named'})`;
    }
    if (row.status === 'resolved' || row.status === 'done') return `  (${row.status})`;
    return '';
}

/** True when a file is one of the three corpora, whose relative links are checked. */
function inCorpus(file: string): boolean {
    return (
        file.startsWith('docs/blong/docs/') ||
        file.startsWith('.github/skills/') ||
        file.includes('/.github/memory/') ||
        file.startsWith('.github/memory/')
    );
}

/**
 * Replace one token in one file, verifying the text is still there.
 *
 * A rewrite is the only edit `refs` makes, and it is guarded: the line and column come from a
 * snapshot taken before any other fix, so a second fix on a moved line must not land on the wrong
 * text. The check refuses rather than guessing.
 */
function rewriteToken(
    root: string,
    site: {file: string; line: number; column: number; raw: string},
    next: string,
): boolean {
    const path = join(root, site.file);
    const lines = splitLines(readFileSync(path, 'utf8'));
    const original = lines[site.line - 1];
    if (original === undefined) return false;
    if (original.slice(site.column, site.column + site.raw.length) !== site.raw) return false;
    lines[site.line - 1] =
        original.slice(0, site.column) + next + original.slice(site.column + site.raw.length);
    writeFileSync(path, `${lines.join('\n')}\n`);
    return true;
}

/**
 * Retarget or drop one citation of a superseded decision.
 *
 * The token becomes the successor the entry names, or is dropped when the line already cites it —
 * with the space and the parentheses the drop leaves behind tidied away. Like every rewrite here it
 * verifies the text it is about to replace, so a stale line refuses instead of editing the wrong
 * thing.
 */
function rewriteSuperseded(
    root: string,
    site: {file: string; line: number; column: number; raw: string},
    successor: string,
): 'retargeted' | 'dropped' | null {
    const path = join(root, site.file);
    const lines = splitLines(readFileSync(path, 'utf8'));
    const original = lines[site.line - 1];
    if (original === undefined) return null;
    if (original.slice(site.column, site.column + site.raw.length) !== site.raw) return null;
    const before = original.slice(0, site.column);
    const after = original.slice(site.column + site.raw.length);
    const drop = original.includes(`@@${successor}`);
    const next = drop
        ? (before + after)
              .replace(/\(\s+/g, '(')
              .replace(/\s+\)/g, ')')
              .replace(/\(\s*\)/g, '')
              .replace(/ ([.,;:)])/g, '$1')
              .replace(/(\S)[ \t]{2,}(?=\s*@@)/g, '$1 ')
        : `${before}@@${successor}${after}`;
    if (next === original) return null;
    lines[site.line - 1] = next;
    writeFileSync(path, `${lines.join('\n')}\n`);
    return drop ? 'dropped' : 'retargeted';
}

/**
 * The reverse index and the linter.
 *
 * With targets it answers "what cites this?"; with `--summary` it counts per package;
 * by default it is the linter — every `@@` token and every relative link in the three
 * corpora, resolved — and it exits non-zero when one does not resolve. A retired id is
 * a warning, because it is history that names its successor, not a mistake.
 */
function refs(root: string, args: string[], options: Options, flags: Set<string>): void {
    const index = buildReferenceIndex(root);
    const named = options.get('files');
    const files = named
        ? named
              .split(',')
              .map(entry => entry.trim())
              .filter(Boolean)
        : trackedFiles(root);
    const scanned = scanSites(root, files, index);
    const links = scanned.links.filter(link => inCorpus(link.file));

    const wanted = args.filter(Boolean).map(arg => arg.trim().replace(/^@@/, '').toLowerCase());
    if (wanted.length > 0) {
        const chosen = scanned.references.filter(site => {
            const key = targetKey(site.target).toLowerCase();
            return wanted.some(want => key === want || key.startsWith(want));
        });
        if (flags.has('json')) {
            process.stdout.write(`${JSON.stringify(chosen, null, 2)}\n`);
            return;
        }
        for (const site of chosen) {
            process.stdout.write(
                `${site.file}:${site.line}  ${site.raw}  → ${site.resolution.message}\n`,
            );
        }
        process.stdout.write(`# ${chosen.length} site(s) cite ${wanted.join(', ')}\n`);
        return;
    }

    if (flags.has('sites')) {
        // The audit view: every reference beside the title it resolved to, so a person can see a
        // citation that resolves but points at the wrong entry — which no linter can judge.
        const rows = scanned.references
            .filter(site => site.resolution.code !== 'unknown')
            .map(site => ({
                file: site.file,
                line: site.line,
                raw: site.raw,
                text: site.text,
                code: site.resolution.code,
                status: site.resolution.status ?? site.resolution.code,
                successor: site.resolution.successor,
                title: site.resolution.title ?? site.resolution.message,
                // What a search returned, not a citation: `comply` leaves it out of its live set.
                record: site.record ?? false,
            }));
        if (flags.has('json')) {
            process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
            return;
        }
        for (const row of rows) {
            process.stdout.write(
                `${row.file}:${row.line}  ${row.raw}  → ${row.title}${statusNote(row)}` +
                    `${row.record ? ' (record)' : ''}\n` +
                    `    ${row.text}\n`,
            );
        }
        process.stdout.write(`# ${rows.length} reference(s) with their entry titles\n`);
        return;
    }

    if (flags.has('changed')) {
        const since = options.get('since')?.trim() ?? 'HEAD';
        const changes = changedMemoryEntries(root, since);
        const ids = new Set(changes.map(change => change.id));
        const cited = scanned.references.filter(
            site => site.target.kind === 'entry' && ids.has(site.target.id),
        );
        if (flags.has('json')) {
            process.stdout.write(`${JSON.stringify({since, changes, cited}, null, 2)}\n`);
            return;
        }
        for (const site of cited) {
            process.stdout.write(`${site.file}:${site.line}  ${site.raw}  → re-read it\n`);
        }
        process.stdout.write(
            `# memory refs --changed: ${changes.length} changed entry(ies), ` +
                `${cited.length} site(s) to re-read since ${since}\n`,
        );
        return;
    }

    if (flags.has('fix-anchors')) {
        // Rewrite an anchor that moved when exactly one heading is a plausible target; anything
        // else is reported by the default run rather than guessed at.
        const pageByFile = new Map(
            [...index.docs.values(), ...index.skills.values()].map(page => [page.file, page]),
        );
        let fixed = 0;
        for (const site of scanned.references) {
            if (site.target.kind === 'entry' || !site.target.anchor) continue;
            const anchor = site.target.anchor;
            const page =
                site.target.kind === 'doc'
                    ? index.docs.get(site.target.page)
                    : index.skills.get(site.target.name);
            if (!page || anchor in page.anchors) continue;
            const candidates = nearestAnchor(page.anchors, anchor);
            if (candidates === undefined) continue;
            const next = site.raw.replace(`#${anchor}`, `#${candidates}`);
            if (rewriteToken(root, site, next)) {
                fixed += 1;
                process.stdout.write(`# fixed ${site.file}:${site.line}  ${site.raw} → ${next}\n`);
            }
        }
        for (const link of links) {
            // Only an anchor this rewrites: a link whose file is missing names nothing to fix.
            if (link.code !== 'unknown' || link.reason !== 'anchor' || !link.anchor) continue;
            const page = pageByFile.get(link.target);
            if (!page) continue;
            const candidates = nearestAnchor(page.anchors, link.anchor);
            if (candidates === undefined) continue;
            const next = link.raw.replace(`#${link.anchor}`, `#${candidates}`);
            if (rewriteToken(root, link, next)) {
                fixed += 1;
                process.stdout.write(`# fixed ${link.file}:${link.line}  ${link.raw} → ${next}\n`);
            }
        }
        process.stdout.write(`# memory refs --fix-anchors: ${fixed} anchor(s) rewritten\n`);
        return;
    }

    if (flags.has('fix-superseded')) {
        // A decision that names its successor has moved its reasoning, so the citation follows it.
        // One that names none is left for a person: only a reader knows which entry holds the answer.
        const orphans = new Set<string>();
        let fixed = 0;
        for (const site of scanned.references) {
            if (site.resolution.code !== 'superseded') continue;
            const id = site.target.kind === 'entry' ? site.target.id : site.raw;
            const successor = site.resolution.successor;
            if (!successor) {
                orphans.add(id);
                continue;
            }
            const outcome = rewriteSuperseded(root, site, successor);
            if (outcome === null) {
                process.stdout.write(`# refused ${site.file}:${site.line}  ${site.raw}\n`);
                continue;
            }
            fixed += 1;
            process.stdout.write(
                `${outcome === 'dropped' ? 'dropped' : 'follows'} ${site.file}:${site.line}  ` +
                    `${site.raw} → ${successor}\n`,
            );
        }
        for (const id of orphans) {
            process.stdout.write(`# ${id} names no successor — its citations need a person\n`);
        }
        process.stdout.write(
            `# memory refs --fix-superseded: ${fixed} citation(s) moved to their successor, ` +
                `${orphans.size} entry(s) left for a reader\n`,
        );
        return;
    }

    if (flags.has('summary')) {
        const perPackage = new Map<string, {refs: number; files: Set<string>}>();
        for (const site of scanned.references) {
            const key = packageOf(site.file);
            const record = perPackage.get(key) ?? {refs: 0, files: new Set<string>()};
            record.refs += 1;
            record.files.add(site.file);
            perPackage.set(key, record);
        }
        const rows = [...perPackage].sort((a, b) => b[1].refs - a[1].refs);
        if (flags.has('json')) {
            process.stdout.write(
                `${JSON.stringify(
                    rows.map(([pkg, record]) => ({
                        package: pkg,
                        refs: record.refs,
                        files: record.files.size,
                    })),
                    null,
                    2,
                )}\n`,
            );
            return;
        }
        for (const [pkg, record] of rows) {
            process.stdout.write(
                `# ${pkg}: ${record.refs} ref(s) in ${record.files.size} file(s)\n`,
            );
        }
        process.stdout.write(
            `# ${scanned.references.length} reference(s) in ${files.length} file(s)\n`,
        );
        return;
    }

    const errors: Array<{file: string; line: number; raw: string; message: string}> = [
        ...scanned.references
            .filter(site => isErrorCode(site.resolution.code, site.resolution.successor))
            .map(site => ({
                file: site.file,
                line: site.line,
                raw: site.raw,
                message: site.resolution.successor
                    ? `${site.resolution.message} — refs --fix-superseded retargets it`
                    : site.resolution.message,
            })),
        ...links
            .filter(link => link.code === 'unknown')
            .map(link => ({
                file: link.file,
                line: link.line,
                raw: link.raw,
                message: link.message,
            })),
    ];
    // A body cites ids too — the commonest place a citation lives — so the linter reads the entries as
    // well as the sites that cite them. Without this the gate and the linter disagreed: `check --refs`
    // called a broken citation an error while `refs --dangling` did not see it at all (`@@F-661`).
    const bodies = memoryIdTrouble(root, options);
    for (const item of bodies.dangling) {
        errors.push({
            file: item.file,
            line: item.line,
            raw: item.id,
            message: 'no entry holds this id',
        });
    }
    for (const item of bodies.ambiguous) {
        errors.push({
            file: item.files[0] ?? '',
            line: 0,
            raw: item.id,
            message: `held by ${item.files.length} files — ${item.files.join(', ')}`,
        });
    }
    const retired = scanned.references.filter(site => site.resolution.code === 'retired');
    const superseded = scanned.references.filter(site => site.resolution.code === 'superseded');

    if (flags.has('json')) {
        process.stdout.write(
            `${JSON.stringify(
                {
                    dangling: errors,
                    retired: retired.map(site => ({
                        file: site.file,
                        line: site.line,
                        raw: site.raw,
                        message: site.resolution.message,
                    })),
                    superseded: superseded.map(site => ({
                        file: site.file,
                        line: site.line,
                        raw: site.raw,
                        successor: site.resolution.successor,
                        message: site.resolution.message,
                    })),
                    references: scanned.references.length,
                },
                null,
                2,
            )}\n`,
        );
    } else {
        for (const item of errors) {
            process.stderr.write(`❌ ${item.file}:${item.line}  ${item.raw}  ${item.message}\n`);
        }
        for (const site of [...retired, ...superseded]) {
            process.stdout.write(
                `⚠️ ${site.file}:${site.line}  ${site.raw}  ${site.resolution.message}\n`,
            );
        }
    }
    if (errors.length === 0) {
        process.stdout.write(
            `# memory refs: ${scanned.references.length} reference(s) resolve, ` +
                `${retired.length} retired, ${superseded.length} superseded\n`,
        );
    }
    if (errors.length > 0) process.exitCode = 1;
}

/**
 * The machine index the editor and a hover read.
 *
 * One JSON document with all three corpora and their anchors. It is derived — the
 * markdown is the source of truth — so `--out` writes a cache the editor watches,
 * and stdout is the same document for a one-off read.
 */
function exportIndex(root: string, options: Options): void {
    const index = buildReferenceIndex(root);
    const payload = {
        version: 1,
        entries: Object.fromEntries(
            [...index.entries].map(([id, holders]) => {
                const first = holders[0]!;
                return [
                    id,
                    {
                        title: first.title,
                        area: first.area,
                        status: first.status,
                        date: first.date,
                        body: first.body,
                        file: first.file,
                        line: first.line,
                        ...(first.successor ? {successor: first.successor} : {}),
                        ...(holders.length > 1
                            ? {alsoIn: holders.slice(1).map(holder => holder.file)}
                            : {}),
                    },
                ];
            }),
        ),
        retired: Object.fromEntries(
            [...index.ledger].map(([id, record]) => [
                id,
                {
                    fate: record.fate,
                    file: record.file,
                    ...(record.successor ? {successor: record.successor} : {}),
                },
            ]),
        ),
        docs: Object.fromEntries(
            [...index.docs].map(([key, page]) => [
                key,
                {title: page.title, tier: page.tier, file: page.file, anchors: page.anchors},
            ]),
        ),
        skills: Object.fromEntries(
            [...index.skills].map(([key, page]) => [
                key,
                {title: page.title, file: page.file, anchors: page.anchors},
            ]),
        ),
    };
    const text = `${JSON.stringify(payload, null, 2)}\n`;
    const out = options.get('out');
    if (out) {
        writeFileSync(resolve(out.trim()), text);
        process.stdout.write(`# wrote ${out}\n`);
        return;
    }
    process.stdout.write(text);
}

/**
 * The `@@` and markdown-link references of the selected files, as check problems.
 *
 * This is what `check --refs` adds to the memory-file checks: the same tree the `refs`
 * linter walks, reported through the check problem shape, so one command covers the
 * entries and everything that cites them.
 */
function referenceProblems(root: string, options: Options): IProblem[] {
    const index = buildReferenceIndex(root);
    const named = options.get('files');
    const files = named
        ? named
              .split(',')
              .map(entry => entry.trim())
              .filter(Boolean)
        : trackedFiles(root);
    const scanned = scanSites(root, files, index);
    const problems: IProblem[] = [];
    for (const site of scanned.references) {
        if (site.resolution.code === 'ok') continue;
        problems.push({
            file: site.file,
            line: site.line,
            message: `reference ${site.raw} — ${site.resolution.message}`,
            severity: isErrorCode(site.resolution.code, site.resolution.successor)
                ? 'error'
                : 'warning',
        });
    }
    // The entries cite each other, and a body is the commonest place a citation lives — so the scan
    // covers the memory files themselves, not just the source, the docs and the skills. This is the
    // half `audit` used to be alone in noticing.
    const {dangling, ambiguous} = memoryIdTrouble(root, options);
    for (const item of dangling) {
        problems.push({
            file: item.file,
            line: item.line,
            message: `reference ${item.id} — no entry holds this id`,
            severity: 'error',
        });
    }
    for (const item of ambiguous) {
        problems.push({
            file: item.files[0] ?? '',
            line: 0,
            message: `id ${item.id} is held by ${item.files.length} files — ${item.files.join(', ')}`,
            severity: 'error',
        });
    }
    for (const link of scanned.links) {
        if (link.code === 'ok' || !inCorpus(link.file)) continue;
        problems.push({
            file: link.file,
            line: link.line,
            message: `link ${link.raw} — ${link.message}`,
            severity: 'error',
        });
    }
    return problems;
}

/** One entry id a diff added, changed or removed. */
interface IComplianceChange {
    id: string;
    file: string;
    how: 'added' | 'edited' | 'removed' | 'status';
    status?: string;
}

/** The `ref:path` contents as lines, or `[]` when the file did not exist then. */
function gitShowLines(root: string, ref: string, file: string): string[] {
    try {
        return splitLines(
            execFileSync('git', ['show', `${ref}:${file}`], {cwd: root}).toString('utf8'),
        );
    } catch {
        return [];
    }
}

/** id → its status and body text, for comparing two revisions of a memory file. */
function entryMap(lines: readonly string[]): Map<string, {status: string; text: string}> {
    const map = new Map<string, {status: string; text: string}>();
    for (const entry of parseDoc(lines).entries) {
        map.set(entry.id, {status: entry.meta?.status ?? '?', text: entry.body.join('\n')});
    }
    return map;
}

/** The memory entries a diff touched, across every scope's `friction`/`todo`/`decision`. */
function changedMemoryEntries(root: string, since: string): IComplianceChange[] {
    let files: string[];
    try {
        files = execFileSync(
            'git',
            ['diff', '--name-only', since, '--', ':(glob)**/.github/memory/**'],
            {cwd: root},
        )
            .toString('utf8')
            .split('\n')
            .filter(Boolean);
    } catch {
        return [];
    }

    const changes: IComplianceChange[] = [];
    for (const file of files) {
        const before = entryMap(gitShowLines(root, since, file));
        const after = entryMap(
            existsSync(join(root, file)) ? splitLines(readFileSync(join(root, file), 'utf8')) : [],
        );
        for (const [id, entry] of before) {
            const now = after.get(id);
            if (!now) {
                changes.push({id, file, how: 'removed'});
            } else if (now.status !== entry.status) {
                changes.push({id, file, how: 'status', status: now.status});
            } else if (now.text !== entry.text) {
                changes.push({id, file, how: 'edited'});
            }
        }
        for (const id of after.keys()) if (!before.has(id)) changes.push({id, file, how: 'added'});
    }
    return changes;
}

/**
 * The compliance gate: what cites an entry this change edited, retired or superseded.
 *
 * An `edit` is a warning — re-read it. A `removed` or superseded/resolved entry is an
 * error, because a site still cites it as live reasoning and the comment now says
 * something the entry no longer supports. A `done` todo is the exception: the code does
 * what that task says it does, so the citation still holds, and `done` is a warning like
 * an edit — closing a plan's tasks must not fail every comment that cites them
 * (`@@D-1090`). A site on a record line — a FAQ's `Evidence:` list of what a search
 * returned — is neither: it is history, and there is nothing to re-read (`@@T-817`).
 */
function comply(root: string, options: Options, flags: Set<string>): void {
    const since = options.get('since')?.trim() ?? 'HEAD';
    const changes = changedMemoryEntries(root, since);
    const index = buildReferenceIndex(root);
    const sites = referenceSites(root, trackedFiles(root), index).filter(site => !site.record);

    const rows: Array<{
        file: string;
        line: number;
        raw: string;
        change: IComplianceChange;
        severity: IProblem['severity'];
    }> = [];
    for (const change of changes) {
        const stale =
            change.how === 'removed' ||
            (change.how === 'status' && ['superseded', 'resolved'].includes(change.status ?? ''));
        for (const site of sites.filter(
            candidate => candidate.target.kind === 'entry' && candidate.target.id === change.id,
        )) {
            rows.push({
                file: site.file,
                line: site.line,
                raw: site.raw,
                change,
                severity: stale ? 'error' : 'warning',
            });
        }
    }

    if (flags.has('json')) {
        process.stdout.write(`${JSON.stringify({since, changes, sites: rows}, null, 2)}\n`);
    } else {
        for (const row of rows) {
            const where = row.change.status ? ` (${row.change.status})` : '';
            process.stdout.write(
                `${row.severity === 'error' ? '❌' : '⚠️'} ${row.file}:${row.line}  ${row.raw}  ` +
                    `— ${row.change.id} ${row.change.how}${where}, re-read it\n`,
            );
        }
        process.stdout.write(
            `# memory comply: ${changes.length} changed entry(ies), ${rows.length} site(s) to re-read\n`,
        );
    }
    if (rows.some(row => row.severity === 'error')) process.exitCode = 1;
}

/**
 * The ids a memory body cites and nothing holds, and the ids two files both hold.
 *
 * One place rather than three, because the answer is a gate now: `check --refs` fails on what this
 * returns, `audit` reports it and fails too, and a reader who asks `refs` about one entry sees the
 * same verdict. An id in the `## Retired` ledger is *known* — it resolves, as a warning that names
 * its fate — so it is neither dangling nor ambiguous; the ledger line itself is a record, not a
 * citation, and is skipped.
 */
function memoryIdTrouble(
    root: string,
    options?: Options,
): {
    dangling: Array<{file: string; line: number; id: string}>;
    ambiguous: Array<{id: string; files: string[]}>;
} {
    // Ids are per file, so the same id in two files is an id a reference cannot resolve — reported
    // beside the missing ones, because that is what it is from a reader's point of view. A file that
    // holds the id twice is one file, not two.
    const holders = new Map<string, Set<string>>();
    const ledger = new Set<string>();
    for (const file of listMemoryFiles(root)) {
        const doc = readDoc(file.path, file.kind, file.scope);
        for (const entry of parseDoc(doc.lines).entries) {
            const seen = holders.get(entry.id) ?? new Set<string>();
            seen.add(relative(root, file.path));
            holders.set(entry.id, seen);
        }
        for (const line of doc.lines) {
            const id = LEDGER_LINE.exec(line.trim())?.groups?.['id'];
            if (id) ledger.add(id);
        }
    }
    const known = new Set([...holders.keys(), ...ledger]);
    const ambiguous = Array.from(holders.entries())
        .filter(([, files]) => files.size > 1)
        .map(([id, files]) => ({id, files: [...files]}));

    // Which bodies to read: the memory files a `--files` selection names, or all of them. A selection
    // of source files has no bodies of its own, so it checks none — `check --files src/x.ts` must not
    // fail over an entry in a file it was not asked about.
    const named = (options?.get('files') ?? '')
        .split(',')
        .map(entry => entry.trim())
        .filter(Boolean)
        .map(entry => resolve(entry))
        .filter(entry => existsSync(entry));
    const bodies = named.length
        ? named
              .map(entry => describeFile(root, entry))
              .filter((described): described is IMemoryFileRef => described !== null)
              .map(described => readDoc(described.path, described.kind, described.scope))
        : listMemoryFiles(root).map(file => readDoc(file.path, file.kind, file.scope));

    const dangling: Array<{file: string; line: number; id: string}> = [];
    for (const doc of bodies) {
        // Inline code and fenced blocks are not citations: a body that shows `@@F-014` as an
        // example, or quotes a config block, is illustrating the form rather than pointing at an
        // entry. The source scanner skips them for the same reason, and a body is prose too.
        // memory-refs: example — the token above is the form, not a citation.
        let fenced = false;
        doc.lines.forEach((line, index) => {
            const trimmed = line.trim();
            if (trimmed.startsWith('```')) {
                fenced = !fenced;
                return;
            }
            if (fenced) return;
            if (parseEntryHeading(line) !== null || LEDGER_LINE.test(trimmed)) return;
            const prose = line.replace(/`[^`]*`/g, match => ' '.repeat(match.length));
            for (const match of prose.matchAll(ID_REFERENCE)) {
                if (!known.has(match[0]))
                    dangling.push({file: relative(root, doc.path), line: index + 1, id: match[0]});
            }
        });
    }
    return {dangling, ambiguous};
}

function audit(root: string, options: Options, flags: Set<string>): void {
    const docs = docsOf(root, options);
    const entries = docs.flatMap(doc => parseDoc(doc.lines).entries.map(entry => ({doc, entry})));
    const {dangling, ambiguous} = memoryIdTrouble(root, options);

    const titles = new Map<string, string[]>();
    for (const {entry} of entries) {
        const key = entry.title.toLowerCase();
        titles.set(key, [...(titles.get(key) ?? []), entry.id]);
    }
    const duplicates = Array.from(titles.entries()).filter(([, ids]) => ids.length > 1);
    const stale = entries
        .filter(({entry}) => entry.meta?.status === 'open' && daysSince(entry.meta.date) > 90)
        .map(({entry}) => ({id: entry.id, date: entry.meta!.date, title: entry.title}));

    // A question asked twice in different words is two entries answering the same thing, and the
    // second answer drifts from the first. `merge` is the one command that settles it, so the pair
    // is reported with the command that resolves it rather than as a count.
    const questions = entries.filter(({doc}) => doc.kind === 'faq');
    const nearDuplicates: Array<{ids: string[]; similarity: number}> = [];
    for (let left = 0; left < questions.length; left += 1) {
        for (let right = left + 1; right < questions.length; right += 1) {
            const similarity = questionSimilarity(
                questions[left]!.entry.title,
                questions[right]!.entry.title,
            );
            if (similarity >= DUPLICATE_SIMILARITY) {
                nearDuplicates.push({
                    ids: [questions[left]!.entry.id, questions[right]!.entry.id],
                    similarity,
                });
            }
        }
    }
    const unanswered = questions
        .filter(({entry}) => entry.meta?.status === 'open')
        .map(({entry}) => ({id: entry.id, title: entry.title}));
    // An answer is a lead until follow-up work confirms it, and the entry says which. Those still
    // unconfirmed are the conclusions a reader may be relying on without anything behind them.
    const unconfirmed = questions
        .filter(({entry}) => entry.meta?.status === 'answered')
        .filter(({entry}) => parseFaqBody(entry.body).confirmed !== true)
        .map(({entry}) => ({id: entry.id, title: entry.title}));

    if (flags.has('json')) {
        process.stdout.write(
            `${JSON.stringify(
                {dangling, ambiguous, duplicates, stale, unanswered, unconfirmed, nearDuplicates},
                null,
                2,
            )}\n`,
        );
        return;
    }
    for (const item of dangling) {
        process.stdout.write(`# ${item.file}:${item.line} references missing ${item.id}\n`);
    }
    for (const item of ambiguous) {
        process.stdout.write(
            `# ${item.id} is held by ${item.files.length} files — ${item.files.join(', ')}\n`,
        );
    }
    for (const [title, ids] of duplicates) {
        process.stdout.write(`# duplicate title "${title}" — ${ids.join(', ')}\n`);
    }
    for (const item of stale) {
        process.stdout.write(
            `# ${item.id} open for ${daysSince(item.date)} days — ${item.title}\n`,
        );
    }
    for (const item of unanswered) {
        process.stdout.write(`# ${item.id} is unanswered — ${item.title}\n`);
    }
    for (const item of unconfirmed) {
        process.stdout.write(
            `# ${item.id} is answered but unconfirmed — ${item.title} — check it, then: ` +
                `blong-dev memory confirm ${item.id} --note "what confirmed it"\n`,
        );
    }
    for (const item of nearDuplicates) {
        process.stdout.write(
            `# ${item.ids[0]} and ${item.ids[1]} ask nearly the same question ` +
                `(${item.similarity.toFixed(2)}) — merge them: ` +
                `blong-dev memory merge ${item.ids[0]} ${item.ids[1]}\n`,
        );
    }
    process.stdout.write(
        `# memory audit: ${dangling.length} dangling reference(s), ${ambiguous.length} ambiguous id(s), ` +
            `${duplicates.length} duplicate title(s), ${stale.length} open older than 90 days, ` +
            `${unanswered.length} unanswered question(s), ${unconfirmed.length} unconfirmed answer(s), ` +
            `${nearDuplicates.length} near-duplicate pair(s)\n`,
    );
    // A citation nothing resolves is a broken promise, not a note: the entry it points at was
    // renamed, pruned or never written, and a reader who follows it learns nothing.
    if (dangling.length > 0 || ambiguous.length > 0) process.exitCode = 1;
}

export async function memory(args: string[]): Promise<void> {
    const {positionals, options, flags} = parseArgs(args, ['kind', 'status']);
    const root = repoRoot(process.cwd());
    const [verb, ...rest] = positionals;

    // `check`, `index` and `format` take the files they work on positionally as
    // well as through `--files`, which is how the pre-commit hook calls them.
    if ((verb === 'check' || verb === 'index' || verb === 'format') && rest.length > 0) {
        options.set('files', [...rest, options.get('files')].filter(Boolean).join(','));
    }

    try {
        switch (verb) {
            case 'add':
                return await add(root, positionals.slice(1), options, flags);
            case 'list':
                return list(root, options, flags);
            case 'show':
                return show(root, positionals[1], flags);
            case 'edit':
                return await edit(root, positionals[1], options);
            case 'close':
                return await close(root, positionals[1], options, flags);
            case 'retire':
                return await retire(root, positionals[1], options, flags);
            case 'renumber':
                return await renumber(root, positionals[1], options, flags);
            case 'comply':
                return comply(root, options, flags);
            case 'reopen':
                return await reopen(root, positionals[1]);
            case 'move':
                return await move(root, positionals[1], options);
            case 'index':
                return await index(root, options, flags);
            case 'search':
                return await search(root, positionals.slice(1), options, flags);
            case 'group':
                return await group(root, positionals.slice(1), options, flags);
            case 'answer':
                return await answer(root, positionals[1], options, flags);
            case 'confirm':
                return await confirm(root, positionals[1], options);
            case 'merge':
                return await merge(root, positionals.slice(1), options, flags);
            case 'sign':
                return sign(root, positionals[1]);
            case 'summary':
                return summary(root, options, flags);
            case 'format':
                return format(root, options, flags);
            case 'check':
                return await check(root, options, flags);
            case 'manual':
                return manual(root, rest, flags);
            case 'audit':
                return audit(root, options, flags);
            case 'refs':
                return refs(root, positionals.slice(1), options, flags);
            case 'export':
                return exportIndex(root, options);
            case 'migrate':
                return await migrate(root, rest, options, flags);
            case 'import':
                return await importBatch(root, positionals.slice(1), options, flags);
            case 'prune':
                return await prune(root, rest, options, flags);
            default:
                process.stderr.write(
                    `blong-dev: unknown memory verb "${verb ?? ''}"\n${USAGE}\n${usageHint('memory')}\n`,
                );
                process.exitCode = 1;
        }
    } catch (error) {
        // A usage error already says what to fix; the usage text is printed once, here,
        // so a helper that does not own the text can still stop the command.
        if (error instanceof UsageError) {
            const hintVerb = verb !== undefined && MEMORY_VERBS.has(verb) ? verb : undefined;
            process.stderr.write(
                `blong-dev memory: ${error.message}\n${USAGE}\n${usageHint('memory', hintVerb)}\n`,
            );
            process.exitCode = 1;
            return;
        }
        // Anything else is a bug.
        throw error;
    }
}
