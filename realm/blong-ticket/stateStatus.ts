/**
 * `stateStatus.ts` — the one table that says which GitHub issue status a ticket state is.
 *
 * A ticket's `stateId` and its issue's `status.name` are the same fact kept in two systems, and the
 * mirror has to carry it both ways: a push writes the status, a pull reads it. That only stays true
 * while there is exactly one place the pairs live, so this module is a realm-level import rather
 * than a group library — the push orchestrator, the pull adapter and the tests all read it, and a
 * library belongs to one handler group. Nothing here calls a handler (`@@D-1106`).
 *
 * The workflow row is deliberately not consulted: a deployment may rename a column or add one, but
 * the mapping to another system's vocabulary is the realm's contract with that system, and a
 * deployment that named `wip` instead of `inProgress` would otherwise change what it pushes
 * (`@@D-1069`).
 *
 * `Duplicate` has no state of its own: it is a closing reason that names another issue, so an issue
 * in that category reads as `failed` and the realm never writes it. `failed` is GitHub's
 * `not_planned` — the work will not happen — while `done` is `completed`.
 *
 * `externalState` keeps the issue's own `open`/`closed` and is not derived from this table at read
 * time; `issueStateOf` says what a push should send when the local state moved and the mirror did
 * not (`@@D-1108`).
 */

/** The states the `plan` workflow declares. */
export type TicketStateId = 'backlog' | 'todo' | 'inProgress' | 'review' | 'done' | 'failed';

/** The issue state GitHub pairs with a status category. */
export type IssueState = 'open' | 'closed';

/** One row of the table, in the order a board draws its columns. */
export interface IStateStatus {
    stateId: TicketStateId;
    /** The status name GitHub answers in `status.name`, and the value a PATCH's `status` takes. */
    statusName: string;
    /** The status category, one of GitHub's seven. */
    category: 'backlog' | 'planned' | 'started' | 'completed' | 'not_planned' | 'duplicate';
    issueState: IssueState;
}

/** The pairs, in workflow order. */
export const STATE_STATUS: readonly IStateStatus[] = [
    {stateId: 'backlog', statusName: 'Backlog', category: 'backlog', issueState: 'open'},
    {stateId: 'todo', statusName: 'Todo', category: 'planned', issueState: 'open'},
    {stateId: 'inProgress', statusName: 'In progress', category: 'started', issueState: 'open'},
    {stateId: 'review', statusName: 'In review', category: 'started', issueState: 'open'},
    {stateId: 'done', statusName: 'Done', category: 'completed', issueState: 'closed'},
    {stateId: 'failed', statusName: 'Not planned', category: 'not_planned', issueState: 'closed'},
];

/** A status category that closes an issue as a duplicate of another; it reads as `failed`. */
const DUPLICATE = 'duplicate';

/** A status as GitHub answers it: the whole object, or the name alone. */
export interface IGithubStatus {
    id?: number;
    name?: string;
    category?: string;
}

const byState = new Map<string, IStateStatus>(STATE_STATUS.map(row => [row.stateId, row]));

/**
 * The name a state's status carries — what a push sends, and the `status.name` it expects back.
 *
 * An unknown state is `undefined` rather than a guess: a deployment that added a state has not told
 * this realm what to call it on GitHub, and inventing `In progress` for it would move somebody
 * else's issue.
 */
export const statusNameOf = (stateId: string | null | undefined): string | undefined =>
    stateId == null || stateId === '' ? undefined : byState.get(stateId)?.statusName;

/** The issue state a local state implies, for the push's `externalState` comparison. */
export const issueStateOf = (stateId: string | null | undefined): IssueState | undefined =>
    stateId == null || stateId === '' ? undefined : byState.get(stateId)?.issueState;

/** The category GitHub reports for a state, when it differs from the state id. */
export const statusCategoryOf = (stateId: string | null | undefined): string | undefined =>
    stateId == null || stateId === '' ? undefined : byState.get(stateId)?.category;

/** Whether a string is one of the states the table knows. */
export const isTicketStateId = (value: string | null | undefined): value is TicketStateId =>
    value != null && byState.has(value);

/** The name an inbound status carries: the object's, or the string itself. */
const nameOf = (status: string | IGithubStatus | null | undefined): string => {
    if (status == null) return '';
    if (typeof status === 'string') return status.trim();
    return typeof status.name === 'string' ? status.name.trim() : '';
};

/**
 * The state an inbound status means.
 *
 * The name is compared case-insensitively and with its spaces collapsed, because a person types a
 * status in GitHub's own dropdown and the repository may have renamed the option — GitHub's project
 * sync matches names the same way, and a pull that ignored case would leave the ticket where it was
 * while the issue had moved. `Duplicate` reads as `failed`; a name the realm does not know is
 * `undefined`, which the pull treats as "the mirror said nothing about the state" rather than
 * writing a state the workflow may not have.
 */
export const stateIdOf = (
    status: string | IGithubStatus | null | undefined,
): TicketStateId | undefined => {
    const name = nameOf(status);
    if (name === '') return undefined;
    const wanted = name.toLowerCase().replace(/\s+/g, ' ');
    const known = STATE_STATUS.find(row => row.statusName.toLowerCase() === wanted);
    if (known) return known.stateId;
    if (wanted === DUPLICATE) return 'failed';
    return undefined;
};
