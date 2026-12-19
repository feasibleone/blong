import {handler, type IAssert} from '@feasibleone/blong';

import type {IMetricHistory} from '../../../metricsTypes.ts';
import {
    collectDeploymentMetrics,
    metricsServiceFor,
    serviceMetricsUrl,
    serviceSelectsDeployment,
    type IClusterDeployment,
    type IClusterService,
} from '../../../orchestrator/deployment/kustomizeMetricsFind.ts';
import {
    chartLinesOf,
    metricNamesOf,
    pointValue,
    ringsOf,
} from '../../../src/pages/kustomizeMetricsSeries.ts';

/**
 * server/test/test/testMetrics.ts — the deployment metrics page's two decisions without a cluster.
 *
 * The selection of the Service that carries a Deployment's RPC port, the history read and the
 * series-to-chart reduction are what the page depends on; the cluster adapter and HTTP are faked so
 * the shape and the refusals are held down here rather than found in a browser.
 *
 * Registered as the `test.metrics` group (`integration.watch.test` in `index.ts`).
 */
const deployment: IClusterDeployment = {
    metadata: {name: 'blong-agent', namespace: 'blong-agent'},
    spec: {
        template: {
            metadata: {
                labels: {
                    'app.kubernetes.io/instance': 'blong-agent',
                    'app.kubernetes.io/part-of': 'blong-agent',
                    'blong.feasible.one/namespace-blong': 'true',
                },
            },
        },
    },
};

const services: IClusterService[] = [
    {
        metadata: {name: 'blong'},
        spec: {
            selector: {
                'app.kubernetes.io/part-of': 'blong-agent',
                'blong.feasible.one/namespace-blong': 'true',
            },
            ports: [{name: 'rpc', port: 8091}],
        },
    },
    {
        metadata: {name: 'blong-agent'},
        spec: {
            selector: {
                'app.kubernetes.io/instance': 'blong-agent',
                'app.kubernetes.io/part-of': 'blong-agent',
            },
            ports: [{name: 'rpc', port: 8091}],
        },
    },
    {
        metadata: {name: 'assets-http'},
        spec: {
            selector: {'app.kubernetes.io/instance': 'blong-agent'},
            ports: [{name: 'http', port: 8080}],
        },
    },
];

const history: IMetricHistory = {
    capture: {intervalMs: 1000},
    rings: [{name: 'minute', every: 6, points: 60, intervalMs: 60_000}],
    series: [
        {
            key: 'calls:r="agent",a="agent.agentDispatch",t="dispatch",m="*"',
            name: 'calls',
            kind: 'counter',
            labels: {r: 'agent', a: 'agent.agentDispatch', t: 'dispatch', m: '*'},
            rings: {
                minute: [{at: 1_000, samples: 6, count: 6, min: 0, max: 3, sum: 8, rate: 0.133}],
            },
        },
    ],
};

export default handler(({lib: {group}}) => ({
    testMetrics: ({name = 'metrics'}: {name?: string} = {}) =>
        group(name)([
            async function theDeploymentProcessServiceIsChosen(assert: IAssert) {
                assert.equal(
                    serviceSelectsDeployment(services[0]!, deployment),
                    true,
                    'a selector whose labels are on the pod template selects the deployment',
                );
                const selected = metricsServiceFor(services, deployment, 'blong-agent');
                assert.equal(
                    selected?.service.metadata?.name,
                    'blong-agent',
                    'the service named after the deployment wins over a broader namespace service',
                );
                assert.equal(selected?.port, 8091, 'and its rpc port is the target');
                assert.equal(
                    metricsServiceFor([services[2]!], deployment, 'assets'),
                    undefined,
                    'a service without an rpc port is not a metrics endpoint',
                );
                assert.equal(
                    serviceMetricsUrl('blong-agent', 'blong-agent'),
                    'http://blong-agent.blong-agent.svc.cluster.local:8091/metrics/history',
                    'the address is the cluster service DNS name and the history route',
                );
            },

            async function theHistoryIsReadAndReducedToChartLines(assert: IAssert) {
                const answer = await collectDeploymentMetrics(
                    {namespace: 'blong-agent', deploymentName: 'blong-agent'},
                    {},
                    {
                        findDeployments: async () => ({items: [deployment]}),
                        findServices: async () => ({items: services}),
                        fetchHistory: async () => ({history}),
                        now: () => new Date('2026-12-19T10:00:00Z'),
                    },
                );
                assert.equal(answer.error, undefined, 'the read succeeds');
                assert.equal(answer.at, '2026-12-19T10:00:00.000Z', 'with the read time');
                assert.equal(answer.sources.length, 1, 'one process is reached');
                assert.equal(answer.sources[0]?.name, 'blong-agent', 'through its own service');
                assert.equal(
                    ringsOf(answer.sources)
                        .map(ring => ring.name)
                        .join(','),
                    'minute',
                    'the ring descriptors arrive with the history',
                );
                assert.equal(
                    metricNamesOf(answer.sources, 'minute').join(','),
                    'calls',
                    'and the metric list holds what has points',
                );
                const lines = chartLinesOf(answer.sources, 'calls', 'minute');
                assert.equal(lines.length, 1, 'one adapter becomes one line');
                assert.equal(
                    lines[0]?.label,
                    'agent.agentDispatch',
                    'named after the adapter the labels identify',
                );
                assert.equal(
                    lines[0]?.points[0]?.value,
                    0.133,
                    'the counter point charts its rate',
                );
                assert.equal(
                    pointValue(
                        {...history.series[0]!, kind: 'gauge'},
                        {
                            at: 2_000,
                            samples: 1,
                            count: 2,
                            min: 10,
                            max: 30,
                            sum: 40,
                            avg: 20,
                        },
                    ),
                    20,
                    'a gauge point charts its average',
                );
            },

            async function aDeploymentWithoutAMetricsServiceSaysWhy(assert: IAssert) {
                const answer = await collectDeploymentMetrics(
                    {namespace: 'blong-agent', deploymentName: 'assets'},
                    {},
                    {
                        findDeployments: async () => ({
                            items: [
                                {
                                    metadata: {name: 'assets', namespace: 'blong-agent'},
                                    spec: {
                                        template: {
                                            metadata: {
                                                labels: {
                                                    'app.kubernetes.io/instance': 'assets',
                                                },
                                            },
                                        },
                                    },
                                },
                            ],
                        }),
                        findServices: async () => ({items: services}),
                        fetchHistory: async () => ({history}),
                    },
                );
                assert.match(
                    answer.error ?? '',
                    /no Service with an rpc port/,
                    'a web-only deployment names the missing endpoint rather than throwing',
                );
                assert.equal(answer.sources.length, 0, 'and carries no source');
            },
        ]),
}));
