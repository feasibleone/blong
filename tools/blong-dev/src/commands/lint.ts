import {fileURLToPath} from 'node:url';

import {runLint} from '@feasibleone/blong-lib/ci/lint';

// Tools bundled with blong-dev (cspell, eslint, tsc) live in blong-dev's own
// node_modules. lint.ts is at src/commands/lint.ts → ../../node_modules/.bin is
// the package root's bin dir.
const blongDevBin = fileURLToPath(new URL('../../node_modules/.bin', import.meta.url));

/**
 * Run lint tools in the current working directory.
 *
 * The runner belongs to `@feasibleone/blong-lib/ci/lint`, which `core/blong-lib`'s own
 * `ci-lint` script uses; blong-dev only supplies its bundled bin directory so its
 * cspell/eslint/tsc copies are preferred.
 *
 * @param args - The command line as typed, after `lint`. Bare paths, `--files
 *   a,b`, repeated `--files` and `--fix` are all understood. When no path is
 *   named, every tool runs with its whole-package scope.
 */
export async function lint(args: string[]): Promise<void> {
    await runLint(args, {binPaths: [blongDevBin]});
}
