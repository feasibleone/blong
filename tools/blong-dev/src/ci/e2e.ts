/**
 * Diagnosing a `Kustomize E2E` run: the reason first, the failed step second.
 *
 * The artifact is read before the failed step's log because the reason lives there — the CR's own
 * errors, a pod that is not running, a failed Job, or the operator's thrown reconcile — while the
 * step log only names the command that gave up (@@D-1187). The answer is a list of signals with
 * provenance, never one invented verdict (@@D-1190), and GitHub is required because the reports
 * site publishes neither half of this workflow (@@D-1191).
 */

import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {parse as parseYaml} from 'yaml';

import type {
    E2eArtifactState,
    E2eOutcome,
    E2eSignalKind,
    ICiTarget,
    IE2eDiagnosis,
    IE2eJobInfo,
    IE2eSignal,
    IE2eStepInfo,
    IE2eStepLog,
} from './types.ts';

/** The workflow whose runs this verb diagnoses. */
export const E2E_WORKFLOW = 'Kustomize E2E';

/** The artifact the workflow uploads only when a step failed. */
export const E2E_ARTIFACT = 'kustomize-diagnostics';

/** The file `--write` stamps, kept separate from `ci failures`' `ci-diagnosis.md`. */
export const E2E_DIAGNOSIS_FILE = 'ci-e2e-diagnosis.md';

/** The files inside the artifact, in the order the workflow collects them. */
export const DIAGNOSTIC_FILES = ['cluster-state.txt', 'ci-diagnostics.txt'] as const;

/** How many lines a signal excerpt keeps, matching `ci/evidence.ts`'s stderr cap. */
const MAX_SIGNAL_LINES = 20;

/** Longest line a signal excerpt keeps. */
const MAX_SIGNAL_CHARS = 240;

/** How many lines of the failed step's log the reader keeps. */
export const MAX_STEP_LOG_LINES = 40;

/** One named section of a diagnostics file. */
export interface IDiagnosticSection {
    file: string;
    heading: string;
    lines: string[];
}

const HEADING = /^\s*===\s*(.*?)\s*===\s*$/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z ?/;

/** One line, trimmed at the end and capped so a diff cannot fill the answer. */
function cappedLine(line: string): string {
    const trimmed = line.replace(/\s+$/, '');
    return trimmed.length > MAX_SIGNAL_CHARS
        ? `${trimmed.slice(0, MAX_SIGNAL_CHARS - 1)}…`
        : trimmed;
}

/** The last lines of an excerpt, with a marker saying how many earlier ones were dropped. */
function tailExcerpt(lines: readonly string[], maxLines = MAX_SIGNAL_LINES): string {
    let trimmed = lines.map(cappedLine);
    while (trimmed.length > 0 && trimmed[0]?.trim() === '') trimmed.shift();
    while (trimmed.length > 0 && trimmed.at(-1)?.trim() === '') trimmed.pop();
    if (trimmed.length === 0) return '';
    const dropped = trimmed.length > maxLines ? trimmed.length - maxLines : 0;
    const kept = dropped > 0 ? trimmed.slice(trimmed.length - maxLines) : trimmed;
    const body = kept.join('\n');
    return dropped > 0 ? `… ${dropped} earlier line(s)\n${body}` : body;
}

function parseFileSections(file: string, content: string): IDiagnosticSection[] {
    const sections: IDiagnosticSection[] = [];
    let current: IDiagnosticSection | undefined;
    for (const line of content.split(/\r?\n/)) {
        const heading = HEADING.exec(line);
        if (heading) {
            if (current) sections.push(current);
            current = {file, heading: heading[1]!.trim(), lines: []};
            continue;
        }
        if (!current) {
            if (line.trim() === '') continue;
            current = {file, heading: '', lines: []};
        }
        current.lines.push(line);
    }
    if (current) sections.push(current);
    for (const section of sections) {
        while (section.lines.length > 0 && section.lines.at(-1)?.trim() === '') {
            section.lines.pop();
        }
    }
    return sections.filter(section => section.heading !== '' || section.lines.length > 0);
}

/**
 * Split the diagnostics artifact into named sections, in file order.
 *
 * A missing file is a note rather than a crash: an artifact can be partial when the upload step
 * itself failed. A file with no headings is one unnamed section, and an unknown heading is kept so
 * a rename in the workflow degrades to an orientation tail instead of losing the lines.
 */
export function parseDiagnostics(dir: string, notes: string[] = []): IDiagnosticSection[] {
    const sections: IDiagnosticSection[] = [];
    for (const file of DIAGNOSTIC_FILES) {
        const path = join(dir, file);
        if (!existsSync(path)) {
            notes.push(`the \`${E2E_ARTIFACT}\` artifact has no \`${file}\``);
            continue;
        }
        sections.push(...parseFileSections(file, readFileSync(path, 'utf8')));
    }
    return sections;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : undefined;
}

function numberField(value: unknown): number | undefined {
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function makeSignal(
    section: IDiagnosticSection,
    kind: E2eSignalKind,
    label: string,
    lines: readonly string[],
): IE2eSignal | undefined {
    const excerpt = tailExcerpt(lines);
    if (excerpt === '') return undefined;
    return {
        file: section.file,
        heading: section.heading,
        label,
        kind,
        excerpt,
    };
}

/** Signals from `=== the custom resource ===`: errors, bad conditions and non-zero counts. */
function customResourceSignals(section: IDiagnosticSection): IE2eSignal[] {
    let document: unknown;
    try {
        document = parseYaml(section.lines.join('\n'));
    } catch {
        return [];
    }
    const root = asRecord(document);
    const status = asRecord(root?.['status']);
    if (!status) return [];

    const signals: IE2eSignal[] = [];
    const lastResult = asRecord(status['lastResult']);
    if (lastResult) {
        const errors = lastResult['errors'];
        let errorLines: string[] = [];
        if (Array.isArray(errors)) {
            errorLines = errors.map(error =>
                typeof error === 'string' ? error : JSON.stringify(error),
            );
        } else if (typeof errors === 'string' && errors.trim() !== '') {
            errorLines = [errors];
        }
        if (errorLines.length > 0) {
            const signal = makeSignal(
                section,
                'custom-resource',
                'status.lastResult.errors',
                errorLines,
            );
            if (signal) signals.push(signal);
        }

        const counts: string[] = [];
        const failed = numberField(lastResult['failed']) ?? numberField(lastResult['failures']);
        if (failed !== undefined && failed > 0) counts.push(`failed=${failed}`);
        const deleted = numberField(lastResult['deleted']);
        if (deleted !== undefined && deleted > 0) counts.push(`deleted=${deleted}`);
        const obsolete = numberField(lastResult['obsolete']);
        if (obsolete !== undefined && obsolete > 0) counts.push(`obsolete=${obsolete}`);
        if (counts.length > 0) {
            const signal = makeSignal(
                section,
                'custom-resource',
                'status.lastResult counts',
                [counts.join(', ')],
            );
            if (signal) signals.push(signal);
        }
    }

    const conditions = Array.isArray(status['conditions']) ? status['conditions'] : [];
    conditions.forEach((raw, index) => {
        const condition = asRecord(raw);
        if (!condition) return;
        const conditionStatus = condition['status'];
        if (conditionStatus === true || String(conditionStatus) === 'True') return;
        const parts: string[] = [];
        if (condition['type'] !== undefined) parts.push(`type=${String(condition['type'])}`);
        if (conditionStatus !== undefined) parts.push(`status=${String(conditionStatus)}`);
        if (condition['reason'] !== undefined) parts.push(`reason=${String(condition['reason'])}`);
        if (condition['message'] !== undefined)
            parts.push(`message=${String(condition['message'])}`);
        const signal = makeSignal(
            section,
            'custom-resource',
            `condition ${String(condition['type'] ?? index)}`,
            [parts.join(' ')],
        );
        if (signal) signals.push(signal);
    });

    if (status['phase'] === 'Failed' && typeof status['message'] === 'string') {
        const signal = makeSignal(section, 'custom-resource', 'status', [
            `${status['phase']}: ${status['message']}`,
        ]);
        if (signal) signals.push(signal);
    }
    return signals;
}

interface IPodBlock {
    name: string;
    current: string[];
    previous: string[];
}

const POD_HEADER = /^---\s+(\S+)\/(\S+)\s+\((current|previous) container/i;
const POD_REASON = /^\s*(?:reason|message|state|last state|waiting|terminated):/i;
const POD_WAITING =
    /CrashLoopBackOff|ImagePullBackOff|ErrImagePull|CreateContainerConfigError|RunContainerError|OOMKilled/;

/** Signals from `=== <ns>: why each pod is not running ===`. */
function podSignals(section: IDiagnosticSection): IE2eSignal[] {
    const blocks = new Map<string, IPodBlock>();
    const order: string[] = [];
    let current: IPodBlock | undefined;
    let stream: 'current' | 'previous' = 'current';

    const reasonsFor = (block: IPodBlock): string[] => {
        const reasons: string[] = [];
        for (const line of [...block.previous, ...block.current]) {
            if (POD_REASON.test(line) || POD_WAITING.test(line)) {
                const trimmed = line.trim();
                if (trimmed !== '' && !reasons.includes(trimmed)) reasons.push(trimmed);
            }
        }
        return reasons;
    };

    for (const line of section.lines) {
        const header = POD_HEADER.exec(line);
        if (header) {
            const key = `${header[1]}/${header[2]}`;
            current = blocks.get(key);
            if (!current) {
                current = {name: key, current: [], previous: []};
                blocks.set(key, current);
                order.push(key);
            }
            stream = header[3]!.toLowerCase() === 'previous' ? 'previous' : 'current';
            continue;
        }
        if (!current) continue;
        current[stream].push(line);
    }

    const signals: IE2eSignal[] = [];
    for (const key of order) {
        const block = blocks.get(key)!;
        const reasons = reasonsFor(block);
        const previous = block.previous.map(line => line.trim()).filter(line => line !== '');
        const active = block.current.map(line => line.trim()).filter(line => line !== '');
        const log = previous.length > 0 ? previous : active;
        if (reasons.length === 0 && log.length === 0) continue;
        const excerptLines: string[] = [];
        if (reasons.length > 0) excerptLines.push(...reasons.slice(0, 4));
        if (log.length > 0) {
            excerptLines.push(previous.length > 0 ? 'previous container:' : 'current container:');
            excerptLines.push(...log.slice(-12));
        }
        const signal = makeSignal(section, 'pod', `pod ${key} is not running`, excerptLines);
        if (signal) signals.push(signal);
    }
    return signals;
}

const JOB_HEADER = /^---\s+(\S+)/;
const JOB_FAILURE =
    /\b(?:error|failed|failure|fatal|exception|panic)\b|exit(?:ed)? (?:with )?(?:code|status) [1-9]/i;

/** Signals from `=== what the Jobs said ===` and `=== <ns>: jobs and their logs ===`. */
function jobSignals(section: IDiagnosticSection): IE2eSignal[] {
    const blocks: Array<{name: string; lines: string[]}> = [];
    let current: {name: string; lines: string[]} | undefined;
    for (const line of section.lines) {
        const header = JOB_HEADER.exec(line);
        if (header) {
            if (current) blocks.push(current);
            current = {name: header[1]!.replace(/^job\.batch\//, ''), lines: []};
            continue;
        }
        if (current) current.lines.push(line);
    }
    if (current) blocks.push(current);

    const signals: IE2eSignal[] = [];
    for (const block of blocks) {
        const content = block.lines.join('\n');
        if (!JOB_FAILURE.test(content)) continue;
        const signal = makeSignal(section, 'job', `failed job ${block.name}`, block.lines);
        if (signal) signals.push(signal);
    }
    return signals;
}

const OPERATOR_ERROR = /\b(?:error|exception|panic)\b/i;
const OPERATOR_STACK = /^\s+at\s+/;
const STACK_LINE = /^\s+(?:at\s|Caused by:|\w*Error:)/;

/** The line carrying a thrown failure nearest the reconcile line (a stack line only as fallback). */
function nearestOperatorError(lines: readonly string[], lastReconcile: number): number {
    const findNearest = (pattern: RegExp): number => {
        let nearest = -1;
        let distance = Number.POSITIVE_INFINITY;
        for (let index = 0; index < lines.length; index += 1) {
            if (!pattern.test(lines[index]!)) continue;
            if (lastReconcile === -1) return index;
            const currentDistance = Math.abs(index - lastReconcile);
            if (currentDistance < distance) {
                nearest = index;
                distance = currentDistance;
            }
        }
        return nearest;
    };
    const message = findNearest(OPERATOR_ERROR);
    return message !== -1 ? message : findNearest(OPERATOR_STACK);
}

/** Signals from `=== blong-system ===`: the last reconcile line and the nearest thrown error. */
function operatorSignals(section: IDiagnosticSection): IE2eSignal[] {
    const lines = section.lines;
    let lastReconcile = -1;
    for (let index = 0; index < lines.length; index += 1) {
        if (lines[index]!.includes('reconcile:')) lastReconcile = index;
    }
    const hasStack = lines.some(line => OPERATOR_STACK.test(line));
    if (lastReconcile === -1 && !hasStack) return [];
    const nearestError = nearestOperatorError(lines, lastReconcile);
    if (lastReconcile === -1 && nearestError === -1) return [];

    const excerptLines: string[] = [];
    if (lastReconcile !== -1) excerptLines.push(lines[lastReconcile]!);
    if (nearestError !== -1) {
        if (nearestError !== lastReconcile) excerptLines.push(lines[nearestError]!);
        for (let index = nearestError + 1; index < lines.length; index += 1) {
            if (!STACK_LINE.test(lines[index]!)) break;
            excerptLines.push(lines[index]!);
            if (excerptLines.length >= MAX_SIGNAL_LINES) break;
        }
        if (lastReconcile !== -1 && nearestError < lastReconcile) {
            // The nearest error was above the reconcile line; the stack that follows it was
            // already gathered, and the reconcile line closes the excerpt.
            const reconcile = excerptLines.shift();
            excerptLines.push(reconcile!);
        }
    }
    const signal = makeSignal(
        section,
        'operator',
        'the operator reconcile failed',
        excerptLines,
    );
    return signal ? [signal] : [];
}

function isPodSection(section: IDiagnosticSection): boolean {
    return /: why each pod is not running$/i.test(section.heading);
}

function isJobSection(section: IDiagnosticSection): boolean {
    return (
        section.heading === 'what the Jobs said' ||
        /: jobs and their logs$/i.test(section.heading)
    );
}

/**
 * Select the failure signals from the artifact, in the order the answer prints them.
 *
 * The five steps are the contract: the custom resource, a pod that is not running, a failed Job,
 * the operator's own failure, then an orientation tail when none of the first four exists. A
 * signal with no excerpt is dropped rather than printed empty (@@D-1190).
 */
export function e2eSignals(sections: readonly IDiagnosticSection[], notes: string[] = []): IE2eSignal[] {
    const customResource: IE2eSignal[] = [];
    const pods: IE2eSignal[] = [];
    const jobs: IE2eSignal[] = [];
    const operator: IE2eSignal[] = [];

    for (const section of sections) {
        if (/^the custom resource$/i.test(section.heading)) {
            customResource.push(...customResourceSignals(section));
        }
        if (isPodSection(section)) pods.push(...podSignals(section));
        if (isJobSection(section)) jobs.push(...jobSignals(section));
        if (/^blong-system$/i.test(section.heading)) operator.push(...operatorSignals(section));
    }

    const selected = [...customResource, ...pods, ...jobs, ...operator];
    if (selected.length > 0) return selected;

    notes.push(
        'the artifact holds no custom-resource, pod, Job or operator failure signal; showing an ' +
            'orientation tail of the sections it did see',
    );
    const orientation: IE2eSignal[] = [];
    for (const section of sections) {
        if (orientation.length >= 5) break;
        const signal = makeSignal(
            section,
            'orientation',
            section.heading === '' ? 'unnamed section' : `saw ${section.heading}`,
            section.lines.slice(-12),
        );
        if (signal) orientation.push(signal);
    }
    return orientation;
}

/** One step of a job as GitHub's jobs API returns it. */
export interface IE2eJobApiStep {
    name: string;
    number: number;
    status?: string;
    conclusion?: string | null;
    started_at?: string;
    completed_at?: string;
}

/** One job of a run as GitHub's jobs API returns it. */
export interface IE2eJobApi {
    id: number;
    name: string;
    status?: string;
    conclusion?: string | null;
    steps?: readonly IE2eJobApiStep[];
}

export interface IE2eJobSelection {
    failedJob?: IE2eJobApi;
    failedSteps: IE2eStepInfo[];
    outcome: E2eOutcome;
    notes: string[];
}

/**
 * Pick the failed job and its failed steps out of GitHub's jobs document.
 *
 * No failed job is a finding of its own: a skipped `e2e` job is the path filter saying no, and it
 * must not read as a green run.
 */
export function selectE2eJob(jobs: readonly IE2eJobApi[] | undefined): IE2eJobSelection {
    if (!jobs || jobs.length === 0) {
        return {
            failedSteps: [],
            outcome: 'unknown',
            notes: ['the jobs of this run could not be read'],
        };
    }
    const e2eJob = jobs.find(job => /^e2e$/i.test(job.name));
    const failures = jobs.filter(job => job.conclusion === 'failure');
    const failedJob = (e2eJob?.conclusion === 'failure' ? e2eJob : undefined) ?? failures[0];
    if (failedJob) {
        const failedSteps = (failedJob.steps ?? [])
            .filter(step => step.conclusion === 'failure')
            .map(step => ({
                name: step.name,
                number: step.number,
                conclusion: step.conclusion ?? 'failure',
                ...(step.status ? {status: step.status} : {}),
                ...(step.started_at ? {startedAt: step.started_at} : {}),
                ...(step.completed_at ? {completedAt: step.completed_at} : {}),
            }));
        return {failedJob, failedSteps, outcome: 'failed', notes: []};
    }

    if (e2eJob?.conclusion === 'skipped') {
        return {
            failedSteps: [],
            outcome: 'skipped',
            notes: ['the `e2e` job was skipped — the paths filter reported no matching change'],
        };
    }
    if (jobs.some(job => job.conclusion === 'cancelled')) {
        return {
            failedSteps: [],
            outcome: 'cancelled',
            notes: ['the run was cancelled'],
        };
    }
    if (e2eJob?.conclusion === 'success') {
        return {failedSteps: [], outcome: 'green', notes: []};
    }
    if (!e2eJob) {
        return {
            failedSteps: [],
            outcome: 'unknown',
            notes: ['no `e2e` job is present in this run'],
        };
    }
    return {
        failedSteps: [],
        outcome: 'unknown',
        notes: [`the \`e2e\` job has conclusion \`${String(e2eJob.conclusion ?? 'none')}\``],
    };
}

export interface IStepLogTail {
    text: string;
    droppedLines: number;
}

/**
 * Slice one step's section out of a job log, or fall back to its last lines.
 *
 * GitHub groups a step with `##[group]`, so the section is found by the step name and ended by
 * the next group; when the marker is absent the final lines are the best available witness. The
 * reader caps what it keeps and says how many lines it dropped.
 */
export interface IStepLogWindow {
    startedAt?: string;
    completedAt?: string;
}

/** The timestamp a GitHub log line starts with, in milliseconds, when it has one. */
function logTimestamp(line: string): number | undefined {
    const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)/.exec(line);
    if (!match) return undefined;
    const value = Date.parse(match[1]!);
    return Number.isFinite(value) ? value : undefined;
}

export function stepLogTail(
    log: string,
    stepName: string | undefined,
    maxLines = MAX_STEP_LOG_LINES,
    window?: IStepLogWindow,
): IStepLogTail {
    const raw = log.split(/\r?\n/);
    let section = raw;
    if (stepName !== undefined && stepName !== '') {
        const start = raw.findIndex(
            line => line.includes('##[group]') && line.includes(stepName),
        );
        if (start !== -1) {
            let end = raw.length;
            for (let index = start + 1; index < raw.length; index += 1) {
                if (raw[index]!.includes('##[group]')) {
                    end = index;
                    break;
                }
            }
            section = raw.slice(start, end);
        } else if (window?.startedAt) {
            // GitHub labels a `run:` step's group with its command, not its name. The step's
            // timestamps locate that group instead, and the group boundary still bounds it.
            const startMs = Date.parse(window.startedAt);
            const endMs = window.completedAt ? Date.parse(window.completedAt) + 999 : Infinity;
            if (Number.isFinite(startMs)) {
                const inWindow = (line: string): boolean => {
                    const at = logTimestamp(line);
                    return at !== undefined && at >= startMs && at <= endMs;
                };
                const groupStart = raw.findIndex(
                    line => line.includes('##[group]') && inWindow(line),
                );
                if (groupStart !== -1) {
                    let end = raw.length;
                    for (let index = groupStart + 1; index < raw.length; index += 1) {
                        if (raw[index]!.includes('##[group]')) {
                            end = index;
                            break;
                        }
                    }
                    section = raw.slice(groupStart, end);
                } else {
                    const inside = raw.filter(inWindow);
                    if (inside.length > 0) section = inside;
                }
            }
        }
    }
    while (section.length > 0 && section.at(-1)?.trim() === '') section.pop();
    const droppedLines = section.length > maxLines ? section.length - maxLines : 0;
    const kept = droppedLines > 0 ? section.slice(section.length - maxLines) : section;
    const text = kept.map(line => line.replace(TIMESTAMP, '')).join('\n');
    return {text, droppedLines};
}

export interface IE2eDiagnosisInput {
    target: ICiTarget;
    jobs?: readonly IE2eJobApi[];
    sections?: readonly IDiagnosticSection[];
    artifact: E2eArtifactState;
    artifactDir?: string;
    /** The log of the failed job, when it could be read. */
    jobLog?: string;
    notes?: readonly string[];
}

/** Assemble the e2e diagnosis from the jobs document and the artifact, without touching `gh`. */
export function diagnoseE2e(input: IE2eDiagnosisInput): IE2eDiagnosis {
    const notes = [...(input.notes ?? [])];
    const selection = selectE2eJob(input.jobs);
    notes.push(...selection.notes);

    const failedJob: IE2eJobInfo | undefined = selection.failedJob
        ? {
              id: selection.failedJob.id,
              name: selection.failedJob.name,
              conclusion: selection.failedJob.conclusion ?? 'failure',
          }
        : undefined;

    const outcome = selection.outcome;
    let stepLog: IE2eStepLog | undefined;
    if (outcome === 'failed' && input.jobLog !== undefined) {
        const failedStep = selection.failedSteps[0];
        const step = failedStep?.name ?? failedJob?.name;
        const window =
            failedStep?.startedAt !== undefined
                ? {
                      ...(failedStep.startedAt ? {startedAt: failedStep.startedAt} : {}),
                      ...(failedStep.completedAt ? {completedAt: failedStep.completedAt} : {}),
                  }
                : undefined;
        const tail = stepLogTail(input.jobLog, step, MAX_STEP_LOG_LINES, window);
        stepLog = {
            step: step ?? 'job log',
            text: tail.text,
            droppedLines: tail.droppedLines,
        };
    }

    let signals: IE2eSignal[] = [];
    if (outcome === 'failed') {
        if (input.artifact === 'read') {
            signals = e2eSignals(input.sections ?? [], notes);
        } else if (input.artifact === 'skipped') {
            notes.push('--no-artifact was passed; the answer rests on the failed step\'s log alone');
        } else {
            notes.push(
                `the \`${E2E_ARTIFACT}\` artifact is missing, so the answer rests on the failed ` +
                    'step\'s log alone',
            );
        }
    }

    return {
        target: input.target,
        outcome,
        ...(failedJob ? {failedJob} : {}),
        failedSteps: selection.failedSteps,
        ...(stepLog ? {stepLog} : {}),
        signals,
        artifact: {
            state: input.artifact,
            ...(input.artifactDir ? {dir: input.artifactDir} : {}),
        },
        notes,
    };
}
