import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type {FastifyInstance, FastifyPluginOptions} from 'fastify';
import fp from 'fastify-plugin';

const uiOptions = {
    initOAuth: {
        usePkceWithAuthorizationCodeGrant: true,
        scopes: ['api'],
        clientId: 'demo',
    },
};

/** Paths the Swagger UI plugin owns under `/documentation`, so a namespace cannot alias them. */
const RESERVED_NAMESPACES = new Set(['static', 'json', 'yaml']);

/**
 * The namespaces a validation table addresses — the first dotted segment of every non-wildcard
 * method, de-duplicated in first-seen order.
 */
export function namespacesOf(validations: Record<string, unknown>): string[] {
    const namespaces = new Set<string>();
    for (const method of Object.keys(validations)) {
        if (method.endsWith('.*')) continue;
        const namespace = method.split('.', 1)[0];
        if (namespace) namespaces.add(namespace);
    }
    return [...namespaces];
}

export default fp<{version: string; namespaces?: string[]}>(async function swaggerPlugin(
    fastify: FastifyInstance,
    {version, namespaces = []}: FastifyPluginOptions & {version: string; namespaces?: string[]},
) {
    await fastify.register(swagger, {
        openapi: {
            info: {
                title: 'api',
                version,
            },
            components: {
                securitySchemes: {
                    'blong-login': {
                        flows: {
                            authorizationCode: {
                                authorizationUrl: '/rpc/login/form',
                                scopes: {
                                    api: 'Public API',
                                },
                                tokenUrl: '/rpc/login/token',
                            },
                        },
                        type: 'oauth2',
                    },
                },
            },
        },
    });
    await fastify.register(swaggerUi, uiOptions);
    // An alias per namespace the process routes, so `/documentation/<namespace>` reaches this
    // process's Swagger UI through the namespace's own Service (`@@D-1312`).
    for (const namespace of new Set(namespaces)) {
        if (!namespace || RESERVED_NAMESPACES.has(namespace)) continue;
        await fastify.register(async (instance: FastifyInstance) => {
            await instance.register(swaggerUi, {
                ...uiOptions,
                routePrefix: `/documentation/${namespace}`,
            });
        });
    }
});
