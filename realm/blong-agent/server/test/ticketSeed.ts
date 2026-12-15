import {hostname} from 'node:os';

import type {IMeta} from '@feasibleone/blong';

/**
 * `server/test/ticketSeed.ts` — the tickets an agent group claims.
 *
 * The pool used to be an array in the realm with five fixed tickets and a reset that put them back;
 * the tickets are rows in `blong-ticket` now, so a group seeds the tickets its step needs and the
 * claim finds them. Every seed carries the run's tag (`agent-test`) and the host tag of the worker
 * that will claim it: a test never takes a real plan ticket, and a ticket another group left behind
 * is not what this step is about (`@@D-1079` `@@D-1236`).
 *
 * `add` is the handler proxy's `ticketTicketAdd`, passed in rather than imported: a test group reaches
 * another realm through the proxy, like every other handler does.
 */
export const TEST_TICKET_TYPE = 'plan';
export const TEST_TICKET_TAG = 'agent-test';

/** The handler proxy's own shape: a bound method may answer before or after a hop. */
export type TicketAdd = (params: object, $meta: IMeta) => unknown;

const thisHost = (): string => process.env.HOSTNAME ?? hostname();

/** One ticket a group claims, as the step that seeds it describes it. */
export interface ITicketSeed {
    ticketTitle: string;
    ticketDescription?: string;
    /** The external system's own properties, as JSON. */
    externalJSON?: string;
    /**
     * Whether the ticket is reachable by a pool claim; the default is yes.
     *
     * A step that claims its ticket by id says `false`: a ticket that exists to be refused would
     * otherwise be the next thing an unrelated step's tick took.
     */
    pool?: boolean;
    /** The worker the ticket is offered to; the run's own host when absent. */
    workerId?: string;
    /**
     * The tags the seed writes instead of the run's own.
     *
     * A step that proves the host filter names its tickets with `plan-host:<worker>` and claims
     * with an empty filter, which is the shape a deployment has (`@@D-1236`).
     */
    tags?: string[];
}

export const seedTicket = async (
    add: TicketAdd,
    $meta: IMeta,
    seed: ITicketSeed,
): Promise<string> => {
    const hostTag = `plan-host:${seed.workerId ?? thisHost()}`;
    const created = (await add(
        {
            ticket: {
                ticketTitle: seed.ticketTitle,
                ticketTypeId: TEST_TICKET_TYPE,
                // Planned for work: a ticket opens at `backlog` the way an issue does, and the pool
                // hands a worker the tickets somebody planned (`@@D-1108`).
                stateId: 'todo',
                ...(seed.ticketDescription !== undefined && {
                    ticketDescription: seed.ticketDescription,
                }),
                ...(seed.externalJSON !== undefined && {externalJSON: seed.externalJSON}),
            },
            tag: seed.tags
                ? seed.tags.map(tagName => ({tagName}))
                : seed.pool === false
                  ? []
                  : [{tagName: TEST_TICKET_TAG}, {tagName: hostTag}],
        },
        $meta,
    )) as {ticket?: {ticketId?: string}};
    return String(created?.ticket?.ticketId ?? '');
};

/** Several tickets at once, numbered so a step can say which one it means. */
export const seedTickets = async (
    add: TicketAdd,
    $meta: IMeta,
    count: number,
    title = 'Agent ticket',
    workerId?: string,
): Promise<string[]> => {
    const ids: string[] = [];
    for (let index = 1; index <= count; index += 1)
        ids.push(
            await seedTicket(add, $meta, {
                ticketTitle: `${title} ${index}`,
                ...(workerId && {workerId}),
            }),
        );
    return ids;
};

/**
 * The session a recovery scan's question has to be refused for.
 *
 * The stub that answers the question used to recognise a ticket by its fixed id; tickets are rows with
 * generated ids now, so the test that wants the purge branch names the session it owns and the stub
 * answers `purge` for that one alone (`@@D-1079`). Empty is "no stage": every other question takes the
 * first option.
 */
export const scanStage = {purgeSessionId: ''};

/**
 * How the stub answers a question that offers `continue` and `stop`.
 *
 * The gate a runtime's hooks ask is the one question whose answer decides whether a session may
 * touch its workspace at all, so a test has to be able to say "stop" — the stub's default is the
 * first option, which is what a person granting the work would send. Empty is that default (`@@D-1139`).
 */
export const gateStage: {answer?: 'continue' | 'stop'} = {};
