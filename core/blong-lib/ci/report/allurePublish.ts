/**
 * Publishes a package's Allure report from every producer's results.
 *
 * A package can report to Allure from more than one producer: a realm's browser
 * tests write them, and so do its handler tests. Each producer clears the directory it
 * writes to before a run, so they cannot share one — but they must not become two
 * reports either. The CI report links *one* report per package, and Allure's trend
 * history is kept per package, so two reports would mean two links and two histories to
 * keep in step.
 *
 * This is the one place the merge happens, and both commands that can be a package's
 * last producer call it: it stages every results directory that exists, gives Allure the
 * package's history slice, and writes the single-file report into `.ci-report/publish/`.
 * The report a package publishes is therefore whatever producers ran, in one document,
 * each result labelled with the producer that wrote it.
 *
 * The staging directory lives under `.ci-report/` (which every run clears) rather than in
 * the published directory, and only `index.html`, Allure's `summary.json` and our own
 * `package-summary.json` are written into the published one, so a report generated again after
 * a later producer — the ordinary case, since one package's test script runs its browser tests
 * and its handler tests in turn — merges instead of replacing what is already there.
 */

import {
    copyFileSync,
    existsSync,
    mkdirSync,
    readFileSync,
    readdirSync,
    renameSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import {basename, join} from 'node:path';

import {runTool} from '../utils/runTool.ts';
import {toolEnv} from '../utils/toolPath.ts';
import {configuredAnalytics, rewriteAllureAnalytics} from './allureAnalytics.ts';
import {configuredBundle, externalizeAllureMain} from './allureMain.ts';
import {historyFile, readHistory, sliceForPackage, writeSlice} from './history.ts';
import {writePackagePage, writePackageSummary} from './packagePage.ts';
import {PUBLISH_DIR, REPORT_DIR, packageName, repoRoot, reportDir} from './reportPaths.ts';

/**
 * Results directories a package may have, by producer.
 *
 * `allure-results` is what the Playwright reporter writes (its default, and what the
 * browser configuration asks for); `allure-results-tap` is what the handler-test runner
 * writes. A third producer adds a name here and nothing else.
 */
export const ALLURE_RESULTS_DIRS = ['allure-results', 'allure-results-tap'] as const;

/** Directory inside `.ci-report/` the merge is staged in. */
const STAGING_DIR = '.allure-merge';

export interface IAllurePublishResult {
    /** Whether an Allure report was generated. */
    published: boolean;
    /** How many producer directories went into it. */
    producers: number;
    /** Where the report was written, package-relative. */
    reportDir?: string;
    /**
     * Package-relative path of the page published instead of an Allure report, for a
     * package whose runners never reported to Allure (see {@link writePackagePage}).
     */
    page?: string;
    /**
     * Source the page loads the Allure application from, when the inlined bundle was
     * moved out of `index.html` (see {@link externalizeAllureMain}): a file beside the
     * page, or the one shared copy every report references.
     */
    mainBundle?: string;
    /** Bytes that bundle occupied inside the page before it was moved out. */
    savedBytes?: number;
}

/**
 * Where a published report landed, for the commands that print it.
 *
 * It names the external bundle as well, because that is what decides how much of the
 * reports repository a run writes: the same file name is shared by every report of the
 * same Allure version (@@D-563).
 */
export function describeAllurePublish(result: IAllurePublishResult): string {
    const bundle = result.mainBundle ? `, ${result.mainBundle}` : '';
    return `${result.reportDir} (${result.producers} producer(s)${bundle})`;
}

/** Every results directory of this package that holds something, in producer order. */
function resultsDirsOf(cwd: string): string[] {
    return ALLURE_RESULTS_DIRS.map(dir => join(cwd, dir)).filter(
        dir => existsSync(dir) && readdirSync(dir).length > 0,
    );
}

/** The newest modification time in a directory, or 0 when it has no entries. */
function newestMtime(dir: string): number {
    let newest = 0;
    for (const entry of readdirSync(dir)) {
        try {
            newest = Math.max(newest, statSync(join(dir, entry)).mtimeMs);
        } catch {
            // An entry that disappeared between the listing and the stat is not newer
            // than anything, and is not a reason to fail a report.
        }
    }
    return newest;
}

/**
 * When this package's report was last generated, or 0 when it has none yet.
 *
 * A report is only regenerated when a producer wrote results after this moment. Every
 * package keeps `allure-results` from whichever browser run last happened in it, and
 * regenerating a report for results nothing touched would cost seconds of Allure on
 * every handler-test run and publish a stale run as if it were this one.
 */
function publishedMtime(publishDir: string): number {
    try {
        return statSync(join(publishDir, 'index.html')).mtimeMs;
    } catch {
        return 0;
    }
}

/**
 * Stage every producer's results in one directory, and move the trace archives out.
 *
 * The zips are moved rather than copied for the reason the browser command has always
 * moved them: they are large, and a single-file report cannot open an inlined archive
 * through `trace.playwright.dev`. They stay referenced by name from the published
 * directory's `traces/`, which is where the report links them.
 */
function stageResults(cwd: string, staging: string, tracesDir: string): void {
    mkdirSync(staging, {recursive: true});
    for (const dir of resultsDirsOf(cwd)) {
        for (const entry of readdirSync(dir)) {
            const source = join(dir, entry);
            if (entry.endsWith('-attachment.zip')) {
                mkdirSync(tracesDir, {recursive: true});
                renameSync(source, join(tracesDir, entry));
                continue;
            }
            copyFileSync(source, join(staging, entry));
        }
    }
}

/** Copy what a published report is made of, leaving the rest of the directory alone. */
function publishGenerated(stagingOut: string, publishDir: string): void {
    mkdirSync(publishDir, {recursive: true});
    for (const file of ['index.html', 'summary.json']) {
        const source = join(stagingOut, file);
        if (existsSync(source)) copyFileSync(source, join(publishDir, file));
    }
}

/** The Allure attachment type of a Playwright trace archive. */
const TRACE_ATTACHMENT = 'application/vnd.allure.playwright-trace';

/** The part of a staged Allure result this tool reads and writes. */
interface IStagedResult {
    attachments?: Array<{source?: string; type?: string}>;
    links?: Array<{name: string; url: string; type?: string}>;
}

/**
 * Point every staged trace at the viewer that can open it.
 *
 * A trace archive is unreadable on its own: `trace.playwright.dev` is what opens one,
 * and it takes the absolute URL the archive will have once published — which is why the
 * link is added here, where the archives have just been moved into the published
 * directory, and not by the producer that wrote them. Without a base URL nothing is
 * added: a local run has no published copy to point at, and an attachment that fetches
 * the file is all there is to offer.
 */
function linkTraces(
    stagingResults: string,
    base: string,
    tool: string,
    workflow: string,
    run: number,
): void {
    if (!base || !workflow || !run) return;
    for (const entry of readdirSync(stagingResults)) {
        if (!entry.endsWith('.json')) continue;
        const file = join(stagingResults, entry);
        let result: IStagedResult;
        try {
            result = JSON.parse(readFileSync(file, 'utf8')) as IStagedResult;
        } catch {
            // A file this cannot read is not a reason to fail the report: the
            // staged directory holds whatever the producers left there.
            continue;
        }
        const traces = (result.attachments ?? []).filter(
            attachment => attachment.type === TRACE_ATTACHMENT,
        );
        if (traces.length === 0) continue;
        result.links = [
            ...(result.links ?? []),
            ...traces.map(attachment => ({
                name: 'Open in trace.playwright.dev',
                type: 'trace',
                url:
                    'https://trace.playwright.dev/?trace=' +
                    encodeURIComponent(
                        `${base}/${tool}/${workflow}/${run}/traces/${basename(attachment.source ?? '')}`,
                    ),
            })),
        ];
        writeFileSync(file, JSON.stringify(result));
    }
}

export interface IPublishAllureOptions {
    /** Base-branch copy of the committed history, so a re-run does not stack on itself. */
    baseHistory?: string;
    /**
     * Published reports base URL, for the trace links. Defaults to `CI_REPORTS_BASE`,
     * which the workflow resolves before the tests run so a package's own report can
     * already point at where its traces will be published.
     */
    base?: string;
    /** Runs a tool, resolving its exit code. Defaults to the shared `runTool`. */
    run?: (command: string, args: string[], cwd: string) => Promise<number>;
    /** Extra `node_modules/.bin` directories for the default `run` environment. */
    binPaths?: string[];
}

/**
 * Generate the single Allure report this package publishes, from every producer.
 *
 * Returns without touching anything when no producer left results, and when what is there
 * is older than the report already published for it. The second case is the ordinary one:
 * every package keeps `allure-results` from whichever browser run last happened in it, and
 * regenerating a report for results nothing has touched would cost seconds of Allure on
 * every handler-test run — and publish a stale run as if it were this one.
 *
 * What triggers the regeneration is *any* producer having written something since; what is
 * merged is every producer that has results, because the two producers of one cycle are
 * not written at the same moment: a handler-test run publishes first and the browser run
 * that follows it has to merge what is already there.
 *
 * A package with no Allure results at all — a plain unit-test package, whose only runner
 * is tap — has no Allure report to publish, and publishing nothing left the CI summary
 * with no link for its row. Such a package gets {@link writePackagePage} instead: the same
 * report data, rendered as a page, at the same published path. It is written from the
 * report the runner already left, so this is a rendering step and not a second producer.
 */
export async function publishAllureReport(
    cwd: string,
    options: IPublishAllureOptions = {},
): Promise<IAllurePublishResult> {
    const dirs = resultsDirsOf(cwd);
    if (dirs.length === 0) {
        const page = writePackagePage(cwd);
        return {published: false, producers: 0, ...(page.written ? {page: page.path} : {})};
    }

    const run =
        options.run ??
        ((command, args, dir) =>
            runTool(command, args, {cwd: dir, env: toolEnv(dir, {}, options.binPaths)}));
    const publishDir = join(reportDir(cwd, true), PUBLISH_DIR);
    const publishedAt = publishedMtime(publishDir);
    if (!dirs.some(dir => newestMtime(dir) > publishedAt)) {
        return {published: false, producers: 0};
    }

    const staging = join(cwd, REPORT_DIR, STAGING_DIR);
    const stagingOut = join(staging, 'report');
    rmSync(staging, {recursive: true, force: true});

    try {
        stageResults(cwd, join(staging, 'results'), join(publishDir, 'traces'));
        linkTraces(
            join(staging, 'results'),
            (options.base ?? process.env['CI_REPORTS_BASE'] ?? '').replace(/\/+$/, ''),
            packageName(cwd),
            (process.env['GITHUB_WORKFLOW'] ?? '').replace(/\s+/g, '-'),
            Number(process.env['GITHUB_RUN_NUMBER'] ?? 0),
        );

        // The package's slice of the committed history, so Allure appends this run to it
        // and `blong-dev ci-report` can fold the result back into `.github/history.jsonl`.
        const base = options.baseHistory ?? '';
        const history = writeSlice(
            cwd,
            sliceForPackage(readHistory(base || historyFile(repoRoot(cwd))), packageName(cwd)),
        );

        const exitCode = await run(
            'allure',
            [
                'awesome',
                '--single-file',
                '--history-path',
                history,
                '-o',
                stagingOut,
                join(staging, 'results'),
            ],
            cwd,
        );
        if (exitCode !== 0) return {published: false, producers: dirs.length};

        publishGenerated(stagingOut, publishDir);
        // The application bundle inlined into the page is byte-for-byte the same in every
        // report of one Allure version, so it is moved out of the page under a
        // content-addressed name — beside the page, or once into a directory every report
        // shares — and the reports repository then holds one blob for all of them (@@D-563).
        const bundle = configuredBundle(repoRoot(cwd));
        const external = externalizeAllureMain(join(publishDir, 'index.html'), bundle);
        // Allure's template always carries its own analytics property; a run points it at
        // another measurement ID, or removes it (@@D-564).
        rewriteAllureAnalytics(join(publishDir, 'index.html'), configuredAnalytics());
        // Our own summary beside Allure's, so a tool reads the package's verdict and its test
        // time without parsing either document: the page renderer writes the same file when
        // there is no Allure report to publish (@@D-562).
        writePackageSummary(cwd);
        return {
            published: true,
            producers: dirs.length,
            reportDir: ALLURE_PUBLISH_DIR,
            ...(external.bytes > 0
                ? {mainBundle: external.reference ?? external.files[0], savedBytes: external.bytes}
                : {}),
        };
    } finally {
        // The staged copies are large and the published report is a single file; nothing
        // here is wanted afterwards, and a stale staging directory would be merged into
        // the next run.
        rmSync(staging, {recursive: true, force: true});
    }
}

/** Kept so a caller can log where a report landed without importing the paths module. */
export const ALLURE_PUBLISH_DIR = join(REPORT_DIR, PUBLISH_DIR);
