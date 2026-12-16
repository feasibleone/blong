/**
 * Tests for the Allure merge a package publishes.
 *
 * The `allure` binary is stubbed: what is checked here is what this tool does around it —
 * staging every producer's results into one directory, moving the trace archives out of
 * the single-file report, handing Allure the package's history slice, and copying the
 * generated report into the published directory without touching what is already there.
 */

import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    rmSync,
    utimesSync,
    writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, beforeEach, test} from 'tap';

import {ALLURE_PUBLISH_DIR, publishAllureReport} from './allurePublish.ts';
import {packageName} from './reportPaths.ts';

/**
 * This file tests the self-contained layout: a bundle beside the page.
 *
 * CI runs the suite with the shared-bundle variables set, because the workflow publishes one copy
 * for every report (@@D-563). A test that inherited them would describe a layout it does not
 * assert — which is how build #627 went red the run after they were added (@@F-551). The test
 * states its own environment and restores what it found.
 */
const SHARED_BUNDLE = ['BLONG_ALLURE_MAIN_URL', 'BLONG_ALLURE_MAIN_DIR'] as const;
let savedEnvironment: Array<string | undefined> = [];

beforeEach(() => {
    savedEnvironment = SHARED_BUNDLE.map(name => process.env[name]);
    for (const name of SHARED_BUNDLE) delete process.env[name];
});

afterEach(() => {
    SHARED_BUNDLE.forEach((name, index) => {
        const value = savedEnvironment[index];
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
    });
});

/** A package directory with the results one or more producers left behind. */
function packageWith(resultsDirs: Record<string, string[]>): string {
    const cwd = mkdtempSync(join(tmpdir(), 'blong-allure-merge-'));
    for (const [dir, entries] of Object.entries(resultsDirs)) {
        mkdirSync(join(cwd, dir), {recursive: true});
        for (const entry of entries) writeFileSync(join(cwd, dir, entry), entry);
    }
    return cwd;
}

/** A stubbed `allure` that writes what a successful run would have written. */
function stubAllure(): {
    calls: string[][];
    /** What the staged results directory held, as Allure saw it. */
    staged: string[][];
    run: (command: string, args: string[], cwd: string) => Promise<number>;
} {
    const calls: string[][] = [];
    const staged: string[][] = [];
    // The shape Allure writes: the whole application as a base64 `data:` URL in the page.
    const bundle = Buffer.from('console.log("allure main");\n');
    const page =
        '<!doctype html><html><body>' +
        `<script   src="data:text/javascript;base64,${bundle.toString('base64')}"></script>` +
        '</body></html>';
    return {
        calls,
        staged,
        run: async (_command, args, _cwd) => {
            calls.push(args);
            const out = args[args.indexOf('-o') + 1];
            staged.push(readdirSync(args[args.length - 1]));
            mkdirSync(join(out), {recursive: true});
            writeFileSync(join(out, 'index.html'), page);
            writeFileSync(join(out, 'summary.json'), '{}');
            return 0;
        },
    };
}

test('publishAllureReport merges every producer into one report', async t => {
    const cwd = packageWith({
        'allure-results': ['browser-result.json', 'pw-attachment.zip'],
        'allure-results-tap': ['handler-result.json'],
    });
    const allure = stubAllure();

    const published = await publishAllureReport(cwd, {run: allure.run, baseHistory: ''});

    t.equal(published.published, true, 'a report was published');
    t.equal(published.producers, 2, 'both producers went into it');
    t.equal(published.reportDir, ALLURE_PUBLISH_DIR);

    // Everything Allure was asked to render, in one staging directory.
    const staged = allure.staged[0];
    t.same(
        [...staged].sort(),
        ['browser-result.json', 'handler-result.json'],
        'both producers results are in the one directory Allure renders',
    );

    // The trace archive is kept beside the report, not inlined into it.
    t.ok(
        existsSync(join(cwd, '.ci-report', 'publish', 'traces', 'pw-attachment.zip')),
        'the trace archive moved to the published directory',
    );
    t.equal(
        staged.includes('pw-attachment.zip'),
        false,
        'and out of what the single-file report embeds',
    );

    // One report per package, with the package history slice handed to Allure.
    const args = allure.calls[0];
    t.equal(args[0], 'awesome');
    t.ok(args.includes('--single-file'), 'the published report is a single file');
    t.equal(args[args.indexOf('--history-path') + 1], join(cwd, '.ci-report', 'history.jsonl'));
    const publishedPage = join(cwd, '.ci-report', 'publish', 'index.html');
    t.ok(existsSync(publishedPage), 'the report was published');

    // The application bundle is the same in every report, so it is not inlined: the page
    // references a content-addressed file beside it, which the reports repository
    // deduplicates across packages and runs (@@D-563).
    const page = readFileSync(publishedPage, 'utf8');
    t.equal(page.includes('data:text/javascript'), false, 'the bundle is not inlined');
    t.match(page, /src="\.\/allure-main-[0-9a-f]{16}\.js"/, 'the page points at a file beside it');
    t.ok(published.mainBundle, 'the result names the bundle the page loads');
    t.ok(
        existsSync(join(cwd, '.ci-report', 'publish', published.mainBundle!)),
        'and the bundle is published with it',
    );
    t.ok((published.savedBytes ?? 0) > 0, 'the page is smaller than Allure wrote it');
    t.equal(
        existsSync(join(cwd, '.ci-report', '.allure-merge')),
        false,
        'the staging directory is not left behind',
    );

    rmSync(cwd, {recursive: true, force: true});
});

test('publishAllureReport leaves a package with no results alone', async t => {
    const cwd = packageWith({});
    const allure = stubAllure();

    const published = await publishAllureReport(cwd, {run: allure.run});

    t.equal(published.published, false, 'nothing to publish');
    t.equal(allure.calls.length, 0, 'Allure is not invoked');
    t.equal(existsSync(join(cwd, '.ci-report')), false, 'and nothing is created for it');

    rmSync(cwd, {recursive: true, force: true});
});

test('publishAllureReport publishes the page of a package that never reached Allure', async t => {
    // The ordinary shape of a plain unit-test package: tap wrote the report, no
    // producer wrote Allure results, and the CI summary still links its row.
    const cwd = packageWith({});
    mkdirSync(join(cwd, '.ci-report'), {recursive: true});
    writeFileSync(
        join(cwd, '.ci-report', 'report.json'),
        JSON.stringify({
            schema: 1,
            package: packageName(cwd),
            path: 'tools/blong-dev',
            status: 'passed',
            counts: {total: 1, passed: 1, failed: 0, flaky: 0, skipped: 0, todo: 0},
            generatedAt: '2026-10-01T10:00:00.000Z',
            runs: [
                {
                    runner: 'tap',
                    status: 'passed',
                    counts: {total: 1, passed: 1, failed: 0, flaky: 0, skipped: 0, todo: 0},
                    generatedAt: '2026-10-01T10:00:00.000Z',
                    suites: [],
                },
            ],
        }),
    );
    const allure = stubAllure();

    const published = await publishAllureReport(cwd, {run: allure.run});

    t.equal(published.published, false, 'there is no Allure report');
    t.equal(allure.calls.length, 0, 'Allure is not invoked');
    t.equal(
        published.page,
        join('.ci-report', 'publish', 'index.html'),
        'the page is the published report',
    );
    const page = readFileSync(join(cwd, '.ci-report', 'publish', 'index.html'), 'utf8');
    t.match(page, /1 passed, 0 failed \(1 total\)/, 'and carries the report it was rendered from');

    rmSync(cwd, {recursive: true, force: true});
});

test('publishAllureReport regenerates only for results written since the last report', async t => {
    const cwd = packageWith({'allure-results': ['browser-result.json']});
    const allure = stubAllure();

    const first = await publishAllureReport(cwd, {run: allure.run});
    t.equal(first.published, true, 'the first run publishes');
    t.equal(allure.calls.length, 1);

    // The results are older than the report: no producer has run since, which is the
    // ordinary state of every package that keeps a browser report around.
    const past = new Date(Date.now() - 3_600_000);
    utimesSync(join(cwd, 'allure-results', 'browser-result.json'), past, past);

    const second = await publishAllureReport(cwd, {run: allure.run});
    t.equal(second.published, false, 'a leftover result does not regenerate a report');
    t.equal(allure.calls.length, 1, 'Allure is not invoked a second time');

    // A producer writing after the report is what asks for it again. The write is dated
    // forward so the comparison does not depend on both happening inside one millisecond.
    const fresh = join(cwd, 'allure-results', 'second-result.json');
    writeFileSync(fresh, 'second');
    const ahead = new Date(Date.now() + 1000);
    utimesSync(fresh, ahead, ahead);
    const third = await publishAllureReport(cwd, {run: allure.run});
    t.equal(third.published, true, 'fresh results are merged');
    t.equal(allure.calls.length, 2);

    rmSync(cwd, {recursive: true, force: true});
});

test('a trace attachment is linked to the viewer through the published URL', async t => {
    const cwd = packageWith({'allure-results': []});
    const trace = 'aaaa1111-2222-3333-4444-555555555555-attachment.zip';
    writeFileSync(
        join(cwd, 'allure-results', 'aaaa-result.json'),
        JSON.stringify({
            name: 'opens the roles tab',
            attachments: [
                {name: 'trace', source: trace, type: 'application/vnd.allure.playwright-trace'},
            ],
        }),
    );
    writeFileSync(join(cwd, 'allure-results', trace), 'zip');

    // The workflow resolves these before the tests run, which is what lets a package
    // publish a link to where its own traces will land.
    const previous = [process.env['GITHUB_WORKFLOW'], process.env['GITHUB_RUN_NUMBER']];
    process.env['GITHUB_WORKFLOW'] = 'Build';
    process.env['GITHUB_RUN_NUMBER'] = '551';
    t.teardown(() => {
        process.env['GITHUB_WORKFLOW'] = previous[0];
        process.env['GITHUB_RUN_NUMBER'] = previous[1];
    });

    let linked: unknown;
    await publishAllureReport(cwd, {
        base: 'https://example.test/blong-ci',
        run: async (_command, args) => {
            const staged = JSON.parse(
                readFileSync(join(args[args.length - 1], 'aaaa-result.json'), 'utf8'),
            ) as {links?: unknown};
            linked = staged.links;
            return 0;
        },
    });

    t.same(
        linked,
        [
            {
                name: 'Open in trace.playwright.dev',
                type: 'trace',
                url:
                    'https://trace.playwright.dev/?trace=' +
                    encodeURIComponent(
                        `https://example.test/blong-ci/${packageName(cwd)}/Build/551/traces/${trace}`,
                    ),
            },
        ],
        'the staged result points at the viewer for the published archive',
    );
    rmSync(cwd, {recursive: true, force: true});
});
