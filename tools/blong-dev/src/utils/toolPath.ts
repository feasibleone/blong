/**
 * PATH handling for the tools `blong-dev` shells out to (`tap`, `playwright`,
 * `allure`, `c8`…).
 *
 * Each package's `node_modules/.bin` comes first, then blong-dev's own, so a
 * package can pin a version while the blong-dev-provided tools still resolve.
 */

import {fileURLToPath} from 'node:url';

import {toolEnv as sharedToolEnv} from '@feasibleone/blong-lib/ci/utils/toolPath';

const blongDevBin = fileURLToPath(new URL('../../node_modules/.bin', import.meta.url));

/** Environment for spawning a tool in `cwd`, with the tool bins on PATH. */
export function toolEnv(cwd: string, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
    return sharedToolEnv(cwd, extra, [blongDevBin]);
}
