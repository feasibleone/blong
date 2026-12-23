import t from 'tap';

import type {IAgentDispatchPort} from '../../source/settings.ts';
import {sessionRunDetached, type ISessionRunPorts} from './sessionRunDetached.ts';

/**
 * A detached run's outcomes (`@@D-1054`, `@@D-1057`).
 *
 * The run answers nobody: the route that started it has already returned, so the promise this
 * wrapper holds is the only thing that can move the row and say why. Both arms are asserted here
 * because both are invisible from the route that returns first.
 */
const port = {signal: {}} as unknown as IAgentDispatchPort;

/** The calls the wrapper made, in the order a stub recorded them. */
const recorder = () => {
    const calls: string[] = [];
    const edits: Array<Record<string, unknown>> = [];
    const records: Array<Record<string, unknown>> = [];
    const ports: ISessionRunPorts = {
        run: async () => {
            calls.push('run');
            return {status: 'done'};
        },
        edit: async params => {
            edits.push(params.patch as Record<string, unknown>);
            return {};
        },
        record: async params => {
            records.push(params as unknown as Record<string, unknown>);
            return {};
        },
    };
    return {calls, edits, records, ports};
};

t.test('a run that finished moves the row to the status it returned', async t => {
    const {edits, ports} = recorder();
    sessionRunDetached(ports, {sessionId: 's-1', workerId: 'w-1', prompt: 'go'}, {} as never, port);
    await new Promise(resolve => setTimeout(resolve, 20));
    t.same(edits, [{status: 'done'}], 'the row follows the loop');
    t.end();
});

t.test('a suspended run is left as the suspend handler wrote it', async t => {
    const {edits, ports} = recorder();
    ports.run = async () => ({status: 'suspended'});
    sessionRunDetached(ports, {sessionId: 's-1', workerId: 'w-1', prompt: 'go'}, {} as never, port);
    await new Promise(resolve => setTimeout(resolve, 20));
    t.same(edits, [], 'a parked question is a state the loop does not overwrite');
    t.end();
});

t.test('a run that threw writes the reason and marks the row failed', async t => {
    const {edits, records, ports} = recorder();
    ports.run = async () => {
        throw new Error('400 The reasoning_content in the thinking mode must be passed back');
    };
    sessionRunDetached(ports, {sessionId: 's-1', workerId: 'w-1', prompt: 'go'}, {} as never, port);
    await new Promise(resolve => setTimeout(resolve, 30));
    t.equal(records.length, 1, 'the reason goes into the trace');
    t.equal(records[0]?.kind, 'failed', 'as a failure event');
    t.match(
        (records[0]?.payload as {text?: string})?.text ?? '',
        /reasoning_content/,
        'carrying what the engine said',
    );
    t.equal(
        (edits[0] as {status?: string})?.status,
        'failed',
        'and the row says failed rather than running forever',
    );
    t.end();
});
