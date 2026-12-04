import react from '@vitejs/plugin-react';
import {resolve} from 'path';
import {defineConfig} from 'vitest/config';

export default defineConfig({
    plugins: [react()],
    test: {
        environment: 'jsdom',
        globals: true,
        setupFiles: ['./src/test/setup.ts'],
        include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
        coverage: {
            provider: 'v8',
            reporter: ['text', 'json', 'html'],
            include: ['src/**/*.ts', 'src/**/*.tsx'],
            exclude: [
                'src/**/*.stories.tsx',
                'src/**/*.test.tsx',
                'src/**/*.test.ts',
                'src/test/**',
                'src/index.ts',
                'src/types/**',
                'src/storybook.ts',
                // Node-only dev-server plugin: its middleware needs a running
                // Storybook dev server, so only its config resolution is unit
                // tested (src/storybookBackend.test.ts).
                'src/storybookBackend.ts',
            ],
            thresholds: {
                lines: 80,
                branches: 70,
                functions: 80,
                statements: 80,
            },
        },
    },
    resolve: {
        alias: {
            // `import.meta.dirname` rather than `__dirname`: the config is loaded by
            // Vite, whose default config loader is becoming the native one, and the
            // CJS globals that loader does not provide were a warning on every run.
            '@': resolve(import.meta.dirname, 'src'),
            // The blob contract, from source — the same file the browser build aliases.
            '@feasibleone/blong/blob': resolve(import.meta.dirname, '../blong/blob.ts'),
        },
    },
});
