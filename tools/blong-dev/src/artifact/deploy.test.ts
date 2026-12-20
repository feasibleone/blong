/**
 * Regression cover for the deploy scenarios themselves.
 *
 * The unit tests prove the policy and the tree checker; this one runs the sport and agent scenarios
 * through `rush deploy` and applies the same checks to what Rush actually produces, asserting the
 * categories rather than a byte size. It skips with a message when the workspace has no Rush
 * install.
 */

import {spawnSync} from 'node:child_process';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {test} from 'tap';

import {findUp} from '@feasibleone/blong-lib/ci/utils/findConfig';
import {artifactPolicy, platformClosure, readRepoProjects} from './artifactPolicy.ts';
import {
    EXTRACTOR_METADATA,
    nodeModulesPackages,
    normalizeTree,
    readExtractorMetadata,
    validateArtifactTree,
} from './validateTree.ts';

const repoRoot = (() => {
    const found = findUp(process.cwd(), 'rush.json');
    return found ? dirname(found) : undefined;
})();

const rushInstalled = (root: string): boolean =>
    existsSync(join(root, 'common/temp/node_modules')) &&
    existsSync(join(root, 'common/scripts/install-run-rush.js'));

/** Bytes under a path, following no symlinks (a link in the artifact is metadata, not payload). */
const dirSize = (path: string): number => {
    if (!existsSync(path)) return 0;
    const stat = statSync(path);
    if (stat.isFile()) return stat.size;
    if (!stat.isDirectory()) return 0;
    return readdirSync(path).reduce((total, entry) => total + dirSize(join(path, entry)), 0);
};

const megabytes = (bytes: number): string => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

const skipDeploy =
    !repoRoot || !rushInstalled(repoRoot)
        ? 'no Rush install in this workspace; run rush install to exercise the deploy'
        : false;

test(
    'sport and agent deploy trees carry no dev content or browser-only packages',
    {timeout: 240_000, skip: skipDeploy},
    t => {
        if (skipDeploy || !repoRoot) {
            t.end();
            return;
        }
        const root = repoRoot;
        const policy = artifactPolicy(root);
        const projectFolders = new Map(
            readRepoProjects(root).map(project => [project.packageName, project.projectFolder]),
        );
        const scratch = mkdtempSync(join(tmpdir(), 'blong-artifact-deploy-'));
        const platform = platformClosure(readRepoProjects(root));
        const frameworkRoot = join(scratch, 'framework');
        mkdirSync(frameworkRoot, {recursive: true});
        writeFileSync(
            join(frameworkRoot, EXTRACTOR_METADATA),
            `${JSON.stringify(
                {
                    mainProjectName: '@feasibleone/blong-gogo',
                    projects: [...platform].map(name => ({projectName: name, path: name})),
                },
                null,
                4,
            )}\n`,
        );

        for (const scenario of ['sport', 'agent']) {
            const tree = join(scratch, scenario);
            const deployed = spawnSync(
                process.execPath,
                [
                    join(root, 'common/scripts/install-run-rush.js'),
                    'deploy',
                    '--scenario',
                    scenario,
                    '--target-folder',
                    tree,
                    '--overwrite',
                ],
                {cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024},
            );
            t.equal(
                deployed.status,
                0,
                `rush deploy --scenario ${scenario} succeeds${deployed.status ? `\n${deployed.stderr?.slice(-2000)}` : ''}`,
            );
            if (deployed.status !== 0) continue;

            const before = readExtractorMetadata(tree).metadata;
            t.ok(before, `${scenario} writes extractor-metadata.json`);
            if (!before) continue;

            // The tree check runs after normalization, exactly as the workflow does.
            normalizeTree(tree);
            const findings = validateArtifactTree(tree, {frameworkRoot});
            t.same(findings, [], `${scenario} passes the artifact tree checks`);

            const metadata = readExtractorMetadata(tree).metadata!;
            const projectNames = metadata.projects.map(project => project.projectName);
            t.same(
                projectNames.filter(name => platform.has(name)),
                [],
                `${scenario} carries no platform project; fill links @feasibleone/blong and @feasibleone/blong-fn from the image`,
            );
            const mainFolder = projectFolders.get(metadata.mainProjectName) ?? '';
            t.ok(
                existsSync(join(tree, mainFolder, 'dist', 'index.html')),
                `${scenario} keeps its main portal dist/index.html`,
            );
            const distFolders = metadata.projects.filter(project =>
                existsSync(join(tree, project.path, 'dist')),
            );
            t.same(
                distFolders.map(project => project.projectName),
                [metadata.mainProjectName],
                `${scenario} carries only the main project's dist tree`,
            );

            for (const project of metadata.projects) {
                const manifest = JSON.parse(
                    readFileSync(join(tree, project.path, 'package.json'), 'utf8'),
                ) as Record<string, unknown>;
                t.notOk(
                    'devDependencies' in manifest,
                    `${scenario}: ${project.projectName} carries no devDependencies`,
                );
            }

            const packages = nodeModulesPackages(join(tree, 'common/temp/node_modules'));
            const leaked = [...packages].filter(name => policy.forbiddenNpmPackages.includes(name));
            t.same(leaked, [], `${scenario} common/temp/node_modules has no browser-only packages`);

            // Log the after categories for the docs task; exact byte counts are not asserted.
            const commonTemp = dirSize(join(tree, 'common/temp/node_modules'));
            const dists = dirSize(join(tree, mainFolder, 'dist'));
            t.comment(
                `${scenario} after: total ${megabytes(dirSize(tree))}, ` +
                    `common/temp/node_modules ${megabytes(commonTemp)}, main dist ${megabytes(dists)}`,
            );
        }
        rmSync(scratch, {recursive: true, force: true});
        t.end();
    },
);
