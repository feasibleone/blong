import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'tap';

import {
    API_DOCS_MOUNT_DIR,
    API_DOCS_PATH,
    buildApiDocsDocument,
    parseApiDocs,
    readApiDocs,
} from '@feasibleone/blong-lib/apiDocs';

const entries = [
    {
        docId: 'marine',
        docName: 'marine',
        docRealm: 'marine',
        docDeployment: 'marine',
        docVersion: '1.4.0',
        docUrl: '/documentation/marine',
    },
    {
        docId: 'blong',
        docName: 'blong',
        docRealm: 'blong',
        docDeployment: 'core',
        docVersion: '1.0.0',
        docUrl: '/documentation/blong',
    },
];

test('the inventory path is the directory the generator mounts', t => {
    t.equal(API_DOCS_MOUNT_DIR, '/etc/blong/api-docs');
    t.equal(API_DOCS_PATH, '/etc/blong/api-docs/api-docs.json');
    t.end();
});

test('a valid or empty inventory parses, sorted by Deployment then namespace', t => {
    t.same(parseApiDocs(JSON.stringify({docs: entries})), entries, 'valid entries round-trip');
    t.same(parseApiDocs(JSON.stringify({docs: []})), [], 'an empty inventory is valid');
    t.same(
        buildApiDocsDocument(entries).docs.map(entry => entry.docId),
        ['blong', 'marine'],
        'the document sorts Deployment then namespace',
    );
    t.end();
});

test('malformed inventories fail with a readable error naming the entry', t => {
    t.throws(() => parseApiDocs('{'), /not valid JSON/, 'invalid JSON says so');
    t.throws(() => parseApiDocs('[]'), /docs array/, 'a non-document says what is missing');
    t.throws(() => parseApiDocs('{"docs":[{"docId":"a","docName":"a"}]}'), /entry 0 is missing docUrl/);
    t.throws(() => parseApiDocs('{"docs":[{"docId":"a","docUrl":"/x"}]}'), /entry 0 is missing docName/);
    t.throws(
        () => parseApiDocs('{"docs":[{"docId":"a","docName":"a","docUrl":"/x","docVersion":3}]}'),
        /non-string docVersion/,
    );
    t.end();
});

test('reading a missing file answers undefined and a present file parses', t => {
    const dir = mkdtempSync(join(tmpdir(), 'blong-api-docs-'));
    try {
        t.equal(readApiDocs(join(dir, 'missing.json')), undefined, 'no inventory means local fallback');
        const file = join(dir, 'api-docs.json');
        writeFileSync(file, JSON.stringify({docs: entries}));
        t.same(readApiDocs(file), entries, 'a present inventory is read and parsed');
        writeFileSync(file, '{"docs": "nope"}');
        t.throws(() => readApiDocs(file), /docs array/, 'a malformed file throws');
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
    t.end();
});
