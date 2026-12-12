/**
 * The issue body the tool publishes, and the preamble a rebuild has to take back off.
 *
 * These are one contract: `issueBody` writes the header, the claim marker and the front-matter
 * comment, and `stripIssueHeader` removes them, so a host with no checkout can rebuild the plan —
 * front matter and all — from what the first host published. The round trip is the test, not the
 * halves apart.
 */

import {execFileSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'tap';

import {
    claimLabelsChange,
    commitOf,
    dirtyPaths,
    issueBody,
    issueFrontMatter,
    stripIssueHeader,
    workspaceState,
} from './planGithub.ts';

const PLAN_BODY = '# Demo plan\n\n## 3. Work breakdown\n\n- [ ] One · area: docs\n';

const FRONT_MATTER = `slug: demo
title: Demo plan
status: closed
created: 2026-11-01
approved: 2026-11-02
closed: 2026-11-20
conversationId: C0CGRSZ633M
summary: >-
    A plan whose front matter a rebuild has to bring back: the dates, the channel, the summary.`;

test('whatever header the issue carries, the plan comes back as it was', async t => {
    const claimed = issueBody(PLAN_BODY, 'demo', {
        claim: {host: 'ms-02', at: '2026-11-23', by: 'kalin'},
    });
    t.equal(stripIssueHeader(claimed), PLAN_BODY, 'the sentence and the marker both go');

    const unclaimed = issueBody(PLAN_BODY, 'demo');
    t.equal(stripIssueHeader(unclaimed), PLAN_BODY, 'so does the unowned sentence');

    const removed = issueBody(PLAN_BODY, 'demo', {removedAt: '2026-11-24'});
    t.equal(stripIssueHeader(removed), PLAN_BODY, 'and the one that says the file is gone');
    t.end();
});

test('a claim knows which labels its issue should carry', t => {
    const claim = {host: 'ms-02', at: '2026-11-23', by: 'kalin'};

    const fresh = claimLabelsChange(claim, ['plan']);
    t.notOk(fresh.holds, 'a freshly created issue does not carry the claim yet');
    t.same(fresh.add, ['plan-claimed', 'plan-host:ms-02'], 'both labels are what it adds');
    t.same(fresh.remove, [], 'and nothing is taken off');
    t.equal(fresh.assignee, 'kalin', 'the login that took it is the assignee');

    const marked = claimLabelsChange(claim, ['plan', 'plan-claimed', 'plan-host:ms-02']);
    t.ok(marked.holds, 'an issue that already carries them needs no edit');

    const takenOver = claimLabelsChange(claim, ['plan', 'plan-claimed', 'plan-host:builder-01']);
    t.notOk(takenOver.holds, "another host's label is not this claim");
    t.same(takenOver.remove, ['plan-host:builder-01'], 'so it is taken off in the same edit');

    const anonymous = claimLabelsChange({host: 'ms-02', at: '2026-11-23'}, []);
    t.notOk('assignee' in anonymous, 'a claim with no known login assigns nobody');
    t.end();
});

test('a body with no header is left alone, and a quote inside the plan is not a header', async t => {
    t.equal(stripIssueHeader(PLAN_BODY), PLAN_BODY, 'nothing to strip');
    const withQuote = `${PLAN_BODY}\n> a note the plan makes\n`;
    t.equal(stripIssueHeader(withQuote), withQuote, 'only the leading block is preamble');
    t.end();
});

test('the front matter an issue carries comes back as it was written', async t => {
    const body = issueBody(PLAN_BODY, 'demo', {frontMatter: FRONT_MATTER});
    t.equal(issueFrontMatter(body), FRONT_MATTER, 'every key, and the folded summary as it was');
    t.equal(stripIssueHeader(body), PLAN_BODY, 'and the comment is not part of the plan');

    const claimed = issueBody(PLAN_BODY, 'demo', {
        claim: {host: 'ms-02', at: '2026-11-23'},
        frontMatter: FRONT_MATTER,
    });
    t.equal(issueFrontMatter(claimed), FRONT_MATTER, 'the claim marker does not hide it');

    const removed = issueBody(PLAN_BODY, 'demo', {
        removedAt: '2026-11-24',
        frontMatter: FRONT_MATTER,
    });
    t.equal(issueFrontMatter(removed), FRONT_MATTER, 'nor does the removed-file sentence');
    t.end();
});

test('a YAML value holding the comment token does not end the block', async t => {
    const awkward = 'slug: demo\nnote: a --> b';
    const body = issueBody(PLAN_BODY, 'demo', {frontMatter: awkward});
    t.equal(issueFrontMatter(body), awkward, 'the reader puts the token back');
    t.equal(stripIssueHeader(body), PLAN_BODY, 'and the block is still one block');
    t.end();
});

test('an issue published without the comment says so by answering nothing', async t => {
    const legacy = issueBody(PLAN_BODY, 'demo');
    t.equal(issueFrontMatter(legacy), undefined, 'a rebuild falls back to defaults');
    t.equal(issueFrontMatter('no comment here'), undefined);
    t.equal(issueFrontMatter('<!-- plan-front-matter\nslug: demo\n'), undefined, 'unclosed');
    t.end();
});

/**
 * What a draft would leave behind (`@@D-1211`).
 *
 * A plan describes a tree, so a tree that is already dirty is a plan over work nobody has explained:
 * the command refuses rather than publishing it, and `--force` is the caller saying the plan is meant
 * to describe the tree as it stands.
 */
test('a dirty working tree is what the draft guard is for', t => {
    const dir = mkdtempSync(join(tmpdir(), 'blong-dirty-'));
    t.teardown(() => rmSync(dir, {recursive: true, force: true}));
    const run = (...args: string[]): void => {
        execFileSync('git', ['-C', dir, ...args], {encoding: 'utf8'});
    };
    run('init', '-q');
    run('config', 'user.email', 'test@example.test');
    run('config', 'user.name', 'Test');
    t.same(dirtyPaths(dir), [], 'a fresh checkout has nothing pending');

    writeFileSync(join(dir, 'note.md'), 'a change nobody committed\n');
    t.same(dirtyPaths(dir), ['?? note.md'], 'an untracked file is a change');

    run('add', 'note.md');
    run('commit', '-q', '-m', 'note');
    t.same(dirtyPaths(dir), [], 'a committed change is not');

    writeFileSync(join(dir, 'note.md'), 'a different change\n');
    t.same(dirtyPaths(dir), ['M note.md'], 'an edit is');
    t.same(
        dirtyPaths(join(dir, 'no-such-folder')),
        [],
        'and a folder git cannot read says nothing',
    );
    t.end();
});

/**
 * A checkout a plan can be written from (`@@D-1211`).
 *
 * The three refusals are different questions: a dirty tree asks whether to plan over unexplained work,
 * another branch asks whether to switch, and a checkout behind the base needs no answer at all when it
 * has nothing of its own — it is a pull and a rerun. A folder git cannot read is not this check's
 * business.
 */
test('a plan is written from the base branch, and the checkout says which tree', t => {
    const dir = mkdtempSync(join(tmpdir(), 'blong-branch-'));
    t.teardown(() => rmSync(dir, {recursive: true, force: true}));
    const run = (...args: string[]): void => {
        execFileSync('git', ['-C', dir, ...args], {encoding: 'utf8'});
    };
    run('init', '-q', '-b', 'main');
    run('config', 'user.email', 'test@example.test');
    run('config', 'user.name', 'Test');
    writeFileSync(join(dir, 'note.md'), 'the tree a plan describes\n');
    run('add', 'note.md');
    run('commit', '-q', '-m', 'note');

    const onMain = workspaceState(dir);
    t.equal(onMain.ready, true, 'a clean checkout on the base branch is ready');
    t.equal(onMain.branch, 'main', 'and names the branch it is on');
    t.equal(onMain.behind, undefined, 'with no origin to be behind');
    t.match(String(commitOf(dir)), /^[0-9a-f]{12}$/, 'and the commit it was written from');

    writeFileSync(join(dir, 'note.md'), 'work nobody explained\n');
    const dirty = workspaceState(dir);
    t.equal(dirty.ready, false, 'an uncommitted change is not ready');
    t.match(String(dirty.because), /uncommitted change/, 'and the reason is what a caller asks about');

    run('commit', '-q', '-am', 'explained');
    run('checkout', '-q', '-b', 'feature');
    const other = workspaceState(dir);
    t.equal(other.ready, false, 'another branch is not ready even when it is clean');
    t.match(String(other.because), /on "feature", not "main"/, 'and names both branches');

    t.equal(workspaceState(join(dir, 'no-such-folder')).ready, true, 'a folder git cannot read says nothing');
    t.end();
});
