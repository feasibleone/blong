import {lintCli} from '@feasibleone/blong-lint/cli.ts';

import {pinnedPrettier} from './utils/prettierBin.ts';

export interface ILintRunOptions {
    /** Extra `node_modules/.bin` dirs searched before this package's own and the package under test. */
    binPaths?: string[];
    /** Directory to lint. Defaults to the current working directory. */
    cwd?: string;
}

/**
 * Run lint tools in the current working directory.
 *
 * This is the runner `core/blong-lib`'s own `ci-lint` script and `blong-dev lint` share:
 * argument parsing, tool discovery, output parsing, terminal presentation and the exit code
 * live in `@feasibleone/blong-lint`, and the pinned prettier is named explicitly for `--fix`.
 * A caller that bundles its own cspell/eslint/tsc (as `blong-dev` does) passes `binPaths`, so
 * its copies are preferred before this package's own and the package under test's.
 *
 * @param args - The command line as typed, after `lint`. Bare paths, `--files
 *   a,b`, repeated `--files` and `--fix` are all understood. When no path is
 *   named, every tool runs with its whole-package scope.
 */
export async function runLint(args: string[], options: ILintRunOptions = {}): Promise<void> {
    const prettierBin = pinnedPrettier(options.cwd ?? process.cwd());
    await lintCli(args, {
        ...(options.cwd ? {cwd: options.cwd} : {}),
        ...(options.binPaths ? {binPaths: options.binPaths} : {}),
        ...(prettierBin ? {prettierBin} : {}),
    });
}
