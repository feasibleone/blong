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
import t from 'tap';

import type {PrimitiveHost} from './engine.ts';
import {checkCapabilityCoverage} from './capabilityCoverage.ts';
import gateway from './primitives/gateway.ts';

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

function makeRoot(prefix: string): string {
    return mkdtempSync(join(tmpdir(), prefix));
}

const validationSource = (
    fn: string,
    extra: string = '',
): string => `import {validation} from '@feasibleone/blong';
export default validation(
    async ({lib: {type}}) =>
        function ${fn}() {
            return {
                ${extra}
                params: type.Unknown(),
                result: type.Unknown(),
            };
        },
);
`;

const modelSource = (subjectExpr: string, objectExpr: string, publicExpr = 'true'): string => `import {model} from '@feasibleone/blong';
export default model(
    () =>
        async function demoWidgetModel() {
            return {
                subject: ${subjectExpr},
                object: ${objectExpr},
                public: ${publicExpr},
            };
        },
);
`;

t.test('extracts validations, public models and Handler declarations', async t => {
    const root = makeRoot('kukum-coverage-surface-');
    try {
        write(root, 'server.ts', 'export default {}');
        // explicit validation, plain
        write(root, 'gateway/demo/demoItemFind.ts', validationSource('demoItemFind'));
        // route options: dropped by auth/skipAuthorize, or redirected by authorizeAs
        write(
            root,
            'gateway/demo/demoItemSkip.ts',
            validationSource('demoItemSkip', 'skipAuthorize: true,'),
        );
        write(root, 'gateway/demo/demoItemPublic.ts', validationSource('demoItemPublic', 'auth: false,'));
        write(root, 'gateway/demo/demoItemLogin.ts', validationSource('demoItemLogin', "auth: 'login',"));
        write(
            root,
            'gateway/demo/demoItemAs.ts',
            validationSource('demoItemAs', "authorizeAs: 'demo.item.edit',"),
        );
        // .dev group and api spec are out of scope
        write(root, 'gateway/demo.dev/demoDevFind.ts', validationSource('demoDevFind'));
        write(
            root,
            'gateway/demo/demoApi.ts',
            "import {api} from '@feasibleone/blong';\nexport default api(() => ({}));\n",
        );
        // public model generates the CRUD/report/scan/dropdown surface
        write(root, 'meta/model/demoWidgetModel.ts', modelSource("'demo'", "'widget'"));
        write(root, 'meta/model/demoPrivateModel.ts', modelSource("'demo'", "'private'", 'false'));
        // explicit validation overlays a generated model operation
        write(
            root,
            'gateway/demo/demoWidgetAdd.ts',
            validationSource('demoWidgetAdd', "authorizeAs: 'demo.widget.edit',"),
        );
        // type Handler produces a route; the dbTest one is test-only
        write(
            root,
            'adapter/db/demoThingAdd.ts',
            'type Handler = (params: {demoId: string}) => Promise<unknown>;\nexport default handler();\n',
        );
        write(
            root,
            'adapter/db/demoThingRemove.ts',
            'type Handler = (params: {demoId: string}) => Promise<unknown>;\nexport default handler();\n',
        );
        write(
            root,
            'adapter/dbTest/demoThingGet.ts',
            'type Handler = (params: {demoId: string}) => Promise<unknown>;\nexport default handler();\n',
        );
        write(
            root,
            'meta/db/accessAuthorizationMerge.yaml',
            `capability:
  demoCap: >-
    demo.item.find,demo.item.edit,
    demo.widget.find,demo.widget.get,demo.widget.report,demo.widget.edit,
    demo.widget.remove,demo.dropdown.list,
    demo.thing.add
`,
        );
        // test-only method is covered by meta/dbTest
        write(
            root,
            'meta/dbTest/accessAuthorizationMerge.yaml',
            `capability:
  testOnly: demo.thing.get,demo.thing.remove
`,
        );
        const result = await checkCapabilityCoverage(host, root);
        t.same(
            result.findings.map(finding => finding.method),
            ['demo.thing.remove'],
            'the only finding is the production method granted only in dbTest',
        );
        const byMethod = new Map(result.methods.map(m => [m.method, m]));
        t.ok(byMethod.has('demo.item.find'), 'explicit validation extracted');
        t.notOk(byMethod.has('demo.item.skip'), 'skipAuthorize dropped');
        t.notOk(byMethod.has('demo.item.public'), 'auth: false dropped');
        t.notOk(byMethod.has('demo.item.login'), 'auth: login dropped');
        t.notOk(byMethod.has('demo.dev.find'), '.dev group skipped');
        t.equal(
            byMethod.get('demo.item.as')?.requiredAction,
            'demo.item.edit',
            'authorizeAs becomes the required action',
        );
        for (const op of ['find', 'get', 'report', 'edit', 'add', 'remove', 'scan']) {
            t.ok(byMethod.has(`demo.widget.${op}`), `public model publishes ${op}`);
        }
        t.equal(
            byMethod.get('demo.widget.scan')?.requiredAction,
            'demo.widget.remove',
            'scan is authorized by remove',
        );
        t.ok(byMethod.has('demo.dropdown.list'), 'dropdown.list is generated per subject');
        t.notOk(byMethod.has('demo.private.find'), 'private model publishes nothing');
        const overridden = byMethod.get('demo.widget.add');
        t.equal(overridden?.kind, 'validation', 'explicit validation overlays generated model op');
        t.equal(overridden?.file, 'gateway/demo/demoWidgetAdd.ts', 'and names its own file');
        t.equal(
            overridden?.requiredAction,
            'demo.widget.edit',
            'and its own authorizeAs',
        );
        t.equal(byMethod.get('demo.thing.get')?.testOnly, true, 'dbTest handler is test-only');
        t.equal(byMethod.get('demo.thing.add')?.testOnly, false, 'production handler is not');
        t.equal(
            byMethod.get('demo.thing.remove')?.covered,
            false,
            'a production method granted only in dbTest is a finding',
        );
        t.match(
            result.findings.find(f => f.method === 'demo.thing.remove')?.message ?? '',
            /meta\/dbTest/,
            'the message names the test seed it was found in',
        );
        t.equal(
            byMethod.get('demo.thing.get')?.covered,
            true,
            'a test-only method may be covered by meta/dbTest',
        );
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
    t.end();
});

t.test('unparseable route options and model specs are reported', async t => {
    const root = makeRoot('kukum-coverage-bad-');
    try {
        write(root, 'server.ts', 'export default {}');
        write(
            root,
            'gateway/demo/demoBadFind.ts',
            validationSource('demoBadFind', 'auth: authMode,'),
        );
        write(root, 'meta/model/demoBadModel.ts', modelSource('subjectName', "'widget'"));
        const result = await checkCapabilityCoverage(host, root);
        const kinds = result.findings.map(f => f.kind);
        t.ok(kinds.includes('unparseable'), 'unparseable definitions are findings');
        t.ok(
            result.findings.some(f => f.file === 'gateway/demo/demoBadFind.ts'),
            'non-literal route option reported',
        );
        t.ok(
            result.findings.some(f => f.file === 'meta/model/demoBadModel.ts'),
            'non-literal model subject reported',
        );
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
    t.end();
});

t.test('seed parsing reads dotted/handler tokens, folded scalars and bundle actions', async t => {
    const root = makeRoot('kukum-coverage-seed-');
    try {
        write(root, 'server.ts', 'export default {}');
        for (const fn of ['demoOneFind', 'demoOneGet', 'demoTwoAdd', 'demoTwoEdit', 'demoBundleFind']) {
            write(root, `gateway/demo/${fn}.ts`, validationSource(fn));
        }
        write(
            root,
            'meta/db/10-accessAuthorizationMerge.yaml',
            `capability:
  capOne: >-
    demo.one.find,
    demoOneGet
  capTwo: demo.two.add,demo.two.edit
`,
        );
        write(
            root,
            'meta/db/gatewayBundleMerge.yaml',
            `bundle:
  Demo Bundle:
    actions: demo.bundle.find
`,
        );
        const result = await checkCapabilityCoverage(host, root);
        t.same(result.findings, [], 'all grant shapes are accepted');
        const byMethod = new Map(result.methods.map(m => [m.method, m]));
        t.equal(byMethod.get('demo.one.find')?.grantedBy?.capability, 'capOne');
        t.equal(
            byMethod.get('demo.one.get')?.grantedBy?.capability,
            'capOne',
            'handler-name token normalizes to the same method id',
        );
        t.equal(
            byMethod.get('demo.bundle.find')?.grantedBy?.capability,
            'Demo Bundle',
            'bundle actions default the capability to the bundle name',
        );
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
    t.end();
});

t.test('only library realms may use the shared access seed; unrelated grants do not cover', async t => {
    const root = makeRoot('kukum-coverage-lib-');
    try {
        write(root, 'rush.json', '{}');
        // shared access seed
        write(
            root,
            'realm/blong-access/meta/db/accessAuthorizationMerge.yaml',
            `capability:
  sharedCap: >-
    core.label.find,blong.flow.find,feedback.session.add
`,
        );
        // two library realms, covered by the shared seed
        write(root, 'realm/blong-core/server.ts', 'export default {}');
        write(root, 'realm/blong-core/gateway/core/coreLabelFind.ts', validationSource('coreLabelFind'));
        write(root, 'core/blong-realm/server.ts', 'export default {}');
        write(root, 'core/blong-realm/gateway/blong/blongFlowFind.ts', validationSource('blongFlowFind'));
        // non-library realm whose method is only in the shared seed: a finding
        write(root, 'realm/blong-feedback/server.ts', 'export default {}');
        write(
            root,
            'realm/blong-feedback/gateway/feedback/feedbackSessionAdd.ts',
            validationSource('feedbackSessionAdd'),
        );
        // unrelated realm; its method is granted in another realm's seed only: a finding
        write(root, 'realm/blong-other/server.ts', 'export default {}');
        write(root, 'realm/blong-other/gateway/other/otherThingFind.ts', validationSource('otherThingFind'));
        write(
            root,
            'realm/blong-feedback/meta/db/accessAuthorizationMerge.yaml',
            `capability:
  feedbackCap: other.thing.find
`,
        );
        const result = await checkCapabilityCoverage(host, root);
        const byRealm = (name: string) =>
            result.findings.filter(f => f.realm === name).map(f => f.method);
        t.same(byRealm('blong-core'), [], 'blong-core is a library realm and accepts shared seed');
        t.same(byRealm('blong-realm'), [], 'core/blong-realm is a library realm too');
        t.same(
            byRealm('blong-feedback'),
            ['feedback.session.add'],
            'non-library realm cannot use shared seed',
        );
        t.match(
            result.findings.find(f => f.realm === 'blong-feedback')?.message ?? '',
            /realm\/blong-access\/meta\/db\/accessAuthorizationMerge\.yaml/,
            'and the finding names where it was found',
        );
        t.same(
            byRealm('blong-other'),
            ['other.thing.find'],
            'a grant in an unrelated realm does not cover',
        );
        t.match(
            result.findings.find(f => f.realm === 'blong-other')?.message ?? '',
            /blong-feedback/,
            'and names the unrelated seed',
        );
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
    t.end();
});

t.test('the kustomize exemption is reported when it goes stale', async t => {
    const root = makeRoot('kukum-coverage-exempt-');
    try {
        const realmRoot = join(root, 'blong-kustomize');
        mkdirSync(realmRoot, {recursive: true});
        write(realmRoot, 'server.ts', 'export default {}');
        write(realmRoot, 'gateway/kustomize/kustomizeThingFind.ts', validationSource('kustomizeThingFind'));
        const clean = await checkCapabilityCoverage(host, realmRoot);
        t.same(clean.findings, [], 'an exempt realm with no meta/db is skipped');
        write(realmRoot, 'meta/db/accessAuthorizationMerge.yaml', 'capability: {}\n');
        const stale = await checkCapabilityCoverage(host, realmRoot);
        t.ok(
            stale.findings.some(f => f.kind === 'exemption' && /stale exemption/.test(f.message)),
            'gaining meta/db makes the exemption stale',
        );
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
    t.end();
});

t.test('the gateway descriptor audit reports the same findings', async t => {
    const root = makeRoot('kukum-coverage-audit-');
    try {
        write(root, 'server.ts', 'export default {}');
        write(root, 'gateway/demo/demoItemFind.ts', validationSource('demoItemFind'));
        const messages = (await gateway.audit?.({host, root})) ?? [];
        t.equal(messages.length, 1, 'one finding');
        t.match(messages[0], /demo\.item\.find/, 'names the method');
        t.match(messages[0], /gateway\/demo\/demoItemFind\.ts/, 'names the defining file');
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
    t.end();
});
