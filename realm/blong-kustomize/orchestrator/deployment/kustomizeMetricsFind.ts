import {handler, type IMeta} from '@feasibleone/blong';
import type {IKustomizeMetricsAnswer, IMetricHistory} from '../../metricsTypes.ts';

type ClusterCall = (params: unknown, $meta: IMeta) => Promise<unknown>;

/** The port whose RPC server answers `/metrics/history` (`RpcServer`). */
export const METRICS_PORT = 8091;

export interface IClusterServicePort {
    name?: string;
    port?: number;
    targetPort?: number | string;
}

export interface IClusterService {
    metadata?: {name?: string; namespace?: string};
    spec?: {
        selector?: Record<string, string>;
        ports?: IClusterServicePort[];
    };
}

export interface IClusterDeployment {
    metadata?: {name?: string; namespace?: string};
    spec?: {
        selector?: {matchLabels?: Record<string, string>};
        template?: {metadata?: {labels?: Record<string, string>}};
    };
}

export interface IMetricsDeps {
    findDeployments: ClusterCall;
    findServices: ClusterCall;
    fetchHistory?: (url: string) => Promise<{history?: IMetricHistory; error?: string}>;
    now?: () => Date;
}

/**
 * Whether a Service selects a Deployment's pods.
 *
 * A Service selector is a subset of the pod labels, so every key the Service names has to be
 * present with the same value on the Deployment's pod template. The template is preferred over
 * `spec.selector`, which is a subset of it and may omit labels a Service selects on.
 */
export const serviceSelectsDeployment = (
    service: IClusterService,
    deployment: IClusterDeployment,
): boolean => {
    const selector = service.spec?.selector;
    if (!selector || Object.keys(selector).length === 0) return false;
    const labels =
        deployment.spec?.template?.metadata?.labels ?? deployment.spec?.selector?.matchLabels ?? {};
    return Object.entries(selector).every(([key, value]) => labels[key] === value);
};

/** The port a Service publishes the RPC server on, when it does. */
export const metricsPortOf = (service: IClusterService): number | undefined => {
    const port = (service.spec?.ports ?? []).find(
        candidate => candidate.name === 'rpc' || candidate.port === METRICS_PORT,
    );
    return port?.port;
};

const selectorSize = (service: IClusterService): number =>
    Object.keys(service.spec?.selector ?? {}).length;

/**
 * The Service that fronts a Deployment's process.
 *
 * A pod is often selected by several Services — the monolith carries one per namespace it answers —
 * so the Service named after the Deployment wins, and a more specific selector breaks the tie. A
 * Deployment whose only Services publish web ports (the asset server) has no metrics endpoint at
 * all, which is why the rpc port is part of the filter rather than assumed.
 */
export const metricsServiceFor = (
    services: IClusterService[],
    deployment: IClusterDeployment,
    deploymentName: string,
): {service: IClusterService; port: number} | undefined => {
    const candidates = services
        .filter(service => serviceSelectsDeployment(service, deployment))
        .map(service => ({service, port: metricsPortOf(service)}))
        .filter(
            (candidate): candidate is {service: IClusterService; port: number} =>
                candidate.port !== undefined,
        );
    if (!candidates.length) return undefined;
    const named = candidates.find(candidate => candidate.service.metadata?.name === deploymentName);
    if (named) return named;
    return candidates.sort(
        (left, right) => selectorSize(right.service) - selectorSize(left.service),
    )[0];
};

/** The address a process answers its ring history on, reachable from the operator pod. */
export const serviceMetricsUrl = (
    serviceName: string,
    namespace: string,
    port: number = METRICS_PORT,
): string => `http://${serviceName}.${namespace}.svc.cluster.local:${port}/metrics/history`;

/**
 * Read one process' `/metrics/history` JSON.
 *
 * A failure is reported beside the deployment rather than thrown: one unreachable process should
 * not hide the histories of the others, and the page draws the error where the chart would be.
 */
export const readMetricsHistory = async (
    url: string,
    fetchImpl: typeof fetch = fetch,
): Promise<{history?: IMetricHistory; error?: string}> => {
    try {
        const response = await fetchImpl(url, {signal: AbortSignal.timeout(5000)});
        if (!response.ok) return {error: `HTTP ${response.status} from ${url}`};
        const body = (await response.json()) as IMetricHistory;
        if (!body || !Array.isArray(body.series)) {
            return {error: `unexpected metrics answer from ${url}`};
        }
        return {history: body};
    } catch (error) {
        return {error: error instanceof Error ? error.message : String(error)};
    }
};

const messageOf = (error: unknown): string =>
    error instanceof Error ? error.message : String(error);

/**
 * Read the ring buffers of every adapter/orchestrator in one Deployment.
 *
 * The Deployment is a process: its pod answers `/metrics/history` on the RPC port of the Service
 * that selects it. The handler runs in the operator process, which reaches the Service through
 * cluster DNS; the browser never addresses a pod directly.
 */
export const collectDeploymentMetrics = async (
    params: {namespace?: string; deploymentName?: string},
    defaults: {namespace?: string},
    deps: IMetricsDeps,
    $meta?: IMeta,
): Promise<IKustomizeMetricsAnswer> => {
    const namespace = params.namespace ?? defaults.namespace;
    const deploymentName = params.deploymentName;
    const at = (deps.now ? deps.now() : new Date()).toISOString();
    if (!deploymentName) {
        return {
            deploymentName,
            deploymentNamespace: namespace,
            at,
            sources: [],
            error: 'no deployment was named',
        };
    }
    if (!namespace) {
        return {
            deploymentName,
            deploymentNamespace: namespace,
            at,
            sources: [],
            error: 'no namespace was named',
        };
    }
    let deployments: {items?: IClusterDeployment[]};
    try {
        deployments = (await deps.findDeployments({namespace}, $meta as IMeta)) as {
            items?: IClusterDeployment[];
        };
    } catch (error) {
        return {
            deploymentName,
            deploymentNamespace: namespace,
            at,
            sources: [],
            error: `the deployment list could not be read: ${messageOf(error)}`,
        };
    }
    const deployment = deployments?.items?.find(item => item.metadata?.name === deploymentName);
    if (!deployment) {
        return {
            deploymentName,
            deploymentNamespace: namespace,
            at,
            sources: [],
            error: `deployment ${namespace}/${deploymentName} was not found`,
        };
    }
    let services: {items?: IClusterService[]};
    try {
        services = (await deps.findServices({namespace}, $meta as IMeta)) as {
            items?: IClusterService[];
        };
    } catch (error) {
        return {
            deploymentName,
            deploymentNamespace: namespace,
            at,
            sources: [],
            error: `the services could not be read: ${messageOf(error)}`,
        };
    }
    const selected = metricsServiceFor(services?.items ?? [], deployment, deploymentName);
    if (!selected) {
        return {
            deploymentName,
            deploymentNamespace: namespace,
            at,
            sources: [],
            error: 'no Service with an rpc port selects this deployment',
        };
    }
    const name = selected.service.metadata?.name ?? deploymentName;
    const url = serviceMetricsUrl(name, namespace, selected.port);
    const read = await (deps.fetchHistory ? deps.fetchHistory(url) : readMetricsHistory(url));
    return {
        deploymentName,
        deploymentNamespace: namespace,
        at,
        sources: [{name, namespace, url, ...read}],
    };
};

/**
 * kustomize.metrics.find — the ring-buffer history of one deployment's process.
 *
 * The charts the page draws come from the series the process collected in its metrics rings
 * (`metrics.ring`), read through the `cluster` adapter and the process' own `/metrics/history`.
 */
export default handler(({handler}) => {
    const call = (name: string): ClusterCall | undefined => {
        const candidate = (handler as Record<string, unknown>)[name];
        return typeof candidate === 'function' ? (candidate as ClusterCall) : undefined;
    };
    return {
        async kustomizeMetricsFind(
            params: {namespace?: string; deploymentName?: string} = {},
            $meta?: IMeta,
        ): Promise<IKustomizeMetricsAnswer> {
            const self = this as unknown as {config?: {suite?: {namespace?: string}}};
            const findDeployments = call('clusterDeploymentFind');
            const findServices = call('clusterServiceFind');
            if (!findDeployments || !findServices) {
                return {
                    deploymentName: params.deploymentName,
                    deploymentNamespace: params.namespace ?? self.config?.suite?.namespace,
                    at: new Date().toISOString(),
                    sources: [],
                    error: 'the cluster adapter is not loaded',
                };
            }
            return collectDeploymentMetrics(
                params,
                {namespace: self.config?.suite?.namespace},
                {findDeployments, findServices},
                $meta,
            );
        },
    };
});
