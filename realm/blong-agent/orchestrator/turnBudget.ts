/**
 * `orchestrator/turnBudget.ts` — how many turns a session may spend, and whether it may start
 * another (`@@D-1134`).
 *
 * The arithmetic lives here rather than inline in the loop because it is the half that was wrong: the
 * ceiling was read from the session row's own `turnCount`, which is written once at insert and never
 * moves, so the gate it existed for could never fire. A session's spend is the feed's projection
 * (`@@D-1054`), and the ceiling is the larger of what the ticket asked for and what the deployment
 * set — never the other way round, because a ticket that names a budget of its own is a person saying
 * how much this piece of work is worth.
 */

/** One session's ceiling and what it has spent, as the loop needs both. */
export interface ITurnBudget {
    /** The ceiling the next turn is measured against; `0` is a deployment with no limit. */
    ceiling: number;
    /** What the session has spent so far, from the two records that hold it. */
    spent: number;
}

/** What decides whether a run is gated at all. */
export interface ITurnGate {
    /** The engine's mode: only a native run owns enough turns for a boundary to mean anything. */
    mode?: string;
    /** The engine account's kind, as `engine.account.check` reports it. */
    kind?: string;
    /** A caller that already decided, such as a resume granted by the very question the gate asks. */
    skip?: boolean;
}

/**
 * The two numbers a run works with.
 *
 * `sessionCeiling` is the row's `turnLimit` — the value a person's "carry on" wrote — and it wins
 * whenever it is set, because it is the most recent decision anybody took. `deploymentMax` is what the
 * deployment says a ticket gets when nobody has decided otherwise (`maxTurns`), so a session that was
 * already continued carries the larger ceiling it was granted.
 *
 * `spent` is the larger of the row's own count and the metric projection: the row holds the value the
 * claim wrote, and the projection is what moves while the run goes, so the maximum is the honest
 * answer whichever of the two a deployment happens to keep up to date.
 */
export const turnBudgetOf = (params: {
    sessionCeiling?: unknown;
    deploymentMax?: unknown;
    rowCount?: unknown;
    projectedCount?: unknown;
}): ITurnBudget => {
    const ceiling = Number(params.sessionCeiling ?? 0);
    const deploymentMax = Math.max(Number(params.deploymentMax ?? 0), 0);
    return {
        ceiling: ceiling > 0 ? ceiling : deploymentMax,
        spent: Math.max(Number(params.rowCount ?? 0), Number(params.projectedCount ?? 0)),
    };
};

/**
 * Whether this run has to ask before it spends another turn.
 *
 * Only a native copilot run is gated: it is the kind whose runs are long enough to need a boundary,
 * and the others keep their own accounting until it is looked at. A budget of `0` is a deployment
 * that runs without a limit, and `spent >= ceiling` is a session that has spent what it was given.
 */
export const turnGateOf = (budget: ITurnBudget, gate: ITurnGate = {}): boolean =>
    !gate.skip &&
    gate.mode === 'native' &&
    gate.kind === 'copilot' &&
    budget.ceiling > 0 &&
    budget.spent >= budget.ceiling;

/**
 * The ceiling a "carry on" answer writes.
 *
 * The spend does not move — the session is where it was — so the ceiling is what has been spent plus
 * one more budget's worth of room. That is the difference between "you may have another" and "the
 * limit is now everything you have done so far".
 */
export const continuedCeiling = (budget: ITurnBudget): number => budget.spent + budget.ceiling;
