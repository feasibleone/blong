import {performance} from 'node:perf_hooks';
import type {FastifyInstance, FastifyRequest} from 'fastify';

import type {IMetrics} from '@feasibleone/blong/types';

/**
 * Register request metrics on a fastify server: `requests` by route and status, `request_latency`
 * and `request_in_flight`. One helper so the gateway and the private API server do not drift.
 * The route url is used rather than the raw url — a fastify route is already a bounded set.
 */
export function registerRequestMetrics(
    server: FastifyInstance,
    metrics: IMetrics | undefined,
): void {
    if (!metrics?.enabled) return;
    const requests = metrics.counter('requests');
    const latency = metrics.latency('request_latency');
    const inFlight = metrics.gauge('request_in_flight');
    const started = new WeakMap<FastifyRequest, {time: number; route: string}>();
    const routeOf = (request: FastifyRequest): string =>
        (request.routeOptions as {url?: string} | undefined)?.url ?? request.url;

    server.addHook('onRequest', async request => {
        const route = routeOf(request);
        started.set(request, {time: performance.now(), route});
        inFlight.inc(1, {m: route});
    });

    server.addHook('onResponse', async (request, reply) => {
        const entry = started.get(request) ?? {
            time: performance.now(),
            route: routeOf(request),
        };
        const elapsed = Math.max(0, performance.now() - entry.time);
        inFlight.dec(1, {m: entry.route});
        latency.observe(elapsed, {m: entry.route});
        requests.inc(1, {m: entry.route, c: reply.statusCode});
    });
}
