/**
 * `orchestrator.schedule` — the clock port.
 *
 * It owns no namespace and no jobs of its own: the record list and the four state methods are
 * configuration, and without a `state` block the port runs the jobs declared in `job` and keeps
 * their outcomes in memory (@@D-1122 @@D-1124 @@D-1129).
 */
import {orchestrator, type IMeta} from '@feasibleone/blong/types';
import type {
    ISchedulePort,
    IScheduleRecord,
    IScheduleRefreshResult,
    IScheduleRunResult,
    IScheduleSettings,
    IScheduleTickResult,
} from '@feasibleone/blong/types';

import {
    createScheduleLoop,
    scheduleSettings,
    type IScheduleLogger,
    type IScheduleLoop,
    type IScheduleSignal,
} from '../impl/scheduleLoop.ts';
import {scheduleMemory, type IScheduleStateClient} from '../impl/scheduleMemory.ts';

interface ISchedulePortSelf extends ISchedulePort {
    config: IScheduleSettings & {id: string};
    log?: IScheduleLogger;
    signal?: IScheduleSignal;
    scheduleLoop?: IScheduleLoop;
    scheduleTimer?: ReturnType<typeof setTimeout>;
    scheduleActive?: boolean;
    scheduleStopped?: boolean;
}

function replyOf(value: unknown): Promise<unknown> {
    return Promise.resolve(value);
}

/**
 * A `remote.dispatch` answers the value beside the response metadata; unwrap it, and surface an
 * error envelope as a thrown error so the caller's failure path sees it.
 */
function answerOf(answered: unknown): unknown {
    if (!Array.isArray(answered) || answered.length !== 2) return answered;
    const envelope = answered[1] as {mtid?: unknown} | undefined;
    if (!envelope || typeof envelope !== 'object') return answered;
    if (envelope.mtid === 'response') return answered[0];
    if (envelope.mtid === 'error') throw answered[0];
    return answered;
}

function buildState(
    remote: {dispatch: (...params: unknown[]) => unknown},
    memory: IScheduleStateClient,
    names: IScheduleSettings['state'] = {},
): IScheduleStateClient {
    const call = (method: string, params: unknown, $meta?: IMeta) =>
        replyOf(
            remote.dispatch(params, {
                ...($meta ?? {}),
                method,
                mtid: 'request',
            }),
        ).then(answerOf);
    const {find, claim, complete, edit} = names;
    return {
        find: find
            ? async $meta => (await call(find, {}, $meta)) as IScheduleRecord[]
            : $meta => memory.find($meta),
        claim: claim
            ? async (params, $meta) => (await call(claim, params, $meta)) as {claimed: boolean}
            : (params, $meta) => memory.claim(params, $meta),
        complete: complete
            ? async (params, $meta) => (await call(complete, params, $meta)) as {ok: boolean}
            : (params, $meta) => memory.complete(params, $meta),
        edit: edit
            ? async (params, $meta) =>
                  (await call(edit, params, $meta)) as {schedule: IScheduleRecord}
            : (params, $meta) => memory.edit(params, $meta),
    };
}

function snapshotSlice(next: unknown, id: string): Partial<IScheduleSettings> | undefined {
    if (!next || typeof next !== 'object') return undefined;
    const root = next as Record<string, unknown>;
    if (root[id] && typeof root[id] === 'object') return root[id] as Partial<IScheduleSettings>;
    let current: unknown = root;
    for (const part of id.split('.')) {
        if (!current || typeof current !== 'object' || !(part in current)) return undefined;
        current = (current as Record<string, unknown>)[part];
    }
    return current && typeof current === 'object'
        ? (current as Partial<IScheduleSettings>)
        : undefined;
}

function clearTimer(self: ISchedulePortSelf): void {
    if (self.scheduleTimer !== undefined) {
        clearTimeout(self.scheduleTimer);
        self.scheduleTimer = undefined;
    }
}

function arm(self: ISchedulePortSelf): void {
    clearTimer(self);
    if (!self.scheduleActive || self.scheduleStopped || !self.scheduleLoop) return;
    const settings = scheduleSettings(self.config);
    if (!settings.start) return;
    const delay = self.scheduleLoop.nextDelayMs();
    const loop = self.scheduleLoop;
    const timer = setTimeout(
        () => {
            self.scheduleTimer = undefined;
            if (!self.scheduleLoop || self.scheduleLoop !== loop) return;
            if (!self.scheduleActive || self.scheduleStopped) return;
            void Promise.resolve(loop.tick())
                .catch(error => self.log?.warn?.({err: error}, 'schedule tick failed'))
                .finally(() => {
                    if (self.scheduleLoop === loop) arm(self);
                });
        },
        Math.max(0, delay),
    );
    (timer as unknown as {unref?: () => void}).unref?.();
    self.scheduleTimer = timer;
}

function rebuild(self: ISchedulePortSelf, remote: {dispatch: (...params: unknown[]) => unknown}) {
    clearTimer(self);
    self.scheduleLoop?.stop();
    const settings = scheduleSettings(self.config);
    const memory = scheduleMemory(settings);
    const state = buildState(remote, memory, settings.state);
    const loop = createScheduleLoop({
        settings: self.config,
        state,
        dispatch: (params, $meta) => replyOf(remote.dispatch(params, $meta)).then(answerOf),
        signal: self.signal,
        log: self.log,
    });
    self.scheduleLoop = loop;
    if (!self.scheduleActive || !settings.start) return;
    void Promise.resolve(loop.tick())
        .catch(error => self.log?.warn?.({err: error}, 'schedule tick failed'))
        .finally(() => {
            if (self.scheduleLoop === loop) arm(self);
        });
}

export default orchestrator<IScheduleSettings>(({remote}) => ({
    activation: {
        default: {
            refreshMs: 30_000,
            leaseMs: 60_000,
            heartbeatMs: 20_000,
            retryMs: 5_000,
            timeZone: 'UTC',
            resultMaxBytes: 8192,
            start: true,
            state: {},
            job: {},
        },
    },
    start() {
        super.connect();
        const started = super.start();
        const self = this as unknown as ISchedulePortSelf;
        self.scheduleActive = true;
        self.scheduleStopped = false;
        rebuild(self, remote as unknown as {dispatch: (...params: unknown[]) => unknown});
        return started;
    },
    stop() {
        const self = this as unknown as ISchedulePortSelf;
        self.scheduleActive = false;
        self.scheduleStopped = true;
        clearTimer(self);
        self.scheduleLoop?.stop();
        self.scheduleLoop = undefined;
        return super.stop?.();
    },
    async configChanged(_diff: unknown, next: unknown) {
        const self = this as unknown as ISchedulePortSelf;
        const slice = self.config?.id ? snapshotSlice(next, self.config.id) : undefined;
        if (slice) {
            const state = slice.state
                ? {...(self.config.state ?? {}), ...slice.state}
                : self.config.state;
            Object.assign(self.config, slice, state ? {state} : {});
        }
        if (self.scheduleStopped) return;
        rebuild(self, remote as unknown as {dispatch: (...params: unknown[]) => unknown});
    },
    async tick($meta?: IMeta): Promise<IScheduleTickResult> {
        const self = this as unknown as ISchedulePortSelf;
        if (!self.scheduleLoop) {
            rebuild(self, remote as unknown as {dispatch: (...params: unknown[]) => unknown});
        }
        const result = await self.scheduleLoop!.tick($meta);
        if (self.scheduleActive && !self.scheduleStopped) arm(self);
        return result;
    },
    async refresh($meta?: IMeta): Promise<IScheduleRefreshResult> {
        const self = this as unknown as ISchedulePortSelf;
        if (!self.scheduleLoop) {
            rebuild(self, remote as unknown as {dispatch: (...params: unknown[]) => unknown});
        }
        const result = await self.scheduleLoop!.refresh($meta);
        if (self.scheduleActive && !self.scheduleStopped) arm(self);
        return result;
    },
    async run(name: string, $meta?: IMeta): Promise<IScheduleRunResult> {
        const self = this as unknown as ISchedulePortSelf;
        if (!self.scheduleLoop) {
            rebuild(self, remote as unknown as {dispatch: (...params: unknown[]) => unknown});
        }
        return self.scheduleLoop!.run(name, $meta);
    },
}));
