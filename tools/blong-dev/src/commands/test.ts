import {fileURLToPath} from 'node:url';

import {runTest} from '@feasibleone/blong-lib/ci/test';

// Tools bundled with blong-dev (tap, allure) live in blong-dev's own node_modules.
// test.ts is at src/commands/test.ts → ../../node_modules/.bin is the package
// root's bin dir.
const blongDevBin = fileURLToPath(new URL('../../node_modules/.bin', import.meta.url));

/**
 * Run tap tests in the current working directory.
 *
 * The runner belongs to `@feasibleone/blong-lib/ci/test`, which `core/blong-lib`'s own
 * `ci-test` script uses; blong-dev only supplies its bundled bin directory so its tap and
 * allure copies are preferred after the package under test's own.
 */
export async function test(args: string[]): Promise<void> {
    await runTest(args, {binPaths: [blongDevBin]});
}
