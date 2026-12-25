import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {validationLib} from '@feasibleone/blong-gogo/validationKit.ts';
import {test} from 'tap';

import gatewayDocFind from '../../gateway/blong/blongDocFind.ts';
import docFindFactory from './blongDocFind.ts';

type DocRow = {
    docId: string;
    docName: string;
    docRealm?: string;
    docDeployment?: string;
    docVersion?: string;
    docUrl: string;
};
type DocFind = (
    params?: Record<string, unknown>,
    meta?: object,
) => Promise<{items: DocRow[]; total: number}>;

function subject(config: Record<string, unknown> = {}, warnings: unknown[] = []) {
    const methods = (docFindFactory as unknown as (api: unknown) => {blongDocFind: DocFind})({});
    const port = {
        config,
        log: {
            warn: (record: unknown, message?: string) => warnings.push({record, message}),
        },
    };
    return (params: Record<string, unknown> = {}) => methods.blongDocFind.call(port, params, {});
}

const entries = [
    {
        docId: 'access',
        docName: 'access',
        docRealm: 'access',
        docDeployment: 'core',
        docVersion: '1.2.0',
        docUrl: '/documentation/access',
    },
    {
        docId: 'marine',
        docName: 'marine',
        docRealm: 'marine',
        docDeployment: 'marine',
        docVersion: '1.4.0',
        docUrl: '/documentation/marine',
    },
];

test('the inventory rows answer with the serving realm and package version', async t => {
    const dir = mkdtempSync(join(tmpdir(), 'blong-api-docs-find-'));
    try {
        const file = join(dir, 'api-docs.json');
        writeFileSync(file, JSON.stringify({docs: entries}));
        const find = subject({doc: {inventoryPath: file}});
        const answer = await find();
        t.same(answer, {items: entries, total: 2}, 'every namespace entry is returned');
        t.same(
            (await find({search: 'marine'})).items.map(row => row.docName),
            ['marine'],
            'search narrows the rows',
        );
        t.same(
            (await find({orderBy: [{field: 'docName', dir: 'DESC'}], paging: {pageSize: 1, pageNumber: 1}}))
                .items.map(row => row.docName),
            ['marine'],
            'order and paging apply to the rows',
        );
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
    t.end();
});

test('a missing inventory falls back to one Local row without a warning', async t => {
    const warnings: unknown[] = [];
    const find = subject({doc: {inventoryPath: '/does/not/exist/api-docs.json'}}, warnings);
    const answer = await find();
    t.same(
        answer,
        {items: [{docId: 'local', docName: 'Local', docUrl: '/documentation'}], total: 1},
        'local development points at the default /documentation page',
    );
    t.same(warnings, [], 'an absent inventory is expected rather than malformed');
    t.end();
});

test('a malformed inventory warns and falls back to the Local row', async t => {
    const dir = mkdtempSync(join(tmpdir(), 'blong-api-docs-find-'));
    try {
        const file = join(dir, 'api-docs.json');
        writeFileSync(file, '{"docs":[{"docId":"broken"}]}');
        const warnings: Array<{record: unknown; message?: string}> = [];
        const find = subject({doc: {inventoryPath: file}}, warnings);
        const answer = await find();
        t.same(answer.items, [{docId: 'local', docName: 'Local', docUrl: '/documentation'}]);
        t.equal(warnings.length, 1, 'the malformed file is reported rather than hidden');
        t.match(warnings[0]?.message ?? '', /malformed API docs inventory/);
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
    t.end();
});

test('the gateway declaration carries the standard find result shape', async t => {
    const factory = gatewayDocFind as unknown as (api: {
        lib: typeof validationLib;
    }) => Promise<() => unknown>;
    const build = (await factory({lib: validationLib})) as () => {
        params: unknown;
        result: {properties?: Record<string, unknown>};
    };
    const schema = build();
    t.ok(schema.result.properties?.items, 'the result carries items');
    t.ok(schema.result.properties?.total, 'and a total');
    t.end();
});
