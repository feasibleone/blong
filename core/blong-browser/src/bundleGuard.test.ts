import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build, type Plugin, type UserConfig} from 'vite';
import {describe, expect, it} from 'vitest';
import {BUNDLE_GUARD_PLUGIN, bundleGuardPlugin} from './bundleGuard.js';
import {defineBlongViteConfig} from './vite.js';

const pluginNames = (config: UserConfig): string[] =>
    ((config.plugins ?? []) as unknown[]).flat(Infinity).flatMap(plugin => {
        const named = plugin as {name?: string};
        return named && typeof named === 'object' && named.name ? [named.name] : [];
    });

const findPlugin = (config: UserConfig, name: string): Plugin | undefined =>
    ((config.plugins ?? []) as unknown[])
        .flat(Infinity)
        .find(plugin => (plugin as {name?: string})?.name === name) as Plugin | undefined;

describe('bundle guard', () => {
    it('installs a build-only guard plugin in defineBlongViteConfig', () => {
        const config = defineBlongViteConfig({importMetaUrl: import.meta.url}) as UserConfig;
        expect(pluginNames(config)).toContain(BUNDLE_GUARD_PLUGIN);
        expect(findPlugin(config, BUNDLE_GUARD_PLUGIN)?.apply).toBe('build');
    });

    it('sport and agent portals build through defineBlongViteConfig, so they get the guard', () => {
        const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
        for (const portal of ['realm/blong-sport', 'realm/blong-agent']) {
            const text = readFileSync(join(root, portal, 'vite.config.ts'), 'utf8');
            expect(text).toContain('defineBlongViteConfig(');
        }
    });

    it('fails a build importing a forbidden module and prints its import chain', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'blong-bundle-guard-'));
        try {
            const forbidden = join(dir, 'blong-gogo', 'src', 'Watch.ts');
            mkdirSync(dirname(forbidden), {recursive: true});
            writeFileSync(forbidden, 'export const watch = true;\n');
            const entry = join(dir, 'entry.ts');
            writeFileSync(
                entry,
                "import {watch} from './blong-gogo/src/Watch.ts';\nconsole.log(watch);\n",
            );
            await expect(
                build({
                    root: dir,
                    configFile: false,
                    logLevel: 'silent',
                    plugins: [bundleGuardPlugin()],
                    build: {write: false, rollupOptions: {input: entry}},
                }),
            ).rejects.toThrow(/blong-bundle-guard[\s\S]*Watch\.ts[\s\S]*->[\s\S]*Watch\.ts/);
        } finally {
            rmSync(dir, {recursive: true, force: true});
        }
    });

    it('lets a build without forbidden modules through', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'blong-bundle-guard-clean-'));
        try {
            const entry = join(dir, 'entry.ts');
            writeFileSync(entry, 'export const safe = true;\n');
            await expect(
                build({
                    root: dir,
                    configFile: false,
                    logLevel: 'silent',
                    plugins: [bundleGuardPlugin()],
                    build: {write: false, rollupOptions: {input: entry}},
                }),
            ).resolves.toBeDefined();
        } finally {
            rmSync(dir, {recursive: true, force: true});
        }
    });
});
