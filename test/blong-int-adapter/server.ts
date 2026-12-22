import {server} from '@feasibleone/blong';

/**
 * blong-int-adapter: Integration tests for all blong-gogo adapter types.
 *
 * Each adapter realm is opt-in via a dedicated config name passed through
 * the BLONG_ENV environment variable (e.g. BLONG_ENV=adapter.mysql).
 * This prevents all realms from activating together and requiring all
 * backends simultaneously.
 */
export default server(blong => ({
    url: import.meta.url,
    validation: blong.type.Object({}),
    children: [
        './mysql',
        './mongodb',
        './redis',
        './http',
        './s3',
        './blob',
        './kafka',
        './vault',
        './keycloak',
        './k8s',
        './slack',
        './github',
        './webhook',
        './viber',
    ],
    config: {
        default: {
            rpcServer: {port: 0},
            gateway: {port: 0},
        },
        microservice: {},
        'adapter.mysql': {
            mysql: {},
            watch: {
                test: [
                    'test.mysql.query',
                    'test.mysql.crud',
                    'test.mysql.resource',
                    'test.mysql.schema',
                    'test.mysql.objectSchema',
                    'test.mysql.list',
                    'test.mysql.multiCrud',
                    'test.mysql.acl',
                ],
            },
        },
        'adapter.mongodb': {
            mongodb: {},
            watch: {
                test: [
                    'test.mongodb.documentInsert',
                    'test.mongodb.crud',
                    'test.mongodb.list',
                    'test.mongodb.edge',
                ],
            },
        },
        'adapter.redis': {
            redis: {},
            watch: {
                test: [
                    'test.redis.key',
                    'test.redis.hash',
                    'test.redis.script',
                    'test.redis.list',
                    'test.redis.edge',
                ],
            },
        },
        'adapter.http': {
            http: {},
            watch: {test: ['test.http.echoGet']},
        },
        'adapter.s3': {
            s3: {},
            watch: {
                test: [
                    'test.s3.objectPut',
                    'test.s3.objectCrud',
                    'test.s3.bucketList',
                    'test.s3.edge',
                ],
            },
        },
        'adapter.blob': {
            blob: {},
            watch: {test: ['test.blobStorageS3']},
        },
        'adapter.kafka': {
            kafka: {},
            watch: {
                test: [
                    'test.kafka.messageProduce',
                    'test.kafka.messageRoundtrip',
                    'test.kafka.topicList',
                    'test.kafka.clients',
                    'test.kafka.feed',
                    'test.kafka.perf',
                    'test.kafka.perfIsolated',
                    'test.kafka.edge',
                ],
            },
        },
        'adapter.vault': {
            vault: {},
            watch: {
                test: [
                    'test.vault.secretPut',
                    'test.vault.secretCrud',
                    'test.vault.secretHealth',
                    'test.vault.mountList',
                    'test.vault.edge',
                ],
            },
        },
        'adapter.keycloak': {
            keycloak: {},
            watch: {
                test: [
                    'test.keycloak.realmFind',
                    'test.keycloak.realmCrud',
                    'test.keycloak.userCrud',
                    'test.keycloak.groupCrud',
                    'test.keycloak.roleCrud',
                    'test.keycloak.clientCrud',
                    'test.keycloak.edge',
                ],
            },
        },
        'adapter.k8s': {
            k8s: {},
            watch: {test: ['test.k8s.namespaceFind', 'test.k8s.podLog', 'test.k8s.edge']},
        },
        'adapter.github': {
            github: {},
            watch: {test: ['test.github.fake']},
        },
        'adapter.webhook': {
            webhook: {},
            viber: {},
            watch: {test: ['test.webhook.inbound', 'test.viber.in']},
        },
    },
}));
