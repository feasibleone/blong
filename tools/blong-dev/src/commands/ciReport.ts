/**
 * `blong-dev ci-report` — the single source of truth for the CI test report.
 *
 * Replaces the workflow-side assembly and rendering: it collects every
 * package's `.ci-report/`, renders `ci-report.md` (action summary + PR comment),
 * writes the metrics snapshot, rebuilds the committed metrics/history files from
 * the base branch, and builds the failures bundle published for a red run.
 *
 * Usage:
 *   blong-dev ci-report [--out <dir>] [--baseline <file>] [--base-history <file>]
 *                      [--tests-outcome success|failure]
 *
 * Environment (all set by the workflow in CI, optional locally):
 *   CI_TESTS_OUTCOME — the test step's own outcome. `failure` makes the report name every package
 *     that has a `ci-test` script and produced no report, which is how a suite that never ran stops
 *     being invisible in a run that is red for another reason @@F-530
 *   CI_BASE_METRICS / CI_BASE_HISTORY — base-branch copies of the committed files
 *   CI_REPORTS_BASE — Pages URL of the reports repository; when set (and a
 *     workflow + run number are known) the report links every published report,
 *     which is what lets the action summary and the PR comment be one document
 *   GITHUB_SHA / GITHUB_RUN_NUMBER / GITHUB_RUN_ID / GITHUB_REPOSITORY / GITHUB_WORKFLOW
 */

import {existsSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';

import {
    buildAggregateSummary,
    collectFailures,
    collectPublishable,
    collectReports,
    readRushProjects,
    writeReportData,
} from '../report/aggregate.ts';
import {readLcov} from '../report/coverage.ts';
import {buildFailuresBundle} from '../report/failuresBundle.ts';
import {memoryScopeCounts} from '../memory/memorySummary.ts';
import {
    HISTORY_SLICE,
    historyFile,
    readHistory,
    rebuildHistory,
    type HistoryRecord,
} from '@feasibleone/blong-lib/ci/report/history';
import {buildMetricsSnapshot, readMetrics, rebuildMetrics} from '../report/metrics.ts';
import {indexProvenance} from '../report/provenance.ts';
import {renderCiReport, type IReportLinks} from '../report/renderReport.ts';
import {REPORT_DIR, repoRoot} from '@feasibleone/blong-lib/ci/report/reportPaths';
import {formatDurationMs} from '@feasibleone/blong-lib/ci/report/reportTypes';
import {writeCiReport} from '@feasibleone/blong-lib/ci/report/reportWrite';
import {collectSilentProjects} from '../report/silentProjects.ts';
import {runTool, type RunOptions} from '@feasibleone/blong-lib/ci/utils/runTool';
import {toolEnv} from '../utils/toolPath.ts';

/** How many history entries the committed metrics baseline keeps. */
const HISTORY_LIMIT = 10;

/** Read `--flag value` or `--flag=value` from a positional argument list. */
function readFlag(args: readonly string[], flag: string): string | undefined {
    for (let index = 0; index < args.length; index += 1) {
        const arg = args[index]!;
        if (arg === flag) return args[index + 1];
        if (arg.startsWith(`${flag}=`)) return arg.slice(flag.length + 1);
    }
    return undefined;
}

function envNumber(name: string): number | undefined {
    const raw = process.env[name];
    if (!raw) return undefined;
    const value = Number(raw);
    return Number.isFinite(value) ? value : undefined;
}

/**
 * Write the report and, in a CI run, append it to the job's step summary.
 *
 * `ci-report.md` is always written: the workflow uploads it as the `ci-report`
 * artifact and posts it as the pull-request comment, so it must not depend on the
 * run having no step summary.
 */
function writeReportFile(markdown: string, outDir: string): void {
    const file = writeCiReport(markdown, outDir);
    if (!process.env['GITHUB_STEP_SUMMARY']) {
        // Local runs get the same console view so `dev/ci-report/` mirrors CI.
        process.stdout.write(markdown + '\n');
    }
    process.stdout.write(`# report: ${file}\n`);
}

/** History slices produced by the runners, keyed by package folder name. */
function collectHistorySlices(
    root: string,
    packages: readonly string[],
): Map<string, HistoryRecord[]> {
    const slices = new Map<string, HistoryRecord[]>();
    const projects = readRushProjects(root);
    for (const project of projects) {
        const pkg = project.projectFolder.split('/').pop() ?? project.projectFolder;
        if (!packages.includes(pkg)) continue;
        const file = join(root, project.projectFolder, REPORT_DIR, HISTORY_SLICE);
        if (!existsSync(file)) continue;
        slices.set(pkg, readHistory(file));
    }
    return slices;
}

export async function ciReport(args: string[]): Promise<void> {
    const cwd = process.cwd();
    const root = repoRoot(cwd);
    const outDir = resolve(root, readFlag(args, '--out') ?? '.');
    const runAllure = (allureArgs: string[], allureCwd: string) =>
        runTool('allure', allureArgs, {
            cwd: allureCwd,
            env: toolEnv(allureCwd),
        } satisfies RunOptions);

    const baseMetricsFile =
        readFlag(args, '--baseline') ??
        process.env['CI_BASE_METRICS'] ??
        join(outDir, 'baseline.json');
    const baseHistoryFile =
        readFlag(args, '--base-history') ?? process.env['CI_BASE_HISTORY'] ?? '';

    const run = envNumber('GITHUB_RUN_NUMBER');
    const projects = readRushProjects(root);
    const reports = collectReports(root);
    const coverage = readLcov(join(root, 'coverage', 'lcov.info'));
    // The test step's outcome, so a red run can name the packages that never reported. A green run
    // cannot contain a skipped project — the skip is what a failure causes — so the list is asked
    // for only when the step failed @@F-530.
    const testsOutcome = readFlag(args, '--tests-outcome') ?? process.env['CI_TESTS_OUTCOME'] ?? '';
    const silentProjects =
        testsOutcome === 'failure'
            ? collectSilentProjects(
                  root,
                  projects,
                  reports.map(report => report.package),
              )
            : [];

    // The base branch's baseline and history are read before anything is summarised,
    // because two parts of the report are comparisons against them: the per-package
    // deltas, and where each failing test stands on main (its provenance). Reading
    // them once here also keeps the rebuild at the end from reading them again.
    const baseline = readMetrics(baseMetricsFile);
    const baseHistory = baseHistoryFile
        ? readHistory(baseHistoryFile)
        : readHistory(historyFile(root));

    const failures = collectFailures(reports, indexProvenance(baseHistory));

    // 1. Per-package data for the workflow artifacts and any downstream tool.
    const summary = buildAggregateSummary(reports, failures, projects.length, {
        coverage,
        baseline,
    });
    writeReportData(outDir, reports, summary);

    // A stale bundle from an earlier red run must never be republished as current.
    rmSync(join(outDir, 'ci-failures'), {recursive: true, force: true});

    // 2. This run's metrics snapshot (artifact; also the input of step 5).
    const snapshot = buildMetricsSnapshot(reports, coverage, {
        commit: process.env['GITHUB_SHA'] ?? '',
        run: run ?? 0,
    });
    writeFileSync(join(outDir, 'metrics.json'), JSON.stringify(snapshot, null, 2) + '\n');

    // 3. Failures bundle — skipped entirely when the run is green.
    const bundle = await buildFailuresBundle({
        root,
        outDir: join(outDir, 'ci-failures'),
        reports,
        failures,
        meta: {
            repository: process.env['GITHUB_REPOSITORY'] ?? '',
            workflow: process.env['GITHUB_WORKFLOW'] ?? '',
            run: run ?? 0,
            commit: process.env['GITHUB_SHA'] ?? '',
            runUrl: run
                ? `${process.env['GITHUB_SERVER_URL'] ?? 'https://github.com'}/${process.env['GITHUB_REPOSITORY'] ?? ''}/actions/runs/${process.env['GITHUB_RUN_ID'] ?? ''}`
                : '',
        },
        runAllure,
    });

    // 4. The consolidated report (deltas and provenance need the base-branch data
    // read above).
    // Published links are derived here rather than assembled by a later workflow
    // step, so the run summary and the pull-request comment are the same
    // document: the base URL comes from the reports repository (the workflow
    // resolves it), the workflow slug and run number from the environment.
    const reportsBase = (process.env['CI_REPORTS_BASE'] ?? '').replace(/\/+$/, '');
    const workflow = (process.env['GITHUB_WORKFLOW'] ?? '').replace(/\s+/g, '-');
    const links: IReportLinks | null =
        reportsBase && workflow && run
            ? {
                  base: reportsBase,
                  workflow,
                  run,
                  packages: collectPublishable(root, reports),
                  coverage: existsSync(join(root, 'coverage', 'lcov-report')),
                  failures: bundle !== null,
              }
            : null;
    const markdown = renderCiReport({
        reports,
        failures,
        coverage,
        baseline,
        run,
        links,
        totalPackages: projects.length,
        silentProjects,
        memory: memoryScopeCounts(root),
    });
    writeReportFile(markdown, outDir);
    // 5. Rebuild the committed baseline + history as "base branch + this run".
    if (baseline || baseHistoryFile) {
        const gitDir = join(outDir, '.github');
        mkdirSync(gitDir, {recursive: true});
        if (baseline) {
            const rebuilt = rebuildMetrics(baseline, snapshot, HISTORY_LIMIT);
            writeFileSync(join(gitDir, 'metrics.json'), JSON.stringify(rebuilt, null, 2) + '\n');
        }
        const baseHistory = baseHistoryFile
            ? readHistory(baseHistoryFile)
            : readHistory(historyFile(root));
        const slices = collectHistorySlices(
            root,
            reports.map(report => report.package),
        );
        const rebuiltHistory = rebuildHistory(baseHistory, {slices});
        if (rebuiltHistory !== '') writeFileSync(join(gitDir, 'history.jsonl'), rebuiltHistory);
    }

    const totals = summary.totals;
    process.stdout.write(
        `# ci-report: ${reports.length}/${projects.length} package(s), ${totals.passed} passed, ` +
            `${totals.failed} failed${totals.flaky > 0 ? `, ${totals.flaky} flaky` : ''} (${totals.tests} total)\n`,
    );
    if (totals.durationMs > 0) {
        process.stdout.write(
            `# test time: ${formatDurationMs(totals.durationMs)} across ${reports.length} package(s)\n`,
        );
    }
    if (totals.newFailures > 0) {
        process.stdout.write(`# ${totals.newFailures} new failure(s) (green on the base branch)\n`);
    }
    if (silentProjects.length > 0) {
        process.stdout.write(
            `# ${silentProjects.length} package(s) ran no tests: ` +
                silentProjects.map(project => project.projectFolder).join(', ') +
                '\n',
        );
    }
    if (bundle) {
        process.stdout.write(
            `# failures bundle: ci-failures/publish/failures.json (${bundle.count} failing test(s))\n`,
        );
    }
    process.stdout.write(
        `# report: report-data/ci-summary.json, coverage: ${coverage ? 'yes' : 'no'}\n`,
    );
}
