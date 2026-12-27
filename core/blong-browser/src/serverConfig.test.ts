import {describe, expect, it, vi} from 'vitest';
import realmDefinition from '../server.ts';
import adapterDefinition from '../adapter/config.ts';
import gatewayDefinition from '../gateway/browser/browserConfigGet.ts';
import handlerDefinition from '../adapter/config/browserConfigGet.ts';
import subjectDefinition from '../orchestrator/subject/init.ts';

type HandlerCall = (params: object, $meta?: object) => Promise<unknown>;
type HandlerFactory = (api: {handler: Record<string, HandlerCall>}) => HandlerCall;

const typeStub = {
    Object: (properties: Record<string, unknown>, options?: Record<string, unknown>) => ({
        type: 'object',
        properties,
        ...options,
    }),
    Optional: (schema: unknown) => schema,
    String: () => ({type: 'string'}),
};

describe('blong-browser server half', () => {
    it('declares the companion realm and accepts the configuration block', () => {
        const definition = (realmDefinition as unknown as (api: unknown) => {
            url?: string;
            validation?: {type: string; properties: Record<string, unknown>};
            config?: {default?: {k8s?: {k8sRealmRole?: string}}};
        })({type: typeStub});
        expect(definition.config?.default?.k8s?.k8sRealmRole).toBe('companion');
        expect(definition.validation?.properties).toHaveProperty('config');
        expect(definition.validation?.properties).toHaveProperty('k8s');
    });

    it('claims the browser namespace with the browser.config group', () => {
        const definition = (adapterDefinition as unknown as (api: unknown) => {
            activation?: {
                default?: {
                    namespace?: string;
                    imports?: unknown;
                    databaseSource?: string;
                    publicRealms?: unknown;
                };
            };
            start?: unknown;
        })({});
        expect(definition.activation?.default?.namespace).toBe('browser');
        expect(definition.activation?.default?.imports).toEqual(['browser.config']);
        expect(definition.activation?.default?.databaseSource).toBe('');
        expect(definition.activation?.default?.publicRealms).toEqual([]);
        expect(typeof definition.start).toBe('function');
    });

    it('binds the browser namespace in the browser platform', async () => {
        const factory = subjectDefinition as unknown as (api: unknown) => Promise<unknown>;
        const bound = await factory({});
        expect(bound).toEqual({namespace: 'browser'});
    });

    it('publishes a public route with an open object answer', async () => {
        const factory = gatewayDefinition as unknown as (api: unknown) => Promise<
            () => {
                auth?: boolean;
                params?: {type?: string};
                result?: {type?: string; additionalProperties?: boolean};
            }
        >;
        const shape = (await factory({lib: {type: typeStub}}))();
        expect(shape.auth).toBe(false);
        expect(shape.params?.type).toBe('object');
        expect(shape.result?.type).toBe('object');
        expect(shape.result?.additionalProperties).toBe(true);
    });

    it('answers the deployment document without the loader keys', async () => {
        const factory = handlerDefinition as unknown as HandlerFactory;
        const call = factory({handler: {}});
        const answer = await call.call(
            {
                config: {
                    namespace: 'browser',
                    imports: ['browser.config'],
                    databaseSource: '',
                    publicRealms: ['ui'],
                    id: 'browser.config',
                    pkg: {name: '@feasibleone/blong-browser', version: '1.0.0'},
                    ui: {portal: {portal: {title: 'Title'}}},
                },
                srv: {db: {password: 'secret'}},
            },
            {},
            {},
        );
        expect(answer).toEqual({ui: {portal: {portal: {title: 'Title'}}}});
    });

    it('calls the named database source once and merges its answer over the static block', async () => {
        const factory = handlerDefinition as unknown as HandlerFactory;
        const databaseSource = vi.fn(async () => ({
            ui: {portal: {portal: {title: 'Database'}}},
            analytics: {measurementId: 'G-DB'},
            login: {expire: {access: 600}},
        }));
        const call = factory({handler: {'core.config.public': databaseSource}});
        const meta = {language: {languageId: 'bg'}};
        const answer = await call.call(
            {
                config: {
                    namespace: 'browser',
                    imports: ['browser.config'],
                    databaseSource: 'core.config.public',
                    publicRealms: ['ui', 'analytics'],
                    ui: {portal: {portal: {title: 'Static'}}},
                },
            },
            {},
            meta,
        );
        expect(databaseSource).toHaveBeenCalledTimes(1);
        expect(databaseSource).toHaveBeenCalledWith({realms: ['ui', 'analytics']}, meta);
        expect(answer).toEqual({
            ui: {portal: {portal: {title: 'Database'}}},
            analytics: {measurementId: 'G-DB'},
        });
        expect(answer).not.toHaveProperty('login');
    });

    it('keeps the rc value when the database answers an empty realm slice', async () => {
        const factory = handlerDefinition as unknown as HandlerFactory;
        const databaseSource = vi.fn(async () => ({analytics: {}}));
        const call = factory({handler: {'core.config.public': databaseSource}});
        const answer = await call.call(
            {
                config: {
                    namespace: 'browser',
                    imports: ['browser.config'],
                    databaseSource: 'core.config.public',
                    publicRealms: ['analytics'],
                    analytics: {measurementId: 'G-RCFALL'},
                },
            },
            {},
            {},
        );
        expect(databaseSource).toHaveBeenCalledWith({realms: ['analytics']}, {});
        expect(answer).toEqual({analytics: {measurementId: 'G-RCFALL'}});
    });

    it('makes no database call when the seam or its allowlist is absent', async () => {
        const factory = handlerDefinition as unknown as HandlerFactory;
        const cases = [
            {},
            {databaseSource: 'core.config.public'},
            {databaseSource: 'core.config.public', publicRealms: []},
            {databaseSource: 'core.config.public', publicRealms: 'ui'},
            {publicRealms: ['ui', 'analytics']},
        ];
        for (const seam of cases) {
            const databaseSource = vi.fn(async () => ({}));
            const call = factory({handler: {'core.config.public': databaseSource}});
            const answer = await call.call(
                {
                    config: {
                        namespace: 'browser',
                        imports: ['browser.config'],
                        ui: {portal: {portal: {title: 'Static'}}},
                        ...seam,
                    },
                },
                {},
                {},
            );
            expect(databaseSource).not.toHaveBeenCalled();
            expect(answer).toEqual({ui: {portal: {portal: {title: 'Static'}}}});
        }
    });
});
