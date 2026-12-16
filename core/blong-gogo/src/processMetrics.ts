import {monitorEventLoopDelay, type IntervalHistogram} from 'node:perf_hooks';

import type {IMetricsRegistry} from '@feasibleone/blong/types';

export interface IProcessMetricsMonitor {
    stop(): void;
}

/**
 * Register the node process facts as reader-backed gauges (`@@D-1207`).
 *
 * A reader is taken only when somebody reads the series — a scrape, or a capture the history rings
 * are derived from — so a process with no ring pays for a scrape and nothing else. The event-loop
 * monitor is the one handle the runtime owns; it is disabled with the component.
 */
export function registerProcessMetrics(registry: IMetricsRegistry): IProcessMetricsMonitor {
    registry.gauge('node_uptime_seconds').setReader(() => process.uptime());

    const memory = registry.gauge('node_memory_bytes');
    for (const kind of ['rss', 'heapUsed', 'heapTotal', 'external'] as const) {
        memory.setReader(() => process.memoryUsage()[kind], {k: kind});
    }

    registry.gauge('node_cpu_seconds_total').setReader(() => {
        const usage = process.cpuUsage();
        return (usage.user + usage.system) / 1_000_000;
    });

    const histogram: IntervalHistogram = monitorEventLoopDelay({resolution: 1000});
    histogram.enable();
    (histogram as unknown as {unref?: () => void}).unref?.();
    registry.gauge('node_event_loop_lag_seconds').setReader(() => {
        const mean = histogram.mean;
        return Number.isFinite(mean) ? mean / 1_000_000_000 : 0;
    });

    registry.gauge('node_handles').setReader(() => process.getActiveResourcesInfo().length);

    return {
        stop() {
            histogram.disable();
        },
    };
}
