import {WELL_KNOWN_LAYERS} from '@feasibleone/blong-lib/layers';
import {capitalize, checkSubject, type PrimitiveDescriptor} from '../engine.ts';
import error from './error.ts';
import {auditSourceFiles, isGroupSource, sourceKind} from './groupFiles.ts';
import handler from './handler.ts';
import library from './library.ts';
import model from './model.ts';
import schema from './schema.ts';

/** `realm` — a business domain boundary, scaffolded from the blong-kopi template. */

const realm: PrimitiveDescriptor = {
    id: 'realm',
    title: 'Realm',
    skill: 'blong-realm',
    summary:
        'Business domain boundary reusing blong-server (no realm-local adapter/db.ts or dispatch ' +
        'orchestrator). Scaffolds the full canonical tree from the blong-kopi template.',
    kinds: ['default'],
    defaultKind: 'default',
    roots: [],
    check(ctx) {
        const problems = checkSubject(ctx.subject);
        // The realm template substitutes `$subject` into identifiers and derives
        // seed method names from `<subject><Object>Merge`, so a multi-word name
        // produces a realm whose seeds dispatch to a non-existent method.
        if (!/^[a-z][a-z0-9]*$/.test(ctx.subject)) {
            problems.push(
                `realm name '${ctx.subject}' must be a single lowercase word — the template ` +
                    'substitutes it into identifiers and derives seed method names from it',
            );
        }
        return problems;
    },
    async audit({host, root}) {
        const messages = new Set<string>();
        for (const descriptor of [handler, library, model, schema, error]) {
            for (const message of (await descriptor.audit?.({host, root})) ?? []) {
                messages.add(message);
            }
        }
        const sourceFiles = await auditSourceFiles(host, root);
        // A handlerGroup.ts is the typed factory of one handler group.
        for (const relative of sourceFiles) {
            if (!/(?:^|\/)handlerGroup\.[mc]?[tj]sx?$/i.test(relative)) continue;
            const segments = relative.split('/');
            const fileName = segments.pop() as string;
            let layer: string | undefined;
            for (const known of [
                'browser/orchestrator',
                'browser/api',
                'server/api',
                'server/test',
                'orchestrator',
                'adapter',
                'gateway',
                'error',
                'test',
                'sim',
            ]) {
                if (segments[0] === known.split('/')[0] && segments.length > 1) {
                    const prefix = known.split('/');
                    if (prefix.every((part, index) => segments[index] === part)) {
                        layer = known;
                        break;
                    }
                }
            }
            const rest = layer ? segments.slice(layer.split('/').length) : segments;
            if (!layer || rest.length !== 1) {
                messages.add(
                    `${relative} is a ${fileName} outside a handler group: ` +
                        'move it into <layer>/<group>/handlerGroup.ts',
                );
            }
        }
        // A root folder holding a primitive definition must be a layer or declared by the entry.
        const entries = ['server.ts', 'browser.ts']
            .filter(name => host.existsSync(host.join(root, name)))
            .map(name => String(host.readFileSync(host.join(root, name), {encoding: 'utf-8'})))
            .join('\n');
        const top = await host.scan(root).catch(() => []);
        for (const entry of top) {
            if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
            if (entry.name in WELL_KNOWN_LAYERS) continue;
            if (['node_modules', 'dist', 'src', 'test', 'bin', 'config', 'primitives', 'scripts', 'docs', 'coverage', 'rush-logs', 'allure-results', 'allure-results-tap'].includes(entry.name)) continue;
            if (entries.includes(`./${entry.name}`) || entries.includes(`'./${entry.name}`)) continue;
            const dir = host.join(root, entry.name);
            for (const file of await host.scan(dir).catch(() => [])) {
                if (!file.isFile() || !isGroupSource(file.name)) continue;
                const source = String(host.readFileSync(host.join(dir, file.name), {encoding: 'utf-8'}));
                const kindValue = sourceKind(source);
                if (
                    kindValue &&
                    /export\s+default\s+(?:async\s+)?(handler|library|model|schema|api|validation|fixture|adapter|orchestrator|lukaot)\b/.test(
                        source,
                    )
                ) {
                    messages.add(
                        `${entry.name}/${file.name} holds a primitive definition in '${entry.name}/', ` +
                            'which is neither a well-known layer nor a child the realm entry declares',
                    );
                }
            }
        }
        return [...messages];
    },
    files(ctx) {
        const name = ctx.subject;
        return [
            {
                path: 'server.ts',
                content: `import {realm} from '@feasibleone/blong';

/**
 * ${name} realm entry point (server platform). Layers are auto-discovered.
 * Reuse blong-server's subject orchestrator + db adapter (REUSE_SERVER).
 */
export default realm(() => ({url: import.meta.url}));
`,
            },
            {
                path: 'browser.ts',
                content: `import {realm} from '@feasibleone/blong';

export default realm(() => ({url: import.meta.url}));
`,
            },
            {
                path: 'orchestrator/subject/init.ts',
                content: `import {handler} from '@feasibleone/blong';

/**
 * The folder name 'subject' stays LITERAL — only the namespace value is the
 * realm's subject.
 */
export default handler(() => ({
    namespace: '${name}',
}));
`,
            },
            {
                path: 'error/error.ts',
                content: `export default {
    '${name}.notFound': '${capitalize(name)} entry {id} not found',
};
`,
            },
        ];
    },
};

export default realm;
