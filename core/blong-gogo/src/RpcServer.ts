// import { DaprServer, CommunicationProtocolEnum } from '@dapr/dapr';
import {
    Internal,
    type ILog,
    type IManifest,
    type IMeta,
    type IMetrics,
    type IRpcServer,
} from '@feasibleone/blong/types';
import fastify, {type FastifyReply, type FastifyRequest, type RouteOptions} from 'fastify';

import {
    PROBE_PATHS,
    probeEnabled,
    registerProbeRoutes,
    type IProbeConfig,
} from './probe.ts';
import {registerRequestMetrics} from './requestMetrics.ts';
import type {IResolution} from './Resolution.ts';
import {adoptInbound} from './responseContext.ts';

interface IConfig {
    port: number;
    host: string;
    logLevel: Parameters<ILog['logger']>[0];
    metrics: {enabled: boolean; routePrefix: string};
    probe: IProbeConfig;
}
export default class RpcServer extends Internal implements IRpcServer {
    #config: IConfig = {
        port: 8091,
        host: '0.0.0.0',
        logLevel: 'info',
        metrics: {enabled: true, routePrefix: '/metrics'},
        probe: {},
    };

    // #dapr: DaprServer;
    #server: ReturnType<typeof fastify>;
    #routes: RouteOptions[] = [];
    #resolution: IResolution;
    #handlers: Map<string, {handle: RouteOptions['handler']}> = new Map();
    #attachCheckpoint?: (meta: IMeta) => void;
    #manifest: IManifest | undefined;
    #metrics?: IMetrics;
    #ready = false;

    public constructor(
        config: Partial<IConfig>,
        {
            log,
            resolution,
            manifest,
            metrics,
        }: {log?: ILog; resolution?: IResolution; manifest?: IManifest; metrics?: IMetrics},
    ) {
        // https://docs.dapr.io/developing-applications/sdks/js/js-server/
        // this.#dapr = new DaprServer({
        //     serverHost: '127.0.0.1',
        //     serverPort: '50051',
        //     communicationProtocol: CommunicationProtocolEnum.HTTP,
        //     clientOptions: {
        //         daprHost: '127.0.0.1',
        //         daprPort: '3500'
        //     }
        // });
        super({log});
        this.merge(this.#config, config);
        this.#resolution = resolution!;
        this.#manifest = manifest;
        this.#metrics = metrics;
        this.#server = fastify({
            loggerInstance: log?.child({name: 'rpc'}, {level: this.#config.logLevel}),
        });
    }

    private _register(
        namespace: string,
        name: string,
        callback: () => unknown,
        object: object,
        _pkg: unknown,
    ): void {
        const url = `/rpc/${namespace}/${name.split('.').join('/')}`;
        const attachCheckpoint = this.#attachCheckpoint;
        async function handle(request: FastifyRequest, _reply: FastifyReply): Promise<object> {
            const {id, method, params} = request.body as {
                id: string;
                method: string;
                params: object[];
            };
            const meta = params.pop();
            const newMeta = {
                ...meta,
                method,
                // forward: forward(request.headers),
                opcode: method.split('.').pop(),
            };
            attachCheckpoint?.(newMeta as IMeta);
            // An inbound call joins the flow it was made in when it carries one,
            // and is an outermost entry when it does not: a peer that sends no
            // identity gets a flow of its own rather than a continuation of a flow
            // nobody named.
            const result = await adoptInbound(newMeta as IMeta, method, () =>
                (callback as (...args: unknown[]) => Promise<unknown>).apply(object, [
                    ...params,
                    newMeta,
                ]),
            );
            return {
                jsonrpc: '2.0',
                id,
                result,
                ...((newMeta as {progress?: unknown[]}).progress?.length && {
                    progress: (newMeta as {progress?: unknown[]}).progress,
                }),
            };
        }
        const prevHandler = this.#handlers.get(url);
        if (prevHandler) prevHandler.handle = handle;
        else {
            const handler = {handle};
            this.#handlers.set(url, handler);
            this.#routes.push({
                method: 'post',
                url,
                handler: (request, reply) => handler.handle(request, reply),
            });
        }
        this.#resolution?.announce(
            'rpc-' + name.split('.')[0].replace(/\//g, '-'),
            this.#config.port,
        );
    }

    public register(
        methods: object,
        namespace: string,
        reply: boolean,
        pkg: {version: string},
    ): void {
        if (methods instanceof Array) {
            methods.forEach(fn => {
                if (fn instanceof Function && fn.name) {
                    this._register(namespace, fn.name, fn, null as unknown as object, pkg);
                }
            });
        } else {
            Object.keys(methods).forEach(key => {
                if ((methods as Record<string, unknown>)[key] instanceof Function) {
                    this._register(
                        namespace,
                        key,
                        (methods as Record<string, unknown>)[key] as () => unknown,
                        methods,
                        pkg,
                    );
                }
            });
        }
    }

    public setAttachCheckpoint(fn: ((meta: IMeta) => void) | undefined): void {
        this.#attachCheckpoint = fn;
    }

    public setReady(ready: boolean): void {
        this.#ready = ready;
    }

    private _unregister(namespace: string, name: string): void {
        const url = `/rpc/${namespace}/${name.split('.').join('/')}`;
        const prevHandler = this.#handlers.get(url);
        if (prevHandler) {
            prevHandler.handle = (request, reply) => {
                return reply.code(404).type('text/plain').send('route removed');
            };
        }
    }

    public unregister(methods: string[], namespace: string): void {
        methods.forEach(fn => this._unregister(namespace, fn));
    }

    #registerMetricsRoutes(): void {
        const metrics = this.#metrics;
        if (!metrics?.enabled || this.#config.metrics.enabled === false) return;
        const prefix = this.#config.metrics.routePrefix || '/metrics';
        this.#server.route({
            method: 'GET',
            url: prefix,
            config: {auth: false},
            handler: async (request: FastifyRequest, reply: FastifyReply) => {
                const query = request.query as {delta?: string} | undefined;
                const result = metrics.scrape({delta: query?.delta === '1'});
                reply.header('x-blong-metrics-seq', String(result.seq));
                reply.type('text/plain; version=0.0.4');
                return reply.send(result.text);
            },
        });
        this.#server.route({
            method: 'GET',
            url: `${prefix}/history`,
            config: {auth: false},
            handler: async (_request: FastifyRequest, reply: FastifyReply) => {
                reply.type('application/json');
                return reply.send(metrics.history());
            },
        });
    }

    public async start(): Promise<IRpcServer> {
        const probes = probeEnabled(this.#config.probe);
        registerRequestMetrics(this.#server, this.#metrics, {
            ignore: probes ? PROBE_PATHS : undefined,
        });
        this.#registerMetricsRoutes();
        registerProbeRoutes(this.#server, {
            probe: this.#config.probe,
            metrics: this.#metrics,
            metricsEnabled: this.#config.metrics.enabled !== false,
            isReady: () => this.#ready,
        });
        this.#routes.forEach(route => this.#server.route(route));
        await this.#server.listen({
            port: this.#config.port,
            host: this.#config.host,
        });
        // Publish the effective RPC port to the manifest.
        // The manifest proxy automatically resolves any pending deferred.
        const address = this.#server.server.address();
        if (this.#manifest && address && typeof address === 'object') {
            this.#manifest.rpcPort = address.port;
        }
        return this;
    }

    public async stop(): Promise<IRpcServer> {
        // See Gateway.stop: leftover keep-alive connections would hold the process open and
        // turn a green run into a tap "timeout!".
        this.#server.server.closeIdleConnections?.();
        this.#server.server.closeAllConnections?.();
        await this.#server.close();
        return this;
    }

    public info(): object {
        return {
            address: this.#server.server.address(),
        };
    }
}
