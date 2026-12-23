import type {
    IConformanceProblem,
    IDiscoveryLayer,
    IDiscoveryPort,
    IDiscoveryRealm,
    IDiscoveryReport,
} from '@feasibleone/blong/types';

export type {
    IConformanceProblem,
    IDiscoveryLayer,
    IDiscoveryPort,
    IDiscoveryRealm,
    IDiscoveryReport,
};

/** A fresh, empty ledger for one process. */
export function createDiscoveryReport(): IDiscoveryReport {
    return {realms: [], layers: [], ports: [], problems: []};
}

/** Key used to deduplicate a problem by file, kind and message. */
export function problemKey(problem: IConformanceProblem): string {
    return `${problem.file}|${problem.kind}|${problem.message}`;
}

/**
 * Append a problem to a report unless the same one is already recorded.
 *
 * Returns true when it was new, so the caller can emit exactly one warning.
 */
export function addDiscoveryProblem(
    report: IDiscoveryReport,
    problem: IConformanceProblem,
): boolean {
    const key = problemKey(problem);
    if (report.problems.some(existing => problemKey(existing) === key)) return false;
    report.problems.push(problem);
    return true;
}

/** Merge problems from a source list into a report, deduplicating. */
export function mergeDiscoveryProblems(
    report: IDiscoveryReport,
    problems: readonly IConformanceProblem[],
): IConformanceProblem[] {
    const added: IConformanceProblem[] = [];
    for (const problem of problems) {
        if (addDiscoveryProblem(report, problem)) added.push(problem);
    }
    return added;
}

/** Record a layer outcome, replacing an existing entry for the same realm+layer. */
export function recordLayer(report: IDiscoveryReport, entry: IDiscoveryLayer): void {
    const index = report.layers.findIndex(
        existing => existing.realm === entry.realm && existing.layer === entry.layer,
    );
    if (index === -1) report.layers.push(entry);
    else report.layers[index] = entry;
}

/** Record a port outcome, replacing an existing entry for the same id. */
export function recordPort(report: IDiscoveryReport, entry: IDiscoveryPort): void {
    const index = report.ports.findIndex(existing => existing.id === entry.id);
    if (index === -1) report.ports.push(entry);
    else report.ports[index] = entry;
}

/** Record a realm outcome, replacing an existing entry for the same realm+platform. */
export function recordRealm(report: IDiscoveryReport, entry: IDiscoveryRealm): void {
    const index = report.realms.findIndex(
        existing => existing.realm === entry.realm && existing.platform === entry.platform,
    );
    if (index === -1) report.realms.push(entry);
    else report.realms[index] = entry;
}

/** Per-report set of problems already emitted, so a reload never repeats a warning. */
const loggedByReport = new WeakMap<object, Set<string>>();

/**
 * Emit one `frameworkConformanceProblem` warning through the host signal,
 * deduplicated per report so a reload does not repeat a warning already logged.
 */
export function logConformanceProblem(
    report: IDiscoveryReport | undefined,
    signal:
        | {
              frameworkConformanceProblem?: (params: {
                  kind: string;
                  file: string;
                  message: string;
              }) => unknown;
          }
        | undefined,
    problem: IConformanceProblem,
): boolean {
    if (!report) {
        signal?.frameworkConformanceProblem?.({
            kind: problem.kind,
            file: problem.file,
            message: problem.message,
        });
        return true;
    }
    let logged = loggedByReport.get(report);
    if (!logged) {
        logged = new Set<string>();
        loggedByReport.set(report, logged);
    }
    const key = problemKey(problem);
    if (logged.has(key)) return false;
    logged.add(key);
    signal?.frameworkConformanceProblem?.({
        kind: problem.kind,
        file: problem.file,
        message: problem.message,
    });
    return true;
}
