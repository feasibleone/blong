#!/usr/bin/env -S node
/**
 * Lint this package with the shared runner.
 *
 * `blong-dev lint` is the same presentation, and `blong-dev` is what most packages call — but
 * `blong-dev` depends on this package, so calling it back would close a workspace cycle. The
 * runner lives here (`ci/lint.ts`) and `blong-dev` delegates to it, so there is one
 * implementation rather than two.
 *
 * The target is the package this file lives in, not the working directory, so it behaves the
 * same however it is invoked.
 *
 * Usage:
 *   node ./bin/lint.ts              # the whole package
 *   node ./bin/lint.ts src/a.ts     # staged: cspell/eslint scoped, tsc whole
 */
import {fileURLToPath} from 'node:url';

import {runLint} from '../ci/lint.ts';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

await runLint(process.argv.slice(2), {cwd: packageRoot});
