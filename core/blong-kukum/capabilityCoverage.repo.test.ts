import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import {readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename, dirname, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import t from 'tap';

import type {PrimitiveHost} from './engine.ts';
import {checkCapabilityCoverage, summarizeCapabilityCoverage} from './capabilityCoverage.ts';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const host: PrimitiveHost = {
    existsSync,
    readFileSync: (path, options) =>
        options ? readFileSync(path, {encoding: options.encoding}) : readFileSync(path),
    writeFileSync: (path, data) => {
        mkdirSync(dirname(path), {recursive: true});
        writeFileSync(path, data);
    },
    mkdirSync: path => mkdirSync(path, {recursive: true}),
    scan: async (...path: string[]) => readdir(join(...path), {withFileTypes: true}),
    statSync,
    join,
    dirname,
    basename,
    relative,
    resolve,
};

function write(root: string, rel: string, content: string): void {
    const absolute = join(root, rel);
    mkdirSync(dirname(absolute), {recursive: true});
    writeFileSync(absolute, content);
}

const validationSource = (fn: string): string => `import {validation} from '@feasibleone/blong';
export default validation(
    async ({lib: {type}}) =>
        function ${fn}() {
            return {
                params: type.Unknown(),
                result: type.Unknown(),
            };
        },
);
`;

t.test('the repository tree passes capability coverage', async t => {
    const result = await checkCapabilityCoverage(host, join(HERE, '..', '..'));
    t.same(
        result.findings.map(finding => finding.message),
        [],
        summarizeCapabilityCoverage(result),
    );
    t.ok(result.realms.length > 10, 'the repository walk finds realms');
    t.end();
});

t.test('removing a grant makes the coverage check fail and name the method', async t => {
    const root = mkdtempSync(join(tmpdir(), 'kukum-coverage-gate-'));
    try {
        write(root, 'rush.json', '{}');
        write(root, 'realm/blong-demo/server.ts', 'export default {}');
        write(root, 'realm/blong-demo/gateway/demo/demoItemFind.ts', validationSource('demoItemFind'));
        write(
            root,
            'realm/blong-demo/meta/db/accessAuthorizationMerge.yaml',
            'capability:\n  demoCap: demo.item.find\n',
        );
        const clean = await checkCapabilityCoverage(host, root);
        t.same(clean.findings, [], 'covered tree is clean');
        write(
            root,
            'realm/blong-demo/meta/db/accessAuthorizationMerge.yaml',
            'capability:\n  demoCap: demo.item.get\n',
        );
        const broken = await checkCapabilityCoverage(host, root);
        t.equal(broken.findings.length, 1, 'removing the grant produces one finding');
        t.equal(broken.findings[0].method, 'demo.item.find', 'names the method');
        t.equal(
            broken.findings[0].file,
            'gateway/demo/demoItemFind.ts',
            'names the defining file',
        );
        t.match(broken.findings[0].message, /blong-demo/, 'names the realm');
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
    t.end();
});
