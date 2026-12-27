/**
 * Metrics — a small fixed vocabulary, its window readings, its history rings and the Prometheus
 * rendering.
 *
 * The metric name is a constant per deployment (`@@D-1199`); the identity travels in one-letter
 * labels (`@@D-1200`). The scrape window and the history rings are two independent views
 * (`@@D-1202`): the exposition resets the window after a render, while the rings consume one
 * best-effort capture on their own clock (`@@D-1201`). Nothing here imports a `node:` builtin, so
 * the root stays importable in a page (`@@D-912`).
 */

export type MetricKind = 'counter' | 'gauge' | 'latency';

/** A flat label map. Values are rendered as text. */
export type IMetricTags = Record<string, string | number>;

/** The window since the last `resetWindow()`. The exposition closes it after each scrape. */
export interface IMetricWindow {
    count: number;
    min: number;
    max: number;
    sum: number;
}

/** One reading: the accumulated value, the window and the value a delta compares. */
export interface IMetricReading {
    value: number;
    count: number;
    min: number;
    max: number;
    sum: number;
    delta: number;
}

export interface ICounter {
    inc(value?: number, tags?: IMetricTags): void;
    read(tags?: IMetricTags): IMetricReading;
}

export interface IGauge {
    set(value: number, tags?: IMetricTags): void;
    inc(value?: number, tags?: IMetricTags): void;
    dec(value?: number, tags?: IMetricTags): void;
    read(tags?: IMetricTags): IMetricReading;
    setReader(read: () => number, tags?: IMetricTags): void;
}

export interface ILatency {
    observe(milliseconds: number, tags?: IMetricTags): void;
    read(tags?: IMetricTags): IMetricReading;
}

/** One series in the ordered snapshot `series()` answers. */
export interface ISeriesSnapshot {
    name: string;
    kind: MetricKind;
    key: string;
    labels: Record<string, string>;
    /** Counter total, gauge current value, or latency sum in milliseconds. */
    value: number;
    /** Latency observation count; zero for the other kinds. */
    count: number;
    /** Latency total sum in milliseconds; the current value for the other kinds. */
    sum: number;
    delta: number;
    window: IMetricWindow;
}

/** One capture of every registered series. */
export interface ICaptureSeries {
    key: string;
    name: string;
    kind: MetricKind;
    labels: Record<string, string>;
    value: number;
    count: number;
}

export interface IMetricCapture {
    at: number;
    seq: number;
    series: ICaptureSeries[];
}

export interface IRingConfig {
    /** Whole number of captures per slot. A fractional value is refused at construction. */
    every: number;
    /** Number of closed slots kept. */
    points: number;
}

export interface IRingDescriptor {
    name: string;
    every: number;
    points: number;
    intervalMs: number;
}

/** One closed slot derived from the captures it received. */
export interface IHistoryPoint {
    at: number;
    samples: number;
    count: number;
    min: number;
    max: number;
    sum: number;
    avg?: number;
    rate?: number;
}

export interface ISeriesHistory {
    key: string;
    name: string;
    kind: MetricKind;
    labels: Record<string, string>;
    rings: Record<string, IHistoryPoint[]>;
}

export interface IMetricHistory {
    capture: {intervalMs: number};
    rings: IRingDescriptor[];
    series: ISeriesHistory[];
}

export interface IMetricScheduler {
    setInterval(fn: () => void, milliseconds: number): unknown;
    clearInterval(handle: unknown): void;
}

export interface IMetricRegistryOptions {
    prefix?: string;
    /** Zero means no cap. */
    maxSeries?: number;
    now?: () => number;
    clock?: () => number;
    capture?: {
        intervalMs?: number;
        onCapture?: (capture: IMetricCapture) => void;
    };
    /** Called after each capture; injectable for a test that wants to watch the cadence. */
    captureFunction?: () => void;
    ring?: Record<string, IRingConfig>;
    ringPerMethod?: boolean;
    scheduler?: IMetricScheduler;
}

export interface IMetricsRegistry {
    readonly prefix: string;
    readonly seq: number;
    readonly dropped: number;
    readonly captureIntervalMs: number;
    counter(name: string): ICounter;
    gauge(name: string): IGauge;
    latency(name: string): ILatency;
    metricKind(name: string): MetricKind | undefined;
    read(kind: MetricKind, name: string, tags?: IMetricTags): IMetricReading;
    series(): ISeriesSnapshot[];
    resetWindow(): void;
    capture(): IMetricCapture;
    history(): IMetricHistory;
    stop(): void;
}

/** The process-level metrics surface handed to components through the runtime api. */
export interface IMetrics {
    readonly enabled: boolean;
    readonly registry?: IMetricsRegistry;
    forAdapter(identity: IAdapterIdentity): IAdapterMetrics | undefined;
    counter(name: string, tags?: IMetricTags): ICounter;
    gauge(name: string, tags?: IMetricTags): IGauge;
    latency(name: string, tags?: IMetricTags): ILatency;
    scrape(options?: {delta?: boolean; tags?: IMetricTags}): {text: string; seq: number};
    history(): IMetricHistory;
}

export interface IAdapterIdentity {
    realm: string;
    adapter: string;
    type: string;
}

/**
 * The facade an adapter holds. Its predefined members (`calls`, `errors`, `latency`, `in_flight`,
 * `bytes`) already carry the adapter's `r`/`a`/`t` labels. `latency` can also be called with a
 * metric name to create a custom latency family, while `latency.observe(...)` records the predefined
 * one.
 */
export interface IAdapterLatencyMember extends ILatency {
    (name: string, tags?: IMetricTags): ILatency;
}

export interface IAdapterMetrics {
    counter(name: string, tags?: IMetricTags): ICounter;
    gauge(name: string, tags?: IMetricTags): IGauge;
    latency: IAdapterLatencyMember;
    calls: ICounter;
    errors: ICounter;
    in_flight: IGauge;
    bytes: ICounter;
    scrape(options?: {delta?: boolean}): {text: string; seq: number};
    history(): IMetricHistory;
}

/** Canonical order of the one-letter labels (`@@D-1200`). */
const LABEL_ORDER = ['r', 'a', 't', 'm', 'e', 'o', 'c', 'k', 's', 'p', 'n', 'v'];

function orderedKeys(keys: string[]): string[] {
    return [...keys].sort((a, b) => {
        const ia = LABEL_ORDER.indexOf(a);
        const ib = LABEL_ORDER.indexOf(b);
        if (ia === -1 && ib === -1) return a.localeCompare(b);
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
    });
}

function normaliseTags(tags?: IMetricTags): Record<string, string> {
    if (!tags) return {};
    const result: Record<string, string> = {};
    for (const key of orderedKeys(Object.keys(tags))) {
        const value = tags[key];
        if (value !== undefined) result[key] = String(value);
    }
    return result;
}

function mergeTags(base: IMetricTags | undefined, extra?: IMetricTags): IMetricTags {
    return {...(base ?? {}), ...(extra ?? {})};
}

function labelKey(labels: Record<string, string>): string {
    return orderedKeys(Object.keys(labels))
        .map(key => `${key}=${JSON.stringify(labels[key])}`)
        .join(',');
}

function windowOf(window: {count: number; min: number; max: number; sum: number}): IMetricWindow {
    return {
        count: window.count,
        min: window.count === 0 ? 0 : window.min,
        max: window.count === 0 ? 0 : window.max,
        sum: window.sum,
    };
}

function observeWindow(
    window: {count: number; min: number; max: number; sum: number},
    value: number,
): void {
    if (!Number.isFinite(value)) return;
    if (window.count === 0) {
        window.min = value;
        window.max = value;
    } else {
        if (value < window.min) window.min = value;
        if (value > window.max) window.max = value;
    }
    window.sum += value;
    window.count += 1;
}

function clearWindow(window: {count: number; min: number; max: number; sum: number}): void {
    window.count = 0;
    window.min = Infinity;
    window.max = -Infinity;
    window.sum = 0;
}

interface ISeriesState {
    name: string;
    kind: MetricKind;
    key: string;
    labels: Record<string, string>;
    value: number;
    count: number;
    window: {count: number; min: number; max: number; sum: number};
    deltaBase: number;
    reader?: () => number;
}

interface IRingCapture {
    at: number;
    value: number;
    count: number;
    deltaValue: number;
    deltaCount: number;
}

interface IRingSeriesState {
    epoch: number | null;
    currentSlot: number | null;
    captures: IRingCapture[];
    lastValue?: number;
    lastCount?: number;
    closed: IHistoryPoint[];
}

const DEFAULT_CAPTURE_INTERVAL_MS = 10_000;
const DEFAULT_PREFIX = 'blong';
const DEFAULT_MAX_SERIES = 0;

const defaultScheduler: IMetricScheduler = {
    setInterval(fn, milliseconds) {
        const handle = setInterval(fn, milliseconds);
        (handle as {unref?: () => void}).unref?.();
        return handle;
    },
    clearInterval(handle) {
        clearInterval(handle as ReturnType<typeof setInterval>);
    },
};

const HELP_TEXT: Record<string, string> = {
    calls: 'Calls answered by adapters.',
    errors: 'Errors raised by adapters.',
    latency: 'Call latency in seconds.',
    in_flight: 'Calls currently in flight.',
    bytes: 'Bytes transferred by adapters.',
    requests: 'HTTP requests served.',
    request_latency: 'HTTP request latency in seconds.',
    request_in_flight: 'HTTP requests currently in flight.',
    connections: 'Open TCP connections.',
    node_uptime_seconds: 'Process uptime in seconds.',
    node_memory_bytes: 'Process memory usage in bytes.',
    node_cpu_seconds_total: 'Process CPU time in seconds.',
    node_event_loop_lag_seconds: 'Event loop lag in seconds.',
    node_handles: 'Active resource handles.',
};

function escapeLabelValue(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function escapeHelp(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n');
}

function formatLabels(labels: Record<string, string>): string {
    const keys = orderedKeys(Object.keys(labels));
    if (keys.length === 0) return '';
    return `{${keys.map(key => `${key}="${escapeLabelValue(labels[key])}"`).join(',')}}`;
}

function formatNumber(value: number): string {
    return Number.isFinite(value) ? String(value) : '0';
}

function renderedFamily(prefix: string, name: string, kind: MetricKind): string {
    const base = `${prefix}_${name}`;
    if (kind === 'counter') return base.endsWith('_total') ? base : `${base}_total`;
    if (kind === 'latency') return base.endsWith('_seconds') ? base : `${base}_seconds`;
    return base;
}

class MetricRegistry implements IMetricsRegistry {
    public readonly prefix: string;
    public readonly captureIntervalMs: number;
    readonly #now: () => number;
    readonly #scheduler: IMetricScheduler;
    readonly #maxSeries: number;
    readonly #ringPerMethod: boolean;
    readonly #rings: Map<string, IRingDescriptor>;
    readonly #ringStates = new Map<string, IRingSeriesState>();
    readonly #families = new Map<string, {kind: MetricKind; metric: ICounter | IGauge | ILatency}>();
    readonly #series = new Map<string, ISeriesState>();
    readonly #onCapture?: (capture: IMetricCapture) => void;
    readonly #captureFunction?: () => void;
    #seq = 0;
    #dropped = 0;
    #timer: unknown;

    public constructor(options: IMetricRegistryOptions = {}) {
        this.prefix = options.prefix ?? DEFAULT_PREFIX;
        this.#maxSeries = options.maxSeries ?? DEFAULT_MAX_SERIES;
        this.#now = options.now ?? options.clock ?? (() => Date.now());
        this.#scheduler = options.scheduler ?? defaultScheduler;
        this.#ringPerMethod = options.ringPerMethod === true;
        this.captureIntervalMs = options.capture?.intervalMs ?? DEFAULT_CAPTURE_INTERVAL_MS;
        this.#onCapture = options.capture?.onCapture;
        this.#captureFunction = options.captureFunction;
        this.#rings = new Map();
        for (const [name, ring] of Object.entries(options.ring ?? {})) {
            if (!Number.isInteger(ring.every) || ring.every < 1) {
                throw new Error(
                    `metrics: ring "${name}" must declare a whole number of captures per slot, not ${String(ring.every)}`,
                );
            }
            if (!Number.isInteger(ring.points) || ring.points < 1) {
                throw new Error(
                    `metrics: ring "${name}" must declare a whole number of points, not ${String(ring.points)}`,
                );
            }
            this.#rings.set(name, {
                name,
                every: ring.every,
                points: ring.points,
                intervalMs: ring.every * this.captureIntervalMs,
            });
        }
        if (this.#rings.size > 0 && this.captureIntervalMs > 0) {
            this.#timer = this.#scheduler.setInterval(() => {
                this.capture();
            }, this.captureIntervalMs);
            (this.#timer as {unref?: () => void} | undefined)?.unref?.();
        }
    }

    public get seq(): number {
        return this.#seq;
    }

    public get dropped(): number {
        return this.#dropped;
    }

    public counter(name: string): ICounter {
        return this.#instance(name, 'counter') as ICounter;
    }

    public gauge(name: string): IGauge {
        return this.#instance(name, 'gauge') as IGauge;
    }

    public latency(name: string): ILatency {
        return this.#instance(name, 'latency') as ILatency;
    }

    #instance(name: string, kind: MetricKind): ICounter | IGauge | ILatency {
        const existing = this.#families.get(name);
        if (existing) {
            if (existing.kind !== kind) {
                throw new Error(
                    `metrics: "${name}" is already registered as a ${existing.kind}, not a ${kind}`,
                );
            }
            return existing.metric;
        }
        const metric: ICounter | IGauge | ILatency =
            kind === 'counter'
                ? new CounterMetric(this, name)
                : kind === 'gauge'
                  ? new GaugeMetric(this, name)
                  : new LatencyMetric(this, name);
        this.#families.set(name, {kind, metric});
        return metric;
    }

    #seriesFor(name: string, kind: MetricKind, tags?: IMetricTags): ISeriesState {
        const labels = normaliseTags(tags);
        const key = `${name}:${labelKey(labels)}`;
        const existing = this.#series.get(key);
        if (existing) return existing;
        if (this.#maxSeries > 0 && this.#series.size >= this.#maxSeries) {
            this.#dropped += 1;
            const overflowLabels = normaliseTags({...labels, m: 'other'});
            const overflowKey = `${name}:${labelKey(overflowLabels)}`;
            const overflow = this.#series.get(overflowKey);
            if (overflow) return overflow;
            const created = this.#newSeries(name, kind, overflowLabels, overflowKey);
            this.#series.set(overflowKey, created);
            return created;
        }
        const created = this.#newSeries(name, kind, labels, key);
        this.#series.set(key, created);
        this.#seq += 1;
        return created;
    }

    #newSeries(
        name: string,
        kind: MetricKind,
        labels: Record<string, string>,
        key: string,
    ): ISeriesState {
        return {
            name,
            kind,
            key,
            labels,
            value: 0,
            count: 0,
            window: {count: 0, min: Infinity, max: -Infinity, sum: 0},
            deltaBase: 0,
        };
    }

    #syncReader(series: ISeriesState): void {
        if (!series.reader) return;
        const next = Number(series.reader());
        if (Number.isFinite(next) && next !== series.value) {
            series.value = next;
            this.#seq += 1;
        }
        observeWindow(series.window, series.value);
    }

    public recordCounter(name: string, amount: number, tags?: IMetricTags): void {
        if (!Number.isFinite(amount)) return;
        const series = this.#seriesFor(name, 'counter', tags);
        series.value += amount;
        observeWindow(series.window, amount);
        this.#seq += 1;
    }

    public recordGauge(name: string, change: 'set' | 'inc' | 'dec', value: number, tags?: IMetricTags): void {
        if (!Number.isFinite(value)) return;
        const series = this.#seriesFor(name, 'gauge', tags);
        if (change === 'set') series.value = value;
        else if (change === 'inc') series.value += Math.abs(value);
        else series.value -= Math.abs(value);
        observeWindow(series.window, series.value);
        this.#seq += 1;
    }

    public recordLatency(name: string, milliseconds: number, tags?: IMetricTags): void {
        if (!Number.isFinite(milliseconds)) return;
        const series = this.#seriesFor(name, 'latency', tags);
        series.value += milliseconds;
        series.count += 1;
        observeWindow(series.window, milliseconds);
        this.#seq += 1;
    }

    public setGaugeReader(name: string, read: () => number, tags?: IMetricTags): void {
        const series = this.#seriesFor(name, 'gauge', tags);
        series.reader = read;
        this.#syncReader(series);
    }

    public metricKind(name: string): MetricKind | undefined {
        return this.#families.get(name)?.kind;
    }

    public read(kind: MetricKind, name: string, tags?: IMetricTags): IMetricReading {
        const states = tags ? [this.#find(kind, name, tags)].filter((s): s is ISeriesState => Boolean(s)) : this.#familyStates(kind, name);
        if (states.length === 0) {
            return {value: 0, count: 0, min: 0, max: 0, sum: 0, delta: 0};
        }
        if (states.length === 1) {
            const series = states[0];
            this.#syncReader(series);
            const window = windowOf(series.window);
            return {
                value: series.value,
                count: window.count,
                min: window.min,
                max: window.max,
                sum: window.sum,
                delta: series.value - series.deltaBase,
            };
        }
        const window = {count: 0, min: Infinity, max: -Infinity, sum: 0};
        let value = 0;
        let delta = 0;
        for (const series of states) {
            this.#syncReader(series);
            const item = windowOf(series.window);
            value += series.value;
            delta += series.value - series.deltaBase;
            window.count += item.count;
            window.sum += item.sum;
            if (item.count > 0) {
                window.min = Math.min(window.min, item.min);
                window.max = Math.max(window.max, item.max);
            }
        }
        return {
            value,
            count: window.count,
            min: window.count === 0 ? 0 : window.min,
            max: window.count === 0 ? 0 : window.max,
            sum: window.sum,
            delta,
        };
    }

    #find(kind: MetricKind, name: string, tags?: IMetricTags): ISeriesState | undefined {
        if (this.#families.get(name)?.kind !== kind) return undefined;
        const labels = normaliseTags(tags);
        return this.#series.get(`${name}:${labelKey(labels)}`);
    }

    #familyStates(kind: MetricKind, name: string): ISeriesState[] {
        const states: ISeriesState[] = [];
        for (const series of this.#series.values()) {
            if (series.kind === kind && series.name === name) states.push(series);
        }
        return states;
    }

    #snapshots(): ISeriesSnapshot[] {
        const snapshots: ISeriesSnapshot[] = [];
        for (const series of this.#series.values()) {
            this.#syncReader(series);
            const window = windowOf(series.window);
            snapshots.push({
                name: series.name,
                kind: series.kind,
                key: series.key,
                labels: series.labels,
                value: series.value,
                count: series.count,
                sum: series.value,
                delta: series.value - series.deltaBase,
                window,
            });
        }
        snapshots.sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
        return snapshots;
    }

    public series(): ISeriesSnapshot[] {
        return this.#snapshots();
    }

    public resetWindow(): void {
        for (const series of this.#series.values()) {
            clearWindow(series.window);
            series.deltaBase = series.value;
        }
    }

    public capture(): IMetricCapture {
        const at = this.#now();
        const series = this.#snapshots();
        const capture: IMetricCapture = {
            at,
            seq: this.#seq,
            series: series.map(item => ({
                key: item.key,
                name: item.name,
                kind: item.kind,
                labels: item.labels,
                value: item.value,
                count: item.count,
            })),
        };
        if (this.#rings.size > 0) {
            for (const item of series) {
                if (!this.#ringEligible(item)) continue;
                for (const [ringName, ring] of this.#rings) {
                    this.#feedRing(ringName, ring, item, at);
                }
            }
        }
        this.#onCapture?.(capture);
        this.#captureFunction?.();
        return capture;
    }

    #ringEligible(series: ISeriesSnapshot): boolean {
        if (this.#ringPerMethod) return true;
        const method = series.labels.m;
        return method === undefined || method === '*';
    }

    #feedRing(ringName: string, ring: IRingDescriptor, series: ISeriesSnapshot, at: number): void {
        const stateKey = `${ringName}\u0000${series.key}`;
        let state = this.#ringStates.get(stateKey);
        if (!state) {
            state = {
                epoch: null,
                currentSlot: null,
                captures: [],
                lastValue: series.kind === 'gauge' ? series.value : 0,
                lastCount: 0,
                closed: [],
            };
            this.#ringStates.set(stateKey, state);
        }
        if (state.epoch === null) state.epoch = at;
        const slotMs = ring.intervalMs;
        let slot = Math.floor((at - state.epoch) / slotMs);
        if (state.currentSlot === null) state.currentSlot = slot;
        if (slot < state.currentSlot) slot = state.currentSlot;
        if (slot > state.currentSlot) {
            this.#closeSlot(state, state.currentSlot ?? slot, series.kind, at, ring);
            for (let skipped = state.currentSlot + 1; skipped < slot; skipped += 1) {
                this.#pushEmptySlot(state, skipped, ring, series.kind);
            }
            state.currentSlot = slot;
            state.captures = [];
        }
        const deltaValue =
            state.lastValue === undefined ? 0 : series.value - state.lastValue;
        const deltaCount =
            state.lastCount === undefined ? 0 : series.count - state.lastCount;
        state.lastValue = series.value;
        state.lastCount = series.count;
        state.captures.push({
            at,
            value: series.value,
            count: series.count,
            deltaValue,
            deltaCount,
        });
        if (state.captures.length >= ring.every) {
            this.#closeSlot(state, state.currentSlot, series.kind, at, ring);
            state.currentSlot += 1;
            state.captures = [];
        }
    }

    #slotAt(state: IRingSeriesState, slot: number, ring: IRingDescriptor): number {
        return (state.epoch ?? 0) + (slot + 1) * ring.intervalMs;
    }

    #pushEmptySlot(
        state: IRingSeriesState,
        slot: number,
        ring: IRingDescriptor,
        kind: MetricKind,
    ): void {
        const point: IHistoryPoint = {
            at: this.#slotAt(state, slot, ring),
            samples: 0,
            count: 0,
            min: 0,
            max: 0,
            sum: 0,
        };
        if (kind === 'counter') point.rate = 0;
        else point.avg = 0;
        this.#pushPoint(state, point, ring.points);
    }

    #pushPoint(state: IRingSeriesState, point: IHistoryPoint, points: number): void {
        state.closed.push(point);
        if (state.closed.length > points) state.closed.splice(0, state.closed.length - points);
    }

    #closeSlot(
        state: IRingSeriesState,
        slot: number,
        kind: MetricKind,
        fallbackAt: number,
        ring: IRingDescriptor,
    ): void {
        const captures = state.captures;
        const at =
            state.epoch === null
                ? fallbackAt
                : this.#slotAt(state, slot, ring);
        if (captures.length === 0) {
            this.#pushEmptySlot(state, slot, ring, kind);
            return;
        }
        const slotSeconds = ring.intervalMs / 1000;
        const samples = captures.length;
        if (kind === 'counter') {
            const deltas = captures.map(item => item.deltaValue);
            const sum = deltas.reduce((total, value) => total + value, 0);
            const min = Math.min(...deltas);
            const max = Math.max(...deltas);
            this.#pushPoint(
                state,
                {
                    at,
                    samples,
                    count: samples,
                    min,
                    max,
                    sum,
                    rate: slotSeconds > 0 ? sum / slotSeconds : 0,
                },
                ring.points,
            );
            return;
        }
        if (kind === 'latency') {
            const totalSum = captures.reduce((total, item) => total + item.deltaValue, 0);
            const totalCount = captures.reduce((total, item) => total + item.deltaCount, 0);
            const averages = captures
                .filter(item => item.deltaCount > 0)
                .map(item => item.deltaValue / item.deltaCount);
            const min = averages.length ? Math.min(...averages) : 0;
            const max = averages.length ? Math.max(...averages) : 0;
            this.#pushPoint(
                state,
                {
                    at,
                    samples,
                    count: totalCount,
                    min,
                    max,
                    sum: totalSum,
                    avg: totalCount > 0 ? totalSum / totalCount : 0,
                },
                ring.points,
            );
            return;
        }
        const values = captures.map(item => item.value);
        const sum = values.reduce((total, value) => total + value, 0);
        this.#pushPoint(
            state,
            {
                at,
                samples,
                count: samples,
                min: Math.min(...values),
                max: Math.max(...values),
                sum,
                avg: sum / samples,
            },
            ring.points,
        );
    }

    public history(): IMetricHistory {
        const snapshots = this.#snapshots();
        const series: ISeriesHistory[] = [];
        for (const item of snapshots) {
            if (!this.#ringEligible(item)) continue;
            const rings: Record<string, IHistoryPoint[]> = {};
            for (const ringName of this.#rings.keys()) {
                const state = this.#ringStates.get(`${ringName}\u0000${item.key}`);
                rings[ringName] = state ? state.closed.map(point => ({...point})) : [];
            }
            series.push({
                key: item.key,
                name: item.name,
                kind: item.kind,
                labels: item.labels,
                rings,
            });
        }
        return {
            capture: {intervalMs: this.captureIntervalMs},
            rings: [...this.#rings.values()].map(ring => ({...ring})),
            series,
        };
    }

    public stop(): void {
        if (this.#timer !== undefined) {
            this.#scheduler.clearInterval(this.#timer);
            this.#timer = undefined;
        }
    }
}

class CounterMetric implements ICounter {
    readonly #registry: MetricRegistry;
    readonly #name: string;
    public constructor(registry: MetricRegistry, name: string) {
        this.#registry = registry;
        this.#name = name;
    }
    public inc(value = 1, tags?: IMetricTags): void {
        this.#registry.recordCounter(this.#name, value, tags);
    }
    public read(tags?: IMetricTags): IMetricReading {
        return this.#registry.read('counter', this.#name, tags);
    }
}

class GaugeMetric implements IGauge {
    readonly #registry: MetricRegistry;
    readonly #name: string;
    public constructor(registry: MetricRegistry, name: string) {
        this.#registry = registry;
        this.#name = name;
    }
    public set(value: number, tags?: IMetricTags): void {
        this.#registry.recordGauge(this.#name, 'set', value, tags);
    }
    public inc(value = 1, tags?: IMetricTags): void {
        this.#registry.recordGauge(this.#name, 'inc', value, tags);
    }
    public dec(value = 1, tags?: IMetricTags): void {
        this.#registry.recordGauge(this.#name, 'dec', value, tags);
    }
    public read(tags?: IMetricTags): IMetricReading {
        return this.#registry.read('gauge', this.#name, tags);
    }
    public setReader(read: () => number, tags?: IMetricTags): void {
        this.#registry.setGaugeReader(this.#name, read, tags);
    }
}

class LatencyMetric implements ILatency {
    readonly #registry: MetricRegistry;
    readonly #name: string;
    public constructor(registry: MetricRegistry, name: string) {
        this.#registry = registry;
        this.#name = name;
    }
    public observe(milliseconds: number, tags?: IMetricTags): void {
        this.#registry.recordLatency(this.#name, milliseconds, tags);
    }
    public read(tags?: IMetricTags): IMetricReading {
        return this.#registry.read('latency', this.#name, tags);
    }
}

export function createRegistry(options: IMetricRegistryOptions = {}): IMetricsRegistry {
    return new MetricRegistry(options);
}

interface IDeltaCursor {
    value: number;
    count: number;
}

const cursors = new WeakMap<object, Map<string, IDeltaCursor>>();

export function render(
    registry: IMetricsRegistry,
    options: {tags?: IMetricTags; delta?: boolean} = {},
): string {
    const snapshots = registry.series();
    const delta = options.delta === true;
    const cursor = cursors.get(registry) ?? new Map<string, IDeltaCursor>();
    cursors.set(registry, cursor);
    const processTags = normaliseTags(options.tags);
    const selected: ISeriesSnapshot[] = [];
    for (const snapshot of snapshots) {
        const previous = cursor.get(snapshot.key);
        const changed =
            !previous ||
            previous.value !== snapshot.value ||
            previous.count !== snapshot.count;
        cursor.set(snapshot.key, {value: snapshot.value, count: snapshot.count});
        if (!delta || changed) selected.push(snapshot);
    }
    const families = new Map<
        string,
        {kind: MetricKind; name: string; series: ISeriesSnapshot[]}
    >();
    for (const snapshot of selected) {
        const family = renderedFamily(registry.prefix, snapshot.name, snapshot.kind);
        let entry = families.get(family);
        if (!entry) {
            entry = {kind: snapshot.kind, name: snapshot.name, series: []};
            families.set(family, entry);
        }
        entry.series.push(snapshot);
    }
    const lines: string[] = [];
    for (const family of [...families.keys()].sort((a, b) => a.localeCompare(b))) {
        const entry = families.get(family)!;
        const type =
            entry.kind === 'counter'
                ? 'counter'
                : entry.kind === 'latency'
                  ? 'summary'
                  : 'gauge';
        const help = HELP_TEXT[entry.name] ?? entry.name;
        lines.push(`# HELP ${family} ${escapeHelp(help)}`);
        lines.push(`# TYPE ${family} ${type}`);
        const ordered = [...entry.series].sort((a, b) => {
            const labelsA = formatLabels({...a.labels, ...processTags});
            const labelsB = formatLabels({...b.labels, ...processTags});
            return labelsA.localeCompare(labelsB);
        });
        for (const snapshot of ordered) {
            const labels = formatLabels({...snapshot.labels, ...processTags});
            if (snapshot.kind === 'counter') {
                lines.push(`${family}${labels} ${formatNumber(snapshot.value)}`);
            } else if (snapshot.kind === 'gauge') {
                const min =
                    snapshot.window.count > 0 ? snapshot.window.min : snapshot.value;
                const max =
                    snapshot.window.count > 0 ? snapshot.window.max : snapshot.value;
                lines.push(`${family}${labels} ${formatNumber(snapshot.value)}`);
                lines.push(`${family}_min${labels} ${formatNumber(min)}`);
                lines.push(`${family}_max${labels} ${formatNumber(max)}`);
            } else {
                const min =
                    snapshot.window.count > 0 ? snapshot.window.min / 1000 : 0;
                const max =
                    snapshot.window.count > 0 ? snapshot.window.max / 1000 : 0;
                lines.push(
                    `${family}_sum${labels} ${formatNumber(snapshot.value / 1000)}`,
                );
                lines.push(`${family}_count${labels} ${formatNumber(snapshot.count)}`);
                lines.push(`${family}_min${labels} ${formatNumber(min)}`);
                lines.push(`${family}_max${labels} ${formatNumber(max)}`);
            }
        }
    }
    registry.resetWindow();
    return lines.length > 0 ? `${lines.join('\n')}\n` : '';
}

/** Build the facade one adapter holds, merging the adapter's `r`/`a`/`t` labels once. */
export function adapterMetrics(
    registry: IMetricsRegistry,
    identity: IAdapterIdentity,
): IAdapterMetrics {
    const base: IMetricTags = {
        r: identity.realm,
        a: identity.adapter,
        t: identity.type,
    };
    const bindCounter = (name: string, extra?: IMetricTags): ICounter => {
        const metric = registry.counter(name);
        const tags = mergeTags(base, extra);
        return {
            inc: (value, callTags) => metric.inc(value, mergeTags(tags, callTags)),
            read: callTags => metric.read(mergeTags(tags, callTags)),
        };
    };
    const bindGauge = (name: string, extra?: IMetricTags): IGauge => {
        const metric = registry.gauge(name);
        const tags = mergeTags(base, extra);
        return {
            set: (value, callTags) => metric.set(value, mergeTags(tags, callTags)),
            inc: (value, callTags) => metric.inc(value, mergeTags(tags, callTags)),
            dec: (value, callTags) => metric.dec(value, mergeTags(tags, callTags)),
            read: callTags => metric.read(mergeTags(tags, callTags)),
            setReader: (read, callTags) =>
                metric.setReader(read, mergeTags(tags, callTags)),
        };
    };
    const bindLatency = (name: string, extra?: IMetricTags): ILatency => {
        const metric = registry.latency(name);
        const tags = mergeTags(base, extra);
        return {
            observe: (milliseconds, callTags) =>
                metric.observe(milliseconds, mergeTags(tags, callTags)),
            read: callTags => metric.read(mergeTags(tags, callTags)),
        };
    };
    const predefinedLatency = bindLatency('latency');
    const latency = Object.assign(
        (name: string, tags?: IMetricTags) => bindLatency(name, tags),
        predefinedLatency,
    ) as IAdapterLatencyMember;
    return {
        counter: (name, tags) => bindCounter(name, tags),
        gauge: (name, tags) => bindGauge(name, tags),
        latency,
        calls: bindCounter('calls'),
        errors: bindCounter('errors'),
        in_flight: bindGauge('in_flight'),
        bytes: bindCounter('bytes', {m: '*'}),
        scrape: options => {
            const text = render(registry, {delta: options?.delta});
            return {text, seq: registry.seq};
        },
        history: () => registry.history(),
    };
}
