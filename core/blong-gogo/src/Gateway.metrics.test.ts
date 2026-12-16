import {test} from 'tap';
import type {FastifyInstance} from 'fastify';

import {resolveKeySpec} from '@feasibleone/blong-mle';
import ErrorFactory from './ErrorFactory.ts';
import Gateway from './Gateway.ts';
import LukaotLog from './LukaotLog.ts';
import Metrics from './Metrics.ts';

test('a gateway request moves requests, request_latency and request_in_flight', async t => {
    const log = new LukaotLog({level: 'silent', writer: {write: () => undefined}});
    const error = new ErrorFactory({} as never, {log});
    const metrics = new Metrics({enabled: true, prefix: 'blong'}, {log});
    await metrics.init();
    const registry = metrics.registry!;
    const sign = await resolveKeySpec({generate: {alg: 'ES384', crv: 'P-384', use: 'sig'}});
    const encrypt = await resolveKeySpec({
        generate: {alg: 'ECDH-ES+A256KW', crv: 'P-384', use: 'enc'},
    });
    const manifest = {gatewayPort: 0};
    const gateway = new Gateway(
        {
            host: '127.0.0.1',
            port: 0,
            logLevel: 'silent',
            sign: sign as never,
            encrypt: encrypt as never,
            jwt: {cache: false as unknown as object, audience: 'blong'},
            errorFields: [],
        } as never,
        {
            log,
            error,
            remote: {verify: async () => ({})} as never,
            local: {} as never,
            resolution: {} as never,
            platform: {context: {}} as never,
            manifest: manifest as never,
            metrics,
        },
    );
    gateway.registerPlugin(async (server: FastifyInstance) => {
        server.get('/probe', {config: {auth: false}}, async () => ({ok: true}));
    });
    await gateway.start();
    try {
        const response = await fetch(`http://127.0.0.1:${manifest.gatewayPort}/probe`);
        t.equal(response.status, 200);
        await new Promise(resolve => setTimeout(resolve, 20));
        t.equal(
            registry.counter('requests').read({m: '/probe', c: 200}).value,
            1,
            'the request is counted by route and status',
        );
        t.equal(
            registry.latency('request_latency').read({m: '/probe'}).count,
            1,
            'and its latency is observed',
        );
        t.equal(
            registry.gauge('request_in_flight').read({m: '/probe'}).value,
            0,
            'in-flight returns to zero',
        );
    } finally {
        await gateway.stop();
        await metrics.stop();
    }
    t.end();
});
