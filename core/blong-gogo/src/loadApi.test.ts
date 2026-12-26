/**
 * `loadApi` dereferences the documents it merged.
 *
 * The pointers are exercised against the installed `@apidevtools/swagger-parser` and its JSON Schema
 * Ref Parser, so a parser major that changes pointer handling or external-file resolution is seen
 * here rather than in a realm's first OpenAPI start-up.
 */

import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {test} from 'tap';

import loadApi from './loadApi.ts';

const platform = {
    dirname,
    resolve,
    readFileSync: (path: string, options?: {encoding?: BufferEncoding}) =>
        options ? readFileSync(path, options) : readFileSync(path),
};

const documentWith = (schema: unknown) => ({
    openapi: '3.0.0',
    info: {title: 'refs', version: '1.0.0'},
    paths: {
        '/thing': {
            get: {
                responses: {
                    '200': {
                        description: 'ok',
                        content: {'application/json': {schema}},
                    },
                },
            },
        },
    },
});

const schemaOf = (api: unknown) =>
    (api as {paths: {'/thing': {get: {responses: {'200': {content: {'application/json': {schema: unknown}}}}}}}})
        .paths['/thing'].get.responses['200'].content['application/json'].schema;

test('loadApi dereferences an internal $ref', async t => {
    const api = await loadApi(
        {
            ...documentWith({$ref: '#/components/schemas/Thing'}),
            components: {
                schemas: {
                    Thing: {type: 'object', properties: {name: {type: 'string'}}},
                },
            },
        },
        process.cwd(),
        platform as never,
    );

    t.same(
        schemaOf(api),
        {type: 'object', properties: {name: {type: 'string'}}},
        'the pointer is replaced with the schema it names',
    );
    t.end();
});

test('loadApi dereferences external JSON and YAML file $refs', async t => {
    const dir = mkdtempSync(join(tmpdir(), 'blong-load-api-'));
    t.teardown(() => rmSync(dir, {recursive: true, force: true}));

    const jsonFile = join(dir, 'thing.json');
    const yamlFile = join(dir, 'thing.yaml');
    writeFileSync(
        jsonFile,
        JSON.stringify({
            components: {schemas: {Thing: {type: 'object', properties: {count: {type: 'number'}}}}},
        }),
    );
    writeFileSync(
        yamlFile,
        'components:\n  schemas:\n    Thing:\n      type: object\n      properties:\n        label:\n          type: string\n',
    );

    const jsonApi = await loadApi(
        documentWith({$ref: `${jsonFile}#/components/schemas/Thing`}),
        dir,
        platform as never,
    );
    t.same(
        schemaOf(jsonApi),
        {type: 'object', properties: {count: {type: 'number'}}},
        'an external JSON document is read through its file ref',
    );

    const yamlApi = await loadApi(
        documentWith({$ref: `${yamlFile}#/components/schemas/Thing`}),
        dir,
        platform as never,
    );
    t.same(
        schemaOf(yamlApi),
        {type: 'object', properties: {label: {type: 'string'}}},
        'an external YAML document is read through its file ref',
    );
    t.end();
});

test('loadApi dereferences a merged multi-document bundle', async t => {
    const api = await loadApi(
        [
            documentWith({$ref: '#/components/schemas/Thing'}),
            {
                components: {
                    schemas: {
                        Thing: {type: 'object', properties: {merged: {type: 'boolean'}}},
                    },
                },
            },
        ],
        process.cwd(),
        platform as never,
    );

    t.same(
        schemaOf(api),
        {type: 'object', properties: {merged: {type: 'boolean'}}},
        'the merged bundle resolves the reference to its sibling document',
    );
    t.end();
});

test('loadApi reads YAML locations from the source directory', async t => {
    const dir = mkdtempSync(join(tmpdir(), 'blong-load-api-file-'));
    t.teardown(() => rmSync(dir, {recursive: true, force: true}));
    writeFileSync(
        join(dir, 'api.yaml'),
        'openapi: 3.0.0\ninfo:\n  title: file\n  version: 1.0.0\npaths:\n  /ping:\n    get:\n      responses:\n        "200":\n          description: ok\n',
    );

    const api = await loadApi('api.yaml', dir, platform as never);
    t.equal((api as {info: {title: string}}).info.title, 'file', 'the file location is loaded');
    t.ok((api as {paths: Record<string, unknown>}).paths['/ping'], 'and its paths survive');
    t.end();
});
