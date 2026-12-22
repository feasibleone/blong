import {handler, type IAssert} from '@feasibleone/blong';

import ConfigRuntime from '../../../../blong-gogo/src/ConfigRuntime.ts';
import type {ConfigDiff} from '@feasibleone/blong/types';
import Watch, {affectedNamespaces} from '../../../../blong-gogo/src/Watch.ts';
import {removeRuntimeRc, runtimeRcPath, writeRuntimeRc} from '../../../testRc.ts';

type StepMeta = {$meta: Record<string, unknown>};

interface IMarkerConfig {
    configReload?: {namespace?: {config?: {reload?: {marker?: string}}}};
}

const markerOf = (snapshot: unknown): string | undefined =>
    (snapshot as IMarkerConfig | undefined)?.configReload?.namespace?.config?.reload?.marker;

const logFor = (signal: Record<string, unknown>): never =>
    ({
        logger: () => ({debug() {}, info() {}, warn() {}, error() {}}),
        signal,
    }) as never;

export default handler(
    ({lib: {group}}) => ({
        testConfigReload: ({name = 'config reload'}: {name?: string} = {}) =>
            group(name)([
                async function runtimeReloadAndRestart(assert: IAssert, {$meta}: StepMeta) {
                    writeRuntimeRc('one');
                    try {
                        const base = {configNames: ['microservice', 'integration', 'dev']};
                        const runtime = new ConfigRuntime(base, [], 'config-hot-reload-runtime');
                        const loaded = await runtime.load();
                        assert.equal(markerOf(loaded), 'one', 'load reads the rc marker');
                        const retained = (loaded as IMarkerConfig).configReload?.namespace?.config
                            ?.reload as {marker?: string};
                        assert.equal(retained.marker, 'one', 'a retained sub-proxy reads the value');
                        const events: Array<{changed: string[]; next: unknown; prev: unknown}> = [];
                        const unsubscribe = runtime.subscribe((diff, next, prev) => {
                            events.push({changed: [...diff.keys()], next, prev});
                        });
                        writeRuntimeRc('two');
                        const diff = await runtime.reload();
                        assert.ok(
                            diff.has('configReload.namespace.config.reload.marker'),
                            'diff names the changed config leaf',
                        );
                        assert.equal(events.length, 1, 'subscriber received one change event');
                        assert.deepEqual(events[0]?.changed, [
                            'configReload.namespace.config.reload.marker',
                        ]);
                        assert.equal(markerOf(runtime.snapshot), 'two', 'snapshot reflects reload');
                        assert.equal(retained.marker, 'two', 'retained proxy reflects reload');
                        unsubscribe();
                        writeRuntimeRc('three');
                        await runtime.reload();
                        assert.equal(events.length, 1, 'unsubscribe stops change events');
                        writeRuntimeRc('two');
                        const restarted = new ConfigRuntime(
                            base,
                            [],
                            'config-hot-reload-runtime',
                        );
                        const afterRestart = await restarted.load();
                        assert.equal(
                            markerOf(afterRestart),
                            'two',
                            'a restart reads the reloaded rc value',
                        );
                        return {$meta, events: events.length};
                    } finally {
                        removeRuntimeRc();
                    }
                },

                async function watchConfigReloadPath(
                    assert: IAssert,
                    {$meta, runtimeReloadAndRestart}: StepMeta & {
                        runtimeReloadAndRestart: Promise<unknown>;
                    },
                ) {
                    await runtimeReloadAndRestart;
                    writeRuntimeRc('one');
                    try {
                        const base = {configNames: ['microservice', 'integration', 'dev']};
                        const runtime = new ConfigRuntime(base, [], 'config-hot-reload-runtime');
                        await runtime.load();
                        const signals: Record<string, unknown[]> = {};
                        const record =
                            (name: string) =>
                            (params: unknown): void => {
                                (signals[name] ??= []).push(params);
                            };
                        const reloadLog = logFor({
                            frameworkConfigReloaded: record('reloaded'),
                            frameworkConfigReloadFailed: record('failed'),
                            frameworkConfigDetached: record('detached'),
                        });
                        const watcher = new Watch(
                            {enabled: true, test: '', ignored: [], configs: [runtimeRcPath()], logLevel: 'info'},
                            {
                                log: reloadLog,
                                error: {} as never,
                                port: () => undefined,
                                apiSchema: {} as never,
                                objectSchema: {} as never,
                                platform: {} as never,
                            },
                        );
                        watcher.setConfigRuntime(runtime);
                        const calls: string[] = [];
                        const diff: ConfigDiff = new Map([
                            ['configReload.failing.marker', {prev: 'a', next: 'b'}],
                            ['configReload.healthy.marker', {prev: 'a', next: 'b'}],
                        ]);
                        const portOf = (id: string) => ({
                            async configChanged(seen: ConfigDiff) {
                                calls.push(`${id}:${seen.size}`);
                                if (id.endsWith('failing')) throw new Error('reload port failed');
                            },
                            async stop() {},
                            async start() {},
                            async ready() {},
                        });
                        const ports: Record<string, ReturnType<typeof portOf>> = {
                            'configReload.failing': portOf('configReload.failing'),
                            'configReload.healthy': portOf('configReload.healthy'),
                        };
                        const registry = {
                            ports: {keys: () => Object.keys(ports)},
                            getPort: async (id: string) => ports[id],
                            createPort: async () => undefined,
                            connected: async () => undefined,
                        };
                        // Point the port ids at the changed key prefix so the real diff affects both,
                        // while the port without a hook exercises the stop/start fallback.
                        const watching = watcher as unknown as {
                            _reloadConfig: (registry: unknown, override: object) => Promise<void>;
                        };
                        const changed = new Map([
                            ['configReload.namespace.config.reload.marker', {prev: 'one', next: 'two'}],
                            ['configReload.failing.marker', {prev: 'a', next: 'b'}],
                            ['configReload.healthy.marker', {prev: 'a', next: 'b'}],
                        ]);
                        // applyConfigReload is covered directly as well: failing port does not block
                        // the healthy one behind it.
                        const {applyConfigReload} = await import('../../../../blong-gogo/src/Watch.ts');
                        const errors: unknown[] = [];
                        const affected = affectedNamespaces(diff, registry.ports.keys());
                        const reloaded = await applyConfigReload(
                            registry as never,
                            affected,
                            diff,
                            {},
                            {},
                            {},
                            error => errors.push(error),
                        );
                        assert.equal(reloaded, 2, 'both affected ports were reached');
                        assert.deepEqual(calls, [
                            'configReload.failing:2',
                            'configReload.healthy:2',
                        ]);
                        assert.equal(errors.length, 1, 'failing port error was reported');
                        assert.equal(calls.length, 2, 'healthy port still reloaded');

                        // Now the real Watch reload path: snapshot changes, signal fires, test rerun
                        // has no listener because test is empty.
                        writeRuntimeRc('two');
                        await watching._reloadConfig(registry, {});
                        assert.equal(markerOf(runtime.snapshot), 'two', 'Watch reloads ConfigRuntime');
                        assert.ok(
                            (signals.reloaded?.length ?? 0) >= 1,
                            'frameworkConfigReloaded signal fired',
                        );
                        const watcherCalls: string[] = [];
                        const watcherPort = {
                            async configChanged(seen: ConfigDiff) {
                                watcherCalls.push(`configChanged:${seen.size}`);
                            },
                            async stop() {},
                            async start() {},
                            async ready() {},
                        };
                        const keyedRegistry = {
                            ports: {keys: () => ['configReload.namespace']},
                            getPort: async (id: string) =>
                                id === 'configReload.namespace' ? watcherPort : undefined,
                            createPort: async () => undefined,
                            connected: async () => undefined,
                        };
                        writeRuntimeRc('three');
                        await watching._reloadConfig(keyedRegistry, {});
                        assert.equal(markerOf(runtime.snapshot), 'three');
                        assert.equal(watcherCalls.length, 1, 'affected config namespace port reconfigured');
                        assert.match(watcherCalls[0] ?? '', /^configChanged:\d+$/);
                        assert.ok(
                            (signals.reloaded?.length ?? 0) >= 2,
                            'reload signal repeated for the second change',
                        );

                        const detached = new Watch(
                            {enabled: false, test: '', ignored: [], configs: [], logLevel: 'info'},
                            {
                                log: logFor({frameworkConfigDetached: record('detached')}),
                                error: {} as never,
                                port: () => undefined,
                                apiSchema: {} as never,
                                objectSchema: {} as never,
                                platform: {} as never,
                            },
                        );
                        await (
                            detached as unknown as {
                                _reloadConfig: (registry: unknown, override: object) => Promise<void>;
                            }
                        )._reloadConfig(keyedRegistry, {});
                        assert.equal(
                            signals.detached?.length,
                            1,
                            'detached watcher reports configuration ignored',
                        );
                        return {$meta, changed};
                    } finally {
                        removeRuntimeRc();
                    }
                },

                async function watchStartupAndStop(
                    assert: IAssert,
                    {$meta, watchConfigReloadPath}: StepMeta & {
                        watchConfigReloadPath: Promise<unknown>;
                    },
                ) {
                    await watchConfigReloadPath;
                    let closed = 0;
                    let watched: string[] | undefined;
                    const started: unknown[] = [];
                    const watcher = new Watch(
                        {enabled: true, test: '', ignored: [], configs: [runtimeRcPath()], logLevel: 'info'},
                        {
                            log: logFor({
                                frameworkWatchStarted: (params: unknown) => started.push(params),
                            }),
                            error: {} as never,
                            port: () => undefined,
                            apiSchema: {} as never,
                            objectSchema: {} as never,
                            platform: {
                                watch: (paths: string[]) => {
                                    watched = paths;
                                    return {
                                        on: () => undefined,
                                        close: async () => {
                                            closed += 1;
                                        },
                                    };
                                },
                            } as never,
                        },
                    );
                    const registry = {
                        connected: async () => undefined,
                    };
                    await watcher.start(registry as never, {} as never, {});
                    assert.ok(watched?.includes(runtimeRcPath()), 'watcher covers the rc file');
                    assert.equal(started.length, 1, 'watch start signal fired');
                    await watcher.stop();
                    assert.equal(closed, 1, 'watch stop closes the watcher');
                    return {$meta, watched};
                },
            ]),
    }),
);
