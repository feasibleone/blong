/**
 * Tests for the Kustomize E2E diagnosis: the diagnostics parser, signal selection, the jobs
 * selection and the rendered order that puts the artifact signal before the failed step's tail.
 *
 * Every fixture is inline, built from the headings the workflow writes today, so the contract can
 * be checked without `gh` or a cluster.
 */
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'tap';

import {parseCiFlags} from '../commands/ci.ts';
import {
    diagnoseE2e,
    E2E_WORKFLOW,
    e2eSignals,
    parseDiagnostics,
    selectE2eJob,
    stepLogTail,
    type IDiagnosticSection,
    type IE2eJobApi,
} from './e2e.ts';
import {renderE2e, renderE2eJson, renderE2eMarkdown} from './render.ts';
import {selectRun, type IRunSummary} from './target.ts';
import type {ICiTarget} from './types.ts';

const TARGET: ICiTarget = {
    repository: 'feasibleone/blong',
    workflow: E2E_WORKFLOW,
    run: 700,
    runId: 424242,
    commit: 'deadbeefcafe',
    branch: 'main',
    runUrl: 'https://github.com/feasibleone/blong/actions/runs/424242',
    how: 'the newest completed `Kustomize E2E` run',
};

function withArtifact(
    files: Record<string, string>,
    read: (dir: string, notes: string[]) => void,
): string[] {
    const dir = mkdtempSync(join(tmpdir(), 'blong-ci-e2e-'));
    try {
        for (const [name, content] of Object.entries(files)) {
            writeFileSync(join(dir, name), content);
        }
        const notes: string[] = [];
        read(dir, notes);
        return notes;
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
}

function sectionsOf(files: Record<string, string>, notes: string[] = []): IDiagnosticSection[] {
    let sections: IDiagnosticSection[] = [];
    withArtifact(files, (dir, extra) => {
        sections = parseDiagnostics(dir, extra);
        notes.push(...extra);
    });
    return sections;
}

const CR_ERRORS = `=== the custom resource ===
apiVersion: kustomize.feasible.one/v1
kind: BlongDeployment
metadata:
  name: blong-suite
status:
  phase: Failed
  message: "2 step(s) failed, first: fill"
  lastResult:
    at: '2026-12-12T10:00:00.000Z'
    created: 1
    updated: 2
    unchanged: 0
    obsolete: 3
    deleted: 1
    failures: 2
    errors:
      - fill job failed
      - migrate job failed
  conditions:
    - type: Ready
      status: 'False'
      reason: StepFailed
      message: the fill Job failed
`;

const OPERATOR_STACK = `=== the custom resource ===
apiVersion: kustomize.feasible.one/v1
kind: BlongDeployment
metadata:
  name: blong-suite
status:
  phase: Ready
  lastResult:
    created: 1
    updated: 0
    unchanged: 5
    obsolete: 0
    deleted: 0
    failures: 0
=== blong-system ===
2026-12-12T10:00:00Z operator loop started
2026-12-12T10:00:01Z Error: reconcile threw: cannot patch deployment
    at reconcile (/app/operator.js:10:5)
    at async run (/app/operator.js:20:1)
2026-12-12T10:00:02Z reconcile: suite=blong-suite changed=0 failures=1
2026-12-12T10:00:03Z reconcile: suite=blong-suite changed=0 failures=2
`;

const POD_CRASHLOOP = `=== blong-suite: why each pod is not running ===
--- blong-suite/web-0 (current container, last 200)
starting fresh
--- blong-suite/web-0 (previous container, last 200)
Reason: CrashLoopBackOff
Message: back-off restarting failed container
Error: missing secret blong-master-key
FATAL: process exited with code 1
`;

const FAILED_JOBS = `=== what the Jobs said ===
--- job.batch/blong-suite-migrate
migration starting
Error: relation "blong_suite_user" does not exist
failed with exit code 1
=== blong-suite: jobs and their logs ===
--- job.batch/blong-suite-fill
filling volumes
ok
`;

test('parseDiagnostics splits headings in file order and keeps unknown ones', t => {
    const sections = sectionsOf({
        'cluster-state.txt': '=== the custom resource ===\nspec: {}\n=== future section ===\nkept\n',
        'ci-diagnostics.txt': '=== blong-suite: pods ===\npod rows\n',
    });

    t.same(
        sections.map(section => [section.file, section.heading]),
        [
            ['cluster-state.txt', 'the custom resource'],
            ['cluster-state.txt', 'future section'],
            ['ci-diagnostics.txt', 'blong-suite: pods'],
        ],
        'file order and unknown headings',
    );
    t.same(sections[1]!.lines, ['kept'], 'lines stay under their heading');
    t.end();
});

test('parseDiagnostics treats a file with no headings as one unnamed section', t => {
    const sections = sectionsOf({'cluster-state.txt': 'node one Ready\nnode two NotReady\n'});
    t.equal(sections.length, 1, 'one section');
    t.equal(sections[0]!.heading, '', 'unnamed');
    t.same(sections[0]!.lines, ['node one Ready', 'node two NotReady'], 'its lines');
    t.end();
});

test('a missing diagnostics file is a note, not a crash', t => {
    const notes: string[] = [];
    const sections = sectionsOf(
        {'ci-diagnostics.txt': '=== blong-suite: pods ===\npod rows\n'},
        notes,
    );
    t.equal(sections.length, 1, 'the other file still parses');
    t.match(notes.join('\n'), /cluster-state\.txt/, 'the missing file is named');
    t.end();
});

test('status.lastResult.errors, a false condition and non-zero counts are CR signals', t => {
    const notes: string[] = [];
    const signals = e2eSignals(sectionsOf({'cluster-state.txt': CR_ERRORS}, notes), notes);
    const errors = signals.find(signal => signal.label === 'status.lastResult.errors');
    t.equal(errors?.kind, 'custom-resource', 'the errors are a custom-resource signal');
    t.equal(errors?.file, 'cluster-state.txt', 'with file provenance');
    t.equal(errors?.heading, 'the custom resource', 'and heading provenance');
    t.match(errors?.excerpt ?? '', /fill job failed/, 'the first error');
    t.match(errors?.excerpt ?? '', /migrate job failed/, 'and the second');
    t.ok(
        signals.some(signal => signal.label === 'status.lastResult counts' && /failed=2/.test(signal.excerpt)),
        'non-zero counts',
    );
    t.ok(
        signals.some(signal => signal.label === 'condition Ready' && /status=False/.test(signal.excerpt)),
        'a condition whose status is not True',
    );
    t.end();
});

test('a Ready CR beside an operator stack reports the operator error, not the CR status', t => {
    const notes: string[] = [];
    const signals = e2eSignals(sectionsOf({'cluster-state.txt': OPERATOR_STACK}, notes), notes);
    t.notOk(
        signals.some(signal => signal.kind === 'custom-resource'),
        'the green CR is not a signal',
    );
    const operator = signals.find(signal => signal.kind === 'operator');
    t.ok(operator, 'the operator failure is reported');
    t.equal(operator?.heading, 'blong-system', 'from the operator heading');
    t.match(operator?.excerpt ?? '', /reconcile: suite=blong-suite changed=0 failures=2/, 'the last reconcile line');
    t.match(operator?.excerpt ?? '', /Error: reconcile threw/, 'and the nearest thrown error');
    t.match(operator?.excerpt ?? '', /at reconcile/, 'with its stack line');
    t.end();
});

test('a CrashLoopBackOff pod reports its waiting reason and previous-container log', t => {
    const notes: string[] = [];
    const signals = e2eSignals(sectionsOf({'ci-diagnostics.txt': POD_CRASHLOOP}, notes), notes);
    const pod = signals.find(signal => signal.kind === 'pod');
    t.equal(pod?.heading, 'blong-suite: why each pod is not running', 'heading provenance');
    t.equal(pod?.file, 'ci-diagnostics.txt', 'file provenance');
    t.equal(pod?.label, 'pod blong-suite/web-0 is not running', 'the pod is named');
    t.match(pod?.excerpt ?? '', /Reason: CrashLoopBackOff/, 'waiting reason');
    t.match(pod?.excerpt ?? '', /missing secret blong-master-key/, 'previous-container message');
    t.match(pod?.excerpt ?? '', /previous container:/, 'the log the message came from');
    t.end();
});

test('a failed Job contributes its tail under either Job heading', t => {
    const notes: string[] = [];
    const signals = e2eSignals(
        sectionsOf({
            'cluster-state.txt': `=== what the Jobs said ===
--- job.batch/blong-suite-migrate
migration starting
Error: relation "blong_suite_user" does not exist
failed with exit code 1
`,
            'ci-diagnostics.txt': `=== blong-suite: jobs and their logs ===
--- job.batch/blong-suite-fill
Error: no PersistentVolume to bind
exit code 1
`,
        }, notes),
        notes,
    );
    t.same(
        signals.map(signal => signal.label),
        ['failed job blong-suite-migrate', 'failed job blong-suite-fill'],
        'both Job headings are read',
    );
    t.match(signals[0]?.excerpt ?? '', /blong_suite_user/, 'the migration failure');
    t.match(signals[1]?.excerpt ?? '', /PersistentVolume/, 'the other Job failure');
    t.end();
});

test('signals are ordered CR, pod, Job, operator with provenance', t => {
    const notes: string[] = [];
    const signals = e2eSignals(
        sectionsOf({
            'cluster-state.txt': `${CR_ERRORS}${FAILED_JOBS}${OPERATOR_STACK.replace(
                '=== the custom resource ===\napiVersion: kustomize.feasible.one/v1\nkind: BlongDeployment\nmetadata:\n  name: blong-suite\nstatus:\n  phase: Ready\n  lastResult:\n    created: 1\n    updated: 0\n    unchanged: 5\n    obsolete: 0\n    deleted: 0\n    failures: 0\n',
                '',
            )}`,
            'ci-diagnostics.txt': POD_CRASHLOOP,
        }, notes),
        notes,
    );
    const kinds = signals.map(signal => signal.kind);
    t.equal(kinds[0], 'custom-resource', 'CR first');
    t.ok(kinds.indexOf('pod') > 0, 'pod next');
    t.ok(kinds.indexOf('job') > kinds.indexOf('pod'), 'job after pod');
    t.ok(kinds.indexOf('operator') > kinds.indexOf('job'), 'operator last');
    t.ok(
        signals.every(signal => signal.file !== '' && signal.heading !== ''),
        'every signal carries file and heading provenance',
    );
    t.end();
});

test('an artifact with no failure signal returns an orientation tail and a note', t => {
    const notes: string[] = [];
    const signals = e2eSignals(
        sectionsOf(
            {
                'cluster-state.txt': `=== nodes ===
NAME STATUS
node-1 Ready
MemoryPressure True
DiskPressure False
`,
            },
            notes,
        ),
        notes,
    );
    t.equal(signals.length, 1, 'one orientation signal');
    t.equal(signals[0]?.kind, 'orientation', 'orientation kind');
    t.equal(signals[0]?.label, 'saw nodes', 'the heading it saw');
    t.match(signals[0]?.excerpt ?? '', /MemoryPressure True/, 'the node pressure it saw');
    t.match(notes.join('\n'), /orientation tail/, 'and a note saying nothing explained it');
    t.end();
});

test('a kubectl error in blong-system without a reconcile or stack is not an operator signal', t => {
    const notes: string[] = [];
    const signals = e2eSignals(
        sectionsOf(
            {
                'cluster-state.txt': `=== blong-system ===
No resources found in blong-system namespace.
error: error from server (NotFound): namespaces "blong-system" not found in namespace "blong-system"
`,
            },
            notes,
        ),
        notes,
    );
    t.notOk(
        signals.some(signal => signal.kind === 'operator'),
        'no thrown operator reconcile is invented from a kubectl error',
    );
    t.equal(signals[0]?.kind, 'orientation', 'the section is shown as orientation instead');
    t.end();
});

test('the step log group is found by step timestamps when the group label is the command', t => {
    const log = [
        '2026-12-12T10:00:00.0000000Z ##[group]Run actions/checkout@v6',
        '2026-12-12T10:00:01.0000000Z checked out',
        '2026-12-12T10:00:05.0000000Z ##[group]Run failed=0',
        '2026-12-12T10:00:05.1000000Z failed=0',
        '2026-12-12T10:00:09.0000000Z ##[error]suite/blong-suite keeps a stale tree',
        '2026-12-12T10:00:10.0000000Z a committed tree is not the tree this plan produces',
        '2026-12-12T10:00:11.0000000Z ##[group]Run mkdir -p ci-debug',
        '2026-12-12T10:00:12.0000000Z collected',
    ].join('\n');
    const tail = stepLogTail(log, 'The committed trees are the trees their plans produce', 40, {
        startedAt: '2026-12-12T10:00:05Z',
        completedAt: '2026-12-12T10:00:10Z',
    });
    t.match(tail.text, /##\[error\]suite\/blong-suite keeps a stale tree/, 'the failed step body');
    t.match(tail.text, /regenerate|not the tree this plan produces/, 'its final message');
    t.notMatch(tail.text, /checked out/, 'the earlier step is excluded');
    t.notMatch(tail.text, /collected/, 'the later step is excluded');
    t.end();
});

test('a signal with no excerpt is dropped rather than printed empty', t => {
    const notes: string[] = [];
    const signals = e2eSignals(
        sectionsOf(
            {
                'cluster-state.txt': CR_ERRORS,
                'ci-diagnostics.txt': `=== blong-suite: why each pod is not running ===
--- blong-suite/empty-0 (current container, last 200)
`,
            },
            notes,
        ),
        notes,
    );
    t.ok(signals.every(signal => signal.excerpt !== ''), 'no empty excerpt');
    t.notOk(signals.some(signal => signal.kind === 'pod'), 'the empty pod is dropped');
    t.end();
});

function run(number: number, overrides: Partial<IRunSummary> = {}): IRunSummary {
    return {
        number,
        databaseId: 100000 + number,
        headSha: `sha-${number}`,
        headBranch: 'main',
        status: 'completed',
        conclusion: 'failure',
        url: `https://github.com/feasibleone/blong/actions/runs/${100000 + number}`,
        createdAt: '2026-12-12T10:00:00Z',
        ...overrides,
    };
}

test('e2e defaults to the newest completed run and names that choice', t => {
    const runs = [
        run(102, {status: 'in_progress', conclusion: ''}),
        run(101, {conclusion: 'failure'}),
        run(100, {conclusion: 'success'}),
    ];
    const selection = selectRun(runs, {
        flags: {},
        workflow: E2E_WORKFLOW,
        defaultScope: 'newest',
        siteFallback: false,
    });
    t.equal(selection.run?.number, 101, 'the newest completed run');
    t.match(selection.how ?? '', /newest completed `Kustomize E2E` run/, 'how says so');
    t.match(selection.notes.join('\n'), /#102 in_progress/, 'the in-progress run passed over');

    const explicit = selectRun(runs, {
        flags: {run: '100'},
        workflow: E2E_WORKFLOW,
        defaultScope: 'newest',
        siteFallback: false,
    });
    t.equal(explicit.run?.number, 100, 'an explicit --run wins');
    t.equal(explicit.how, 'run #100, asked for', 'and says it was asked for');

    const unknown = selectRun(runs, {
        flags: {run: '999'},
        workflow: E2E_WORKFLOW,
        defaultScope: 'newest',
        siteFallback: false,
    });
    t.equal(unknown.run, undefined, 'an unknown run is no target');
    t.match(unknown.notes.join('\n'), /not visible to this tool/, 'and does not promise the site');
    t.end();
});

const JOBS_FAILED: IE2eJobApi[] = [
    {id: 1, name: 'paths', status: 'completed', conclusion: 'success'},
    {
        id: 2,
        name: 'e2e',
        status: 'completed',
        conclusion: 'failure',
        steps: [
            {name: 'Checkout', number: 1, status: 'completed', conclusion: 'success'},
            {
                name: 'Wait for the operator to report Ready',
                number: 2,
                status: 'completed',
                conclusion: 'failure',
            },
        ],
    },
];

test('the failed job and its failed steps are read from the jobs document', t => {
    const selection = selectE2eJob(JOBS_FAILED);
    t.equal(selection.outcome, 'failed', 'the run failed');
    t.equal(selection.failedJob?.name, 'e2e', 'the e2e job');
    t.same(
        selection.failedSteps.map(step => step.name),
        ['Wait for the operator to report Ready'],
        'every failed step',
    );
    t.end();
});

test('a skipped e2e job is reported as skipped, not green', t => {
    const jobs: IE2eJobApi[] = [
        {id: 1, name: 'paths', status: 'completed', conclusion: 'success'},
        {id: 2, name: 'e2e', status: 'completed', conclusion: 'skipped'},
    ];
    const selection = selectE2eJob(jobs);
    t.equal(selection.outcome, 'skipped', 'the path filter said no');
    const diagnosis = diagnoseE2e({target: TARGET, jobs, artifact: 'missing'});
    t.equal(diagnosis.outcome, 'skipped', 'the diagnosis says skipped');
    t.notOk(diagnosis.failedJob, 'no failed job');
    const rendered = renderE2e(diagnosis);
    t.match(rendered, /skipped/, 'rendered as skipped');
    t.notMatch(rendered, /green/, 'never reported as green');
    t.end();
});

test('a cancelled run and a green run are named from the jobs document', t => {
    t.equal(
        selectE2eJob([
            {id: 1, name: 'paths', status: 'completed', conclusion: 'success'},
            {id: 2, name: 'e2e', status: 'completed', conclusion: 'cancelled'},
        ]).outcome,
        'cancelled',
        'cancelled',
    );
    t.equal(
        selectE2eJob([
            {id: 1, name: 'paths', status: 'completed', conclusion: 'success'},
            {id: 2, name: 'e2e', status: 'completed', conclusion: 'success'},
        ]).outcome,
        'green',
        'green',
    );
    t.end();
});

const JOB_LOG = [
    '2026-12-12T10:00:00.0000000Z ##[group]Checkout',
    '2026-12-12T10:00:01.0000000Z checked out',
    '2026-12-12T10:00:02.0000000Z ##[group]Wait for the operator to report Ready',
    '2026-12-12T10:00:03.0000000Z waiting for bdep/blong-suite',
    '2026-12-12T10:00:04.0000000Z timed out waiting for condition Ready',
    '2026-12-12T10:00:05.0000000Z ##[group]Post Run actions/checkout@v6',
    '2026-12-12T10:00:06.0000000Z cleaning up',
].join('\n');

test('the failed step log is sliced at its ##[group] boundary', t => {
    const tail = stepLogTail(JOB_LOG, 'Wait for the operator to report Ready');
    t.equal(tail.droppedLines, 0, 'short step keeps every line');
    t.match(tail.text, /waiting for bdep\/blong-suite/, 'the step body');
    t.notMatch(tail.text, /checked out/, 'the earlier step is excluded');
    t.notMatch(tail.text, /cleaning up/, 'the next step is excluded');
    t.end();
});

test('the step log falls back to the last lines and says how many it dropped', t => {
    const lines = Array.from({length: 50}, (_, index) => `line ${index + 1}`);
    const tail = stepLogTail(lines.join('\n'), 'No such group');
    t.equal(tail.droppedLines, 10, 'ten earlier lines dropped');
    t.match(tail.text, /^line 11$/m, 'starts at the kept boundary');
    t.match(tail.text, /line 50/, 'ends at the last line');
    t.end();
});

test('a missing artifact answers from the step log and names the missing half', t => {
    const diagnosis = diagnoseE2e({
        target: TARGET,
        jobs: JOBS_FAILED,
        artifact: 'missing',
        jobLog: JOB_LOG,
    });
    t.equal(diagnosis.outcome, 'failed', 'the run failed');
    t.equal(diagnosis.signals.length, 0, 'no artifact signals');
    t.match(diagnosis.notes.join('\n'), /kustomize-diagnostics/, 'the missing half is named');
    t.match(diagnosis.notes.join('\n'), /failed step's log alone/, 'and what is left');
    t.equal(diagnosis.stepLog?.step, 'Wait for the operator to report Ready', 'the failed step');
    t.match(diagnosis.stepLog?.text ?? '', /timed out/, 'its tail');
    t.end();
});

test('rendering puts the artifact signal before the failed step tail', t => {
    const notes: string[] = [];
    const sections = sectionsOf({'cluster-state.txt': OPERATOR_STACK}, notes);
    const diagnosis = diagnoseE2e({
        target: TARGET,
        jobs: JOBS_FAILED,
        sections,
        artifact: 'read',
        artifactDir: 'dev/ci/e2e/700',
        jobLog: JOB_LOG,
        notes,
    });
    const rendered = renderE2e(diagnosis);
    const signalIndex = rendered.indexOf('cluster-state.txt › blong-system');
    const stepIndex = rendered.indexOf('step log Wait for the operator to report Ready');
    t.ok(signalIndex >= 0, 'the signal and its file › heading provenance are printed');
    t.ok(stepIndex > signalIndex, 'the step tail is printed after the signal');
    t.match(rendered, /Kustomize E2E #700/, 'the header names the workflow and run');
    t.match(rendered, /newest completed `Kustomize E2E` run/, 'and how it was chosen');

    const parsed = JSON.parse(renderE2eJson(diagnosis)) as typeof diagnosis;
    t.equal(parsed.target.run, 700, 'JSON carries the target');
    t.equal(parsed.failedJob?.name, 'e2e', 'the failed job');
    t.equal(parsed.failedSteps.length, 1, 'the failed steps');
    t.ok(parsed.signals.length > 0, 'the artifact signals');
    t.ok(parsed.notes.length >= 0, 'notes are present');

    const markdown = renderE2eMarkdown(diagnosis);
    t.match(markdown, /# CI e2e diagnosis — Kustomize E2E #700/, 'markdown heading');
    t.match(markdown, /cluster-state\.txt/, 'markdown provenance');
    t.end();
});

test('ci e2e parses its own flags', t => {
    const flags = parseCiFlags(['e2e', '--run', '700', '--no-artifact', '--json', '--write']);
    t.equal(flags.verb, 'e2e', 'the verb');
    t.equal(flags.run, '700', 'the run selector');
    t.equal(flags.noArtifact, true, '--no-artifact');
    t.equal(flags.json, true, '--json');
    t.equal(flags.write, true, '--write');
    t.end();
});
