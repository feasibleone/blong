/**
 * The plan command end to end: create tasks, trim the plan, tick on close, and align what drifted.
 *
 * memory-refs: ignore — the task and decision ids below belong to fixtures that no memory file
 * holds, so the reference scan has nothing to resolve them against.
 *
 * Each case runs in a throwaway repository whose `rush.json` makes the temp directory the root,
 * because the command reads `plans/` and writes the memory files by the same paths a developer's
 * checkout uses. The semantic index is switched off through the injectable store factory, so
 * nothing here touches a network.
 */

import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'tap';

import {setHindsightStoreFactory} from '../memory/hindsight/hindsightRuntime.ts';
import {setMemoryCounter} from '../memory/memoryCounter.ts';
import {entryDigestMatches} from '../memory/memoryDigest.ts';
import {parseDoc, readDoc, splitLines} from '../memory/memoryParse.ts';
import {listMemoryFiles} from '../memory/memoryPaths.ts';
import {issueBody, setGhRunner, setIssueReader, type IGhResult} from '../plan/planGithub.ts';
import {setChannelCallRunner, setTitleCallRunner, setTopicCallRunner} from '../plan/planSlack.ts';
import {setTicketCall} from '../plan/planTicket.ts';
import {memory} from './memory.ts';
import {issueNumberOf, plan, setLinkCallRunner, setWorkspaceCallRunner, slugFromTitle} from './plan.ts';

/** A no-op title runner so commands that update the channel never reach a gateway in tests. */
const noopTitleRunner = async (): Promise<unknown> => ({conversationId: '', purpose: 'ok'});
setTitleCallRunner(noopTitleRunner);

const PLAN = `# Demo plan

## Work breakdown

- [ ] Scaffold the realm · area: realm/blong-agent
      Created with \`kukum realm add\`.

      - verify: \`blong ./index.ts\` starts

- [ ] Write the page · area: docs
      One page.

- [ ] Add the tap group · area: realm/blong-agent
`;

interface ICaptured {
    out: string;
    err: string;
    code: number | undefined;
}

/** Run a command with its streams captured. */
async function capture(run: () => Promise<void>): Promise<ICaptured> {
    const out: string[] = [];
    const err: string[] = [];
    const originalOut = process.stdout.write;
    const originalErr = process.stderr.write;
    const previousCode = process.exitCode;
    process.exitCode = undefined;
    process.stdout.write = ((chunk: unknown): boolean => {
        out.push(String(chunk));
        return true;
    }) as typeof process.stdout.write;
    process.stderr.write = ((chunk: unknown): boolean => {
        err.push(String(chunk));
        return true;
    }) as typeof process.stderr.write;
    try {
        await run();
        return {out: out.join(''), err: err.join(''), code: process.exitCode};
    } finally {
        process.stdout.write = originalOut;
        process.stderr.write = originalErr;
        process.exitCode = previousCode;
    }
}

/** Install an in-memory counter so writes mint ids without a gateway or a .blong_callrc. */
function installFakeCounter(): void {
    const marks = new Map<string, number>();
    setMemoryCounter(async args => {
        const payload = JSON.parse(args[1] ?? '{}') as {
            counterName?: string;
            count?: number;
            atLeast?: number;
        };
        const name = String(payload.counterName);
        const count = payload.count ?? 1;
        const atLeast = payload.atLeast ?? 0;
        const base = Math.max(marks.get(name) ?? 0, atLeast);
        const first = base + 1;
        const last = base + count;
        marks.set(name, last);
        return {first, last};
    });
}

/** A throwaway repository with one plan. */
function tempRepo(planText = PLAN): {
    dir: string;
    file: string;
    restore: () => void;
} {
    installFakeCounter();
    const dir = mkdtempSync(join(tmpdir(), 'blong-dev-plan-'));
    mkdirSync(join(dir, 'realm/blong-agent'), {recursive: true});
    writeFileSync(
        join(dir, 'rush.json'),
        JSON.stringify({
            projects: [
                {packageName: '@feasibleone/blong-agent', projectFolder: 'realm/blong-agent'},
            ],
        }),
    );
    const planDir = join(dir, 'plans/demo');
    mkdirSync(planDir, {recursive: true});
    const file = join(planDir, 'plan.md');
    writeFileSync(file, planText);
    const previous = process.cwd();
    process.chdir(dir);
    return {
        dir,
        file,
        restore: () => {
            process.chdir(previous);
            rmSync(dir, {recursive: true, force: true});
        },
    };
}

const read = (path: string): string => readFileSync(path, 'utf8');

/** One entry's exact lines, so a test can prove an untouched entry kept its bytes. */
const entryBlock = (path: string, title: string): string => {
    const lines = splitLines(read(path));
    const entry = parseDoc(lines).entries.find(candidate => candidate.title === title);
    return entry ? lines.slice(entry.start, entry.end + 1).join('\n') : '';
};

test('plan tasks creates one entry per task and trims the plan to titles', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo();
    t.teardown(repo.restore);

    const result = await capture(() => plan(['tasks', 'demo', '--apply']));
    t.equal(result.code, undefined, 'a clean run exits zero');
    t.match(result.out, /# T-001 Scaffold the realm · realm\/blong-agent/);

    const agentTodo = read(join(repo.dir, 'realm/blong-agent/.github/memory/todo.md'));
    t.match(agentTodo, /### T-001 — Scaffold the realm/);
    t.match(agentTodo, /Planned in `plans\/demo\/plan\.md`\./, 'the entry traces its plan');
    t.match(agentTodo, /- verify: `blong \.\/index\.ts` starts/, 'the detail moved into memory');
    t.match(
        agentTodo,
        /_2026|_\d{4}-\d{2}-\d{2} · realm\/blong-agent · open · sha256:[0-9a-f]+_/,
        'with its area and a checksum',
    );

    const rootTodo = read(join(repo.dir, '.github/memory/todo.md'));
    t.match(rootTodo, /### T-002 — Write the page/);
    t.match(rootTodo, /· docs · open/, 'a reserved area lands in the root file');

    const trimmed = read(repo.file);
    t.match(
        trimmed,
        /^- \[ \] \[@@T-001 Scaffold the realm\]\(\.\.\/\.\.\/realm\/blong-agent\/\.github\/memory\/todo\.md#t-001--scaffold-the-realm\)$/m,
        'the id carries the title, and the line is one a reader can click',
    );
    t.match(
        trimmed,
        /^- \[ \] \[@@T-002 Write the page\]\(\.\.\/\.\.\/\.github\/memory\/todo\.md#t-002--write-the-page\)$/m,
        'a root entry is linked the same way from a plan folder',
    );
    t.match(trimmed, /^\- \[ \] \[@@T-003 [^\]]+\]\([^)]+\)$/m);
    t.match(
        trimmed,
        /<!-- prettier-ignore -->\n- \[ \] \[@@T-001 /,
        'and the formatter is told to leave the list as it is',
    );
    t.notMatch(trimmed, /kukum realm add/, 'the detail left the plan');
    t.notMatch(trimmed, /· area:/, 'so did the area marker');
    t.end();
});

test('plan tasks is idempotent', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo();
    t.teardown(repo.restore);

    await capture(() => plan(['tasks', 'demo', '--apply']));
    const before = read(repo.file);
    const second = await capture(() => plan(['tasks', 'demo', '--apply']));
    t.match(second.out, /3 task\(s\) already carry an id/);
    t.equal(read(repo.file), before, 'the plan is byte-for-byte what it was');
    t.end();
});

test('memory close ticks the plan task beside closing the entry', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo();
    t.teardown(repo.restore);

    await capture(() => plan(['tasks', 'demo', '--apply']));
    const closed = await capture(() => memory(['close', 'T-001', '--note', 'landed']));
    t.equal(closed.code, undefined, `close succeeded: ${closed.err}`);
    t.match(closed.out, /T-001 ticked in plans\/demo\/plan\.md:/, 'the marker is reported');
    t.match(
        read(repo.file),
        /^- \[x\] \[@@T-001 Scaffold the realm\]\([^)]*\)$/m,
        'the box is ticked',
    );

    const reopened = await capture(() => memory(['reopen', 'T-001']));
    t.equal(reopened.code, undefined, `reopen succeeded: ${reopened.err}`);
    t.match(
        read(repo.file),
        /^- \[ \] \[@@T-001 Scaffold the realm\]\([^)]*\)$/m,
        'reopening unticks it',
    );
    t.end();
});

test('plan sync aligns a title that changed in memory', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo();
    t.teardown(repo.restore);

    await capture(() => plan(['tasks', 'demo', '--apply']));
    await capture(() => memory(['edit', 'T-001', '--title', 'Scaffold the realm and boot it']));
    const result = await capture(() => plan(['sync', 'demo']));
    t.match(result.out, /1 title\(s\) aligned/);
    t.match(
        read(repo.file),
        /^- \[ \] \[@@T-001 Scaffold the realm and boot it\]\([^)]*#t-001--scaffold-the-realm-and-boot-it\)$/m,
        'the label and the anchor both follow the entry',
    );
    t.end();
});

test('plan sync gives a bare token the link it is missing, and check reports it until then', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo();
    t.teardown(repo.restore);

    await capture(() => plan(['tasks', 'demo', '--apply']));
    // A plan converted before the link form, or one somebody edited by hand.
    writeFileSync(
        repo.file,
        read(repo.file).replace(
            /\[@@T-001 Scaffold the realm\]\([^)]*\)/,
            '@@T-001 Scaffold the realm',
        ),
    );
    const drifted = await capture(() => plan(['check', 'demo']));
    t.equal(drifted.code, 1, 'a task that names its entry without a link is a problem');
    t.match(drifted.err, /links to nothing — run `plan sync`/);

    const synced = await capture(() => plan(['sync', 'demo']));
    t.match(synced.out, /1 link\(s\) written/);
    t.match(read(repo.file), /^- \[ \] \[@@T-001 Scaffold the realm\]\([^)]*\)$/m);
    const clean = await capture(() => plan(['check', 'demo']));
    t.equal(clean.code, undefined, `the repaired plan checks: ${clean.err}`);
    t.end();
});

test('plan init publishes a blong-ticket plan as a ticket, and calls no gh', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const calls: Array<{method: string; payload: Record<string, unknown>}> = [];
    setTicketCall(async args => {
        calls.push({method: args[0]!, payload: JSON.parse(args[1]!) as Record<string, unknown>});
        return {
            ticket: {
                ticketId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
                externalUrl: 'https://github.com/feasibleone/blong/issues/77',
                stateId: 'todo',
            },
        };
    });
    const gh: string[] = [];
    setGhRunner(args => {
        gh.push(args.join(' '));
        throw new Error('gh must not be called for a ticket-backed plan');
    });
    t.teardown(() => {
        setTicketCall(undefined);
        setGhRunner(null);
    });
    const repo = tempRepo();
    t.teardown(repo.restore);

    const result = await capture(() =>
        plan([
            'init',
            'demo',
            '--tracker',
            'blong-ticket',
            '--no-claim',
            '--no-slack',
            '--no-decisions',
            '--repo',
            'feasibleone/blong',
        ]),
    );
    t.equal(result.code, undefined, `init succeeded: ${result.err}`);
    t.equal(calls[0]?.method, 'ticket.ticket.add', 'the ticket is created through the realm');
    const ticket = calls[0]?.payload.ticket as Record<string, unknown>;
    t.equal(ticket.ticketTypeId, 'plan', 'as a plan ticket');
    t.equal(ticket.mirrorId, 'github', 'whose issue is the mirror’s');
    // The pool takes `todo`, so a plan published there would be claimed by the host that had just
    // written it (`@@D-1162`).
    t.equal(ticket.stateId, 'backlog', 'and it waits in the backlog, out of the worker pool');
    t.match(String(ticket.ticketDescription), /## Work breakdown/, 'with the plan body');
    t.match(
        result.out,
        /# ticket https:\/\/github\.com\/feasibleone\/blong\/issues\/77/,
        'the ticket address is reported',
    );
    t.match(
        result.out,
        /# ticket is in the backlog — move it to To Do when a host should work it/,
        'and the run says what promotes it',
    );
    const text = read(repo.file);
    t.match(text, /^tracker: blong-ticket$/m, 'the tracker is recorded');
    t.match(text, /^ticketId: 01ARZ3NDEKTSV4RRFFQ69G5FAV$/m, 'so is the ticket');
    t.match(text, /^ticketUrl: https:\/\/github\.com\/feasibleone\/blong\/issues\/77$/m);
    t.equal(gh.length, 0, 'no gh command ran');
    t.end();
});

test('plan init creates a missing channel and puts it on the ticket', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const previous = {...process.env};
    for (const key of [
        'BLONG_CHANNEL_ID',
        'BLONG_CHANNEL_NAME',
        'BLONG_CHANNEL_ACCOUNT',
        'BLONG_CHANNEL_PLATFORM',
    ])
        delete process.env[key];
    t.teardown(() => {
        for (const key of [
            'BLONG_CHANNEL_ID',
            'BLONG_CHANNEL_NAME',
            'BLONG_CHANNEL_ACCOUNT',
            'BLONG_CHANNEL_PLATFORM',
        ]) {
            const value = previous[key];
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    const channelCalls: string[][] = [];
    setChannelCallRunner(async args => {
        channelCalls.push(args);
        return {channel: {channelName: 'plan-demo', conversationId: 'C-created'}};
    });
    setTopicCallRunner(async () => ({conversationId: 'C-created', topic: 'set'}));
    setWorkspaceCallRunner(async () => ({identity: {teamId: 'T1', url: 'https://x.slack.com/'}}));
    const ticketCalls: Array<{method: string; payload: Record<string, unknown>}> = [];
    setTicketCall(async args => {
        ticketCalls.push({
            method: args[0]!,
            payload: JSON.parse(args[1]!) as Record<string, unknown>,
        });
        return {
            ticket: {
                ticketId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
                externalUrl: 'https://github.com/feasibleone/blong/issues/78',
                stateId: 'backlog',
            },
        };
    });
    t.teardown(() => {
        setChannelCallRunner(undefined);
        setTopicCallRunner(undefined);
        setWorkspaceCallRunner(undefined);
        setTicketCall(undefined);
    });
    const repo = tempRepo();
    t.teardown(repo.restore);

    const result = await capture(() =>
        plan([
            'init',
            'demo',
            '--tracker',
            'blong-ticket',
            '--no-claim',
            '--no-decisions',
            '--account',
            'plan-identity-test',
            '--repo',
            'feasibleone/blong',
        ]),
    );
    t.equal(result.code, undefined, `init succeeded: ${result.err}`);
    t.equal(channelCalls[0]?.[0], 'chat.channel.create', 'the missing channel is created');
    const created = ticketCalls.find(call => call.method === 'ticket.ticket.add')?.payload
        .ticket as Record<string, unknown> | undefined;
    t.equal(created?.conversationId, 'C-created', 'the ticket carries the new channel');
    t.equal(created?.platformName, 'slack', 'and its platform');
    t.equal(created?.accountAlias, 'plan-identity-test', 'and its account');
    t.match(read(repo.file), /^conversationId: C-created$/m, 'the plan records the channel');
    t.end();
});

test('plan init writes the channel link with the workspace the account lives in', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    // A reader signed in to several Slack workspaces had the channel looked up in the wrong one, so
    // the link a plan stores has to name the workspace (`@@D-1252`). The identity is Slack's own
    // answer to `auth.test`, which only the chat realm can ask for — the account row's `workspace` is
    // this repository's record key, not the workspace's name.
    const asked: string[][] = [];
    setWorkspaceCallRunner(async args => {
        asked.push(args);
        return {identity: {teamId: 'T0CDBAR67EZ', url: 'https://feasibleone.slack.com/'}};
    });
    t.teardown(() => setWorkspaceCallRunner(undefined));
    const previous = {
        id: process.env.BLONG_CHANNEL_ID,
        name: process.env.BLONG_CHANNEL_NAME,
        account: process.env.BLONG_CHANNEL_ACCOUNT,
    };
    process.env.BLONG_CHANNEL_ID = 'C-demo';
    process.env.BLONG_CHANNEL_NAME = 'plan-demo';
    process.env.BLONG_CHANNEL_ACCOUNT = 'blong-bot';
    t.teardown(() => {
        for (const [key, value] of [
            ['BLONG_CHANNEL_ID', previous.id],
            ['BLONG_CHANNEL_NAME', previous.name],
            ['BLONG_CHANNEL_ACCOUNT', previous.account],
        ] as const) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    const repo = tempRepo();
    t.teardown(repo.restore);

    const result = await capture(() =>
        plan(['init', '--no-issue', '--no-tasks', '--no-decisions']),
    );
    t.equal(result.code, undefined, `init succeeded: ${result.err}`);
    t.equal(
        asked[0]?.[0],
        'chat.account.identity',
        "the workspace is Slack's answer, asked through the chat realm",
    );
    t.match(
        read(repo.file),
        /^channelUrl: https:\/\/slack\.com\/app_redirect\?channel=C-demo&team=T0CDBAR67EZ$/m,
        'and the plan stores a link that opens the channel in that workspace',
    );
    t.end();
});

test('plan init claims the ticket it publishes, and names the host and the login', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    // The login is read from the session the command runs in, which the runtime exports beside the
    // channel: an ambient login is only read when the run has a conversation (`@@D-1197`).
    const previous = {
        id: process.env.BLONG_CHANNEL_ID,
        name: process.env.BLONG_CHANNEL_NAME,
        login: process.env.BLONG_GITHUB_LOGIN,
    };
    process.env.BLONG_CHANNEL_ID = 'C-demo';
    process.env.BLONG_CHANNEL_NAME = 'plan-demo';
    process.env.BLONG_GITHUB_LOGIN = 'blong-efate';
    t.teardown(() => {
        for (const [key, value] of [
            ['BLONG_CHANNEL_ID', previous.id],
            ['BLONG_CHANNEL_NAME', previous.name],
            ['BLONG_GITHUB_LOGIN', previous.login],
        ] as const) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    const calls: Array<{method: string; payload: Record<string, unknown>}> = [];
    setTicketCall(async args => {
        calls.push({method: args[0]!, payload: JSON.parse(args[1]!) as Record<string, unknown>});
        return {
            ticket: {
                ticketId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
                externalUrl: 'https://github.com/feasibleone/blong/issues/77',
                stateId: 'todo',
            },
        };
    });
    t.teardown(() => setTicketCall(undefined));
    const repo = tempRepo();
    t.teardown(repo.restore);

    const result = await capture(() =>
        plan([
            'init',
            'demo',
            '--tracker',
            'blong-ticket',
            '--no-slack',
            '--no-decisions',
            '--repo',
            'feasibleone/blong',
        ]),
    );
    t.equal(result.code, undefined, `init succeeded: ${result.err}`);
    const created = calls.find(call => call.method === 'ticket.ticket.add')?.payload.ticket as
        Record<string, unknown> | undefined;
    // The ticket is created out of the pool and the claim moves it in, so a claim that fails leaves
    // it waiting in the backlog rather than in a pool no host may take it from (`@@D-1162`).
    t.equal(created?.stateId, 'backlog', 'the ticket is created out of the pool');
    t.equal(created?.platformName, 'slack', 'the ticket carries the plan’s platform');
    t.equal(created?.accountAlias, 'blong-bot', 'and its account');
    t.equal(created?.conversationId, 'C-demo', 'and the channel a worker’s questions go to');
    const claimEdit = calls.find(call => call.method === 'ticket.ticket.edit');
    t.equal(claimEdit?.payload.ticketId, '01ARZ3NDEKTSV4RRFFQ69G5FAV');
    const patch = claimEdit?.payload.patch as Record<string, unknown> | undefined;
    t.equal(patch?.stateId, 'todo', 'and claimed in the state the pool works from');
    const claimed = read(repo.file).match(/^claimed: (.+)$/m)?.[1];
    t.ok(claimed, 'the plan records a host');
    const tags = (claimEdit?.payload.tag as Array<{tagName: string}> | undefined)?.map(
        row => row.tagName,
    );
    t.ok(tags?.includes(`plan-host:${claimed}`), `the host tag names ${claimed}`);
    const assign = calls.find(call => call.method === 'ticket.ticket.assign');
    t.equal(assign?.payload.ticketId, '01ARZ3NDEKTSV4RRFFQ69G5FAV');
    t.equal(
        assign?.payload.githubLogin,
        'blong-efate',
        'and the login the work is done as is assigned',
    );
    t.match(read(repo.file), /^claimedBy: blong-efate$/m, 'the file carries the login too');
    t.match(
        result.out,
        new RegExp(`# ticket is queued for plan-host:${claimed}, assigned to blong-efate`),
        'the run says where the ticket went',
    );
    t.notMatch(result.out, /backlog/, 'and not that it waits in the backlog');
    t.end();
});

test('plan sync edits a tracker ticket and status prints it', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const calls: Array<{method: string; payload: Record<string, unknown>}> = [];
    setTicketCall(async args => {
        calls.push({method: args[0]!, payload: JSON.parse(args[1]!) as Record<string, unknown>});
        return {
            ticket: {
                ticketId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
                externalUrl: 'https://github.com/feasibleone/blong/issues/77',
                stateId: 'todo',
            },
        };
    });
    t.teardown(() => setTicketCall(undefined));
    const repo = tempRepo();
    t.teardown(repo.restore);
    await capture(() =>
        plan([
            'init',
            'demo',
            '--tracker',
            'blong-ticket',
            '--no-claim',
            '--no-slack',
            '--no-decisions',
            '--repo',
            'feasibleone/blong',
        ]),
    );
    // The plan gains a sentence, which a sync has to carry to the ticket.
    writeFileSync(repo.file, `${read(repo.file)}\nA later sentence.\n`);

    const synced = await capture(() =>
        plan(['sync', 'demo', '--no-slack', '--repo', 'feasibleone/blong']),
    );
    t.equal(synced.code, undefined, `sync succeeded: ${synced.err}`);
    const edits = calls.filter(call => call.method === 'ticket.ticket.edit');
    t.equal(edits.length, 1, 'one edit carries the new body');
    t.match(
        String((edits[0]?.payload.patch as Record<string, unknown>)?.ticketDescription),
        /A later sentence\./,
        'and it is the rendered plan',
    );

    const status = await capture(() => plan(['status', 'demo']));
    t.match(
        status.out,
        /# ticket: https:\/\/github\.com\/feasibleone\/blong\/issues\/77/,
        'status prints the ticket from the front matter',
    );
    t.end();
});

test('plan check reports a tracker nobody implements', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo(
        '---\nslug: demo\ntracker: jira\n---\n\n# Demo plan\n\n## Work breakdown\n\n- [ ] A task · area: docs\n',
    );
    t.teardown(repo.restore);

    const result = await capture(() => plan(['check', 'demo']));
    t.equal(result.code, 1, 'the unknown value fails the check');
    t.match(result.err, /tracker "jira" is not one of github, blong-ticket/);
    t.end();
});

test('plan check refuses a task that names no area', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo('- [ ] No area here\n      Detail.\n');
    t.teardown(repo.restore);

    const result = await capture(() => plan(['check', 'demo']));
    t.equal(result.code, 1, 'the exit code fails a script');
    t.match(result.err, /names no area/);
    t.end();
});

test('plan adopt puts an existing todo on the plan board', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo('# Demo plan\n\n## Work breakdown\n\n- [ ] One · area: docs\n');
    t.teardown(repo.restore);

    await capture(() =>
        memory([
            'add',
            'todo',
            '--title',
            'An older task',
            '--area',
            'realm/blong-agent',
            '--body',
            'Already known.',
        ]),
    );
    const adopted = await capture(() => plan(['adopt', 'demo', 'T-001']));
    t.equal(adopted.code, undefined, `adopt succeeded: ${adopted.err}`);
    t.match(
        read(repo.file),
        /^- \[ \] \[@@T-001 An older task\]\([^)]*\)$/m,
        'an adopted task is as navigable as a created one',
    );
    t.end();
});

test('plan status lists the decisions it cites, and check fails on a dead one', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo(
        '# Demo plan\n\n## Work breakdown\n\n- [ ] One · area: docs\n\n' +
            '## Considerations\n\nThe rule that shapes it is `@@D-001`.\n',
    );
    t.teardown(repo.restore);

    await capture(() =>
        memory([
            'add',
            'decision',
            '--title',
            'A rule the plan rests on',
            '--area',
            'docs',
            '--body',
            'Because the alternative was worse.',
        ]),
    );
    const live = await capture(() => plan(['status', 'demo']));
    t.match(live.out, /# decisions: D-001/, 'the cited decision is listed');
    t.match(live.out, /D-001 active — A rule the plan rests on/, 'with its title');

    writeFileSync(repo.file, read(repo.file).replace('@@D-001', '@@D-999'));
    const dead = await capture(() => plan(['check', 'demo']));
    t.equal(dead.code, 1, 'a citation that resolves to nothing fails the check');
    t.match(dead.err, /D-999 is cited but D-999 has no memory entry/);
    t.end();
});

test('a decision added with --plan is listed on the board, and its line follows the entry', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo();
    t.teardown(repo.restore);

    const added = await capture(() =>
        memory([
            'add',
            'decision',
            '--title',
            'A rule taken while executing',
            '--area',
            'docs',
            '--body',
            'Because the alternative was worse.',
            '--plan',
            'demo',
        ]),
    );
    t.equal(added.code, undefined, `add succeeded: ${added.err}`);
    const decisionId = /# (?<id>D-\d{3,}) active/.exec(added.out)?.groups?.['id'] ?? '';
    t.ok(decisionId, 'the entry has an id');
    t.match(
        read(repo.file),
        /^## Decisions and frictions$/m,
        'the section appears on the board as the decision is taken',
    );
    t.match(
        read(repo.file),
        /^- \[@@D-001\]\(\.\.\/\.\.\/\.github\/memory\/decision\.md#[^)]+\) A rule taken while executing · active$/m,
        'with a link, the title and the status',
    );

    await capture(() => memory(['edit', decisionId, '--title', 'The rule, restated']));
    const synced = await capture(() => plan(['sync', 'demo']));
    t.match(synced.out, /1 entry line\(s\) refreshed/);
    t.match(
        read(repo.file),
        /^- \[@@D-001\]\([^)]*the-rule-restated\) The rule, restated · active$/m,
        'a retitled decision is re-anchored and relabelled by the sync',
    );

    const friction = await capture(() =>
        memory([
            'add',
            'friction',
            '--title',
            'Something cost more than it looked',
            '--area',
            'docs',
            '--plan',
            'demo',
        ]),
    );
    const frictionId = /# (?<id>F-\d{3,}) open/.exec(friction.out)?.groups?.['id'] ?? '';
    await capture(() => memory(['close', frictionId, '--note', 'resolved by hand']));
    t.match(
        read(repo.file),
        /^- \[@@F-001\]\([^)]*\) Something cost more than it looked · resolved$/m,
        'closing the friction says so on the board, without a second sync',
    );

    const refused = await capture(() =>
        memory(['add', 'todo', '--title', 'A task', '--area', 'docs', '--plan', 'demo']),
    );
    t.equal(refused.code, 1, 'a todo is not listed beside the decisions');
    t.match(refused.err, /put it in the work breakdown/);
    t.end();
});

const DECIDED_PLAN = `# Demo plan

## 2. Technical approach

### Decisions this plan takes

- The bytes live in a scope, not a namespace · area: realm/blong-agent
      A scope is what the cookie carries, so a read can prove the caller owns the bytes.

## Work breakdown

- [ ] Scaffold the realm · area: realm/blong-agent
      Created with \`kukum realm add\`.
`;

test('plan tasks creates the decisions the plan takes beside its tasks', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo(DECIDED_PLAN);
    t.teardown(repo.restore);

    const result = await capture(() => plan(['tasks', 'demo', '--apply']));
    t.equal(result.code, undefined, `the run succeeded: ${result.err}`);
    t.match(result.out, /# D-001 The bytes live in a scope, not a namespace · realm\/blong-agent/);

    const decision = read(join(repo.dir, 'realm/blong-agent/.github/memory/decision.md'));
    t.match(decision, /### D-001 — The bytes live in a scope, not a namespace/);
    t.match(decision, /Planned in `plans\/demo\/plan\.md`\./, 'the entry traces its plan');
    t.match(decision, /A scope is what the cookie carries/, 'the reasoning moved into the entry');

    const trimmed = read(repo.file);
    t.match(
        trimmed,
        /^- \[@@D-001 The bytes live in a scope, not a namespace\]\(\.\.\/\.\.\/realm\/blong-agent\/\.github\/memory\/decision\.md#d-001--[^)]*\)$/m,
        'the decision line is the link and the title',
    );
    t.notMatch(trimmed, /cookie carries/, 'its reasoning left the plan');
    t.match(trimmed, /^### Decisions this plan takes$/m, 'the list keeps its heading');
    t.match(trimmed, /^- \[ \] \[@@T-001 /m, 'the task below it is created as usual');
    t.end();
});

test('a decision created from the plan is checked and realigned like a task', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo(DECIDED_PLAN);
    t.teardown(repo.restore);

    await capture(() => plan(['tasks', 'demo', '--apply']));
    const edited = await capture(() =>
        memory(['edit', 'D-001', '--title', 'The bytes live in the scope cookie']),
    );
    t.equal(edited.code, undefined, `the edit succeeded: ${edited.err}`);

    const checked = await capture(() => plan(['check', 'demo']));
    t.equal(checked.code, 1, 'drift is a problem');
    t.match(
        checked.err,
        /decision "The bytes live in a scope, not a namespace" and its entry say different things/,
    );

    const synced = await capture(() => plan(['sync', 'demo']));
    t.equal(synced.code, undefined, `sync succeeded: ${synced.err}`);
    t.match(synced.out, /1 decision\(s\) aligned/);
    t.match(
        read(repo.file),
        /^- \[@@D-001 The bytes live in the scope cookie\]\([^)]*#d-001--the-bytes-live-in-the-scope-cookie\)$/m,
        'the label and the anchor both follow the entry',
    );

    const again = await capture(() => plan(['check', 'demo']));
    t.equal(again.code, undefined, `check is clean afterwards: ${again.err}`);
    t.end();
});

test('plan check names a positional title, and a title another entry already holds', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo(
        `# Demo plan

## Work breakdown

- [ ] Scaffold the realm · area: realm/blong-agent
      Created with \`kukum realm add\`.

- [ ] Group 3 verification · area: realm/blong-agent
      Runs the package's tests and lint.
`,
    );
    t.teardown(repo.restore);

    // An entry whose title the plan would reuse: two entries with one title cannot be told apart.
    await capture(() =>
        memory(['add', 'todo', '--title', 'Scaffold the realm', '--area', 'realm/blong-agent']),
    );

    const result = await capture(() => plan(['check', 'demo']));
    t.equal(result.code, undefined, `a note is not a failure: ${result.err}`);
    t.match(result.out, /# note: .*"Scaffold the realm" is already T-001's title/);
    t.match(result.out, /# note: .*"Group 3 verification" names a position in the plan/);
    t.match(result.out, /2 note\(s\)/);
    t.end();
});

/**
 * A plan with front matter and no issue: a claim on it stays local, so these cases never reach `gh`.
 */
const OWNED_PLAN = `---
slug: demo
title: Demo plan — a plan
status: approved
approved: 2026-11-23
---

# Demo plan

## Work breakdown

- [ ] Scaffold the realm · area: realm/blong-agent
      Created with \`kukum realm add\`.
`;

test('plan init claims the plan for this host', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo('# Demo plan\n\n## Work breakdown\n\n- [ ] One · area: docs\n');
    t.teardown(repo.restore);

    const result = await capture(() =>
        plan(['init', 'demo', '--no-issue', '--no-slack', '--no-tasks', '--no-decisions']),
    );
    t.equal(result.code, undefined, `init succeeded: ${result.err}`);
    t.match(result.out, /# claimed by \S+ on \d{4}-\d{2}-\d{2}/, 'the run says who holds it');
    t.match(read(repo.file), /^claimed: \S+$/m, 'the front matter records the host');
    t.match(
        read(join(repo.dir, 'plans/active.json')),
        /"slug": "demo"/,
        'and the plan is the active one',
    );
    t.end();
});

test('plan init names the plan its channel carries', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const previous = {
        id: process.env.BLONG_CHANNEL_ID,
        name: process.env.BLONG_CHANNEL_NAME,
        platform: process.env.BLONG_CHANNEL_PLATFORM,
    };
    process.env.BLONG_CHANNEL_ID = 'C-demo';
    process.env.BLONG_CHANNEL_NAME = 'plan-demo';
    process.env.BLONG_CHANNEL_PLATFORM = 'slack';
    t.teardown(() => {
        for (const [key, value] of [
            ['BLONG_CHANNEL_ID', previous.id],
            ['BLONG_CHANNEL_NAME', previous.name],
            ['BLONG_CHANNEL_PLATFORM', previous.platform],
        ] as const) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    const repo = tempRepo('# Demo plan\n\n## Work breakdown\n\n- [ ] One · area: docs\n');
    t.teardown(repo.restore);

    // No plan argument: the channel is `plan-demo`, so the folder `plans/demo` is the plan (`@@D-1159`).
    const result = await capture(() =>
        plan(['init', '--no-issue', '--no-tasks', '--no-decisions']),
    );
    t.equal(result.code, undefined, `init succeeded: ${result.err}`);
    t.match(
        result.out,
        /# plan: demo — named by the channel plan-demo/,
        'the run says the channel named the plan',
    );
    t.match(
        result.out,
        /# channel plan-demo \(C-demo\) recorded/,
        'the channel the run answers in is recorded',
    );
    t.match(read(repo.file), /^conversationId: C-demo$/m, 'and the plan carries its address');
    t.end();
});

test('plan init says so when no channel named the plan', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const previous = {
        id: process.env.BLONG_CHANNEL_ID,
        name: process.env.BLONG_CHANNEL_NAME,
        platform: process.env.BLONG_CHANNEL_PLATFORM,
    };
    for (const key of ['BLONG_CHANNEL_ID', 'BLONG_CHANNEL_NAME', 'BLONG_CHANNEL_PLATFORM']) {
        delete process.env[key];
    }
    t.teardown(() => {
        for (const [key, value] of [
            ['BLONG_CHANNEL_ID', previous.id],
            ['BLONG_CHANNEL_NAME', previous.name],
            ['BLONG_CHANNEL_PLATFORM', previous.platform],
        ] as const) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    const repo = tempRepo('# Demo plan\n\n## Work breakdown\n\n- [ ] One · area: docs\n');
    t.teardown(repo.restore);

    // One plan and no channel: the plan is taken because it is the only one, and the run says that
    // rather than letting silence read as "the channel named it" (`@@D-1161`).
    const single = await capture(() =>
        plan(['init', '--no-issue', '--no-tasks', '--no-decisions']),
    );
    t.equal(single.code, undefined, `init succeeded: ${single.err}`);
    t.match(
        single.out,
        /# plan: demo — the only plan under plans\/, no channel named it/,
        'the run says no channel named the plan',
    );

    // Two plans and no channel: nothing names one, so the run asks for the name instead of guessing.
    mkdirSync(join(repo.dir, 'plans/other'), {recursive: true});
    writeFileSync(
        join(repo.dir, 'plans/other/plan.md'),
        '# Other plan\n\n## Work breakdown\n\n- [ ] Two · area: docs\n',
    );
    const ambiguous = await capture(() => plan(['init', '--no-issue', '--no-tasks']));
    t.equal(ambiguous.code, 1, 'and refuses to pick a plan');
    t.match(
        ambiguous.err,
        /this run is in no chat channel to take the name from/,
        'naming the reason rather than the plan list alone',
    );
    t.end();
});

test('plan init records the channel --channel names, not the word true', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo('# Demo plan\n\n## Work breakdown\n\n- [ ] One · area: docs\n');
    t.teardown(repo.restore);

    // `--channel` took a value, but a boolean guard rewrote it as `--channel=true` and the id became
    // a positional: the plan recorded the string "true" (`@@F-941`).
    const result = await capture(() =>
        plan([
            'init',
            'demo',
            '--no-issue',
            '--no-tasks',
            '--no-decisions',
            '--channel',
            'C0ABCDEF',
            '--channel-name',
            'plan-demo',
        ]),
    );
    t.equal(result.code, undefined, `init succeeded: ${result.err}`);
    t.match(read(repo.file), /^conversationId: C0ABCDEF$/m, 'the id is recorded as given');
    t.notMatch(read(repo.file), /^conversationId: "?true"?$/m, 'not the guard word');
    t.end();
});

test('plan sync --topic composes the channel topic without calling Slack', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo(`---
slug: demo
title: Demo plan — a plan
status: approved
conversationId: C0CGRSZ633M
channelUrl: https://demo.slack.com/archives/C0CGRSZ633M
---

# Demo plan

## Work breakdown

- [ ] One · area: docs
`);
    t.teardown(repo.restore);

    // The sync-side boolean the valued `--channel` used to carry (`@@F-941`): a dry run proves the
    // branch still reads its flag, and that it does not spend a Slack call to say so.
    const result = await capture(() =>
        plan(['sync', 'demo', '--no-issue', '--topic', '--dry-run']),
    );
    t.equal(result.code, undefined, `sync succeeded: ${result.err}`);
    t.match(result.out, /# channel topic `Plan: Demo plan/, 'the topic it would set is printed');
    t.end();
});

test('plan init marks the issue it creates as claimed', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo('# Demo plan\n\n## Work breakdown\n\n- [ ] One · area: docs\n');
    t.teardown(repo.restore);

    const ok: IGhResult = {ok: true, out: '', err: ''};
    const calls: string[][] = [];
    setGhRunner((args): IGhResult => {
        calls.push([...args]);
        const [first, second] = args;
        if (first === '--version') return {...ok, out: 'gh version 2.0.0'};
        if (first === 'api') return {...ok, out: 'kalin'};
        if (first === 'issue' && second === 'list') return {...ok, out: '[]'};
        if (first === 'issue' && second === 'create')
            return {...ok, out: 'https://github.com/feasibleone/blong/issues/42'};
        if (first === 'issue' && second === 'view') return {ok: false, out: '', err: 'none'};
        return ok;
    });
    t.teardown(() => setGhRunner(null));

    const result = await capture(() =>
        plan([
            'init',
            'demo',
            '--repo',
            'feasibleone/blong',
            '--no-tasks',
            '--no-decisions',
            '--no-slack',
        ]),
    );
    t.equal(result.code, undefined, `init published the issue: ${result.err}`);
    t.match(result.out, /feasibleone\/blong#42/, 'and says where it went');

    const edit = calls.find(args => args[0] === 'issue' && args[1] === 'edit');
    t.ok(edit, 'the new issue is given its labels in one edit');
    const editLine = (edit ?? []).join(' ');
    t.match(editLine, /--add-label plan-claimed/, 'the claim label is on the first publication');
    t.match(
        editLine,
        /--add-label plan-host:[A-Za-z0-9._-]+/,
        'and the label that names this host',
    );
    t.match(editLine, /--add-assignee kalin/, 'and the login that took the claim');
    t.end();
});

test('plan init puts the login back on an issue whose claim labels are already there', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const previous = {
        id: process.env.BLONG_CHANNEL_ID,
        name: process.env.BLONG_CHANNEL_NAME,
        login: process.env.BLONG_GITHUB_LOGIN,
    };
    process.env.BLONG_CHANNEL_ID = 'C-demo';
    process.env.BLONG_CHANNEL_NAME = 'plan-demo';
    process.env.BLONG_GITHUB_LOGIN = 'blong-efate';
    t.teardown(() => {
        for (const [key, value] of [
            ['BLONG_CHANNEL_ID', previous.id],
            ['BLONG_CHANNEL_NAME', previous.name],
            ['BLONG_GITHUB_LOGIN', previous.login],
        ] as const) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    // A release takes the assignee off and leaves the labels, so the next publication must repair the
    // half it can see rather than skip the claim because the labels still hold (`@@D-967`).
    setIssueReader(() => ({
        labels: ['plan-claimed', 'plan-host:demo-host'],
        assignees: [],
        body: '',
        state: 'OPEN',
    }));
    const calls: string[][] = [];
    setGhRunner(args => {
        calls.push(args);
        if (args[0] === '--version') return {ok: true, out: 'gh version 2.0.0', err: ''};
        return {ok: true, out: '', err: ''};
    });
    t.teardown(() => {
        setIssueReader(null);
        setGhRunner(null);
    });
    const repo = tempRepo();
    t.teardown(repo.restore);
    writeFileSync(repo.file, `---\nissue: 42\nissueUrl: https://x/42\n---\n${read(repo.file)}`);

    const result = await capture(() =>
        plan([
            'init',
            'demo',
            '--host',
            'demo-host',
            '--repo',
            'feasibleone/blong',
            '--no-tasks',
            '--no-decisions',
            '--no-slack',
        ]),
    );
    t.equal(result.code, undefined, `init succeeded: ${result.err}`);
    const lines = calls
        .filter(args => args[0] === 'issue' && args[1] === 'edit')
        .map(args => args.join(' '));
    t.ok(
        lines.some(line => line.includes('--add-assignee blong-efate')),
        'the login the claim records is assigned again',
    );
    t.notMatch(
        lines.join(' '),
        /--add-label/,
        'and the labels that already hold are not rewritten',
    );
    t.end();
});

/**
 * Approval is the moment the channel can name the issue (`@@D-812`).
 *
 * The plan was created in a channel before it had an issue, so the channel's topic carried the plan's
 * title and nothing to click; a reader who opened it after the ticket existed saw a stale topic. The
 * topic is repaired here because `plan init` is the only command that holds the plan title and the
 * issue it has just published at the same time.
 */
test('plan init puts the issue link in the channel topic', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo('# Demo plan\n\n## Work breakdown\n\n- [ ] One · area: docs\n');
    t.teardown(repo.restore);

    const ok: IGhResult = {ok: true, out: '', err: ''};
    setGhRunner((args): IGhResult => {
        const [first, second] = args;
        if (first === '--version') return {...ok, out: 'gh version 2.0.0'};
        if (first === 'api') return {...ok, out: 'kalin'};
        if (first === 'issue' && second === 'list') return {...ok, out: '[]'};
        if (first === 'issue' && second === 'create')
            return {...ok, out: 'https://github.com/feasibleone/blong/issues/42'};
        if (first === 'issue' && second === 'view') return {ok: false, out: '', err: 'none'};
        return ok;
    });
    t.teardown(() => setGhRunner(null));
    const topics: unknown[] = [];
    setTopicCallRunner(async args => {
        topics.push(JSON.parse(String(args[1])));
        return {conversationId: 'C-demo', topic: 'set'};
    });
    t.teardown(() => setTopicCallRunner());
    const titles: unknown[] = [];
    setTitleCallRunner(async args => {
        titles.push(JSON.parse(String(args[1])));
        return {conversationId: 'C-demo', purpose: 'ok'};
    });
    t.teardown(() => setTitleCallRunner(noopTitleRunner));

    const result = await capture(() =>
        plan([
            'init',
            'demo',
            '--repo',
            'feasibleone/blong',
            '--no-tasks',
            '--no-decisions',
            '--channel',
            'C-demo',
        ]),
    );
    t.equal(result.code, undefined, `init succeeded: ${result.err}`);
    t.equal(topics.length, 1, 'the channel topic was set once');
    t.same(
        topics[0],
        {
            platform: 'slack',
            account: 'blong-bot',
            conversationId: 'C-demo',
            topic: 'https://github.com/feasibleone/blong/issues/42 · Plan: Demo plan',
        },
        'with the issue first and the plan named after it',
    );
    t.match(result.out, /# channel topic `/, 'and the run says so');
    t.equal(titles.length, 1, 'the channel title was set once');
    t.same(
        titles[0],
        {
            platform: 'slack',
            account: 'blong-bot',
            conversationId: 'C-demo',
            purpose: '⏳ Demo plan',
        },
        'with the approved plan indicator in front of the title',
    );
    t.match(result.out, /# channel title `⏳ Demo plan`/, 'and the run says so');
    t.end();
});

test('plan draft publishes the whole plan as a draft issue', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const previous = {...process.env};
    process.env.BLONG_CHANNEL_ID = 'C-draft';
    process.env.BLONG_CHANNEL_NAME = 'plan-demo';
    process.env.BLONG_CHANNEL_PLATFORM = 'slack';
    t.teardown(() => {
        for (const key of ['BLONG_CHANNEL_ID', 'BLONG_CHANNEL_NAME', 'BLONG_CHANNEL_PLATFORM']) {
            const value = previous[key];
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    const ok: IGhResult = {ok: true, out: '', err: ''};
    const calls: string[][] = [];
    const bodies: string[] = [];
    setGhRunner((args, input): IGhResult => {
        calls.push([...args]);
        if (input !== undefined) bodies.push(input);
        const [first, second] = args;
        if (first === '--version') return {...ok, out: 'gh version 2.0.0'};
        if (first === 'api') return {...ok, out: 'kalin'};
        if (first === 'issue' && second === 'list') return {...ok, out: '[]'};
        if (first === 'issue' && second === 'create')
            return {...ok, out: 'https://github.com/feasibleone/blong/issues/51'};
        if (first === 'issue' && second === 'view') return {ok: false, out: '', err: 'none'};
        return ok;
    });
    t.teardown(() => setGhRunner(null));
    const repo = tempRepo(
        '# Demo plan\n\n## Work breakdown\n\n- [ ] One · area: docs\n      The detail a reviewer needs.\n',
    );
    t.teardown(repo.restore);

    const result = await capture(() => plan(['draft', '--repo', 'feasibleone/blong']));
    t.equal(result.code, undefined, `draft published: ${result.err}`);
    t.match(
        result.out,
        /# draft https:\/\/github\.com\/feasibleone\/blong\/issues\/51/,
        'the link to put in the review request is the last line',
    );
    t.match(read(repo.file), /^draft: 51$/m, 'the plan records the draft it is reviewed in');
    t.match(
        read(repo.file),
        /^draftUrl: https:\/\/github\.com\/feasibleone\/blong\/issues\/51$/m,
        'with the address a release can use',
    );
    const create = (calls.find(args => args[0] === 'issue' && args[1] === 'create') ?? []).join(
        ' ',
    );
    t.match(create, /--label draft/, 'the issue is a draft');
    t.notMatch(create, /--label status:/, 'and carries no status label of its own');
    t.match(create, /--title Draft: Demo plan/, 'titled so the list says what it is');
    const edit = (calls.find(args => args[0] === 'issue' && args[1] === 'edit') ?? []).join(' ');
    t.match(
        edit,
        /--add-label plan-claimed/,
        'this host holds the draft while the plan is written',
    );
    t.match(edit, /--add-label plan-host:/, 'by name, the same way a plan is claimed');
    t.match(
        bodies.join('\n'),
        /The detail a reviewer needs\./,
        'the whole plan goes out, not the titles `plan init` would leave',
    );
    t.end();
});

/**
 * The two facts a draft carries besides its body: who holds it, and where the channel points.
 *
 * The claim's assignee is the login the session runs as — the deployment names it on the engine
 * account, and `gh` belongs to whoever owns the token — and the channel's topic names the draft so a
 * reader arriving from Slack finds the review (`@@D-1113`, `@@D-812`).
 */
test('plan draft assigns the account login and puts the draft in the channel topic', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const previous = {...process.env};
    process.env.BLONG_CHANNEL_ID = 'C-draft-login';
    process.env.BLONG_CHANNEL_PLATFORM = 'slack';
    process.env.BLONG_GITHUB_LOGIN = 'blong-efate';
    t.teardown(() => {
        for (const key of ['BLONG_CHANNEL_ID', 'BLONG_CHANNEL_PLATFORM', 'BLONG_GITHUB_LOGIN']) {
            const value = previous[key];
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    const ok: IGhResult = {ok: true, out: '', err: ''};
    const calls: string[][] = [];
    setGhRunner((args): IGhResult => {
        calls.push([...args]);
        const [first, second] = args;
        if (first === '--version') return {...ok, out: 'gh version 2.0.0'};
        if (first === 'api') return {...ok, out: 'kalin'};
        if (first === 'issue' && second === 'list') return {...ok, out: '[]'};
        if (first === 'issue' && second === 'create')
            return {...ok, out: 'https://github.com/feasibleone/blong/issues/52'};
        if (first === 'issue' && second === 'view') return {ok: false, out: '', err: 'none'};
        return ok;
    });
    t.teardown(() => setGhRunner(null));
    const topics: Array<Record<string, unknown>> = [];
    setTopicCallRunner(async args => {
        topics.push(JSON.parse(String(args[1])));
        return {conversationId: 'C-draft-login', topic: 'set'};
    });
    t.teardown(() => setTopicCallRunner());
    const repo = tempRepo('# Demo plan\n\n## Work breakdown\n\n- [ ] One · area: docs\n');
    t.teardown(repo.restore);

    const result = await capture(() => plan(['draft', '--repo', 'feasibleone/blong']));
    t.equal(result.code, undefined, `draft published: ${result.err}`);

    const edit = (calls.find(args => args[0] === 'issue' && args[1] === 'edit') ?? []).join(' ');
    t.match(edit, /--add-assignee blong-efate/, 'the draft is assigned to the account, not to gh');
    t.notMatch(edit, /--add-assignee kalin/, 'and not to whoever owns the token');

    t.equal(topics.length, 1, 'the channel topic was set once');
    t.same(
        topics[0],
        {
            platform: 'slack',
            account: 'blong-bot',
            conversationId: 'C-draft-login',
            topic: 'https://github.com/feasibleone/blong/issues/52 · Draft: Demo plan',
        },
        'with the draft first, and named as a draft',
    );
    t.match(result.out, /# channel topic `/, 'and the run says so');
    t.end();
});

/**
 * The plan a session published, recorded on the session (`agent.session.link`).
 *
 * A chat session's row carries its channel rather than a ticket, so the transcript a person is reading
 * has no way back to the plan it just published unless the tooling says which session published it.
 * The id arrives in the channel context, the way the channel and the login do.
 */
test('plan draft links the session it published from', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const previous = {...process.env};
    process.env.BLONG_CHANNEL_ID = 'C-draft-link';
    process.env.BLONG_SESSION_ID = '2f7c1e04-9a3b-4c55-8f0e-2b1a3c4d5e6f';
    t.teardown(() => {
        for (const key of ['BLONG_CHANNEL_ID', 'BLONG_SESSION_ID']) {
            const value = previous[key];
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    const ok: IGhResult = {ok: true, out: '', err: ''};
    setGhRunner((args): IGhResult => {
        const [first, second] = args;
        if (first === '--version') return {...ok, out: 'gh version 2.0.0'};
        if (first === 'api') return {...ok, out: 'kalin'};
        if (first === 'issue' && second === 'list') return {...ok, out: '[]'};
        if (first === 'issue' && second === 'create')
            return {...ok, out: 'https://github.com/feasibleone/blong/issues/53'};
        if (first === 'issue' && second === 'view') return {ok: false, out: '', err: 'none'};
        return ok;
    });
    t.teardown(() => setGhRunner(null));
    const linked: unknown[] = [];
    setLinkCallRunner(async args => {
        linked.push({method: args[0], payload: JSON.parse(String(args[1]))});
        return {linked: true};
    });
    t.teardown(() => setLinkCallRunner());
    setTopicCallRunner(async () => ({conversationId: 'C-draft-link', topic: 'set'}));
    t.teardown(() => setTopicCallRunner());
    const repo = tempRepo('# Demo plan\n\n## Work breakdown\n\n- [ ] One · area: docs\n');
    t.teardown(repo.restore);

    const result = await capture(() => plan(['draft', '--repo', 'feasibleone/blong']));
    t.equal(result.code, undefined, `draft published: ${result.err}`);
    t.same(
        linked,
        [
            {
                method: 'agent.session.link',
                payload: {
                    sessionId: '2f7c1e04-9a3b-4c55-8f0e-2b1a3c4d5e6f',
                    planSlug: 'demo',
                    planUrl: 'https://github.com/feasibleone/blong/issues/53',
                },
            },
        ],
        'the run names its own session and the draft it published',
    );
    t.match(result.out, /# session linked to the plan demo/, 'and says the transcript can open it');
    t.end();
});

test('plan draft takes over a released draft instead of adding one', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const previous = {...process.env};
    process.env.BLONG_CHANNEL_ID = 'C-draft';
    process.env.BLONG_CHANNEL_NAME = 'plan-demo';
    t.teardown(() => {
        for (const key of ['BLONG_CHANNEL_ID', 'BLONG_CHANNEL_NAME']) {
            const value = previous[key];
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    const calls: string[][] = [];
    const released = {
        number: 44,
        url: 'https://github.com/feasibleone/blong/issues/44',
        title: 'Draft: Old plan',
        labels: [{name: 'draft'}],
    };
    setGhRunner((args): IGhResult => {
        calls.push([...args]);
        const [first, second] = args;
        if (first === '--version') return {ok: true, out: 'gh version 2.0.0', err: ''};
        if (first === 'api') return {ok: true, out: 'kalin', err: ''};
        if (first === 'issue' && second === 'list')
            return {ok: true, err: '', out: JSON.stringify([released])};
        if (first === 'issue' && second === 'view')
            return {
                ok: true,
                err: '',
                out: JSON.stringify({
                    body: 'the previous plan',
                    labels: released.labels,
                    title: released.title,
                    url: released.url,
                    state: 'CLOSED',
                }),
            };
        return {ok: true, out: '', err: ''};
    });
    t.teardown(() => setGhRunner(null));
    const repo = tempRepo('# Demo plan\n\n## Work breakdown\n\n- [ ] One · area: docs\n');
    t.teardown(repo.restore);

    const result = await capture(() => plan(['draft', '--repo', 'feasibleone/blong']));
    t.equal(result.code, undefined, `draft published: ${result.err}`);
    t.match(
        result.out,
        /# draft 44 was released by another plan — reused/,
        'the run says which it is',
    );
    t.match(
        result.out,
        /# draft https:\/\/github\.com\/feasibleone\/blong\/issues\/44/,
        'and offers the reused issue as the link',
    );
    t.equal(
        calls.filter(args => args[0] === 'issue' && args[1] === 'create').length,
        0,
        'nothing is created while a released draft is waiting',
    );
    t.match(
        (calls.find(args => args[0] === 'issue' && args[1] === 'list') ?? []).join(' '),
        /--state closed/,
        'the pool is the closed drafts, which is where a release leaves one',
    );
    t.match(
        (calls.find(args => args[0] === 'issue' && args[1] === 'reopen') ?? []).join(' '),
        /^issue reopen 44 /,
        'and the closed issue is reopened to be written in again',
    );
    t.match(
        (calls.find(args => args[0] === 'issue' && args[1] === 'edit') ?? []).join(' '),
        /^issue edit 44 /,
        'the released issue is rewritten in place',
    );
    t.match(read(repo.file), /^draft: 44$/m, 'and the plan records it');
    t.end();
});

test('plan draft publishes nothing in a run with no channel', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const previous = {...process.env};
    for (const key of ['BLONG_CHANNEL_ID', 'BLONG_CHANNEL_NAME', 'BLONG_CHANNEL_PLATFORM']) {
        delete process.env[key];
    }
    t.teardown(() => {
        for (const key of ['BLONG_CHANNEL_ID', 'BLONG_CHANNEL_NAME', 'BLONG_CHANNEL_PLATFORM']) {
            const value = previous[key];
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    const calls: string[][] = [];
    setGhRunner((args): IGhResult => {
        calls.push([...args]);
        return {ok: true, out: '', err: ''};
    });
    t.teardown(() => setGhRunner(null));
    const repo = tempRepo('# Demo plan\n\n## Work breakdown\n\n- [ ] One · area: docs\n');
    t.teardown(repo.restore);

    const result = await capture(() => plan(['draft', 'demo']));
    t.equal(result.code, undefined, 'the command succeeds by doing nothing');
    t.equal(result.out, '', 'and offers no link to include in a review request');
    t.match(result.err, /no chat channel/, 'saying why, so the silence is not a mystery');
    t.equal(calls.length, 0, 'and nothing reaches GitHub');
    t.end();
});

test('plan init releases the draft its plan was reviewed in', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const calls: string[][] = [];
    const ok: IGhResult = {ok: true, out: '', err: ''};
    setGhRunner((args): IGhResult => {
        calls.push([...args]);
        const [first, second, third] = args;
        if (first === '--version') return {...ok, out: 'gh version 2.0.0'};
        if (first === 'api') return {...ok, out: 'kalin'};
        if (first === 'issue' && second === 'list') return {...ok, out: '[]'};
        if (first === 'issue' && second === 'create')
            return {...ok, out: 'https://github.com/feasibleone/blong/issues/42'};
        if (first === 'issue' && second === 'view' && third === '44')
            return {
                ...ok,
                out: JSON.stringify({
                    body: 'the plan as it was reviewed',
                    labels: [{name: 'draft'}, {name: 'plan-claimed'}, {name: 'plan-host:ms-02'}],
                    title: 'Draft: Demo plan',
                    url: 'https://github.com/feasibleone/blong/issues/44',
                }),
            };
        if (first === 'issue' && second === 'view') return {ok: false, out: '', err: 'none'};
        return ok;
    });
    t.teardown(() => setGhRunner(null));
    const repo = tempRepo(
        '---\nslug: demo\ntitle: Demo plan — a plan\nstatus: approved\napproved: 2026-11-23\n' +
            'draft: 44\ndraftUrl: https://github.com/feasibleone/blong/issues/44\n---\n\n' +
            '# Demo plan\n\n## Work breakdown\n\n- [ ] One · area: docs\n',
    );
    t.teardown(repo.restore);

    const result = await capture(() =>
        plan(['init', 'demo', '--repo', 'feasibleone/blong', '--no-tasks', '--no-decisions']),
    );
    t.equal(result.code, undefined, `init published: ${result.err}`);
    t.match(result.out, /# draft 44 released/, 'the review draft goes back to the pool');
    const edit = (
        calls.find(args => args[0] === 'issue' && args[1] === 'edit' && args[2] === '44') ?? []
    ).join(' ');
    t.match(edit, /--remove-label plan-claimed/, 'the claim label comes off');
    t.match(edit, /--remove-label plan-host:ms-02/, 'and so does the label naming the host');
    t.match(
        (calls.find(args => args[0] === 'issue' && args[1] === 'close') ?? []).join(' '),
        /^issue close 44 /,
        'and the draft is closed, so it leaves the open issue list',
    );
    t.end();
});

test('plan draft refreshes the draft the plan already has', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const previous = {...process.env};
    process.env.BLONG_CHANNEL_ID = 'C-draft';
    process.env.BLONG_CHANNEL_NAME = 'plan-demo';
    t.teardown(() => {
        for (const key of ['BLONG_CHANNEL_ID', 'BLONG_CHANNEL_NAME']) {
            const value = previous[key];
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    const calls: string[][] = [];
    setGhRunner((args): IGhResult => {
        calls.push([...args]);
        const [first, second, third] = args;
        if (first === '--version') return {ok: true, out: 'gh version 2.0.0', err: ''};
        if (first === 'api') return {ok: true, out: 'kalin', err: ''};
        if (first === 'issue' && second === 'view' && third === '44')
            return {
                ok: true,
                err: '',
                out: JSON.stringify({
                    body: 'the plan as it was reviewed',
                    labels: [{name: 'draft'}, {name: 'plan-claimed'}, {name: 'plan-host:ms-02'}],
                    title: 'Draft: Demo plan',
                    url: 'https://github.com/feasibleone/blong/issues/44',
                }),
            };
        return {ok: true, out: '', err: ''};
    });
    t.teardown(() => setGhRunner(null));
    const repo = tempRepo(
        '---\nslug: demo\ntitle: Demo plan — a plan\nstatus: draft\n' +
            'draft: 44\ndraftUrl: https://github.com/feasibleone/blong/issues/44\n---\n\n' +
            '# Demo plan\n\n## Work breakdown\n\n- [ ] One · area: docs\n',
    );
    t.teardown(repo.restore);

    const result = await capture(() => plan(['draft', '--repo', 'feasibleone/blong']));
    t.equal(result.code, undefined, `draft refreshed: ${result.err}`);
    t.match(
        result.out,
        /# draft 44 updated/,
        'the issue this plan already has is the one rewritten',
    );
    t.equal(
        calls.filter(args => args[0] === 'issue' && args[1] === 'create').length,
        0,
        'so a second review round adds no issue',
    );
    t.equal(
        calls.filter(args => args[0] === 'issue' && args[1] === 'list').length,
        0,
        'and the pool is not even searched',
    );
    t.end();
});

/**
 * A plan that already has an issue: the entry it creates should name the issue, not the folder.
 */
const PUBLISHED_PLAN = `---
slug: demo
title: Demo plan — a plan
status: approved
approved: 2026-11-23
issue: 42
issueUrl: https://github.com/feasibleone/blong/issues/42
---

# Demo plan

## Work breakdown

- [ ] Scaffold the realm · area: realm/blong-agent
      Created with \`kukum realm add\`.
`;

test('an entry names the issue once the plan has one', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo(PUBLISHED_PLAN);
    t.teardown(repo.restore);

    const result = await capture(() => plan(['tasks', 'demo', '--apply']));
    t.equal(result.code, undefined, `tasks succeeded: ${result.err}`);
    const todo = read(join(repo.dir, 'realm/blong-agent/.github/memory/todo.md'));
    t.match(todo, /Planned in \[#42\]\(https:\/\/github\.com\/feasibleone\/blong\/issues\/42\)\./);
    t.notMatch(todo, /Planned in `plans\/demo\/plan\.md`/, 'the folder is not named at all');
    t.end();
});

test('plan sync points an entry that named the folder at the issue', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo(OWNED_PLAN);
    t.teardown(repo.restore);

    await capture(() => plan(['tasks', 'demo', '--apply']));
    const todo = join(repo.dir, 'realm/blong-agent/.github/memory/todo.md');
    t.match(read(todo), /Planned in `plans\/demo\/plan\.md`\./, 'written before the issue existed');

    // What `init` does when it publishes: the issue lands in the front matter.
    writeFileSync(
        repo.file,
        read(repo.file).replace(
            'approved: 2026-11-23',
            'approved: 2026-11-23\nissue: 42\nissueUrl: https://github.com/feasibleone/blong/issues/42',
        ),
    );
    const synced = await capture(() => plan(['sync', 'demo', '--no-issue']));
    t.equal(synced.code, undefined, `sync succeeded: ${synced.err}`);
    t.match(synced.out, /1 memory file\(s\) now name the issue/);
    t.match(read(todo), /Planned in \[#42\]/, 'and the entry names the issue');
    t.end();
});

test('a provenance rewrite re-signs touched entries and leaves other entries untouched', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo(OWNED_PLAN);
    t.teardown(repo.restore);

    await capture(() => plan(['claim', 'demo']));
    await capture(() =>
        memory([
            'add',
            'todo',
            '--title',
            'Unrelated note about the plan',
            '--area',
            'realm/blong-agent',
            '--body',
            'This body mentions plans/demo/plan.md without the exact provenance sentence.',
        ]),
    );
    const created = await capture(() => plan(['tasks', 'demo', '--apply']));
    t.equal(created.code, undefined, `tasks succeeded: ${created.err}`);
    const todo = join(repo.dir, 'realm/blong-agent/.github/memory/todo.md');
    const untouchedBefore = entryBlock(todo, 'Unrelated note about the plan');
    t.ok(untouchedBefore.length > 0, 'the bystander entry exists');
    t.match(read(todo), /Planned in `plans\/demo\/plan\.md`\./, 'task entries name the folder');

    const removed = await capture(() =>
        plan(['release', 'demo', '--remove', '--force', '--no-issue']),
    );
    t.equal(removed.code, undefined, `release succeeded: ${removed.err}`);
    t.match(
        read(todo),
        /Planned in a plan folder whose `plan\.md` has since been removed\./,
        'the provenance sentence follows the removed plan',
    );
    t.equal(
        entryBlock(todo, 'Unrelated note about the plan'),
        untouchedBefore,
        'an entry that only mentions the plan stays byte-for-byte unchanged',
    );

    for (const file of listMemoryFiles(repo.dir)) {
        const doc = readDoc(file.path, file.kind, file.scope);
        for (const entry of parseDoc(doc.lines).entries) {
            t.ok(entryDigestMatches(entry), `${entry.id} carries a matching digest`);
        }
    }
    const checked = await capture(() => memory(['check']));
    t.equal(checked.code, undefined, `memory check passes: ${checked.err}`);
    t.notMatch(checked.err, /digest/i, 'no digest mismatch is reported');
    t.end();
});

test('plan claim records the host, and another host is refused', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo(OWNED_PLAN);
    t.teardown(repo.restore);

    const first = await capture(() => plan(['claim', 'demo', '--host', 'ms-01']));
    t.equal(first.code, undefined, `claim succeeded: ${first.err}`);
    t.match(first.out, /# claimed by ms-01 on \d{4}-\d{2}-\d{2}/);
    t.match(read(repo.file), /^claimed: ms-01$/m, 'the front matter holds the claim');
    t.match(read(repo.file), /^claimedAt: \d{4}-\d{2}-\d{2}$/m, 'with the day it was taken');

    const rival = await capture(() => plan(['claim', 'demo', '--host', 'ms-02']));
    t.equal(rival.code, 1, 'a second host cannot take it');
    t.match(rival.err, /claimed by "ms-01"/);
    t.match(rival.err, /--force/, 'and is told how to say it means it');

    const forced = await capture(() => plan(['claim', 'demo', '--host', 'ms-02', '--force']));
    t.equal(forced.code, undefined, `--force takes it over: ${forced.err}`);
    t.match(read(repo.file), /^claimed: ms-02$/m);
    t.end();
});

test('a plan another host holds refuses the verbs that edit its memory', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo(OWNED_PLAN);
    t.teardown(repo.restore);

    await capture(() => plan(['claim', 'demo', '--host', 'ms-01']));
    const before = read(repo.file);

    for (const [args, verb] of [
        [['tasks', 'demo', '--apply'], 'plan tasks --apply'],
        [['sync', 'demo'], 'plan sync'],
        [['adopt', 'demo', 'T-999'], 'plan adopt'],
    ] as const) {
        const refused = await capture(() => plan([...args]));
        t.equal(refused.code, 1, `${verb} refuses a plan it does not hold`);
        t.match(refused.err, /claimed by "ms-01"/);
        t.match(refused.err, new RegExp(verb.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    }
    t.equal(read(repo.file), before, 'and nothing was written');

    const status = await capture(() => plan(['status', 'demo']));
    t.match(status.out, /# claimed: ms-01 .* — not this host/, 'status says whose it is');

    const checked = await capture(() => plan(['check', 'demo']));
    t.match(checked.out, /# note: this plan is claimed by "ms-01"/, 'and check reports it');
    t.end();
});

test('plan release lets go, and --remove takes only the plan file', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo(OWNED_PLAN);
    t.teardown(repo.restore);
    // A support file the folder keeps: the prompt is what the plan answers, and it is not a plan.
    writeFileSync(join(repo.dir, 'plans/demo/plan.prompt.md'), '# the request\n');

    await capture(() => plan(['claim', 'demo']));
    const created = await capture(() => plan(['tasks', 'demo', '--apply']));
    t.equal(created.code, undefined, `tasks succeeded: ${created.err}`);

    const released = await capture(() => plan(['release', 'demo']));
    t.equal(released.code, undefined, `release succeeded: ${released.err}`);
    t.notMatch(read(repo.file), /^claimed:/m, 'the claim is gone');
    t.notMatch(read(repo.file), /^claimedAt:/m);

    await capture(() => plan(['claim', 'demo', '--host', 'ms-01']));
    const removed = await capture(() =>
        plan(['release', 'demo', '--remove', '--force', '--host', 'ms-01']),
    );
    t.equal(removed.code, undefined, `remove succeeded: ${removed.err}`);
    t.notOk(existsSync(repo.file), 'plan.md is gone');
    t.ok(existsSync(join(repo.dir, 'plans/demo')), 'the folder stays');
    t.ok(existsSync(join(repo.dir, 'plans/demo/plan.prompt.md')), 'with its support files');

    const todo = read(join(repo.dir, 'realm/blong-agent/.github/memory/todo.md'));
    t.match(
        todo,
        /Planned in a plan folder whose `plan\.md` has since been removed\./,
        'and the entry no longer points at a file that is gone',
    );

    const gone = await capture(() => plan(['check', 'demo']));
    t.equal(gone.code, 1, 'a released plan is not a plan any more');
    t.match(gone.err, /plans\/demo holds no plan/, 'and the prompt beside it is not read as one');
    t.end();
});

test('plan release takes the issue number a claim was made from', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo(PUBLISHED_PLAN);
    t.teardown(repo.restore);

    await capture(() => plan(['claim', 'demo', '--no-issue']));
    // The number names the local plan that carries it: after a claim from an issue it is the handle
    // a person still has at hand, so release reads the front matter and finds the file.
    const released = await capture(() => plan(['release', '42', '--no-issue']));
    t.equal(released.code, undefined, `release by issue succeeded: ${released.err}`);
    t.notMatch(read(repo.file), /^claimed:/m, 'the claim is gone');
    t.match(released.out, /# released/, 'and the run says so');

    const unknown = await capture(() => plan(['release', '4242']));
    t.equal(unknown.code, 1, 'a number no local plan carries is refused');
    t.match(unknown.err, /no plan at "4242"/, 'naming the handle it could not resolve');
    t.end();
});

/** The front matter a published issue carries: the keys a host with no checkout cannot invent. */
const REMOVED_FRONT_MATTER = `slug: sport
title: blong-sport — continuous deployment to the k3d dev cluster
status: closed
repo: feasibleone/blong
issue: 296
issueUrl: https://github.com/feasibleone/blong/issues/296
platform: slack
account: blong-bot
channelName: plan-sport
conversationId: C0CGRSZ633M
channelUrl: https://example.slack.com/archives/C0CGRSZ633M
created: 2026-11-01
approved: 2026-11-02
closed: 2026-11-20`;

const ISSUE_BODY = '# blong-sport — continuous deployment\n\n- [ ] One · area: docs\n';

/** An issue a rebuild reads instead of `gh`. */
function serveIssue(frontMatter?: string, removedAt?: string): void {
    const body = issueBody(ISSUE_BODY, 'sport', {
        ...(frontMatter ? {frontMatter} : {}),
        ...(removedAt ? {removedAt} : {}),
    });
    setIssueReader(() => ({
        title: 'blong-sport — continuous deployment to the k3d dev cluster',
        url: 'https://github.com/feasibleone/blong/issues/296',
        body,
        labels: ['plan'],
    }));
}

test('a plan rebuilt from its issue comes back with the front matter it had', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    serveIssue(REMOVED_FRONT_MATTER, '2026-11-23');
    t.teardown(() => setIssueReader(null));
    const repo = tempRepo();
    t.teardown(repo.restore);
    rmSync(repo.file);

    const result = await capture(() =>
        plan(['claim', '296', '--repo', 'feasibleone/blong', '--slug', 'sport', '--no-issue']),
    );
    t.equal(result.code, undefined, `the claim succeeded: ${result.err}`);

    const rebuilt = read(join(repo.dir, 'plans/sport/plan.md'));
    t.match(rebuilt, /^status: closed$/m, 'the status the plan was released with, not `approved`');
    t.match(rebuilt, /^approved: 2026-11-02$/m, 'the approval date');
    t.match(rebuilt, /^closed: 2026-11-20$/m, 'and the day it closed');
    t.match(rebuilt, /^conversationId: C0CGRSZ633M$/m, 'the Slack channel the plan works in');
    t.match(rebuilt, /^channelUrl: https:\/\/example\.slack\.com/m, 'with where a person opens it');
    t.match(rebuilt, /^recoveredAt: \d{4}-\d{2}-\d{2}$/m, 'and the day it was recovered');
    t.match(rebuilt, /^issue: 296$/m, 'the coordinates are the issue it came from');
    t.match(rebuilt, /^claimed: /m, 'the claim is the one this run just took');
    t.notMatch(rebuilt, /^localRemovedAt:/m, 'a recovered plan is not a removed one');
    t.match(rebuilt, /^# blong-sport — continuous deployment$/m, 'the body starts at the plan');
    t.notMatch(rebuilt, /plan-front-matter/, 'the published comment is not part of the plan');
    t.notMatch(rebuilt, /was removed on/, 'nor is the sentence above it');
    t.end();
});

test('an issue published before the front-matter comment rebuilds from defaults', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    serveIssue();
    t.teardown(() => setIssueReader(null));
    const repo = tempRepo();
    t.teardown(repo.restore);
    rmSync(repo.file);

    const result = await capture(() =>
        plan(['claim', '296', '--repo', 'feasibleone/blong', '--slug', 'sport', '--no-issue']),
    );
    t.equal(result.code, undefined, `the claim succeeded: ${result.err}`);
    t.match(result.err, /carries no front matter/, 'the loss is stated rather than hidden');

    const rebuilt = read(join(repo.dir, 'plans/sport/plan.md'));
    t.match(rebuilt, /^status: approved$/m, 'a plan with no recovered status is approved');
    t.match(rebuilt, /^slug: sport$/m, 'the slug is the one that was named');
    t.notMatch(rebuilt, /^conversationId:/m, 'and there is no channel to invent');
    t.end();
});

test('issue numbers and title slugs handle long inputs linearly', async t => {
    t.equal(issueNumberOf(`https://github.com/x/y/issues/${'0'.repeat(2000)}42/`), Number(`0${'0'.repeat(2000)}42`), 'trailing digits parse');
    t.equal(issueNumberOf(`${'1'.repeat(2000)}/`), Number('1'.repeat(2000)), 'long numbers parse');
    t.equal(slugFromTitle(`Plan${'\t'.repeat(2000)} — description`), 'plan', 'a long tab run before the dash is skipped');
    t.end();
});

/** Set env values for one test and put them back in teardown. */
function withEnv(t: {teardown: (fn: () => void) => void}, values: Record<string, string | undefined>): void {
    const previous = new Map<string, string | undefined>();
    for (const [key, value] of Object.entries(values)) {
        previous.set(key, process.env[key]);
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }
    t.teardown(() => {
        for (const [key, value] of previous) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
}

test('plan draft publishes a ticket-tracked plan on its unmirrored ticket without gh', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    withEnv(t, {
        BLONG_CHANNEL_ID: 'C-ticket-draft',
        BLONG_CHANNEL_NAME: 'plan-demo',
        BLONG_CHANNEL_PLATFORM: 'slack',
        BLONG_CHANNEL_ACCOUNT: 'blong-bot',
        BLONG_GITHUB_LOGIN: 'blong-efate',
        BLONG_SESSION_ID: 'S-ticket-draft',
    });
    const ticketCalls: Array<{method: string; payload: Record<string, unknown>}> = [];
    setTicketCall(async args => {
        const method = args[0]!;
        const payload = JSON.parse(args[1]!) as Record<string, unknown>;
        ticketCalls.push({method, payload});
        return {
            ticket: {
                ticketId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
                stateId: 'backlog',
            },
        };
    });
    const gh: string[] = [];
    setGhRunner(args => {
        gh.push(args.join(' '));
        throw new Error('gh must not be called for a ticket draft');
    });
    const topics: Array<Record<string, unknown>> = [];
    setTopicCallRunner(async args => {
        topics.push(JSON.parse(args[1] ?? '{}') as Record<string, unknown>);
        return {conversationId: 'C-ticket-draft', topic: 'set'};
    });
    const links: Array<Record<string, unknown>> = [];
    setLinkCallRunner(async args => {
        links.push(JSON.parse(args[1] ?? '{}') as Record<string, unknown>);
        return {};
    });
    t.teardown(() => {
        setTicketCall(undefined);
        setGhRunner(null);
        setTopicCallRunner(undefined);
        setLinkCallRunner(undefined);
    });
    const repo = tempRepo();
    t.teardown(repo.restore);

    const result = await capture(() =>
        plan(['draft', 'demo', '--tracker', 'blong-ticket', '--no-mirror']),
    );
    t.equal(result.code, undefined, `draft published: ${result.err}`);
    t.equal(ticketCalls[0]?.method, 'ticket.ticket.add', 'the draft creates one local ticket');
    const created = ticketCalls[0]?.payload;
    const ticket = created?.ticket as Record<string, unknown>;
    t.equal(ticket.ticketTypeId, 'plan', 'it is a plan ticket');
    t.equal(ticket.workflowId, 'plan', 'on the plan workflow');
    t.equal(ticket.stateId, 'backlog', 'waiting in the backlog for approval');
    t.equal(ticket.mirrorId, null, 'and unmirrored');
    t.equal(ticket.platformName, 'slack', 'the channel fields travel with it');
    t.equal(ticket.accountAlias, 'blong-bot');
    t.equal(ticket.conversationId, 'C-ticket-draft');
    t.match(String(ticket.ticketDescription), /> \*\*Draft of `plans\/demo\/plan\.md`\*\*/, 'with draft wording');
    t.match(String(ticket.ticketDescription), /## Work breakdown/, 'and the whole plan');
    t.same(created?.tag, [{tagName: 'plan'}], 'tagged plan');
    t.equal(gh.length, 0, 'no gh call was made');
    const text = read(repo.file);
    t.match(text, /^tracker: blong-ticket$/m, 'the tracker is recorded');
    t.match(text, /^ticketId: 01ARZ3NDEKTSV4RRFFQ69G5FAV$/m, 'the ticket id is recorded');
    t.notMatch(text, /^ticketUrl:/m, 'no empty URL is written when the ticket has none');
    t.match(text, /^conversationId: C-ticket-draft$/m, 'and the channel fields');
    t.match(result.out, /# draft 01ARZ3NDEKTSV4RRFFQ69G5FAV/, 'the ticket id stands in for the link');
    t.equal(topics[0]?.conversationId, 'C-ticket-draft', 'the channel topic is updated');
    t.match(String(topics[0]?.topic), /^01ARZ3NDEKTSV4RRFFQ69G5FAV · Draft: /, 'naming the draft and the ticket id');
    t.equal(links[0]?.planTicketId, '01ARZ3NDEKTSV4RRFFQ69G5FAV', 'and the session links the ticket');

    const again = await capture(() =>
        plan(['draft', 'demo', '--tracker', 'blong-ticket', '--no-mirror']),
    );
    t.equal(again.code, undefined, `redraft succeeded: ${again.err}`);
    t.equal(
        ticketCalls.filter(call => call.method === 'ticket.ticket.add').length,
        1,
        'a re-draft does not create a second ticket',
    );
    const edit = ticketCalls.find(call => call.method === 'ticket.ticket.edit');
    t.equal(edit?.payload.ticketId, '01ARZ3NDEKTSV4RRFFQ69G5FAV', 'it edits the one it created');
    t.equal((edit?.payload.patch as Record<string, unknown>)?.mirrorId, null);
    t.end();
});

test('plan init and sync edit an existing unmirrored ticket with no gh or repo', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const planText = `---
slug: demo
title: Demo plan
tracker: blong-ticket
ticketId: 01ARZ3NDEKTSV4RRFFQ69G5FAV
platform: slack
account: blong-bot
conversationId: C-existing
mirror: false
---

# Demo plan

## Work breakdown

- [ ] Scaffold the feature · area: realm/blong-agent
      A small change.

  - verify: \`echo ok\`
`;
    const ticketCalls: Array<{method: string; payload: Record<string, unknown>}> = [];
    setTicketCall(async args => {
        const method = args[0]!;
        const payload = JSON.parse(args[1]!) as Record<string, unknown>;
        ticketCalls.push({method, payload});
        return {ticket: {ticketId: '01ARZ3NDEKTSV4RRFFQ69G5FAV', stateId: 'backlog'}};
    });
    const gh: string[] = [];
    setGhRunner(args => {
        gh.push(args.join(' '));
        throw new Error('gh must not be called for an unmirrored ticket plan');
    });
    const topics: Array<Record<string, unknown>> = [];
    setTopicCallRunner(async args => {
        topics.push(JSON.parse(args[1] ?? '{}') as Record<string, unknown>);
        return {conversationId: 'C-existing', topic: 'set'};
    });
    t.teardown(() => {
        setTicketCall(undefined);
        setGhRunner(null);
        setTopicCallRunner(undefined);
    });
    const repo = tempRepo(planText);
    t.teardown(repo.restore);

    const init = await capture(() =>
        plan(['init', 'demo', '--no-claim', '--no-decisions']),
    );
    t.equal(init.code, undefined, `init succeeded: ${init.err}`);
    t.equal(
        ticketCalls.some(call => call.method === 'ticket.ticket.add'),
        false,
        'init edits the ticket the draft created',
    );
    const edited = ticketCalls.find(call => call.method === 'ticket.ticket.edit');
    t.equal(edited?.payload.ticketId, '01ARZ3NDEKTSV4RRFFQ69G5FAV');
    const patch = edited?.payload.patch as Record<string, unknown>;
    t.equal(patch.mirrorId, null, 'an unmirrored ticket stays unmirrored');
    t.equal(patch.platformName, 'slack', 'the channel fields are preserved');
    t.equal(patch.conversationId, 'C-existing');
    t.match(String(patch.ticketDescription), /\[@@T-001 Scaffold the feature\]/, 'the ticket description carries the task link');
    t.match(init.out, /# ticket 01ARZ3NDEKTSV4RRFFQ69G5FAV/, 'the output falls back to the ticket id');
    const trimmed = read(repo.file);
    t.match(trimmed, /- \[ \] \[@@T-001 Scaffold the feature\]\(/, 'the plan is trimmed to linked tasks');
    t.notMatch(trimmed, /A small change/, 'the detail moved to memory');
    t.equal(gh.length, 0, 'no gh command ran');
    const todo = read(join(repo.dir, 'realm/blong-agent/.github/memory/todo.md'));
    t.match(todo, /Planned in \[the plan\]\(01ARZ3NDEKTSV4RRFFQ69G5FAV\)\./, 'the entry provenance names the ticket');

    const status = await capture(() => plan(['status', 'demo']));
    t.match(status.out, /# ticket: 01ARZ3NDEKTSV4RRFFQ69G5FAV/, 'status falls back to the ticket id');

    writeFileSync(repo.file, `${read(repo.file)}\nA note added after approval.\n`);
    const synced = await capture(() => plan(['sync', 'demo', '--topic']));
    t.equal(synced.code, undefined, `sync succeeded: ${synced.err}`);
    const syncEdit = ticketCalls
        .filter(call => call.method === 'ticket.ticket.edit')
        .at(-1);
    t.match(
        String((syncEdit?.payload.patch as Record<string, unknown>)?.ticketDescription),
        /A note added after approval/,
        'sync carries the plan body to the ticket',
    );
    t.match(synced.out, /# ticket updated 01ARZ3NDEKTSV4RRFFQ69G5FAV/, 'and reports the ticket id');
    t.match(synced.out, /# channel topic `01ARZ3NDEKTSV4RRFFQ69G5FAV · Plan: Demo plan`/, 'the topic falls back to the ticket id');
    t.equal(gh.length, 0, 'sync uses no gh either');
    t.end();
});

test('plan claim records the ticket login and release clears the assignee', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    withEnv(t, {
        BLONG_CHANNEL_ID: 'C-claim',
        BLONG_CHANNEL_NAME: 'plan-demo',
        BLONG_GITHUB_LOGIN: 'blong-e2e',
    });
    const planText = `---
slug: demo
title: Demo plan
tracker: blong-ticket
ticketId: 01ARZ3NDEKTSV4RRFFQ69G5FAV
status: approved
---

# Demo plan

Done.
`;
    const ticketCalls: Array<{method: string; payload: Record<string, unknown>}> = [];
    setTicketCall(async args => {
        const method = args[0]!;
        const payload = JSON.parse(args[1]!) as Record<string, unknown>;
        ticketCalls.push({method, payload});
        if (method === 'ticket.ticket.get')
            return {
                ticket: {
                    ticketId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
                    stateId: 'inProgress',
                },
                tag: [{tagName: 'plan'}, {tagName: 'plan-host:nuc'}, {tagName: 'plan-claimed'}],
                assignee: [
                    {externalAssigneeId: 'blong-e2e'},
                    {externalAssigneeId: 'someone-else'},
                ],
            };
        return {
            ticket: {
                ticketId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
                stateId: method === 'ticket.ticket.edit' ? 'inProgress' : 'review',
            },
        };
    });
    const gh: string[] = [];
    setGhRunner(args => {
        gh.push(args.join(' '));
        throw new Error('gh must not be called for a ticket-backed plan');
    });
    t.teardown(() => {
        setTicketCall(undefined);
        setGhRunner(null);
    });
    const repo = tempRepo(planText);
    t.teardown(repo.restore);

    const claimed = await capture(() => plan(['claim', 'demo', '--host', 'nuc']));
    t.equal(claimed.code, undefined, `claim succeeded: ${claimed.err}`);
    t.match(read(repo.file), /^claimedBy: blong-e2e$/m, 'the front matter records the login');
    const claimEdit = ticketCalls.find(call => call.method === 'ticket.ticket.edit');
    t.equal((claimEdit?.payload.patch as Record<string, unknown>)?.stateId, 'inProgress');
    t.same(
        claimEdit?.payload.tag,
        [{tagName: 'plan'}, {tagName: 'plan-claimed'}, {tagName: 'plan-host:nuc'}],
        'the host tag is written while the tags it found stay',
    );
    const assign = ticketCalls.find(call => call.method === 'ticket.ticket.assign');
    t.same(
        assign?.payload,
        {ticketId: '01ARZ3NDEKTSV4RRFFQ69G5FAV', githubLogin: 'blong-e2e'},
        'the account login is assigned',
    );
    t.equal(gh.length, 0, 'no gh call was made');

    const released = await capture(() => plan(['release', 'demo', '--host', 'nuc']));
    t.equal(released.code, undefined, `release succeeded: ${released.err}`);
    const releasedText = read(repo.file);
    t.notMatch(releasedText, /^claimed:/m, 'the claim is gone from the front matter');
    t.notMatch(releasedText, /^claimedBy:/m, 'including the login');
    const releaseEdit = ticketCalls
        .filter(call => call.method === 'ticket.ticket.edit')
        .at(-1);
    t.equal(releaseEdit?.payload.ticketId, '01ARZ3NDEKTSV4RRFFQ69G5FAV');
    t.equal((releaseEdit?.payload.patch as Record<string, unknown>)?.stateId, 'review', 'the ticket moves to review');
    t.same(releaseEdit?.payload.tag, [{tagName: 'plan'}], 'the host tag comes off');
    const sync = ticketCalls
        .filter(call => call.method === 'ticket.assignee.sync')
        .at(-1);
    t.same(
        sync?.payload,
        {
            ticketId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
            assignee: [{externalAssigneeId: 'someone-else', assigneeName: 'someone-else'}],
        },
        'only the claiming login is removed from the assignees',
    );
    t.equal(gh.length, 0, 'release calls no gh either');
    t.end();
});

test('plan check notes uncreated draft tasks and decisions instead of failing', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const body = `---
slug: demo
title: Demo plan
status: draft
---

# Demo plan

## Work breakdown

- [ ] One task · area: docs

### Decisions this plan takes

- One decision · area: docs
`;
    const repo = tempRepo(body);
    t.teardown(repo.restore);

    const draft = await capture(() => plan(['check', 'demo']));
    t.equal(draft.code, undefined, `a draft checks clean: ${draft.err}`);
    t.match(draft.out, /# note: .*"One task" will be created by plan init/);
    t.match(draft.out, /# note: .*decision "One decision" will be created by plan init/);
    t.notMatch(draft.err, /has no @@D- id/);

    writeFileSync(repo.file, body.replace('status: draft', 'status: approved'));
    const approved = await capture(() => plan(['check', 'demo']));
    t.equal(approved.code, 1, 'an approved plan still fails on an uncreated decision');
    t.match(approved.err, /decision "One decision" has no @@D- id — run `plan init`/);
    t.end();
});


/** Initialize a throwaway repository so `plan approve` can commit into it. */
function initGit(dir: string): void {
    const git = (...args: string[]) =>
        execFileSync('git', args, {cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
    git('init');
    git('config', 'user.email', 'plan-test@example.com');
    git('config', 'user.name', 'Plan Test');
    git('config', 'commit.gpgsign', 'false');
    git('add', 'rush.json');
    git('commit', '-m', 'seed');
}

const APPROVE_PLAN = `---
slug: demo
title: Demo plan
status: draft
issue: 42
issueUrl: https://github.com/feasibleone/blong/issues/42
---

# Demo plan

## Work breakdown

- [ ] Scaffold the realm · area: realm/blong-agent
      Created with \`kukum realm add\`.

- [ ] Write the page · area: docs
      One page.
`;

test('plan approve publishes and commits only the memory files it wrote', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo(APPROVE_PLAN);
    t.teardown(repo.restore);
    initGit(repo.dir);
    writeFileSync(join(repo.dir, 'unrelated.txt'), 'keep me out of the commit\n');

    const result = await capture(() =>
        plan(['approve', 'demo', '--no-issue', '--no-slack', '--no-rationale']),
    );
    t.equal(result.code, undefined, `approve succeeded: ${result.err}`);
    t.match(result.out, /# committed [0-9a-f]+ plan: demo #42 \(2 file\(s\)\)/);
    const metadata = execFileSync('git', ['log', '-1', '--format=%s%n%b'], {
        cwd: repo.dir,
        encoding: 'utf8',
    });
    t.match(metadata, /^plan: demo #42/m, 'the approval subject names the plan and issue');
    t.match(
        metadata,
        /Co-authored-by: Copilot <223556219\+Copilot@users\.noreply\.github\.com>/,
        'with the co-author trailer',
    );
    const files = execFileSync('git', ['show', '--name-only', '--format=', 'HEAD'], {
        cwd: repo.dir,
        encoding: 'utf8',
    })
        .trim()
        .split('\n')
        .filter(Boolean)
        .sort();
    t.same(
        files,
        ['.github/memory/todo.md', 'realm/blong-agent/.github/memory/todo.md'],
        'only the memory files the plan wrote were committed',
    );
    t.match(read(repo.file), /^status: approved$/m, 'and the plan is approved');

    const second = await capture(() =>
        plan(['approve', 'demo', '--no-issue', '--no-slack', '--no-rationale']),
    );
    t.equal(second.code, undefined, `second approve succeeded: ${second.err}`);
    t.match(second.out, /# nothing changed — nothing to commit/);
    const commits = execFileSync('git', ['rev-list', '--count', 'HEAD'], {
        cwd: repo.dir,
        encoding: 'utf8',
    }).trim();
    t.equal(commits, '2', 'nothing new is committed on the second run');
    t.end();
});

test('plan approve --no-commit publishes without committing and --dry-run writes nothing', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo(APPROVE_PLAN);
    t.teardown(repo.restore);
    initGit(repo.dir);

    const dry = await capture(() =>
        plan(['approve', 'demo', '--no-issue', '--no-slack', '--no-rationale', '--dry-run']),
    );
    t.equal(dry.code, undefined, `dry run succeeded: ${dry.err}`);
    t.match(dry.out, /would commit "plan: demo #42"/);
    t.match(read(repo.file), /^status: draft$/m, 'dry run leaves the draft untouched');
    t.notOk(existsSync(join(repo.dir, '.github/memory/todo.md')), 'and creates no memory');

    const noCommit = await capture(() =>
        plan(['approve', 'demo', '--no-issue', '--no-slack', '--no-rationale', '--no-commit']),
    );
    t.equal(noCommit.code, undefined, `no-commit succeeded: ${noCommit.err}`);
    t.match(read(repo.file), /^status: approved$/m, 'init ran');
    t.ok(existsSync(join(repo.dir, '.github/memory/todo.md')), 'memory entries exist');
    const commits = execFileSync('git', ['rev-list', '--count', 'HEAD'], {
        cwd: repo.dir,
        encoding: 'utf8',
    }).trim();
    t.equal(commits, '1', 'but nothing was committed');
    t.end();
});


test('plan claim, release and sync update the channel title as the state changes', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const planText = `---
slug: demo
title: Demo plan
tracker: blong-ticket
ticketId: 01ARZ3NDEKTSV4RRFFQ69G5FAV
platform: slack
account: blong-bot
conversationId: C-title
ticketState: backlog
---

# Demo plan

## Work breakdown

- [ ] One · area: docs
`;
    const repo = tempRepo(planText);
    t.teardown(repo.restore);
    let ticketState = 'backlog';
    const ticketCalls: Array<{method: string; payload: Record<string, unknown>}> = [];
    setTicketCall(async args => {
        const method = args[0]!;
        const payload = JSON.parse(args[1]!) as Record<string, unknown>;
        ticketCalls.push({method, payload});
        if (method === 'ticket.ticket.get')
            return {
                ticket: {
                    ticketId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
                    stateId: ticketState,
                    externalUrl: 'https://github.com/feasibleone/blong/issues/42',
                },
                tag: [],
                assignee: [],
            };
        if (method === 'ticket.ticket.edit' && payload.patch) {
            const patch = payload.patch as Record<string, unknown>;
            if (patch.stateId) ticketState = String(patch.stateId);
        }
        return {
            ticket: {
                ticketId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
                stateId: ticketState,
                externalUrl: 'https://github.com/feasibleone/blong/issues/42',
            },
        };
    });
    const titles: Array<Record<string, unknown>> = [];
    setTitleCallRunner(async args => {
        titles.push(JSON.parse(String(args[1])) as Record<string, unknown>);
        return {conversationId: 'C-title', purpose: 'ok'};
    });
    t.teardown(() => {
        setTicketCall(undefined);
        setTitleCallRunner(noopTitleRunner);
    });

    const claimed = await capture(() => plan(['claim', 'demo']));
    t.equal(claimed.code, undefined, `claim succeeded: ${claimed.err}`);
    t.equal(titles.at(-1)?.purpose, '⚙️ Demo plan', 'claim shows the work in progress');
    t.match(read(repo.file), /^ticketState: inProgress$/m, 'and records the state it set');

    const released = await capture(() => plan(['release', 'demo', '--force']));
    t.equal(released.code, undefined, `release succeeded: ${released.err}`);
    t.equal(titles.at(-1)?.purpose, '⚙️ Demo plan', 'a forced release keeps the work in progress');

    // A sync that finds the ticket moved elsewhere rewrites the title for the new state.
    writeFileSync(repo.file, read(repo.file).replace('ticketState: inProgress', 'ticketState: todo'));
    ticketState = 'review';
    const synced = await capture(() => plan(['sync', 'demo']));
    t.equal(synced.code, undefined, `sync succeeded: ${synced.err}`);
    t.equal(titles.at(-1)?.purpose, '👀 Demo plan', 'sync follows a changed ticket state');
    t.match(read(repo.file), /^ticketState: review$/m, 'and records the observed state');
    t.end();
});
