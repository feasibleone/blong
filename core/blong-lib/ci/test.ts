import {rmSync} from 'node:fs';
import {join} from 'node:path';

import {describeAllurePublish, publishAllureReport} from './report/allurePublish.ts';
import {runTap} from './report/tapReport.ts';
import {mockPortEnv} from './utils/mockPort.ts';
import {toolEnv} from './utils/toolPath.ts';

export interface ITestRunOptions {
    /**
     * Extra `node_modules/.bin` directories placed ahead of this package's own, so a caller
     * such as `blong-dev` keeps its bundled tools (tap, allure) preferred after the package's.
     */
    binPaths?: string[];
    /** Package directory to test. Defaults to the current working directory. */
    cwd?: string;
}

/**
 * Seconds a package's tap subprocess is given, passed to tap as `--timeout`.
 *
 * tap's default is 30 seconds, which is smaller than the *fixed* cost of an
 * integration entry point: `index.test.ts` loads the server and the browser platform
 * through the runtime before a single test runs, measured at 13.5s of a ~26s file in
 * `realm/blong-access`. On a cold CI runner that exceeded the default, and the file was
 * reported as `✖ timeout!` with every test inside it passing — the budget was too
 * small, and the report reads as a hung suite instead.
 *
 * Generous rather than tight because tap hands the same number to the child as its
 * per-test timeout, so this is the ceiling for a genuine hang rather than a budget a
 * suite is expected to approach (D-247, F-225). Override per run with an explicit
 * `--timeout`, which this default never shadows.
 *
 * Raised from 180s when the party suite's ACL matrices grew: the matrix probes the
 * gateway once per cell *after signing in as the row's viewer*, and a sign-in costs
 * about 2.4s, so a table of eight viewers is minutes of legitimate work rather than a
 * hang (D-362). The probes within a row already run concurrently — the ceiling tracks
 * the rows, which are serial by design.
 */
const TAP_TIMEOUT_SECONDS = 240;

/**
 * Run tap tests in the current working directory.
 *
 * Delegates to {@link runTap}, which keeps the full TAP stream in
 * `.ci-report/tests.tap`, writes the `.ci-report/report.json` contract used by
 * `blong-dev ci-report`, and prints only a compact failure view so the CI log
 * stays readable. Passing `--reporter=<name>` bypasses all of that and hands
 * stdio back to tap so its own reporters keep working.
 */
export async function runTest(args: string[], options: ITestRunOptions = {}): Promise<void> {
    const cwd = options.cwd ?? process.cwd();
    // A simulated server in a realm's `sim` layer binds a port in this process, and a
    // consuming package starts the same mock: the port has to be the package's own, or
    // two packages testing in parallel collide on it (@@D-694).
    const env = toolEnv(cwd, mockPortEnv(cwd), options.binPaths);

    // Fresh coverage output each run so tap V8 JSONs never accumulate.
    rmSync(join(cwd, '.tap', 'coverage'), {recursive: true, force: true});
    // The package's report is *not* wiped here: it holds one slice per runner, and a
    // package can run more than one in a cycle (`runTap` clears tap's own slice
    // before it starts). What used to be a blank wipe also deleted the published
    // Allure report and the package's trend history, which belong to the browser leg.

    // Explicit globs by default: tap's own discovery also matches non-test files
    // that merely live under a `test/` folder (Playwright specs, layer files).
    // A caller that passes its own glob keeps full control, which is how
    // `core/blong-chain` excludes its intentionally failing `examples/`.
    const hasOwnGlobs = args.some(arg => !arg.startsWith('-'));
    const globs = hasOwnGlobs ? [] : ['*.test.ts', '**/*.test.ts'];
    // An explicit `--timeout` wins: the default exists so an integration suite is not
    // judged against a budget smaller than its own startup, not to overrule a run that
    // says otherwise.
    const hasOwnTimeout = args.some(arg => arg === '--timeout' || arg.startsWith('--timeout='));
    const timeout = hasOwnTimeout ? [] : [`--timeout=${TAP_TIMEOUT_SECONDS}`];
    const exitCode = await runTap(
        [...globs, '--allow-incomplete-coverage', '--coverage-report=none', ...timeout, ...args],
        cwd,
        env,
    );

    // A package's Allure report is published here rather than by the run that wrote the
    // results: the results of every producer are merged into it, and this is the command
    // a handler-test run shares with the browser one. A package with no results at all
    // publishes nothing, which is what keeps this off the path of a suite that does not
    // report to Allure.
    const published = await publishAllureReport(cwd, {
        baseHistory: process.env['CI_BASE_HISTORY'],
        ...(options.binPaths ? {binPaths: options.binPaths} : {}),
    });
    if (published.published) {
        process.stdout.write(`# allure report: ${describeAllurePublish(published)}\n`);
    } else if (published.page) {
        process.stdout.write(`# report page: ${published.page} (no Allure results)\n`);
    }

    process.exitCode = exitCode;
}
