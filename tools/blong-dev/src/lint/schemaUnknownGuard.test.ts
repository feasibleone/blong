import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'tap';

import {
    checkValidationSchemas,
    expectedSchemaForDirectory,
    schemaDrift,
} from './schemaUnknownGuard.ts';

function fixture(): string {
    return mkdtempSync(join(tmpdir(), 'schema-guard-'));
}

test('an unannotated Type.Unknown() in a gateway validation is reported', async t => {
    const root = fixture();
    try {
        const file = join(root, 'gateway', 'order', 'orderOrderFind.ts');
        mkdirSync(join(root, 'gateway', 'order'), {recursive: true});
        writeFileSync(
            file,
            `export default validation(async ({lib: {type}}) => function orderOrderFind() {\n` +
                `    return {params: type.Object({}), result: type.Unknown()};\n` +
                `});\n`,
        );
        const findings = await checkValidationSchemas({cwd: root});
        t.equal(findings.length, 1, 'one finding');
        t.match(findings[0]?.message ?? '', /Type\.Unknown\(\)/, 'names the schema hole');
        t.equal(findings[0]?.line, 2, 'the finding points at the line');
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
    t.end();
});

test('a bare unknown in a gateway handler and in a generated schema is reported', async t => {
    const root = fixture();
    try {
        const gateway = join(root, 'gateway', 'order', 'orderOrderFind.ts');
        mkdirSync(join(root, 'gateway', 'order'), {recursive: true});
        writeFileSync(
            gateway,
            `type Handler = (params: {body: unknown}) => Promise<{ok: boolean}>;\n` +
                `export default handler(() => async function orderOrderFind() { return {ok: true}; });\n`,
        );
        const schema = join(root, 'orchestrator', 'order', '~.schema.ts');
        mkdirSync(join(root, 'orchestrator', 'order'), {recursive: true});
        writeFileSync(schema, `const x = Type.Unknown();\n`);
        const findings = await checkValidationSchemas({cwd: root});
        t.ok(findings.some(f => f.path === gateway && f.line === 1), 'gateway unknown reported');
        t.ok(findings.some(f => f.path === schema && /Type\.Unknown/.test(f.message)), 'schema unknown reported');
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
    t.end();
});

test('a nearby @@D- reference or a reasoned allowlist entry lets an opaque payload pass', async t => {
    const root = fixture();
    try {
        const annotated = join(root, 'gateway', 'callback', 'callbackHandleQuoteCallback.ts');
        mkdirSync(join(root, 'gateway', 'callback'), {recursive: true});
        writeFileSync(
            annotated,
            `// Opaque external payload @@D-1471\n` +
                `type Handler = (params: {body: unknown}) => Promise<{success: boolean}>;\n`,
        );
        const allowedFile = join(root, 'gateway', 'callback', 'callbackHandleError.ts');
        writeFileSync(
            allowedFile,
            `type Handler = (params: {body: unknown}) => Promise<{success: boolean}>;\n`,
        );
        t.equal((await checkValidationSchemas({cwd: root})).length, 1, 'only unannotated fails');
        const allowed = await checkValidationSchemas({
            cwd: root,
            allow: {[allowedFile]: 'external payment-network callback body (@@D-1471)'},
        });
        t.equal(allowed.length, 0, 'the allowlisted path passes with its reason');
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
    t.end();
});

test('generated ~.schema.ts must match the generator output', async t => {
    const root = fixture();
    try {
        const dir = join(root, 'orchestrator', 'order');
        mkdirSync(dir, {recursive: true});
        writeFileSync(
            join(dir, 'orderOrderFind.ts'),
            `/** @description "Find orders" */\n` +
                `type Handler = (params: {orderId: string}) => Promise<{orderId: string}>;\n` +
                `export default handler(() => async function orderOrderFind() { return {orderId: '1'}; });\n`,
        );
        const expected = await expectedSchemaForDirectory(dir);
        t.ok(expected, 'the generator emits a schema for the handler');

        const schema = join(dir, '~.schema.ts');
        writeFileSync(schema, expected ?? '');
        t.equal(await schemaDrift(schema), undefined, 'matching generated schema passes');
        t.equal((await checkValidationSchemas({cwd: root})).length, 0, 'and is clean over the tree');

        writeFileSync(schema, `${expected ?? ''}\nconst handEdited = Type.String();\n`);
        t.match(await schemaDrift(schema), /out of date/, 'drift is reported');
        const findings = await checkValidationSchemas({cwd: root});
        t.ok(
            findings.some(f => f.path === schema && /out of date/.test(f.message)),
            'the tree check reports the stale generated schema',
        );
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
    t.end();
});
