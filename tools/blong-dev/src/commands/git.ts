/**
 * `blong-dev git` — repository-level git wiring.
 *
 * `merge-driver install` configures this checkout to resolve memory conflicts with
 * the semantic merge driver and writes the `.gitattributes` entries the patterns
 * need. Git only runs custom drivers where they are configured, so every checkout
 * that expects `git merge`/`rebase` to combine memory files must run it.
 */

import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';

const ATTRIBUTE_LINES = [
    '.github/memory/*.md merge=blong-memory',
    '*/*/.github/memory/*.md merge=blong-memory',
];

const GITATTRIBUTES_HEADER =
    '# Memory files: semantic merge by entry id (blong-dev git merge-driver install)';

function git(root: string, args: string[]): string {
    return execFileSync('git', args, {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
}

function repoRootOf(cwd: string): string {
    try {
        return git(cwd, ['rev-parse', '--show-toplevel']);
    } catch {
        throw new Error('not inside a git repository');
    }
}

/** Ensure the merge attribute lines are present in the repository `.gitattributes`. */
function writeAttributes(root: string): boolean {
    const path = join(root, '.gitattributes');
    const current = existsSync(path) ? readFileSync(path, 'utf8') : '';
    const missing = ATTRIBUTE_LINES.filter(line => !current.split(/\r?\n/).includes(line));
    if (missing.length === 0) return false;
    const prefix =
        current.length === 0 ? '' : current.endsWith('\n') ? `${current}\n` : `${current}\n\n`;
    const header = current.includes(GITATTRIBUTES_HEADER) ? [] : [GITATTRIBUTES_HEADER];
    writeFileSync(path, `${prefix}${[...header, ...missing].join('\n')}\n`, 'utf8');
    return true;
}

/** Install the memory semantic merge driver in this checkout. */
export function installMergeDriver(root: string): void {
    git(root, ['config', 'merge.blong-memory.name', 'blong memory semantic merge']);
    git(root, ['config', 'merge.blong-memory.driver', 'blong-dev memory merge %O %A %B %L']);
    const attributesChanged = writeAttributes(root);
    process.stdout.write(
        `# merge.blong-memory.driver = blong-dev memory merge %O %A %B %L\n` +
            `# .gitattributes ${attributesChanged ? 'updated' : 'already has the memory patterns'}\n`,
    );
}

export async function gitCommand(args: string[]): Promise<void> {
    const [verb, subAction] = args;
    if (verb === 'merge-driver' && subAction === 'install') {
        installMergeDriver(repoRootOf(resolve(process.cwd())));
        return;
    }
    process.stderr.write(
        'usage: blong-dev git merge-driver install\n' +
            'Installs the blong-memory semantic merge driver in this checkout and writes its ' +
            '.gitattributes entries.\n',
    );
    process.exitCode = 1;
}

export {gitCommand as git};
