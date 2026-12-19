/**
 * Tests for the page a package publishes when it has no Allure report.
 *
 * What matters about the page is that it answers two questions a reader of the CI
 * summary asks after clicking the link — how many tests failed, and which ones — for a
 * package whose report never reached Allure (T-155). It is rendered from the same
 * `report.json` the aggregate report reads, so these tests pin the rendering, not the
 * data: the counts line, the failing tests, the runner split of a two-run package, and
 * the escaping of a test name or file that carries HTML.
 */

import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'tap';

import {
    PACKAGE_SUMMARY_FILE,
    PACKAGE_SUMMARY_PATH,
    parsePackageSummary,
    renderPackagePage,
    summaryOf,
    writePackagePage,
    writePackageSummary,
} from './packagePage.ts';
import type {IReport} from './reportTypes.ts';

/** A tap-only report with one failing and one passing test, plus an HTML-heavy name. */
function reportOf(overrides: Partial<IReport> = {}): IReport {
    return {
        schema: 1,
        package: 'blong-lib',
        path: 'core/blong-lib',
        status: 'failed',
        counts: {total: 2, passed: 1, failed: 1, flaky: 0, skipped: 0, todo: 0},
        generatedAt: '2026-10-01T10:00:00.000Z',
        runs: [
            {
                runner: 'tap',
                status: 'failed',
                counts: {total: 2, passed: 1, failed: 1, flaky: 0, skipped: 0, todo: 0},
                durationMs: 1200,
                generatedAt: '2026-10-01T10:00:00.000Z',
                suites: [
                    {
                        name: 'sum',
                        status: 'failed',
                        counts: {total: 2, passed: 1, failed: 1, flaky: 0, skipped: 0, todo: 0},
                        tests: [
                            {name: 'adds two numbers', status: 'passed', durationMs: 5},
                            {
                                name: '<sum & co>',
                                status: 'failed',
                                durationMs: 1195,
                                file: 'src/sum.test.ts',
                                line: 42,
                                message: 'not ok',
                            },
                        ],
                    },
                ],
            },
        ],
        ...overrides,
    };
}

test('renderPackagePage carries the package, its counts and its failures', async t => {
    const html = renderPackagePage(reportOf());

    t.match(html, /^<!doctype html>/, 'a whole document, not a fragment');
    t.match(html, /<title>blong-lib — test report<\/title>/, 'the title names the package');
    t.match(
        html,
        /blong-lib ❌ 1 passed, 1 failed \(2 total\) · 1\.2s/,
        'the heading is the result',
    );
    t.match(html, /Failing tests \(1\)/, 'the failing tests are their own table');
    t.match(html, /<code>src\/sum\.test\.ts:42<\/code>/, 'a failure points at its file and line');
    t.notMatch(html, /Runners \(/, 'a single-run package says it in the heading');
    t.match(html, /All suites \(1\)/, 'every suite is folded away below');
    t.end();
});

test('renderPackagePage escapes what a test name or path may hold', async t => {
    const html = renderPackagePage(reportOf());

    t.match(html, /&lt;sum &amp; co&gt;/, 'the test name is escaped');
    t.notMatch(html, /<sum & co>/, 'and does not reach the document as markup');
    t.end();
});

test('renderPackagePage names each runner of a two-run package', async t => {
    const report = reportOf();
    const playwright = structuredClone(report.runs[0]!);
    playwright.runner = 'playwright';
    playwright.counts = {total: 3, passed: 3, failed: 0, flaky: 0, skipped: 0, todo: 0};
    playwright.status = 'passed';
    report.runs = [report.runs[0]!, playwright];
    report.counts = {total: 5, passed: 4, failed: 1, flaky: 0, skipped: 0, todo: 0};

    const html = renderPackagePage(report);

    t.match(html, /Runners \(2\)/, 'both runners are listed');
    t.match(html, /<td>playwright<\/td><td>✅<\/td>/, 'each run carries its own result');
    t.match(html, /<th>Runner<\/th><th>Status<\/th><th>Test<\/th>/, 'failures name their runner');
    t.end();
});

test('writePackagePage renders the report.json the runner left', async t => {
    const cwd = mkdtempSync(join(tmpdir(), 'blong-package-page-'));
    mkdirSync(join(cwd, '.ci-report'), {recursive: true});
    writeFileSync(join(cwd, '.ci-report', 'report.json'), JSON.stringify(reportOf()));

    const result = writePackagePage(cwd);

    t.equal(result.written, true, 'the page was written');
    t.equal(result.path, '.ci-report/publish/index.html', 'at the published path');
    const page = readFileSync(join(cwd, '.ci-report', 'publish', 'index.html'), 'utf8');
    t.match(page, /blong-lib ❌/, 'and carries the package result');

    rmSync(cwd, {recursive: true, force: true});
    t.end();
});

test('renderPackagePage reports the tests, and what the run waited for', async t => {
    const timed = reportOf();
    const html = renderPackagePage(reportOf({runs: [{...timed.runs[0], durationMs: 522_559}]}));

    t.match(html, /of tests/, 'the heading says whose time the figure is');
    t.match(
        html,
        /8m 41s outside them/,
        'and names what the run waited for beside it, rather than adding it to the tests',
    );
    t.end();
});

test('the page carries the summary a tool reads, and the heading it falls back to', async t => {
    const report = reportOf();
    const html = renderPackagePage(report);

    const embedded = parsePackageSummary(html);
    t.equal(embedded?.package, 'blong-lib', 'the package');
    t.equal(embedded?.status, 'failed', 'the verdict');
    t.same(embedded?.counts, report.counts, 'the counts');
    t.equal(embedded?.testsMs, 1200, 'the tests time a tool can compare with another run');
    t.equal(embedded?.runs[0]?.runner, 'tap', 'and the legs, so a tool can name the failing one');
    t.end();
});

test('a page published before the summary block is read from its heading', t => {
    const older = `<!doctype html><html><body>
<h1>blong-cli ❌ 11 passed, 1 failed (12 total) · 1m 10s of tests (22s outside them)</h1>
</body></html>`;

    const parsed = parsePackageSummary(older);
    t.equal(parsed?.package, 'blong-cli', 'the package is the first word');
    t.equal(parsed?.status, 'failed', 'the icon is the verdict');
    t.same(
        parsed?.counts,
        {passed: 11, failed: 1, flaky: 0, skipped: 0, todo: 0, total: 12},
        'the counts are read from the same line a person reads',
    );
    t.equal(parsed?.testsMs, 70_000, 'and `1m 10s` is 70000ms');
    t.equal(parsed?.outsideTestsMs, 22_000, 'with the wait beside it');
    t.same(parsed?.runs, [], 'no legs, since the heading does not carry them');

    t.equal(
        parsePackageSummary('<html><body>nothing to read</body></html>'),
        undefined,
        'and a page with no heading yields nothing',
    );
    t.end();
});

test('a green heading parses as cleanly as a red one', t => {
    const green = parsePackageSummary(
        '<h1>blong-lib ✅ 12 passed, 0 failed, 1 flaky, 2 skipped (15 total) · 340ms of tests</h1>',
    );

    t.equal(green?.status, 'passed', 'the verdict');
    t.same(
        green?.counts,
        {passed: 12, failed: 0, flaky: 1, skipped: 2, todo: 0, total: 15},
        'every count the renderer can write',
    );
    t.equal(green?.testsMs, 340, 'a sub-second duration');
    t.end();
});

test('writePackageSummary publishes the document a tool reads without parsing HTML', async t => {
    const cwd = mkdtempSync(join(tmpdir(), 'blong-package-summary-'));
    try {
        mkdirSync(join(cwd, '.ci-report'), {recursive: true});
        writeFileSync(join(cwd, '.ci-report', 'report.json'), JSON.stringify(reportOf()));

        const written = writePackageSummary(cwd);
        const published = JSON.parse(
            readFileSync(join(cwd, '.ci-report', 'publish', PACKAGE_SUMMARY_FILE), 'utf8'),
        ) as unknown;

        t.equal(written.written, true, 'the summary is written');
        t.equal(written.path, PACKAGE_SUMMARY_PATH, 'at the path a tool fetches');
        t.same(published, summaryOf(reportOf()), 'and holds what the page embeds');
    } finally {
        rmSync(cwd, {recursive: true, force: true});
    }
    t.end();
});

test('writePackagePage writes nothing for a package with no report', async t => {
    const cwd = mkdtempSync(join(tmpdir(), 'blong-package-page-'));

    const result = writePackagePage(cwd);

    t.equal(result.written, false, 'nothing to render');
    t.equal(existsSync(join(cwd, '.ci-report')), false, 'and no directory is created');

    rmSync(cwd, {recursive: true, force: true});
    t.end();
});

test('parsePackageSummary strips nested and unclosed tags completely', t => {
    const nested = parsePackageSummary(
        '<h1>pkg-a ✅ 1 passed, 0 failed (1 total) · 10ms of tests <scr<script>ipt></h1>',
    );
    t.equal(nested?.package, 'pkg-a', 'the heading still parses');
    t.equal(nested?.testsMs, 10, 'and the duration is still read');
    const unclosed = parsePackageSummary(
        '<h1>pkg-a ✅ 1 passed, 0 failed (1 total) · 10ms of tests <script</h1>',
    );
    t.equal(unclosed?.package, 'pkg-a', 'an unclosed trailing tag drops its own text');
    t.equal(unclosed?.testsMs, 10, 'without disturbing the counts');
    const long = parsePackageSummary(`<h1>${'<'.repeat(3000)}</h1>`);
    t.equal(long, undefined, 'a long tag run returns without matching');
    t.end();
});
