import {resolveKeySpec} from '@feasibleone/blong-mle';
import type {FastifyInstance} from 'fastify';
import {test} from 'tap';

import ErrorFactory from './ErrorFactory.ts';
import Gateway from './Gateway.ts';
import LukaotLog from './LukaotLog.ts';

/**
 * The response serializer's Ajv accepts the `uid` column marker.
 *
 * `type.uidNull()`/`type.uidNotNull()` put `format: 'uid'` on table fields, and a
 * multi-crud aggregate result nests them under `anyOf` (`null` or string).
 * Fastify serializes such a response through fast-json-stringify, which validates
 * `anyOf` branches with its own Ajv instance — separate from Fastify's validator
 * Ajv. Without a declared `uid` format that Ajv logs an "unknown format" warning
 * for every such field on the first response.
 */
test('a response with a uid anyOf branch serializes without an Ajv warning', async t => {
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => {
        warnings.push(args.map(String).join(' '));
    };

    const log = new LukaotLog({level: 'silent', writer: {write: () => undefined}});
    const error = new ErrorFactory({} as never, {log});
    const sign = await resolveKeySpec({
        generate: {alg: 'ES384', crv: 'P-384', use: 'sig'},
    });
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
        },
    );
    gateway.registerPlugin(async (server: FastifyInstance) => {
        server.get(
            '/probe',
            {
                config: {auth: false},
                schema: {
                    response: {
                        200: {
                            type: 'object',
                            properties: {
                                athlete: {
                                    type: 'object',
                                    properties: {
                                        primarySportId: {
                                            anyOf: [
                                                {type: 'null'},
                                                {type: 'string', format: 'uid'},
                                            ],
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
            async () => ({athlete: {primarySportId: null}}),
        );
    });

    let started = false;
    try {
        await gateway.start();
        started = true;
        const response = await fetch(`http://127.0.0.1:${manifest.gatewayPort}/probe`);
        t.equal(response.status, 200, 'the route answers');
        t.same(
            await response.json(),
            {athlete: {primarySportId: null}},
            'with the serialized result',
        );
    } finally {
        if (started) await gateway.stop();
        console.warn = originalWarn;
    }

    t.same(
        warnings.filter(warning => warning.includes('unknown format')),
        [],
        'serializing the response emits no unknown format warning',
    );
    t.end();
});
