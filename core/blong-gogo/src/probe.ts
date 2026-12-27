import type {FastifyInstance, FastifyReply, FastifyRequest} from 'fastify';

import type {IMetrics, IMetricsRegistry} from '@feasibleone/blong/types';

export interface IProbeThreshold {
    max?: number;
    min?: number;
}

export interface IProbeConfig {
    enabled?: boolean;
    readiness?: {
        metrics?: Record<string, IProbeThreshold>;
    };
}

export interface IProbeCheck {
    metric: string;
    value: number;
    min?: number;
    max?: number;
    ok: boolean;
    reason?: string;
}

export interface IReadinessBody {
    status: 'ready' | 'not-ready' | 'starting';
    checks: IProbeCheck[];
}

export const PROBE_PATHS: readonly string[] = ['/healthz', '/readyz'];

const DEFAULT_READINESS_METRICS: Record<string, IProbeThreshold> = {
    request_in_flight: {max: 100},
};

export function probeEnabled(config: IProbeConfig | undefined): boolean {
    return config?.enabled !== false;
}

export function readinessMetrics(
    config: IProbeConfig | undefined,
): Record<string, IProbeThreshold> {
    return config?.readiness?.metrics ?? DEFAULT_READINESS_METRICS;
}

export function evaluateReadiness(
    ready: boolean,
    registry: IMetricsRegistry | undefined,
    config: IProbeConfig | undefined,
): {statusCode: 200 | 503; body: IReadinessBody} {
    if (!ready) return {statusCode: 503, body: {status: 'starting', checks: []}};
    if (!registry) return {statusCode: 200, body: {status: 'ready', checks: []}};
    const checks: IProbeCheck[] = Object.entries(readinessMetrics(config)).map(
        ([metric, threshold]) => {
            const kind = registry.metricKind(metric);
            if (!kind) {
                return {metric, value: 0, ok: false, reason: 'unknown-metric'};
            }
            const bounds = {
                ...(threshold.min !== undefined ? {min: threshold.min} : {}),
                ...(threshold.max !== undefined ? {max: threshold.max} : {}),
            };
            const value = registry.read(kind, metric).value;
            const ok =
                (threshold.min === undefined || value >= threshold.min) &&
                (threshold.max === undefined || value <= threshold.max);
            return {metric, value, ...bounds, ok};
        },
    );
    const passed = checks.every(check => check.ok);
    return {
        statusCode: passed ? 200 : 503,
        body: {status: passed ? 'ready' : 'not-ready', checks},
    };
}

export interface IProbeRouteOptions {
    probe?: IProbeConfig;
    metrics?: IMetrics;
    metricsEnabled?: boolean;
    isReady: () => boolean;
}

export function registerProbeRoutes(server: FastifyInstance, options: IProbeRouteOptions): void {
    if (!probeEnabled(options.probe)) return;
    server.route({
        method: 'GET',
        url: '/healthz',
        config: {auth: false},
        handler: async (_request: FastifyRequest, reply: FastifyReply) => {
            reply.header('cache-control', 'no-store');
            reply.type('application/json');
            return reply.code(200).send({status: 'ok'});
        },
    });
    server.route({
        method: 'GET',
        url: '/readyz',
        config: {auth: false},
        handler: async (_request: FastifyRequest, reply: FastifyReply) => {
            reply.header('cache-control', 'no-store');
            reply.type('application/json');
            const registry =
                options.metrics?.enabled && options.metricsEnabled !== false
                    ? options.metrics.registry
                    : undefined;
            const result = evaluateReadiness(options.isReady(), registry, options.probe);
            return reply.code(result.statusCode).send(result.body);
        },
    });
}
