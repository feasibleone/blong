/**
 * `blong-dev artifact` — keep deploy artifacts to what they run.
 *
 * `sync` regenerates the `projectSettings` of every `common/config/rush/deploy*.json` from the one
 * policy in `src/artifact/artifactPolicy.ts`; `check` fails when a scenario is missing or stale and,
 * with `--tree <dir>`, audits an assembled deploy tree; `normalize <dir>` strips `devDependencies`
 * from the deployed project manifests before the zip is written (D-1408, D-1410).
 */

import {existsSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';

import {findUp} from '@feasibleone/blong-lib/ci/utils/findConfig';
import {
    listScenarioFiles,
    missingScenarioFiles,
    syncScenarios,
} from '../artifact/artifactPolicy.ts';
import {normalizeTree, validateArtifactTree, type ITreeFinding} from '../artifact/validateTree.ts';
import {usageHint} from '../usage.ts';

const USAGE =
    'blong-dev artifact <sync|check|normalize> [--root <path>] [--tree <dir>] [--framework-root <dir>] [--json]';

interface IOptions {
    verb?: string;
    root?: string;
    tree?: string;
    frameworkRoot?: string;
    json: boolean;
    check: boolean;
    positional: string[];
}

function parseArgs(args: string[]): IOptions {
    const options: IOptions = {json: false, check: false, positional: []};
    for (let index = 0; index < args.length; index++) {
        const arg = args[index];
        if (arg === '--json') options.json = true;
        else if (arg === '--check') options.check = true;
        else if (arg === '--root') options.root = args[++index];
        else if (arg.startsWith('--root=')) options.root = arg.slice('--root='.length);
        else if (arg === '--tree') options.tree = args[++index];
        else if (arg.startsWith('--tree=')) options.tree = arg.slice('--tree='.length);
        else if (arg === '--framework-root') options.frameworkRoot = args[++index];
        else if (arg.startsWith('--framework-root=')) options.frameworkRoot = arg.slice('--framework-root='.length);
        else if (arg.startsWith('-')) {
            // Unknown flags are refused rather than ignored.
            throw new Error(`unknown option "${arg}"`);
        } else options.positional.push(arg);
    }
    options.verb = options.positional.shift();
    return options;
}

function repoRootOf(root: string | undefined): string {
    if (root) return resolve(root);
    const found = findUp(process.cwd(), 'rush.json');
    return found ? dirname(found) : process.cwd();
}

function syncCommand(options: IOptions): void {
    const root = repoRootOf(options.root);
    const files = listScenarioFiles(root);
    const missing = missingScenarioFiles(root);
    if (options.check) {
        const results = syncScenarios(root);
        const stale = results.filter(result => result.changed).map(result => result.file);
        if (options.json) {
            process.stdout.write(
                `${JSON.stringify({root, missing, stale, scenarios: results.map(r => ({file: r.file, scenario: r.scenario, changed: r.changed}))}, null, 2)}\n`,
            );
        } else {
            for (const file of missing) {
                process.stderr.write(`blong-dev artifact: missing scenario file ${file}\n`);
            }
            for (const file of stale) {
                process.stderr.write(
                    `blong-dev artifact: ${file} is stale — run \`blong-dev artifact sync\`\n`,
                );
            }
            if (missing.length === 0 && stale.length === 0) {
                process.stdout.write(
                    `# artifact scenarios: ${files.length} up to date\n`,
                );
            }
        }
        if (missing.length > 0 || stale.length > 0) process.exitCode = 1;
        return;
    }
    const results = syncScenarios(root, {write: true});
    const changed = results.filter(result => result.changed).map(result => result.file);
    if (options.json) {
        process.stdout.write(
            `${JSON.stringify({root, changed, scenarios: results.map(r => ({file: r.file, scenario: r.scenario, changed: r.changed}))}, null, 2)}\n`,
        );
    } else {
        for (const file of changed) {
            process.stdout.write(
                `# artifact sync: wrote ${join('common/config/rush', file)} (${results.find(r => r.file === file)?.projectSettings.length ?? 0} project settings)\n`,
            );
        }
        process.stdout.write(
            `# artifact sync: ${results.length} scenario(s), ${changed.length} changed\n`,
        );
    }
    for (const file of missing) {
        process.stderr.write(`blong-dev artifact: missing scenario file ${file}\n`);
    }
}

function checkCommand(options: IOptions): void {
    const root = repoRootOf(options.root);
    const missing = missingScenarioFiles(root);
    const results = syncScenarios(root);
    const stale = results.filter(result => result.changed).map(result => result.file);
    const findings: ITreeFinding[] = [];
    if (options.tree) {
        const tree = resolve(options.tree);
        if (!existsSync(tree)) {
            findings.push({
                kind: 'metadata',
                path: tree,
                message: `tree ${tree} does not exist`,
            });
        } else {
            findings.push(
                ...validateArtifactTree(tree, {
                    ...(options.frameworkRoot ? {frameworkRoot: resolve(options.frameworkRoot)} : {}),
                }),
            );
        }
    }
    const ok = missing.length === 0 && stale.length === 0 && findings.length === 0;
    if (options.json) {
        process.stdout.write(
            `${JSON.stringify({root, tree: options.tree, missing, stale, findings}, null, 2)}\n`,
        );
    } else {
        for (const file of missing) {
            process.stderr.write(`blong-dev artifact: missing scenario file ${file}\n`);
        }
        for (const file of stale) {
            process.stderr.write(
                `blong-dev artifact: ${file} is stale — run \`blong-dev artifact sync\`\n`,
            );
        }
        for (const finding of findings) {
            process.stderr.write(
                `FAIL  ${finding.kind}${finding.path ? ` ${finding.path}` : ''}: ${finding.message}\n`,
            );
        }
        if (ok) {
            process.stdout.write(
                `# artifact check: ${results.length} scenario(s) up to date${options.tree ? `, tree ${resolve(options.tree)} clean` : ''}\n`,
            );
        }
    }
    if (!ok) process.exitCode = 1;
}

function normalizeCommand(options: IOptions): void {
    const treeArg = options.positional[0] ?? options.tree;
    if (!treeArg) {
        throw new Error('normalize needs a deploy tree directory');
    }
    const tree = resolve(treeArg);
    const changed = normalizeTree(tree);
    if (options.json) {
        process.stdout.write(`${JSON.stringify({tree, changed}, null, 2)}\n`);
    } else {
        for (const file of changed) {
            process.stdout.write(`# artifact normalize: stripped devDependencies from ${file}\n`);
        }
        process.stdout.write(
            `# artifact normalize: ${changed.length} manifest(s) changed in ${tree}\n`,
        );
    }
}

export async function artifact(args: string[]): Promise<void> {
    let options: IOptions;
    try {
        options = parseArgs(args);
    } catch (error) {
        process.stderr.write(`blong-dev artifact: ${String(error instanceof Error ? error.message : error)}\n`);
        process.stderr.write(`${USAGE}\n`);
        process.exitCode = 1;
        return;
    }
    switch (options.verb) {
        case 'sync':
            syncCommand(options);
            return;
        case 'check':
            checkCommand(options);
            return;
        case 'normalize':
            normalizeCommand(options);
            return;
        case undefined:
            process.stderr.write(`${USAGE}\n`);
            process.exitCode = 1;
            return;
        default:
            process.stderr.write(`blong-dev artifact: unknown verb "${options.verb}"\n`);
            process.stderr.write(usageHint('artifact') + '\n');
            process.exitCode = 1;
    }
}
