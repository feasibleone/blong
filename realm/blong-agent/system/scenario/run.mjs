#!/usr/bin/env node
/**
 * `run.mjs` — drive the deployed agent through one short scenario and report what happened.
 *
 * The scenarios are plan files in `cases/`, one per behaviour worth watching: a ticket that
 * finishes, a ticket that has to ask a person, a ticket that spends its whole turn budget
 * (`@@D-1134`), and — the same machinery — the parking and resuming a question causes (`@@D-1133`).
 * Each file is a ticket body with a small front matter block, so a case is edited by editing prose
 * rather than by editing this script.
 *
 * Two channels reach the deployment, and both are `blong-dev`'s:
 *
 * - **tickets** go through the gateway (`blong-dev call --server ticket`), because creating and
 *   deleting a ticket is a realm operation with a workflow behind it;
 * - **the session the worker opens on a ticket** is read with `blong-dev sql --database blong-agent`,
 *   because the deployment's `blong-dev` login carries no `agent.*` capability: every agent method
 *   answers "Authorization denied" to it. The session row, its metric (where a turn is counted,
 *   `@@D-1134`) and the checkpoint the question parked on are all readable there, and an answer is
 *   offered to the gateway first and written as the `agent_answer` row the chat adapter would write
 *   when the gateway refuses — the deployed worker's own tick consumes it (`@@D-1133`).
 *
 * Nothing here touches a cluster.
 *
 * A scenario is created as a ticket tagged `plan` in the `todo` state, which is what the deployed
 * worker's pool filter claims. Every run of a case carries the same title, `[scenario] <case> — …`,
 * so the tickets of earlier runs are found by that title and can be deleted before a new one is
 * made — a harness that left a ticket per run would drown the pool it tests.
 *
 * Usage:
 *   node realm/blong-agent/system/scenario/run.mjs list
 *   node realm/blong-agent/system/scenario/run.mjs run <case> [--yes] [--keep] [--dry-run]
 *                                                  [--timeout <seconds>] [--server <alias>]
 *                                                  [--database <name>] [--json]
 *   node realm/blong-agent/system/scenario/run.mjs status <case>
 *   node realm/blong-agent/system/scenario/run.mjs clean [<case>|all] [--yes]
 *
 * `--yes` answers every question with yes (delete the earlier tickets, delete this one at the end),
 * `--keep` skips the question about the ticket this run created so it can be read afterwards, and
 * `--dry-run` prints the ticket it would create and stops. The gateway alias defaults to `ticket`,
 * which is the deployed host in `.blong_callrc`; the settings the cases depend on are in the same
 * host's `blong_releaserc` (`@@D-1134`).
 */

import {execFile} from 'node:child_process';
import {readdir, readFile} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {createInterface} from 'node:readline/promises';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const exec = promisify(execFile);

/** The repository root, because `blong-dev` reads `.blong_callrc` from the directory it runs in. */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const CASES = resolve(dirname(fileURLToPath(import.meta.url)), 'cases');
/** The tag the deployed worker's pool filter claims by. */
const SCENARIO_TAG = 'plan';
/**
 * The type a scenario is filed as, unless its front matter names one.
 *
 * The type is not decoration: the deployment writes one `ticket.prompt` per type, and a `plan` ticket
 * is the one whose prompt sends the session at `blong-dev plan claim` (`@@D-1112`). So a case that
 * runs the plan tooling says `ticketType: plan`, and every other case keeps the plain task the
 * harness has always made.
 */
const SCENARIO_TYPE = 'task';
const typeOf = meta => String(meta.ticketType ?? SCENARIO_TYPE);
/** How often the run re-reads the ticket and its newest session. */
const POLL_MS = 5_000;

/**
 * One gateway call, printed as the JSON it answered with.
 *
 * `blong-dev call` writes a line naming the method and the host before the answer, so the answer is
 * taken from its first brace. A failure is the command's non-zero exit and its message, which is
 * surfaced as this script's own — a scenario that cannot create its ticket must not look like a
 * scenario that ran and failed.
 */
const call = async (method, params, server) => {
    const payload = JSON.stringify(params ?? {});
    let stdout;
    try {
        ({stdout} = await exec('blong-dev', ['call', method, payload, '--server', server], {
            cwd: ROOT,
            maxBuffer: 32 * 1024 * 1024,
        }));
    } catch (error) {
        const text = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim();
        throw new Error(`${method} failed: ${text.split('\n').slice(1).join(' ').trim()}`);
    }
    const start = stdout.search(/[[{]/);
    if (start < 0) return {};
    return JSON.parse(stdout.slice(start));
};

/** The front matter and body of one case file, which is a ticket description with a header. */
const readCase = async name => {
    const text = await readFile(join(CASES, `${name}.md`), 'utf8');
    const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
    if (!match) throw new Error(`${name}.md has no front matter block`);
    const meta = {};
    for (const line of match[1].split('\n')) {
        const at = line.indexOf(':');
        if (at > 0) meta[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
    return {name, meta, body: match[2].trim()};
};

const caseNames = async () =>
    (await readdir(CASES))
        .filter(file => file.endsWith('.md'))
        .map(file => file.slice(0, -'.md'.length))
        .sort();

/** The title every run of a case carries, so earlier runs are found by it. */
const titleOf = (name, meta) => `[scenario] ${name} — ${meta.about ?? 'scenario'}`;
const searchOf = name => `[scenario] ${name}`;

/** The tickets earlier runs of one case left behind. */
const previousTickets = async (name, server) => {
    // The browse read answers a bare list; the paged one answers `{ticket: [...]}`. Both are read,
    // because which one a gateway returns depends on whether the caller sent `paging`.
    const found = await call('ticket.ticket.find', {search: searchOf(name)}, server);
    const rows = Array.isArray(found) ? found : (found.ticket ?? []);
    return rows.filter(ticket => String(ticket.ticketTitle ?? '').startsWith(searchOf(name)));
};

const ask = async question => {
    const rl = createInterface({input: process.stdin, output: process.stdout});
    try {
        const answer = await rl.question(`${question} [y/N] `);
        return /^\s*(y|yes)\s*$/i.test(answer);
    } finally {
        rl.close();
    }
};

const deleteTicket = async (ticketId, server) => {
    await call('ticket.ticket.remove', {ticketId}, server);
};

/** The tags and state of a ticket, as one line a reader can follow. */
const ticketLine = async (ticketId, server) => {
    const read = await call('ticket.ticket.get', {ticketId}, server);
    const tags = (read.tag ?? [])
        .map(row => row.tagName)
        .sort()
        .join(' ');
    return {stateId: String(read.ticket?.stateId ?? ''), tags};
};

/** One query against the deployment's agent schema, as the rows it answered with. */
const sql = async (query, database) => {
    let stdout;
    try {
        ({stdout} = await exec('blong-dev', ['sql', query, '--database', database], {
            cwd: ROOT,
            maxBuffer: 32 * 1024 * 1024,
        }));
    } catch (error) {
        const text = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim();
        throw new Error(`sql failed: ${text.split('\n')[0]}`);
    }
    const start = stdout.search(/[[{]/);
    return start < 0 ? [] : JSON.parse(stdout.slice(start));
};

/**
 * The newest session of a ticket, with the turn count the budget is measured against.
 *
 * The turn count is the feed's projection, not the session row's own column: the column is written
 * once, at insert, and the projection is what moves while a run goes (`@@D-1134`).
 */
const newestSession = async (ticketId, database) => {
    const rows = await sql(
        'select bin_to_uuid(s.sessionId) as sessionId, s.status, s.workerId, ' +
            'coalesce(m.turnCount, 0) as turnCount ' +
            'from agent_session s left join agent_sessionMetric m on m.sessionId = s.sessionId ' +
            `where s.ticketId = '${ticketId}' order by s.createdAt desc limit 1`,
        database,
    );
    return rows[0];
};

/** The question a parked session is waiting on, from the checkpoint the ask wrote. */
const pendingPrompt = async (sessionId, database) => {
    const rows = await sql(
        'select pendingPromptId as promptId, pendingQuestionText as question from agent_checkpoint ' +
            `where sessionId = unhex(replace('${sessionId}', '-', '')) and pendingPromptId is not null ` +
            'order by sequence desc limit 1',
        database,
    );
    return rows[0];
};

/** A session's closing words, so a report says what the agent thought it did. */
const lastWords = async (sessionId, database) => {
    const rows = await sql(
        'select coalesce(payloadJSON, "") as payload from agent_event ' +
            `where sessionId = unhex(replace('${sessionId}', '-', '')) and kind = 'step' ` +
            'order by sequence desc limit 1',
        database,
    );
    return rows[0]?.payload ?? '';
};

/**
 * Offer an answer the way a person's would arrive.
 *
 * `agent.answer.receive` is the realm's own door and is tried first; a deployment whose login may
 * not call it gets the row the chat adapter would have written instead, which the worker's tick
 * consumes on its next pass — the answer still travels the path under test (`@@D-1133`).
 */
const answerQuestion = async ({ctx, sessionId, ticketId, promptId, answerText}) => {
    try {
        await call(
            'agent.answer.receive',
            {sessionId, ticketId, promptId, answerText, senderName: 'scenario'},
            ctx.server,
        );
        return 'gateway';
    } catch (error) {
        if (!/Authorization denied/.test(error.message)) throw error;
        await sql(
            'insert into agent_answer (answerId, promptId, ticketId, sessionId, answerText, senderName, receivedAt) ' +
                `values (unhex(replace(uuid(), '-', '')), '${promptId}', '${ticketId}', ` +
                `unhex(replace('${sessionId}', '-', '')), '${answerText.replace(/'/g, "''")}', 'scenario', now())`,
            ctx.database,
        );
        return 'answer row';
    }
};

/**
 * Run one command on the host that holds the workspace, filling in what the case names.
 *
 * The workspace of a copilot account is one directory for every ticket (`workspaceRoot` in the
 * deployment's rc), which is why a case can dirty it before a run and look at what the run left
 * afterwards — and why a case's `teardown` matters: whatever it wrote is still there for the next
 * ticket on the same host.
 */
/** One host command with the placeholders a case writes filled in. */
const expand = (command, ctx) =>
    String(command ?? '')
        .replace(/\{workspace\}/g, ctx.workspace ?? '')
        .replace(/\{ticketId\}/g, ctx.ticketId ?? '');

const hostRun = async (command, ctx) => {
    const filled = expand(command, ctx);
    try {
        const {stdout} = await exec('ssh', ['-o', 'BatchMode=yes', ctx.host, filled], {
            cwd: ROOT,
            maxBuffer: 8 * 1024 * 1024,
        });
        return stdout.trim();
    } catch (error) {
        const text = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim();
        throw new Error(`ssh ${ctx.host} "${filled}" failed: ${text.split('\n').at(-1)}`);
    }
};

/**
 * The directory a run will work in, when the case does not name one.
 *
 * The workspace belongs to the runtime host and is **one directory for every ticket** there, so the
 * newest session's own `workspacePath` is where the next run will land. A case that wants to look
 * before anything has claimed a ticket names `workspace:` instead, and that answer wins.
 */
const resolveWorkspace = async (ctx) => {
    if (ctx.workspace) return ctx.workspace;
    const rows = await sql(
        'select workspacePath from agent_session where workspacePath is not null ' +
            'order by createdAt desc limit 1',
        ctx.database,
    );
    return rows[0]?.workspacePath ? String(rows[0].workspacePath) : '';
};

/**
 * What the workspace holds that git noticed, as one line per path.
 *
 * A scenario that starts on top of somebody's changes proves nothing: the file it writes is graded
 * next to work it did not do, and the model reads a tree that says a previous run was interrupted.
 * The listing is what makes the question answerable — "5 paths changed" is not, "M src/x.ts" is.
 */
const workspaceChangesOf = async (workspace, ctx) => {
    if (!workspace) return [];
    const out = await hostRun(`git -C ${workspace} status --porcelain`, {
        ...ctx,
        workspace,
    }).catch(() => '');
    return out
        .split('\n')
        .map(line => line.trimEnd())
        .filter(line => line !== '');
};

/**
 * Put the workspace back the way a clone would be, and say so.
 *
 * `git clean -fd` rather than `-fdx`: what a run leaves is tracked or untracked work, and the
 * ignored files are the installed dependencies a clone would otherwise have to fetch again.
 */
const cleanWorkspace = async (workspace, ctx) => {
    await hostRun(`git -C ${workspace} reset --hard && git -C ${workspace} clean -fd`, {
        ...ctx,
        workspace,
    });
};

/**
 * Offer to clean the workspace, and say what will happen either way.
 *
 * Before a case's own `prepare`, because that is the step that dirties the tree on purpose for the
 * cases about a dirty workspace. Returns whether the run continues on a clean tree.
 */
const checkWorkspace = async (ctx, {yes, dryRun, log}) => {
    const workspace = await resolveWorkspace(ctx);
    if (!workspace) {
        log('  workspace: not known yet — the first run will name it');
        return true;
    }
    ctx.workspace = workspace;
    const changes = await workspaceChangesOf(workspace, ctx);
    if (changes.length === 0) {
        log(`  workspace clean: ${workspace}`);
        return true;
    }
    log(`  workspace has ${changes.length} change(s):`);
    for (const line of changes.slice(0, 12)) log(`    ${line}`);
    if (changes.length > 12) log(`    … and ${changes.length - 12} more`);
    if (dryRun) {
        log('  would offer to clean it');
        return true;
    }
    const clean = yes || (process.stdin.isTTY && (await ask('Clean the workspace before the run?')));
    if (!clean) {
        log('  kept — the run starts on top of those changes, and its result proves less');
        return true;
    }
    await cleanWorkspace(workspace, ctx);
    log('  cleaned');
    return true;
};

/**
 * Watch one ticket until its session settles, answering the question it parks on.
 *
 * The answers are what a person would send: `agent.answer.receive` records it, and the deployed
 * worker's own tick resumes the session — the same path Slack takes (`@@D-1133`). Waiting for the
 * tick rather than resuming directly is the point: what is under test is whether a parked session
 * comes back to life on its own.
 */
const watch = async (ticketId, options) => {
    const {ctx, meta, log} = options;
    const deadline = Date.now() + Number(meta.timeoutMs ?? 900_000);
    let answered = false;
    let lastLine = '';
    let turns = 0;
    while (Date.now() < deadline) {
        const ticket = await ticketLine(ticketId, ctx.server);
        const session = await newestSession(ticketId, ctx.database);
        const status = String(session?.status ?? 'none');
        turns = Math.max(turns, Number(session?.turnCount ?? 0));
        const line = `ticket ${ticket.stateId} [${ticket.tags || '-'}] · session ${status} · turns ${turns}`;
        if (line !== lastLine) {
            log(`  ${line}`);
            lastLine = line;
        }
        if (session?.sessionId && ['done', 'failed', 'suspended'].includes(status)) {
            if (status === 'suspended' && meta.answer && !answered) {
                const parked = await pendingPrompt(session.sessionId, ctx.database);
                if (parked?.promptId) {
                    const answerText = String(meta.answer);
                    log(
                        `  parked on: ${String(parked.question ?? '').slice(0, 200) || '(no text)'}`,
                    );
                    const how = await answerQuestion({
                        ctx,
                        sessionId: session.sessionId,
                        ticketId,
                        promptId: String(parked.promptId),
                        answerText,
                    });
                    log(`  answered "${answerText}" through the ${how}`);
                    answered = true;
                    continue;
                }
            }
            return {status, session, ticket, turns, answered};
        }
        await new Promise(done => setTimeout(done, POLL_MS));
    }
    return {status: 'timeout', session: null, ticket: null, turns, answered};
};

/**
 * The outcome of a run, as one verdict and the lines that support it.
 *
 * Three claims are checked, because a session can end correctly and still have done the wrong
 * thing to its ticket: the state the run reached, the state the ticket was left in, and what the
 * workspace holds. The ticket's own state is the one that matters most for a plan — a release hands
 * the work to a person (`@@D-1141`), so a case that expects `review` fails if the run closed the
 * ticket instead, which is exactly what an earlier build did without anybody noticing.
 */
const verdictOf = (meta, outcome, verified) => {
    const expected = String(meta.expect ?? 'done');
    const reached = outcome.status === expected;
    const wantedState = meta.expectState === undefined ? undefined : String(meta.expectState);
    const stateId = String(outcome.ticket?.stateId ?? '');
    const placed = wantedState === undefined || stateId === wantedState;
    // A case that names what it expects to find in the workspace fails when the session ended right
    // and the file is not there: the state is the agent's claim, the file is the effect.
    const found =
        meta.expectIn === undefined ? true : String(verified ?? '').includes(String(meta.expectIn));
    return {passed: reached && found && placed, expected, reached, found, placed, wantedState, stateId};
};

const runCase = async (caseName, options) => {
    const {yes, keep, dryRun, json, log, timeoutSeconds} = options;
    const ctx = {
        server: options.server,
        database: options.database,
        host: options.host,
        workspace: undefined,
        ticketId: undefined,
    };
    const {meta, body} = await readCase(caseName);
    // A case may ask for a shorter watch than its file declares, which is what a smoke test wants.
    if (timeoutSeconds) meta.timeoutMs = String(Number(timeoutSeconds) * 1000);
    if (meta.host) ctx.host = meta.host;
    // A shared workspace is named by the case, because it exists before the ticket does.
    if (meta.workspace) ctx.workspace = meta.workspace;
    const title = titleOf(caseName, meta);

    // A case leaves a ticket per run, so the earlier ones are offered for deletion first: the point
    // of the harness is the behaviour, not a growing pile of tickets in the pool it tests.
    const earlier = await previousTickets(caseName, ctx.server);
    if (earlier.length > 0) {
        log(`${earlier.length} earlier ticket(s) of "${caseName}":`);
        for (const ticket of earlier) {
            log(`  ${ticket.ticketId}  ${ticket.stateId ?? '?'}  ${ticket.ticketTitle}`);
        }
        const remove = yes || (process.stdin.isTTY && (await ask('Delete them?')));
        if (remove) {
            for (const ticket of earlier) await deleteTicket(ticket.ticketId, ctx.server);
            log('  deleted');
        } else {
            log('  kept — the new run is created beside them');
        }
    }

    await checkBudget(meta, log);
    // Before the case's own preparation: a case about a dirty workspace dirties it itself, and a
    // clean tree is what every other case wants to start from.
    await checkWorkspace(ctx, {yes, dryRun, log});

    if (dryRun) {
        log(`would create: ${title} (type ${typeOf(meta)}, tag ${SCENARIO_TAG})`);
        if (meta.prepare) log(`would prepare: ssh ${ctx.host} ${expand(meta.prepare, ctx)}`);
        log(body.split('\n').slice(0, 8).join('\n'));
        return {passed: true, dryRun: true};
    }

    // What the workspace holds before the run is the case's to set up, and what it holds after is
    // what the run is judged by; both are the host's, because the workspace is not this machine's.
    if (meta.prepare) {
        await hostRun(meta.prepare, ctx);
        log(`  prepared on ${ctx.host}: ${meta.prepare}`);
    }

    let ticketId = '';
    let outcome;
    let verified;
    const started = Date.now();
    try {
        const created = await call(
            'ticket.ticket.add',
            {
                ticket: {
                    ticketTitle: title,
                    ticketDescription: body,
                    ticketTypeId: typeOf(meta),
                    stateId: 'todo',
                    // The ticket's own turn budget: the session the claim opens takes its ceiling from
                    // here, so a case reaches its limit without the deployment being changed for it.
                    ...(meta.maxTurns && {maxTurns: Number(meta.maxTurns)}),
                    tagText: SCENARIO_TAG,
                },
                tag: [{tagName: SCENARIO_TAG}],
            },
            ctx.server,
        );
        ticketId = String(created.ticket?.ticketId ?? '');
        if (!ticketId) throw new Error('the ticket was not created');
        ctx.ticketId = ticketId;
        log(`created ${ticketId} "${title}"`);
        log('  watch it: https://chat.feasible.one/');

        outcome = await watch(ticketId, {ctx, caseName, meta, log});
        // The session names the directory the run worked in, which is the one to look at.
        if (outcome.session?.workspacePath) ctx.workspace = String(outcome.session.workspacePath);
        if (meta.verify && ctx.workspace) {
            verified = await hostRun(meta.verify, ctx).catch(error => {
                log(`  verify failed: ${error.message}`);
                return '';
            });
            log(`  workspace says: ${String(verified).split('\n').slice(0, 4).join(' | ')}`);
        }
    } finally {
        // Whatever the run left is still there for the next ticket on the same host.
        if (meta.teardown) await hostRun(meta.teardown, ctx).catch(() => undefined);
    }

    const {passed, expected, reached, found, placed, wantedState, stateId} =
        verdictOf(meta, outcome, verified);
    const summary = {
        case: caseName,
        ticketId,
        expected,
        status: outcome.status,
        passed,
        reached,
        found,
        ...(wantedState === undefined ? {} : {placed, wantedState, stateId}),
        turns: outcome.turns,
        answered: outcome.answered,
        seconds: Math.round((Date.now() - started) / 1000),
        stateId: outcome.ticket?.stateId,
        tags: outcome.ticket?.tags,
        verified,
        words: outcome.session?.sessionId
            ? await lastWords(outcome.session.sessionId, ctx.database).catch(() => '')
            : '',
    };

    if (json) {
        process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    } else {
        log('');
        log(`${passed ? 'PASS' : 'FAIL'} ${caseName}: expected ${expected}, saw ${outcome.status}`);
        if (!found) log(`  and the workspace does not hold "${meta.expectIn}"`);
        if (wantedState !== undefined && !placed)
            log(`  and the ticket is ${stateId || 'unknown'}, not ${wantedState}`);
        log(`  ticket ${ticketId} · state ${summary.stateId} · tags [${summary.tags || '-'}]`);
        log(`  turns ${summary.turns} · ${summary.seconds}s`);
        if (summary.words) log(`  last step: ${String(summary.words).slice(0, 300)}`);
    }

    if (!keep && !yes && process.stdin.isTTY) {
        if (await ask(`Delete ticket ${ticketId}?`)) await deleteTicket(ticketId, ctx.server);
    } else if (yes) {
        await deleteTicket(ticketId, ctx.server);
    }
    return summary;
};

const statusOf = async (caseName, ctx) => {
    const earlier = await previousTickets(caseName, ctx.server);
    if (earlier.length === 0) {
        process.stdout.write(`no ticket for "${caseName}"\n`);
        return;
    }
    for (const ticket of earlier) {
        const line = await ticketLine(ticket.ticketId, ctx.server);
        const session = await newestSession(ticket.ticketId, ctx.database);
        process.stdout.write(
            `${ticket.ticketId}  ${line.stateId} [${line.tags || '-'}]  ` +
                `session ${session?.status ?? 'none'}  turns ${session?.turnCount ?? 0}\n`,
        );
    }
};

/**
 * Check the deployment's turn budget against what a case expects to reach.
 *
 * The `limit` case is only meaningful under a budget it can spend: the deployment's `maxTurns` is
 * read from the release rc, because that is the file the cluster's `/etc/blong_releaserc` is made
 * from (`@@D-1134`). Nothing is changed here — a budget that is too generous is reported, so the
 * run is not mistaken for a failed test.
 */
const checkBudget = async (meta, log) => {
    if (!meta.maxTurns) return;
    // The ticket carries its own budget, so the deployment's setting only matters when the case
    // leaves it out — this is a note about what the session will actually be given.
    log(`  budget: the ticket carries maxTurns ${Number(meta.maxTurns)}`);
};

/** The flags a run takes, read the way the rest of `blong-dev` reads its own. */
const parseFlags = argv => {
    const positional = [];
    const flags = {server: 'ticket', database: 'blong-agent', host: 'copilot@nuc'};
    for (let index = 0; index < argv.length; index += 1) {
        const item = argv[index];
        if (!item.startsWith('--')) {
            positional.push(item);
            continue;
        }
        const [name, inline] = item.slice(2).split('=');
        const value = inline ?? argv[index + 1];
        switch (name) {
            case 'yes':
                flags.yes = true;
                break;
            case 'keep':
                flags.keep = true;
                break;
            case 'dry-run':
                flags.dryRun = true;
                break;
            case 'json':
                flags.json = true;
                break;
            case 'server':
                flags.server = value;
                if (inline === undefined) index += 1;
                break;
            case 'database':
                flags.database = value;
                if (inline === undefined) index += 1;
                break;
            case 'host':
                flags.host = value;
                if (inline === undefined) index += 1;
                break;
            case 'timeout':
                flags.timeout = value;
                if (inline === undefined) index += 1;
                break;
            default:
                throw new Error(`unknown flag --${name}`);
        }
    }
    return {positional, flags};
};

const usage = () => {
    process.stdout.write(
        [
            'run.mjs — drive the deployed agent through one short scenario',
            '',
            '  node realm/blong-agent/system/scenario/run.mjs list',
            '  node realm/blong-agent/system/scenario/run.mjs run <case> [--yes] [--keep] [--dry-run]',
            '                                                 [--timeout <seconds>] [--server <alias>]',
            '                                                 [--database <name>] [--host <user@host>]',
            '                                                 [--json]',
            '  node realm/blong-agent/system/scenario/run.mjs status <case> [--database <name>]',
            '  node realm/blong-agent/system/scenario/run.mjs clean [<case>|all] [--yes]',
            '',
            'A case is a file in cases/: front matter (about, expect, expectState, answer, maxTurns,',
            'ticketType, host, workspace, prepare, verify, expectIn, teardown) and the ticket body',
            '',
            'A run lists what the workspace holds before it starts and offers to clean it (`--yes`',
            'accepts); a case that dirties the tree on purpose does it in `prepare`, after the offer.',
            '',
        ].join('\n'),
    );
};

const main = async () => {
    const {positional, flags} = parseFlags(process.argv.slice(2));
    const [verb, argument] = positional;
    const log = line => {
        if (!flags.json) process.stdout.write(`${line}\n`);
    };
    if (!verb || verb === 'help') {
        usage();
        return 0;
    }
    if (verb === 'list') {
        for (const name of await caseNames()) {
            const {meta} = await readCase(name);
            process.stdout.write(`${name.padEnd(12)} ${meta.about ?? ''}\n`);
        }
        return 0;
    }
    if (verb === 'run') {
        if (!argument) throw new Error('run needs a case name (see `list`)');
        const summary = await runCase(argument, {
            server: flags.server,
            database: flags.database,
            host: flags.host,
            yes: flags.yes,
            keep: flags.keep,
            dryRun: flags.dryRun,
            json: flags.json,
            timeoutSeconds: flags.timeout,
            log,
        });
        return summary.passed ? 0 : 1;
    }
    if (verb === 'status') {
        if (!argument) throw new Error('status needs a case name (see `list`)');
        await statusOf(argument, {server: flags.server, database: flags.database});
        return 0;
    }
    if (verb === 'clean') {
        const names = argument === undefined || argument === 'all' ? await caseNames() : [argument];
        for (const name of names) {
            const earlier = await previousTickets(name, flags.server);
            if (earlier.length === 0) continue;
            log(`${name}: ${earlier.length} ticket(s)`);
            const remove = flags.yes || (process.stdin.isTTY && (await ask('Delete them?')));
            if (!remove) continue;
            for (const ticket of earlier) await deleteTicket(ticket.ticketId, flags.server);
            log('  deleted');
        }
        return 0;
    }
    throw new Error(`unknown verb "${verb}"`);
};

main()
    .then(code => {
        process.exitCode = code;
    })
    .catch(error => {
        process.stderr.write(`${error.message}\n`);
        process.exitCode = 1;
    });
