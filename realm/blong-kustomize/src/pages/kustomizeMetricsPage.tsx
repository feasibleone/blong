/**
 * kustomizeMetricsPage.tsx — the ring-buffer metrics of one deployment's process.
 *
 * The page is opened from the Deployments browse toolbar, so the selected row arrives as its
 * props (`deploymentName`, `deploymentNamespace`). One call to `kustomize.metrics.find` reads the
 * histories from every process the deployment reaches; the chart draws the chosen ring and metric
 * with one line per adapter/orchestrator.
 */
import {Button, Dropdown, useBlong} from '@feasibleone/blong-browser';
import React, {useCallback, useEffect, useMemo, useState} from 'react';

import type {IKustomizeMetricsAnswer, MetricKind} from '../../metricsTypes.ts';
import './kustomizeMetrics.css';
import {
    chartColor,
    chartLinesOf,
    metricNamesOf,
    ringsOf,
    type IMetricsLine,
} from './kustomizeMetricsSeries.ts';

type ICall = (params: object, meta: object) => Promise<unknown>;

const formatValue = (value: number): string => {
    if (!Number.isFinite(value)) return '0';
    const abs = Math.abs(value);
    if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}G`;
    if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
    if (abs >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
    if (abs >= 100) return value.toFixed(0);
    if (abs >= 1) return value.toFixed(2);
    return value.toFixed(3);
};

const formatTime = (at: number): string =>
    new Date(at).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit', hour12: false});

const unitOf = (kind: MetricKind | undefined): string => {
    if (kind === 'counter') return '/s';
    if (kind === 'latency') return 'ms';
    return '';
};

function MetricsChart({lines}: {lines: IMetricsLine[]}): React.ReactElement | null {
    const points = lines.flatMap(line => line.points);
    if (points.length === 0) return null;
    const width = 960;
    const height = 320;
    const padding = {left: 64, right: 16, top: 16, bottom: 36};
    const plotWidth = width - padding.left - padding.right;
    const plotHeight = height - padding.top - padding.bottom;
    const minAt = Math.min(...points.map(point => point.at));
    const maxAt = Math.max(...points.map(point => point.at));
    const maxValue = Math.max(...points.map(point => point.value), 0);
    const yMax = maxValue > 0 ? maxValue * 1.1 : 1;
    const x = (at: number): number =>
        maxAt === minAt
            ? padding.left + plotWidth / 2
            : padding.left + ((at - minAt) / (maxAt - minAt)) * plotWidth;
    const y = (value: number): number =>
        padding.top + plotHeight - Math.max(0, Math.min(1, value / yMax)) * plotHeight;
    const yTicks = [0, 0.25, 0.5, 0.75, 1];
    const xTicks =
        maxAt === minAt
            ? [minAt]
            : [0, 1 / 3, 2 / 3, 1].map(fraction => minAt + fraction * (maxAt - minAt));
    return (
        <svg
            className="kustomize-metrics-chart"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label="Metrics history chart"
            data-testid="kustomize-metrics-chart"
        >
            {yTicks.map(fraction => {
                const yPos = y(yMax * fraction);
                return (
                    <g key={fraction}>
                        <line
                            x1={padding.left}
                            x2={width - padding.right}
                            y1={yPos}
                            y2={yPos}
                            stroke="currentColor"
                            strokeOpacity={0.15}
                        />
                        <text
                            x={padding.left - 8}
                            y={yPos + 4}
                            textAnchor="end"
                        >
                            {formatValue(yMax * fraction)}
                        </text>
                    </g>
                );
            })}
            {xTicks.map((at, index) => (
                <text
                    key={at}
                    x={x(at)}
                    y={height - padding.bottom + 18}
                    textAnchor={
                        index === 0 ? 'start' : index === xTicks.length - 1 ? 'end' : 'middle'
                    }
                >
                    {formatTime(at)}
                </text>
            ))}
            {lines.map((line, index) => (
                <g key={line.id}>
                    <polyline
                        fill="none"
                        stroke={chartColor(index)}
                        strokeWidth={2}
                        points={line.points
                            .map(point => `${x(point.at)},${y(point.value)}`)
                            .join(' ')}
                    />
                    {line.points.map(point => (
                        <circle
                            key={point.at}
                            cx={x(point.at)}
                            cy={y(point.value)}
                            r={2.5}
                            fill={chartColor(index)}
                        />
                    ))}
                </g>
            ))}
        </svg>
    );
}

export function KustomizeMetricsPage(props: Record<string, unknown>): React.ReactElement {
    const deploymentName =
        typeof props['deploymentName'] === 'string' ? props['deploymentName'] : undefined;
    const deploymentNamespace =
        typeof props['deploymentNamespace'] === 'string' ? props['deploymentNamespace'] : undefined;
    const {handler} = useBlong();
    const call = handler as unknown as Record<string, ICall | undefined>;
    const [answer, setAnswer] = useState<IKustomizeMetricsAnswer | null>(null);
    const [loading, setLoading] = useState(true);
    const [requestError, setRequestError] = useState<string | undefined>();
    const [ringChoice, setRingChoice] = useState('');
    const [metricChoice, setMetricChoice] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        setRequestError(undefined);
        try {
            const method = call['kustomize.metrics.find'];
            if (!method) {
                setRequestError('kustomize.metrics.find is not available');
                setAnswer(null);
                return;
            }
            const next = (await method(
                {
                    ...(deploymentNamespace ? {namespace: deploymentNamespace} : {}),
                    ...(deploymentName ? {deploymentName} : {}),
                },
                {},
            )) as IKustomizeMetricsAnswer | undefined;
            setAnswer(next ?? null);
            if (next?.error) setRequestError(next.error);
        } catch (error) {
            setRequestError(error instanceof Error ? error.message : String(error));
            setAnswer(null);
        } finally {
            setLoading(false);
        }
    }, [call, deploymentName, deploymentNamespace]);

    useEffect(() => {
        void load();
        const timer = window.setInterval(() => void load(), 30_000);
        return () => window.clearInterval(timer);
    }, [load]);

    const sources = useMemo(() => answer?.sources ?? [], [answer]);
    const rings = useMemo(() => ringsOf(sources), [sources]);
    const activeRing = rings.some(ring => ring.name === ringChoice)
        ? ringChoice
        : (rings.find(ring => ring.name === 'minute')?.name ?? rings[0]?.name ?? '');
    const metrics = useMemo(() => metricNamesOf(sources, activeRing), [sources, activeRing]);
    const activeMetric = metrics.includes(metricChoice)
        ? metricChoice
        : metrics.includes('calls')
          ? 'calls'
          : (metrics[0] ?? '');
    const lines = useMemo(
        () => (activeRing && activeMetric ? chartLinesOf(sources, activeMetric, activeRing) : []),
        [sources, activeMetric, activeRing],
    );
    const sourceErrors = sources.filter(source => source.error);
    const unit = unitOf(lines[0]?.kind);

    return (
        <div
            className="kustomize-metrics"
            data-testid="kustomize-metrics"
        >
            <div className="kustomize-metrics-toolbar">
                <h2 className="kustomize-metrics-title">
                    {deploymentName ?? 'Deployment'} metrics
                    {deploymentNamespace ? ` · ${deploymentNamespace}` : ''}
                </h2>
                <div className="kustomize-metrics-controls">
                    <label className="kustomize-metrics-field">
                        Ring
                        <Dropdown
                            value={activeRing}
                            options={rings.map(ring => ({label: ring.name, value: ring.name}))}
                            onChange={event => setRingChoice(String(event.value ?? ''))}
                            disabled={rings.length === 0}
                        />
                    </label>
                    <label className="kustomize-metrics-field">
                        Metric
                        <Dropdown
                            value={activeMetric}
                            options={metrics.map(metric => ({label: metric, value: metric}))}
                            onChange={event => setMetricChoice(String(event.value ?? ''))}
                            disabled={metrics.length === 0}
                        />
                    </label>
                    <Button
                        icon="pi pi-refresh"
                        label="Refresh"
                        onClick={() => void load()}
                        disabled={loading}
                    />
                </div>
            </div>
            {requestError && (
                <div
                    className="kustomize-metrics-error"
                    role="alert"
                >
                    {requestError}
                </div>
            )}
            {sourceErrors.map(source => (
                <div
                    key={source.name}
                    className="kustomize-metrics-error"
                    role="alert"
                >
                    {source.name}: {source.error}
                </div>
            ))}
            {lines.length > 0 ? (
                <>
                    <MetricsChart lines={lines} />
                    <ul className="kustomize-metrics-legend">
                        {lines.map((line, index) => (
                            <li
                                key={line.id}
                                className="kustomize-metrics-legend-item"
                            >
                                <span
                                    className="kustomize-metrics-swatch"
                                    style={{background: chartColor(index)}}
                                />
                                {line.label}
                            </li>
                        ))}
                    </ul>
                </>
            ) : (
                <div className="kustomize-metrics-empty">
                    {loading
                        ? 'Reading ring buffers…'
                        : rings.length === 0
                          ? 'No ring buffers are available in this deployment yet.'
                          : `No points in the ${activeRing || 'selected'} ring yet — rings fill as captures complete.`}
                </div>
            )}
            {answer?.at && (
                <div className="kustomize-metrics-meta">
                    Read at {new Date(answer.at).toLocaleString()}
                    {unit
                        ? ` · ${activeMetric} (${unit})`
                        : activeMetric
                          ? ` · ${activeMetric}`
                          : ''}
                    {sources.length > 0
                        ? ` · ${sources
                              .map(source => `${source.namespace}/${source.name}`)
                              .join(', ')}`
                        : ''}
                </div>
            )}
        </div>
    );
}
