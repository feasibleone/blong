/**
 * A browser build must stay free of server-only modules.
 *
 * Several loader specifiers are built at runtime, and rolldown resolves them anyway
 * when it can see through the expression: a single module-level constant in
 * `core/blong-gogo/src/load.ts` was enough for `fastify`, `cacache`, `got`, the whole
 * semantic-log service and the server half of the platform map to be bundled into
 * every browser build. Nothing failed then, because at runtime no browser code path
 * ever asked for those chunks — the output just carried them, and the `@vite-ignore`
 * comments meant to prevent it silenced the only warning that would have said so.
 *
 * This test builds the browser variant of the framework runtime exactly as an app
 * does — same config factory, same `exports` conditions, client build, nothing
 * written to disk — and fails on either of
 *
 *   1. a module from a known server-only area appearing in the graph, or
 *   2. a node builtin that needs externalizing and is not on the list below.
 *
 * Rule 2 is what catches accidents nobody predicted: a new node-only dependency
 * anywhere in the graph shows up as an unfamiliar builtin, and the failure prints the
 * chain that pulled it in. Then either the import is wrong, or the builtin gets added
 * below with the reason it is acceptable.
 *
 * `BLONG_BUNDLE_REPORT=1` prints the full inventory (module count, third-party
 * packages, builtins with their importers) instead of asserting, which is how the
 * list below is kept honest.
 */
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build, type Logger, type Plugin} from 'vite';
import {beforeAll, describe, expect, it} from 'vitest';
import {defineBlongViteConfig} from './vite.js';
import {
    ALLOWED_BUILTINS,
    builtinOf,
    forbiddenModuleReason,
    importersOf,
    packageOf,
} from './bundleGuard.js';

const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = dirname(here);

/** Nearest directory holding `rush.json`, so failures can name readable paths. */
const repoRoot = (() => {
    for (let dir = packageRoot; dir !== dirname(dir); dir = dirname(dir)) {
        if (existsSync(join(dir, 'rush.json'))) return dir;
    }
    return dirname(packageRoot);
})();

/**
 * The build entry. A real file is not needed: this id only has to sit in `src/`, so
 * that the bare specifier below resolves — and keeps resolving the way `exports`
 * says a browser build should resolve it — from inside this package.
 */
const virtualEntry = join(here, 'browserBundle.virtual.ts');
const entrySource = ["import load from '@feasibleone/blong-gogo';", 'export default load;'].join(
    '\n',
);

interface IInventory {
    /** module id -> static and dynamic import targets */
    modules: Map<string, {imported: string[]; dynamic: string[]}>;
}

const inventoryPlugin = (inventory: IInventory): Plugin => ({
    name: 'blong:bundle-inventory',
    resolveId(source) {
        return source === virtualEntry ? virtualEntry : null;
    },
    load(id) {
        return id === virtualEntry ? entrySource : null;
    },
    moduleParsed(info) {
        inventory.modules.set(info.id, {
            imported: [...info.importedIds],
            dynamic: [...info.dynamicallyImportedIds],
        });
    },
});

const quietLogger: Logger = {
    info() {},
    warn() {},
    warnOnce() {},
    error() {},
    clearScreen() {},
    hasWarned: false,
    hasErrorLogged: () => false,
};

const short = (id: string) => relative(repoRoot, id).replace(/^\.\.\//, '');

/** How the graph reached a module, printed with the failure. */
const chainTo = (inventory: IInventory, target: string) => {
    const from = virtualEntry;
    const parents = new Map<string, string | null>([[from, null]]);
    const queue = [from];
    while (queue.length) {
        const current = queue.shift() as string;
        if (current === target) {
            const path: string[] = [];
            for (let node: string | null = current; node; node = parents.get(node) ?? null) {
                path.unshift(short(node));
            }
            return path.join('\n        -> ');
        }
        const edges = inventory.modules.get(current);
        for (const next of [...(edges?.imported ?? []), ...(edges?.dynamic ?? [])]) {
            if (!parents.has(next)) {
                parents.set(next, current);
                queue.push(next);
            }
        }
    }
    return short(target);
};

const runBundle = async () => {
    const inventory: IInventory = {modules: new Map()};
    await build({
        ...defineBlongViteConfig({
            importMetaUrl: import.meta.url,
            overrides: {
                plugins: [inventoryPlugin(inventory)],
                build: {
                    write: false,
                    // Never let the empty-output-dir pass near the package's own dist.
                    emptyOutDir: false,
                    outDir: join(tmpdir(), 'blong-browser-bundle-smoke'),
                    rollupOptions: {input: virtualEntry},
                },
            },
        }),
        configFile: false,
        root: packageRoot,
        customLogger: quietLogger,
    });
    return inventory;
};

let inventory: IInventory;

beforeAll(async () => {
    inventory = await runBundle();
    if (process.env['BLONG_BUNDLE_REPORT']) {
        const packages = [...new Set([...inventory.modules.keys()].map(packageOf))].sort();
        process.stderr.write(`modules: ${inventory.modules.size}\n`);
        process.stderr.write(`packages:\n  ${packages.join('\n  ')}\n`);
        for (const id of [...inventory.modules.keys()].filter(builtinOf)) {
            const builtin = builtinOf(id) as string;
            const importers = importersOf(inventory.modules, id).map(short).join(', ');
            const allowed = ALLOWED_BUILTINS[builtin]?.reason ?? 'NOT ALLOWED';
            process.stderr.write(`builtin ${builtin} <- ${importers}  [${allowed}]\n`);
        }
    }
}, 300_000);

describe('browser bundle', () => {
    it('reaches the browser variant of the framework runtime', () => {
        const ids = [...inventory.modules.keys()];
        expect(
            ids.some(id => id.endsWith('blong-gogo/src/loadBrowser.ts')),
            'the browser condition did not pick blong-gogo/src/loadBrowser.ts',
        ).toBe(true);
        expect(
            ids.some(id => id.endsWith('blong-gogo/src/loadServer.ts')),
            'the node entry of the framework runtime ended up in a browser build',
        ).toBe(false);
    });

    it('contains no server-only module', () => {
        const offenders = [...inventory.modules.keys()].flatMap(id => {
            const reason = forbiddenModuleReason(id);
            return reason ? [`${short(id)} (${reason})\n        -> ${chainTo(inventory, id)}`] : [];
        });
        expect(
            offenders,
            'server-only modules are reachable from a browser entry; see F-203 for how this happens',
        ).toEqual([]);
    });

    it('contains no test module', () => {
        // A test is not a module any build reaches. The loader's browser entries import a folder
        // with `import.meta.glob`, so a colocated `*.test.ts` is bundled like its neighbours —
        // and one beside the OpenAPI client dragged tap, glob, mkdirp and rimraf into every
        // browser build, which arrives as 109 node builtins with no import of ours to blame
        // (`@@D-1065`).
        const offenders = [...inventory.modules.keys()]
            .filter(id => /\.test\.ts$/.test(id))
            .map(id => `${short(id)}\n        -> ${chainTo(inventory, id)}`);
        expect(
            offenders,
            'a test module is in the browser graph; exclude it from the loader glob that found it',
        ).toEqual([]);
    });

    it('needs no unexpected node builtin', () => {
        const offenders = [...inventory.modules.keys()]
            .flatMap(id => {
                const builtin = builtinOf(id);
                if (!builtin) return [];
                const allowed = ALLOWED_BUILTINS[builtin];
                return importersOf(inventory.modules, id)
                    .filter(importer => !allowed?.importers.some(pattern => pattern.test(importer)))
                    .map(
                        importer =>
                            `${builtin} <- ${short(importer)}${
                                allowed ? `\n        (only ${allowed.reason} may use it)` : ''
                            }`,
                    );
            })
            .sort();
        expect(
            offenders,
            'a browser build needed node builtins; fix the import, or add the pair to ALLOWED_BUILTINS with a reason',
        ).toEqual([]);
    });
});
