import {test} from 'tap';

import readyDefinition from './ready.ts';

type ReadyHandler = {
    ready: () => Promise<void>;
    requestSend: (params: unknown, $meta: {method?: string}) => unknown;
    responseReceive: (response: {body: unknown}) => unknown;
};

const errors = {
    openapiNamespaceNotDefined: (params?: {params?: {namespace?: string}}) => {
        const error = new Error(`Namespace ${params?.params?.namespace} is not defined`);
        return Object.assign(error, {type: 'openapiNamespaceNotDefined'});
    },
};

const build = (options: {namespaces: string[]; loaded?: Record<string, unknown>}) => {
    const loadedAssets: unknown[] = [];
    const definition = readyDefinition as unknown as (api: {
        config: {namespace: {[key: string]: unknown}};
        lib: {load: (assets: unknown, pattern: RegExp, base: string) => Promise<Record<string, unknown>>};
        errors: typeof errors;
    }) => ReadyHandler;
    const handler = definition({
        config: {namespace: options.namespaces.reduce(
            (map, key) => ({...map, [key]: `${key}.asset`}),
            {} as Record<string, unknown>,
        )},
        lib: {
            load: async (assets: unknown, pattern: RegExp, base: string) => {
                loadedAssets.push({assets, pattern: pattern.toString(), base});
                return options.loaded ?? {
                    demopetget: function (this: unknown, params: unknown) {
                        return {self: this, params};
                    },
                };
            },
        },
        errors,
    });
    const context = {
        config: {namespace: options.namespaces},
        configBase: '/tmp/base',
        attach: async (pattern: string) => ({demo: {pattern}}),
    };
    return {handler, loadedAssets, context};
};

test('ready checks namespaces, attaches assets and loads handlers', async t => {
    const {handler, loadedAssets, context} = build({namespaces: ['demo']});
    await handler.ready.call(context);
    t.equal(loadedAssets.length, 1, 'load is called once');
    t.same(
        (loadedAssets[0] as {assets: unknown}).assets,
        {demo: {demo: {pattern: 'demo.asset.asset'}}},
        'assets are attached for each configured namespace',
    );
    t.equal((loadedAssets[0] as {base: string}).base, '/tmp/base', 'load receives configBase');
});

test('ready refuses a namespace the adapter does not own', async t => {
    const {handler} = build({namespaces: ['other']});
    await t.rejects(
        handler.ready.call({
            config: {namespace: ['demo']},
            configBase: '/tmp',
            attach: async () => ({}),
        }),
        /Namespace other is not defined/,
    );
});

test('requestSend dispatches to the loaded handler and falls back to params', async t => {
    const {handler, context} = build({
        namespaces: ['demo'],
        loaded: {
            demopetget: function (this: unknown, params: unknown) {
                return {self: this, params};
            },
        },
    });
    await handler.ready.call(context);
    const dispatched = handler.requestSend.call(context, {id: 1}, {method: 'demo.pet.get'});
    t.same(dispatched, {self: context, params: {id: 1}}, 'the named handler is called');
    const fallback = handler.requestSend.call(context, {id: 2}, {});
    t.same(fallback, {id: 2}, 'a call with no method passes through');
    const unknown = handler.requestSend.call(context, {id: 3}, {method: 'demo.item.find'});
    t.same(unknown, {id: 3}, 'a method with no handler passes through');
});

test('responseReceive unwraps the body', async t => {
    const {handler} = build({namespaces: []});
    t.same(handler.responseReceive({body: {ok: true}}), {ok: true});
});
