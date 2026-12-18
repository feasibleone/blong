import {readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {defineBlongConfig} from '@feasibleone/blong-browser/playwright/config';

// The analytics realm is browser-only, so its Playwright run needs the Vite dev server and no
// backend. The frontend port follows the shared resolution: env, CI rush index, else 5173.
const packageDir = dirname(fileURLToPath(import.meta.url));
const rushFile = resolve(packageDir, '../../rush.json');
let rushIndex: number | null = null;
try {
    const rush = JSON.parse(readFileSync(rushFile, 'utf8')) as {
        projects?: Array<{packageName?: string}>;
    };
    const index = (rush.projects ?? []).findIndex(
        project => project.packageName === '@feasibleone/blong-analytics',
    );
    if (index >= 0) rushIndex = index;
} catch {
    rushIndex = null;
}
const frontendPort =
    Number(process.env['PLAYWRIGHT_FRONTEND_PORT']) ||
    (process.env.CI && rushIndex !== null ? 9000 + rushIndex + 100 : 5173);
const backendPort = Number(process.env['PLAYWRIGHT_BACKEND_PORT']) || frontendPort - 100;

export default defineBlongConfig({
    frontendPort,
    backendPort,
    webServer: [
        {
            command: process.env.CI
                ? `node --run dev -- --port ${frontendPort} --force`
                : `node --run dev -- --port ${frontendPort}`,
            url: `http://localhost:${frontendPort}/s/`,
            reuseExistingServer: !process.env.CI,
            stdout: 'pipe',
            timeout: 30_000,
            env: {
                ...process.env,
                PLAYWRIGHT_BACKEND_PORT: String(backendPort),
            },
        },
    ],
});
