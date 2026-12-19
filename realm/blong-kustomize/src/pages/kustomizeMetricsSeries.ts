import type {
    IHistoryPoint,
    IMetricsSource,
    ISeriesHistory,
    MetricKind,
} from '../../metricsTypes.ts';

/** One ring a page can choose from, deduplicated across sources by name. */
export interface IRingChoice {
    name: string;
    intervalMs: number;
    points: number;
}

/** One chart line, named after the adapter/orchestrator (or the process metric) it belongs to. */
export interface IMetricsLine {
    id: string;
    label: string;
    kind: MetricKind;
    points: Array<{at: number; value: number}>;
}

/** The colours the chart's lines and legend use. Kept here so both read the same index. */
export const CHART_COLORS = [
    '#4ea1ff',
    '#ffb74d',
    '#81c784',
    '#e57373',
    '#ba68c8',
    '#4db6ac',
    '#f06292',
    '#ffd54f',
    '#9575cd',
    '#aed581',
];

export const chartColor = (index: number): string =>
    CHART_COLORS[((index % CHART_COLORS.length) + CHART_COLORS.length) % CHART_COLORS.length]!;

/** Every ring name the histories configured, in the order the processes report them. */
export function ringsOf(sources: readonly IMetricsSource[]): IRingChoice[] {
    const byName = new Map<string, IRingChoice>();
    for (const source of sources) {
        for (const ring of source.history?.rings ?? []) {
            if (!byName.has(ring.name)) {
                byName.set(ring.name, {
                    name: ring.name,
                    intervalMs: ring.intervalMs,
                    points: ring.points,
                });
            }
        }
    }
    return [...byName.values()];
}

/** The metric names that have at least one point in the chosen ring, sorted. */
export function metricNamesOf(sources: readonly IMetricsSource[], ring: string): string[] {
    const names = new Set<string>();
    for (const source of sources) {
        for (const series of source.history?.series ?? []) {
            if ((series.rings?.[ring]?.length ?? 0) > 0) names.add(series.name);
        }
    }
    return [...names].sort((left, right) => left.localeCompare(right));
}

/** The value a point contributes to its chart: rate for counters, average for the rest. */
export function pointValue(series: ISeriesHistory, point: IHistoryPoint): number {
    if (series.kind === 'counter') return point.rate ?? 0;
    if (series.kind === 'latency') {
        return point.avg ?? (point.count > 0 ? point.sum / point.count : 0);
    }
    return point.avg ?? (point.samples > 0 ? point.sum / point.samples : 0);
}

/** A human label for one series: the adapter id, or the process metric's kind. */
export function seriesLabel(series: ISeriesHistory): string {
    const {a, k, r, m} = series.labels ?? {};
    const base = a
        ? r && !String(a).startsWith(`${r}.`)
            ? `${r}.${a}`
            : String(a)
        : r
          ? `${r}.${series.name}`
          : series.key || series.name;
    const kindSuffix = !a && k ? ` (${k})` : '';
    const methodSuffix = m && m !== '*' ? ` [${m}]` : '';
    return `${base}${kindSuffix}${methodSuffix}`;
}

/** Build the lines the chart draws for one metric and ring across every source. */
export function chartLinesOf(
    sources: readonly IMetricsSource[],
    metric: string,
    ring: string,
): IMetricsLine[] {
    const lines: IMetricsLine[] = [];
    const multiple = sources.length > 1;
    for (const source of sources) {
        for (const series of source.history?.series ?? []) {
            if (series.name !== metric) continue;
            const points = (series.rings?.[ring] ?? [])
                .map(point => ({at: point.at, value: pointValue(series, point)}))
                .sort((left, right) => left.at - right.at);
            if (points.length === 0) continue;
            lines.push({
                id: `${source.name}:${series.key}`,
                label: `${multiple ? `${source.name} · ` : ''}${seriesLabel(series)}`,
                kind: series.kind,
                points,
            });
        }
    }
    return lines;
}
