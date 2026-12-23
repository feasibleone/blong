/**
 * `testConfig.ts` — the directories and limits an integration run and its tests both name.
 *
 * A run needs writable roots outside the repository, and the tests need to agree with the run on
 * which directory each alias points at. One copy, imported by the entry point and by the test
 * groups, so a literal in two files cannot drift.
 */
import {mkdirSync, mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

export const FS_TEST_ROOT = mkdtempSync(join(tmpdir(), 'blong-fs-test-'));
export const FS_TEST_SUITE_ROOT = join(FS_TEST_ROOT, 'suite');
export const FS_TEST_GOGO_ROOT = join(FS_TEST_ROOT, 'gogo');
mkdirSync(FS_TEST_SUITE_ROOT, {recursive: true});
mkdirSync(FS_TEST_GOGO_ROOT, {recursive: true});

/** The route limit the integration run uses, small enough to cross in a test body. */
export const FS_TEST_MAX_FILE_SIZE = 4 * 1024 * 1024;

/** The target pod name a forward test names; the fake pod-proxy endpoint answers for it. */
export const FS_TEST_TARGET_POD = 'fs-target-pod';

/** The gateway port the integration run advertises to a fake pod proxy. */
export const fsTestGatewayPort = (): number =>
    Number(process.env['BLONG_FS_TEST_GATEWAY_PORT'] ?? 8080);
