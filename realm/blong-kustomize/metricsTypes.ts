/**
 * metricsTypes.ts — the shape `kustomize.metrics.find` answers with, shared by the server handler and
 * the browser page without pulling the framework's server type graph into the bundle.
 */
export type MetricKind = 'counter' | 'gauge' | 'latency';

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

export interface IRingDescriptor {
    name: string;
    every: number;
    points: number;
    intervalMs: number;
}

export interface IMetricHistory {
    capture: {intervalMs: number};
    rings: IRingDescriptor[];
    series: ISeriesHistory[];
}

/** One process' ring-buffer history, or why it could not be read. */
export interface IMetricsSource {
    name: string;
    namespace: string;
    url: string;
    history?: IMetricHistory;
    error?: string;
}

/** What the metrics page receives: the selected deployment and every process it reaches. */
export interface IKustomizeMetricsAnswer {
    deploymentName?: string;
    deploymentNamespace?: string;
    at: string;
    sources: IMetricsSource[];
    error?: string;
}
