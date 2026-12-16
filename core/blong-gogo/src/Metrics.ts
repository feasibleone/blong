import {
    Internal,
    type IAdapterIdentity,
    type IAdapterMetrics,
    type ICounter,
    type IGauge,
    type ILog,
    type ILatency,
    type IMetrics,
    type IMetricTags,
    type IMetricHistory,
    type IMetricsRegistry,
} from '@feasibleone/blong/types';
import {
    adapterMetrics,
    createMetricsRegistry,
    renderMetrics,
} from '@feasibleone/lukaot';

import {registerProcessMetrics, type IProcessMetricsMonitor} from './processMetrics.ts';

export interface IMetricsTagConfig {
    environment?: string;
    suite?: string;
    deployment?: string;
    node?: string;
    hostname?: string;
}

export interface IMetricsConfig {
    enabled?: boolean;
    prefix?: string;
    tag?: IMetricsTagConfig;
    capture?: {intervalMs?: number};
    ring?: Record<string, {every: number; points: number}>;
    ringPerMethod?: boolean;
    maxSeries?: number;
}

/**
 * Resolve the process-level tags as one-letter labels (`@@D-1200`), or nothing inside a pod
 * (`@@D-1203`). The environment is injected so a test does not need a cluster.
 */
export function resolveTags(
    config: Pick<IMetricsConfig, 'tag'> | undefined,
    env: Record<string, string | undefined> = process.env,
): IMetricTags {
    if (env.KUBERNETES_SERVICE_HOST || env.BLONG_NAMESPACE) return {};
    const tag = config?.tag;
    if (!tag) return {};
    const labels: IMetricTags = {};
    if (tag.suite) labels.s = tag.suite;
    if (tag.deployment) labels.p = tag.deployment;
    const node = tag.node ?? tag.hostname;
    if (node) labels.n = node;
    if (tag.environment) labels.v = tag.environment;
    return labels;
}

const noopCounter = (): ICounter => ({
    inc: () => undefined,
    read: () => ({value: 0, count: 0, min: 0, max: 0, sum: 0, delta: 0}),
});
const noopGauge = (): IGauge => ({
    set: () => undefined,
    inc: () => undefined,
    dec: () => undefined,
    read: () => ({value: 0, count: 0, min: 0, max: 0, sum: 0, delta: 0}),
    setReader: () => undefined,
});
const noopLatency = (): ILatency => ({
    observe: () => undefined,
    read: () => ({value: 0, count: 0, min: 0, max: 0, sum: 0, delta: 0}),
});

function bindCounter(registry: IMetricsRegistry, name: string, tags?: IMetricTags): ICounter {
    const metric = registry.counter(name);
    return {
        inc: (value, extra) => metric.inc(value, tags || extra ? {...tags, ...extra} : undefined),
        read: extra => metric.read(tags || extra ? {...tags, ...extra} : undefined),
    };
}

function bindGauge(registry: IMetricsRegistry, name: string, tags?: IMetricTags): IGauge {
    const metric = registry.gauge(name);
    return {
        set: (value, extra) =>
            metric.set(value, tags || extra ? {...tags, ...extra} : undefined),
        inc: (value, extra) =>
            metric.inc(value, tags || extra ? {...tags, ...extra} : undefined),
        dec: (value, extra) =>
            metric.dec(value, tags || extra ? {...tags, ...extra} : undefined),
        read: extra => metric.read(tags || extra ? {...tags, ...extra} : undefined),
        setReader: (read, extra) =>
            metric.setReader(read, tags || extra ? {...tags, ...extra} : undefined),
    };
}

function bindLatency(registry: IMetricsRegistry, name: string, tags?: IMetricTags): ILatency {
    const metric = registry.latency(name);
    return {
        observe: (milliseconds, extra) =>
            metric.observe(milliseconds, tags || extra ? {...tags, ...extra} : undefined),
        read: extra => metric.read(tags || extra ? {...tags, ...extra} : undefined),
    };
}

export default class Metrics extends Internal implements IMetrics {
    #config: IMetricsConfig = {
        enabled: true,
        prefix: 'blong',
        capture: {intervalMs: 10_000},
        ring: {},
        ringPerMethod: false,
        maxSeries: 2000,
        tag: {},
    };
    #registry?: IMetricsRegistry;
    #tags: IMetricTags = {};
    #monitor?: IProcessMetricsMonitor;
    #facades = new Map<string, IAdapterMetrics>();

    public constructor(config: IMetricsConfig = {}, api?: {log?: ILog}) {
        super({log: api?.log});
        this.merge(this.#config, config);
    }

    public get enabled(): boolean {
        return this.#config.enabled !== false;
    }

    public get registry(): IMetricsRegistry | undefined {
        return this.#registry;
    }

    public async init(): Promise<void> {
        if (!this.enabled) return;
        this.#tags = resolveTags(this.#config);
        this.#registry = createMetricsRegistry({
            prefix: this.#config.prefix ?? 'blong',
            maxSeries: this.#config.maxSeries ?? 2000,
            capture: {intervalMs: this.#config.capture?.intervalMs ?? 10_000},
            ring: this.#config.ring ?? {},
            ringPerMethod: this.#config.ringPerMethod === true,
        });
        this.#monitor = registerProcessMetrics(this.#registry);
    }

    public async stop(): Promise<void> {
        this.#monitor?.stop();
        this.#registry?.stop();
    }

    public forAdapter(identity: IAdapterIdentity): IAdapterMetrics | undefined {
        const registry = this.#registry;
        if (!registry) return undefined;
        const cacheKey = `${identity.realm}\u0000${identity.adapter}\u0000${identity.type}`;
        let facade = this.#facades.get(cacheKey);
        if (!facade) {
            facade = adapterMetrics(registry, identity);
            this.#facades.set(cacheKey, facade);
        }
        return facade;
    }

    public counter(name: string, tags?: IMetricTags): ICounter {
        return this.#registry ? bindCounter(this.#registry, name, tags) : noopCounter();
    }

    public gauge(name: string, tags?: IMetricTags): IGauge {
        return this.#registry ? bindGauge(this.#registry, name, tags) : noopGauge();
    }

    public latency(name: string, tags?: IMetricTags): ILatency {
        return this.#registry ? bindLatency(this.#registry, name, tags) : noopLatency();
    }

    public scrape(options?: {delta?: boolean; tags?: IMetricTags}): {
        text: string;
        seq: number;
    } {
        const registry = this.#registry;
        if (!registry) return {text: '', seq: 0};
        const text = renderMetrics(registry, {
            tags: {...this.#tags, ...(options?.tags ?? {})},
            delta: options?.delta === true,
        });
        return {text, seq: registry.seq};
    }

    public history(): IMetricHistory {
        const registry = this.#registry;
        if (!registry) {
            return {
                capture: {intervalMs: this.#config.capture?.intervalMs ?? 10_000},
                rings: [],
                series: [],
            };
        }
        return registry.history();
    }
}
