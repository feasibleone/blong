import type {IMeta} from '@feasibleone/blong';
import type {Readable} from 'node:stream';

import {
    clusterPodProxy as forwardPodProxy,
    clusterSettings,
    type IClusterProxyResponse,
} from '../../cluster/clusterClient.ts';
import {handler} from './handlerGroup.ts';

/**
 * `k8s.pod.proxy` — stream one request through the Kubernetes API server pod proxy.
 *
 * The body is piped and the response is returned as a stream, never buffered: a file of any size
 * crosses both hops a chunk at a time. The caller's `$meta` carries the original request headers so
 * the suite bearer token can travel beside the service account credential.
 */
export default handler(({errors}) => ({
    async k8sPodProxy(
        params: {
            podName: string;
            port: number;
            method: string;
            path: string;
            query?: string;
            headers?: Record<string, string | string[] | undefined>;
            body?: Buffer | Readable | NodeJS.ReadableStream;
            signal?: AbortSignal;
        },
        $meta: IMeta,
    ): Promise<IClusterProxyResponse> {
        const settings = clusterSettings(this.config as Record<string, unknown>);
        const requestHeaders =
            params.headers ?? ($meta?.httpRequest?.headers as Record<string, string> | undefined);
        try {
            return await forwardPodProxy(settings, {
                podName: params.podName,
                port: params.port,
                method: params.method,
                path: params.path,
                ...(params.query !== undefined && {query: params.query}),
                ...(requestHeaders && {headers: requestHeaders}),
                ...(params.body !== undefined && {body: params.body}),
                ...(params.signal && {signal: params.signal}),
            });
        } catch (error) {
            throw errors['fs.forwardFailed']({
                params: {pod: params.podName, reason: (error as Error).message},
            });
        }
    },
}));
