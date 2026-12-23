import {
    checkSubject,
    type PrimitiveContext,
    type PrimitiveDescriptor,
    type PrimitiveFile,
} from '../engine.ts';
import {insertMapEntry} from '../merge.ts';
import {readGenerated} from './compose.ts';
import {auditSourceFiles, isDefaultExport, isGroupSource} from './groupFiles.ts';

/** `schema` — declarative tables, their registration order, and procedures. */

/** The TypeBox table factory for one entity. */
function schemaTableSource(subject: string, object: string): string {
    return `import {schema} from '@feasibleone/blong';

/**
 * ${subject}.${object} table.
 *
 * Every file under meta/type/ contributes to schema[${subject}], so this file can
 * sit alongside schema.ts without displacing the tables declared there.
 *
 * Constraint shapes are objects keyed by column (\`unique: {name: {}}\`), not
 * arrays — the array form silently produces an index over a column named '0'.
 */
export default schema(async ({lib: {type}}) => ({
    ${object}: type.Object(
        {
            ${object}Id: type.increment(),
            ${object}Name: type.stringNotNull({maxLength: 50}),
            ${object}Status: type.stringNotNull({maxLength: 20}),
            ...type.audit('${object}'),
        },
        {
            constraints: {
                unique: {
                    ${object}Name: {},
                },
            },
        },
    ),
}));
`;
}

/** The table registry (`meta/db/db.ts`) — creation order for the whole realm. */
function schemaRegisterSource(subject: string, object: string): string {
    return `import {handler} from '@feasibleone/blong';

const _schemaDir = new URL('./schema/', import.meta.url).pathname;

export default handler(() => ({
    config: {
        schema: {
            // Creation order: a table must come after the ones it references.
            tables: {'${subject}.${object}': 2},
            procedurePaths: [_schemaDir],
        },
    },
}));
`;
}

/** A stored-procedure skeleton for one entity. */
function schemaProcedureSource(subject: string, object: string): string {
    return `-- ${subject}.${object} helper procedure.
-- Drop the leading underscore from the filename to also bind it as an API method.
CREATE PROCEDURE ${subject}_${object}Refresh()
BEGIN
    SELECT 1;
END;
`;
}

/** The files a `schema` kind produces against an empty target. */
function schemaFiles(ctx: PrimitiveContext): PrimitiveFile[] {
    const {subject, object} = ctx;
    switch (ctx.kind) {
        case 'register':
            return [{path: 'meta/db/db.ts', content: schemaRegisterSource(subject, object)}];
        case 'procedure':
            return [
                {
                    path: `meta/db/schema/${object}.sql`,
                    content: schemaProcedureSource(subject, object),
                },
            ];
        default:
            return [{path: 'meta/type/schema.ts', content: schemaTableSource(subject, object)}];
    }
}

const schema: PrimitiveDescriptor = {
    id: 'schema',
    title: 'Database schema',
    skill: 'blong-schema',
    summary:
        'Declarative tables (meta/type/schema.ts), registration order (meta/db/db.ts) and ' +
        'stored procedures (meta/db/schema/*.sql).',
    kinds: ['table', 'register', 'procedure'],
    defaultKind: 'table',
    roots: ['meta/type', 'meta/db'],
    check(ctx) {
        return checkSubject(ctx.subject);
    },
    async audit({host, root}) {
        const messages: string[] = [];
        const typeDir = host.join(root, 'meta/type');
        if (host.existsSync(typeDir)) {
            for (const entry of await host.scan(typeDir)) {
                if (!entry.isFile() || !isGroupSource(entry.name)) continue;
                const path = `meta/type/${entry.name}`;
                const source = String(host.readFileSync(host.join(typeDir, entry.name), {encoding: 'utf-8'}));
                if (!isDefaultExport(source) || (!/\bschema\s*\(/.test(source) && !/^\s*export\s+default\s+\{/m.test(source))) {
                    messages.push(`${path} must default-export schema()`);
                }
                if (/\bconstraints\s*:\s*\[/.test(source)) {
                    messages.push(
                        `${path} declares constraints as an array; key constraints by column instead ` +
                            '(the array form silently indexes a column named \'0\')',
                    );
                }
            }
        }
        const dbDir = host.join(root, 'meta/db');
        if (host.existsSync(dbDir)) {
            for (const entry of await host.scan(dbDir)) {
                if (!entry.isFile() || !isGroupSource(entry.name)) continue;
                const path = `meta/db/${entry.name}`;
                const source = String(host.readFileSync(host.join(dbDir, entry.name), {encoding: 'utf-8'}));
                if (!isDefaultExport(source) || !/\bhandler\s*\(/.test(source)) {
                    messages.push(`${path} must default-export handler()`);
                }
            }
        }
        for (const relative of await auditSourceFiles(host, root)) {
            if (!/\.sql$/i.test(relative)) continue;
            if (!relative.startsWith('meta/')) continue;
            if (relative.startsWith('meta/db/schema/') || relative.startsWith('meta/model/')) continue;
            messages.push(`${relative} is an SQL procedure outside meta/db/schema; move it under meta/db/schema/`);
        }
        return messages;
    },
    files(ctx) {
        return schemaFiles(ctx);
    },
    compose({host, root, context}) {
        const {subject, object} = context;
        if (context.kind === 'table') {
            // Every `meta/type/*.ts` in a realm merges into `schema[<realm>]`, so a
            // second file is additive — the tables declared in schema.ts survive.
            // Adding a table therefore never has to rewrite the shared file.
            const shared = readGenerated(host, root, 'meta/type/schema.ts');
            if (!shared) return schemaFiles(context);
            return [{path: `meta/type/${object}.ts`, content: schemaTableSource(subject, object)}];
        }
        if (context.kind === 'register') {
            const existing = readGenerated(host, root, 'meta/db/db.ts');
            if (!existing) return schemaFiles(context);
            const merged = insertMapEntry(existing, 'tables', `${subject}.${object}`, 2);
            if (merged === undefined) return schemaFiles(context);
            return [{path: 'meta/db/db.ts', content: merged}];
        }
        return schemaFiles(context);
    },
};

export default schema;
