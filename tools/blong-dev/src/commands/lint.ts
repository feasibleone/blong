import {fileURLToPath} from 'node:url';

import {runLint} from '@feasibleone/blong-lib/ci/lint';
import {checkValidationSchemas} from '../lint/schemaUnknownGuard.ts';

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
    const files: string[] = [];
    for (let index = 0; index < args.length; index += 1) {
        const arg = args[index] ?? '';
        if (arg === '--fix') continue;
        if (arg.startsWith('--files=')) {
            files.push(...arg.slice('--files='.length).split(',').filter(Boolean));
            continue;
        }
        if (arg === '--files') {
            const next = args[index + 1];
            if (next !== undefined && !next.startsWith('--')) {
                files.push(...next.split(',').filter(Boolean));
                index += 1;
            }
            continue;
        }
        if (!arg.startsWith('--')) files.push(arg);
    }
    const findings = await checkValidationSchemas({cwd: process.cwd(), files});
    if (findings.length > 0) {
        console.log(`  \u274c validation schema guard (${findings.length} finding(s))`);
        for (const finding of findings) {
            console.log(`  \u274c ${finding.path}:${finding.line}: ${finding.message}`);
        }
        process.exit(1);
    }
    await runLint(args, {binPaths: [blongDevBin]});
}
