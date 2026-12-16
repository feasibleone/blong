#!/usr/bin/env -S node
/**
 * Run this package's tests with the shared runner.
 *
 * `blong-dev test` is what most packages call and it delegates to the same implementation
 * (`ci/test.ts`), which writes the package's `.ci-report` slice; this local entry is what lets
 * `core/blong-lib`'s own `ci-test` script run it without depending on `blong-dev` (which would
 * close the workspace cycle).
 *
 * Usage:
 *   node ./bin/test.ts              # the package suite
 *   node ./bin/test.ts --jobs=1     # extra arguments are passed to tap
 */
import {fileURLToPath} from 'node:url';

import {runTest} from '../ci/test.ts';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

await runTest(process.argv.slice(2), {cwd: packageRoot});
