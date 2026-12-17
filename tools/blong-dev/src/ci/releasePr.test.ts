/**
 * Tests for the release-please diff guard fixtures.
 *
 * The guard decides whether a pull request may skip the full test suite; a wrong `release` would let
 * an untested source change through, so every fixture pins the answer as well as the reason.
 */
import {execFileSync} from 'node:child_process';
import {mkdtempSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'tap';

import {classifyReleasePrInGit} from './releasePr.ts';

const CLI = fileURLToPath(new URL('./releasePr.ts', import.meta.url));

const PR_529_PACKAGES = [
    'core/blong-browser',
    'core/blong-gogo',
    'core/blong-lib',
    'core/blong-mock',
    'core/blong-server',
    'core/blong',
    'docs/blong',
    'realm/blong-access',
    'realm/blong-agent',
    'realm/blong-core',
    'realm/blong-gateway',
    'realm/blong-sport',
    'tools/blong-dev',
];

interface IFixtureFiles {
    [path: string]: string;
}

const writeFiles = (root: string, files: IFixtureFiles): void => {
    for (const [path, text] of Object.entries(files)) {
        const target = join(root, path);
        mkdirSync(dirname(target), {recursive: true});
        writeFileSync(target, text);
    }
};

const git = (root: string, ...args: string[]): void => {
    execFileSync('git', args, {cwd: root, stdio: 'ignore'});
};

/** A temporary repository with base and head commits, answering the head commit. */
const fixtureRepo = (
    base: IFixtureFiles,
    head: (files: IFixtureFiles, remove: (path: string) => void) => void,
): {root: string; base: string; head: string; cleanup: () => void} => {
    const root = mkdtempSync(join(tmpdir(), 'release-pr-'));
    const files = {...base};
    git(root, 'init', '-q');
    git(root, 'config', 'user.email', 'test@example.test');
    git(root, 'config', 'user.name', 'Test');
    writeFiles(root, files);
    git(root, 'add', '.');
    git(root, 'commit', '-qm', 'base');
    const baseSha = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim();
    const removed: string[] = [];
    head(files, path => {
        removed.push(path);
        delete files[path];
    });
    writeFiles(root, files);
    for (const path of removed) rmSync(join(root, path), {recursive: true, force: true});
    git(root, 'add', '-A');
    git(root, 'commit', '-qm', 'head');
    const headSha = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim();
    return {
        root,
        base: baseSha,
        head: headSha,
        cleanup: () => rmSync(root, {recursive: true, force: true}),
    };
};

const packageJson = (name: string, version: string, extra: object = {}): string =>
    JSON.stringify({name, version, ...extra}, null, 4) + '\n';

const manifest = (versions: Record<string, string>): string =>
    JSON.stringify(versions, null, 4) + '\n';

test('PR #529 file set is metadata-only', t => {
    const versions = Object.fromEntries(PR_529_PACKAGES.map(path => [path, '1.0.0']));
    const base: IFixtureFiles = {'.release-please-manifest.json': manifest(versions)};
    for (const path of PR_529_PACKAGES) {
        base[`${path}/package.json`] = packageJson(path, '1.0.0', {
            scripts: {'ci-test': 'blong-dev test'},
            dependencies: {'@feasibleone/blong': 'workspace:^1.0.0'},
        });
        base[`${path}/CHANGELOG.md`] = `# ${path}\n`;
    }
    const repo = fixtureRepo(base, files => {
        for (const path of PR_529_PACKAGES) {
            files[`${path}/package.json`] = packageJson(path, '1.1.0', {
                scripts: {'ci-test': 'blong-dev test'},
                dependencies: {'@feasibleone/blong': 'workspace:^1.0.0'},
            });
            files[`${path}/CHANGELOG.md`] = `# ${path}\n\n## 1.1.0\n`;
            versions[path] = '1.1.0';
        }
        files['.release-please-manifest.json'] = manifest(versions);
    });
    try {
        const result = classifyReleasePrInGit(repo.root, repo.base, repo.head);
        t.equal(result.kind, 'release', 'the release PR takes the fast path');
        t.equal(result.basedOnBase, true, 'and is directly on its base');
    } finally {
        repo.cleanup();
    }
    t.end();
});

test('a script edit in a package.json is source', t => {
    const repo = fixtureRepo(
        {
            '.release-please-manifest.json': manifest({'core/blong': '1.0.0'}),
            'core/blong/package.json': packageJson('@feasibleone/blong', '1.0.0', {
                scripts: {'ci-test': 'blong-dev test'},
            }),
        },
        files => {
            files['core/blong/package.json'] = packageJson('@feasibleone/blong', '1.1.0', {
                scripts: {'ci-test': 'blong-dev test --changed'},
            });
            files['.release-please-manifest.json'] = manifest({'core/blong': '1.1.0'});
        },
    );
    try {
        const result = classifyReleasePrInGit(repo.root, repo.base, repo.head);
        t.equal(result.kind, 'source', 'a script change is source');
        t.match(result.reasons.join(' '), /beyond version/, 'and says what moved');
    } finally {
        repo.cleanup();
    }
    t.end();
});

test('a version mismatch against the manifest is source', t => {
    const repo = fixtureRepo(
        {
            '.release-please-manifest.json': manifest({'core/blong': '1.0.0'}),
            'core/blong/package.json': packageJson('@feasibleone/blong', '1.0.0'),
        },
        files => {
            files['core/blong/package.json'] = packageJson('@feasibleone/blong', '1.1.0');
            files['.release-please-manifest.json'] = manifest({'core/blong': '1.0.0'});
        },
    );
    try {
        const result = classifyReleasePrInGit(repo.root, repo.base, repo.head);
        t.equal(result.kind, 'source', 'a mismatched version is source');
        t.match(result.reasons.join(' '), /version mismatch for core\/blong/, 'naming the package');
    } finally {
        repo.cleanup();
    }
    t.end();
});

test('a changelog-only change is release', t => {
    const repo = fixtureRepo({'core/blong/CHANGELOG.md': '# changelog\n'}, files => {
        files['core/blong/CHANGELOG.md'] = '# changelog\n\n## 1.0.1\n';
    });
    try {
        const result = classifyReleasePrInGit(repo.root, repo.base, repo.head);
        t.equal(result.kind, 'release', 'a changelog edit is metadata only');
    } finally {
        repo.cleanup();
    }
    t.end();
});

test('a release diff whose parent is an older base than the PR base is not based on base', t => {
    const root = mkdtempSync(join(tmpdir(), 'release-pr-stale-'));
    try {
        git(root, 'init', '-q');
        git(root, 'config', 'user.email', 'test@example.test');
        git(root, 'config', 'user.name', 'Test');
        writeFiles(root, {
            '.release-please-manifest.json': manifest({'core/blong': '1.0.0'}),
            'core/blong/package.json': packageJson('@feasibleone/blong', '1.0.0'),
        });
        git(root, 'add', '.');
        git(root, 'commit', '-qm', 'old base');
        const oldBase = execFileSync('git', ['rev-parse', 'HEAD'], {
            cwd: root,
            encoding: 'utf8',
        }).trim();
        writeFiles(root, {'core/blong/index.ts': 'export const value = 1;\n'});
        git(root, 'add', '.');
        git(root, 'commit', '-qm', 'main moved');
        const base = execFileSync('git', ['rev-parse', 'HEAD'], {
            cwd: root,
            encoding: 'utf8',
        }).trim();
        git(root, 'checkout', '-q', '-b', 'release', oldBase);
        writeFiles(root, {
            '.release-please-manifest.json': manifest({'core/blong': '1.1.0'}),
            'core/blong/package.json': packageJson('@feasibleone/blong', '1.1.0'),
        });
        git(root, 'add', '.');
        git(root, 'commit', '-qm', 'release');
        const head = execFileSync('git', ['rev-parse', 'HEAD'], {
            cwd: root,
            encoding: 'utf8',
        }).trim();
        const result = classifyReleasePrInGit(root, base, head);
        t.equal(result.kind, 'release', 'the diff against the merge base is still metadata-only');
        t.equal(result.basedOnBase, false, 'but the release commit is based on an older commit');
        t.match(result.reasons.join(' '), /not directly on base/, 'and says so');
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
    t.end();
});

test('a deleted package is source', t => {
    const repo = fixtureRepo(
        {
            '.release-please-manifest.json': manifest({'core/blong': '1.0.0'}),
            'core/blong/package.json': packageJson('@feasibleone/blong', '1.0.0'),
        },
        (files, remove) => {
            remove('core/blong/package.json');
        },
    );
    try {
        const result = classifyReleasePrInGit(repo.root, repo.base, repo.head);
        t.equal(result.kind, 'source', 'a deleted package is source');
        t.match(result.reasons.join(' '), /deleted package/, 'and names the deletion');
    } finally {
        repo.cleanup();
    }
    t.end();
});

test('generated metrics and history files are release', t => {
    const repo = fixtureRepo(
        {
            '.github/metrics.json': '{}\n',
            '.github/history.jsonl': '',
        },
        files => {
            files['.github/metrics.json'] = '{"metrics": []}\n';
            files['.github/history.jsonl'] = '{"run": 1}\n';
        },
    );
    try {
        const result = classifyReleasePrInGit(repo.root, repo.base, repo.head);
        t.equal(result.kind, 'release', 'bookkeeping metrics are metadata only');
    } finally {
        repo.cleanup();
    }
    t.end();
});

test('the CLI prints the verdict and reasons as JSON', t => {
    const repo = fixtureRepo(
        {
            '.release-please-manifest.json': manifest({'core/blong': '1.0.0'}),
            'core/blong/package.json': packageJson('@feasibleone/blong', '1.0.0'),
        },
        files => {
            files['core/blong/package.json'] = packageJson('@feasibleone/blong', '1.1.0');
            files['.release-please-manifest.json'] = manifest({'core/blong': '1.1.0'});
        },
    );
    try {
        const output = execFileSync(
            process.execPath,
            [CLI, '--base', repo.base, '--head', repo.head, '--cwd', repo.root, '--json'],
            {encoding: 'utf8'},
        );
        const parsed = JSON.parse(output) as {kind: string; reasons: string[]};
        t.equal(parsed.kind, 'release', 'the CLI exposes the same verdict');
        t.ok(parsed.reasons.length > 0, 'with its reasons');
    } finally {
        repo.cleanup();
    }
    t.end();
});
