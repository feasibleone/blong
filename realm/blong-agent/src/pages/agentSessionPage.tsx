/* eslint-disable @eslint-react/no-array-index-key -- the lists below are one render of a value that
   never reorders: a message's blocks, a table's cells, a line of code's tokens. A key derived from
   the item would be the same string at every position of a table row, which is a worse key than the
   position it replaces. */
/**
 * agentSessionPage.tsx — the session transcript and the widget the model pages embed (`@@D-1054`).
 *
 * The session screens themselves are generated: `meta/model/agentSessionModel.ts` declares the
 * browse, new and open pages, and the browse page's table is the list this file used to draw by
 * hand. What a table cannot draw is the conversation, so this module exports the two halves the
 * model's New/Open cards mount:
 *
 * - `AgentTranscript` — the watch stream, reduced to sections and drawn as the conversation it is;
 * - `AgentSessionChat` — the transcript plus the composer under it, which starts a session from a
 *   person's own prompt and continues one with a follow-up.
 *
 * Both read the routes the realm already publishes — `agent.session.watch` for the transcript and
 * `agent.session.get` for the bar's first paint — so nothing here knows whether the session came
 * from a ticket, a chat channel or the composer.
 *
 * The markdown itself is `@feasibleone/blong-browser`'s `Markdown` (`@@D-1082`): a session's answer
 * and a ticket's comment are the same text to the same reader, so they are one component, and this
 * page keeps only the class prefix that makes its own stylesheet apply.
 */
import {
    ActionButton,
    highlightLines,
    languageLabel,
    Markdown,
    useBlong,
    type ICodeToken,
} from '@feasibleone/blong-browser';
import {chatChannelUrl} from '@feasibleone/blong/chat';
import React, {useEffect, useMemo, useRef, useState} from 'react';

import './agentSession/agentSession.css';

import {
    sessionHeaderMerge,
    sessionHeaderOf,
    sessionToolsOf,
} from './agentSession/sessionMetrics.js';
import {
    sessionEventsMerge,
    sessionEventsRecorded,
    sessionSectionsOf,
    type ISessionEvent,
    type ISessionSection,
    type ISessionToolDetail,
} from './agentSession/sessionSections.js';
import {
    elapsedOf,
    isSlow,
    languageOfPath,
    sessionRowsOf,
    toolKindOf,
    toolStatsOf,
    type SessionRow,
} from './agentSession/toolGrouping.js';

/**
 * How long a call or a run took (`@@T-827`).
 *
 * A time under a second is not drawn at all, and a slow one is marked so the eye finds it: a
 * transcript full of `0 ms` says nothing about which command is the expensive one.
 */
function Elapsed({ms}: {ms: number | undefined}): React.ReactElement | null {
    const label = elapsedOf(ms);
    if (label === '') return null;
    return (
        <span
            className="agent-section-time"
            data-slow={isSlow(ms) ? 'yes' : undefined}
            title={ms === undefined ? undefined : `${ms} ms`}
        >
            {label}
        </span>
    );
}

/** The handler proxy, typed for a two-argument call. */
type ICall = (params: object, meta: object) => Promise<unknown>;

/** One row of `agent.session.find`. */
interface ISessionRow {
    sessionId: string;
    ticketTitle?: string;
    ticketId?: string;
    /** The conversation a chat session answers in: `platform:account:conversationId`. */
    channelKey?: string;
    /** How the session was opened: a ticket, a chat channel, a person's prompt, an issue. */
    source?: string;
    status?: string;
    workerId?: string;
    personaId?: string;
    modelName?: string;
    /** The directory the session works in, so a tool's absolute path can be shown relative to it. */
    workspacePath?: string;
    /** The plan this session published, recorded by `agent.session.link`. */
    planSlug?: string;
    /** The ticket the plan became, when the ticket realm tracks it. */
    planTicketId?: string;
    /** Where the plan is read: its issue, or the ticket's page. */
    planUrl?: string;
    turnCount?: number;
    lastActivityAt?: string;
    updatedAt?: string;
    metric?: {
        turnCount?: number;
        messageTokens?: number;
        toolCount?: number;
        /** The per-tool fold, as the column carries it: an object or the JSON it was stored as. */
        tools?: unknown;
        lastEventAt?: number | string | null;
    };
}

/**
 * How long a running session may go without moving before the page calls it stalled.
 *
 * The worker's busy window defaults to five minutes and a live run touches the row every heartbeat, so
 * a row untouched for this long belongs to a process that is gone. The prompt route uses the same
 * window to take a stale run over, which is what makes sending a prompt here work.
 */
const STALE_RUN_MS = 5 * 60_000;

const isActiveStatus = (status: string | undefined): boolean =>
    status === 'running' || status === 'claimed' || status === 'awaiting';

const staleRunOf = (
    row: {status?: string; updatedAt?: string; lastActivityAt?: string} | undefined,
): boolean => {
    if (!row || !isActiveStatus(row.status)) return false;
    const at = Date.parse(String(row.lastActivityAt ?? row.updatedAt ?? ''));
    return Number.isFinite(at) && Date.now() - at >= STALE_RUN_MS;
};

/** One frame of `agent.session.watch`. */
interface IFeedFrame {
    partition?: number;
    offset?: number;
    last?: string;
    size?: number;
    events?: ISessionEvent[];
    reachedStart?: boolean;
}

/**
 * What a section is, in the vocabulary a chat component speaks.
 *
 * CopilotKit's message view renders by `role` — `assistant`, `reasoning`, `activity` — and the page
 * carries the same words on each section so a later move to a ready component is a mapping rather
 * than a rewrite. `tool` is this realm's own role: a tool call is not a message, and the view groups
 * runs of them (`@@D-1009`).
 */
const ROLES: Record<ISessionSection['kind'], string> = {
    message: 'assistant',
    reasoning: 'reasoning',
    prompt: 'user',
    tool: 'tool',
    note: 'activity',
};

/** The icon a section's kind is drawn with. */
const ICONS: Record<ISessionSection['kind'], string> = {
    reasoning: 'pi pi-sparkles',
    message: 'pi pi-comment',
    prompt: 'pi pi-user',
    tool: 'pi pi-wrench',
    note: 'pi pi-info-circle',
};

const since = (at: string | undefined): string => {
    if (!at) return '—';
    const then = Date.parse(at);
    if (!Number.isFinite(then)) return '—';
    const seconds = Math.max(0, Math.round((Date.now() - then) / 1000));
    if (seconds < 60) return `${seconds}s ago`;
    if (seconds < 3_600) return `${Math.round(seconds / 60)}m ago`;
    if (seconds < 86_400) return `${Math.round(seconds / 3_600)}h ago`;
    return `${Math.round(seconds / 86_400)}d ago`;
};

/**
 * One line of a section, for its collapsed header: what is inside, without opening it.
 *
 * A tool's arguments are JSON, and the JSON a person wants to read is the command inside it — the
 * braces are the shape of the record, not the thing the tool was asked to do. A note's title already
 * says what it is, so it summarises as nothing rather than as its own payload.
 *
 * A path under the session's own workspace is shown relative to it: a remote run reports
 * `/var/lib/blong/workspaces/ping.py`, and every row of that session would repeat the prefix the
 * header already implies (`@@T-820`).
 */
const summaryOf = (section: ISessionSection, workspace?: string): string => {
    if (section.kind === 'note') return '';
    if (section.kind === 'tool') {
        // The detail is the payload read once, so a command or a path is named from the field that
        // holds it rather than by matching a regex against the JSON (`@@T-824`).
        const detail = section.detail;
        const named = detail?.command ?? detail?.path ?? detail?.question;
        if (named !== undefined) return within(named, workspace);
        const args = section.args ?? '';
        const command = /"(?:command|cmd|path|query)"\s*:\s*"([^"]+)"/.exec(args)?.[1];
        if (command !== undefined) return within(command, workspace);
        return args.replace(/\s+/g, ' ').trim().slice(0, 160);
    }
    const source = section.result ?? section.text;
    const first = (source ?? '').split('\n').find(line => line.trim() !== '') ?? '';
    return first.trim().slice(0, 160);
};

/** A path inside the session's workspace, named from the workspace down. */
const within = (path: string, workspace: string | undefined): string => {
    if (workspace === undefined || workspace === '') return path;
    const prefix = workspace.endsWith('/') ? workspace : `${workspace}/`;
    return path.startsWith(prefix) ? path.slice(prefix.length) : path;
};

/** One coloured line of code, as the tokens the highlighter produced for it. */
function CodeLine({tokens}: {tokens: ICodeToken[]}): React.ReactElement {
    return (
        <code>
            {tokens.map((token, index) => (
                <span
                    className={`tok-${token.kind}`}
                    key={index}
                >
                    {token.text}
                </span>
            ))}
        </code>
    );
}

/**
 * A block of code, with its language named where a reader can see it.
 *
 * The fence is highlighted in one call and then cut into lines, not highlighted a line at a time: a
 * comment or a template literal that spans lines is only a comment if the run that coloured it knew
 * the line before, and a page that coloured each line alone lost exactly that (`@@D-1011`). A
 * partial line still renders while the message streams, because the text it renders is the text that
 * arrived.
 */
function CodeBlock({language, text}: {language: string; text: string}): React.ReactElement {
    const label = languageLabel(language);
    const lines = useMemo(() => highlightLines(label, text), [label, text]);
    return (
        <pre
            className="agent-code"
            data-language={label}
        >
            {lines.map((tokens, index) => (
                <React.Fragment key={index}>
                    {index > 0 && '\n'}
                    <CodeLine tokens={tokens} />
                </React.Fragment>
            ))}
        </pre>
    );
}

/**
 * A message, with its fences read as what they are (`@@D-1082`).
 *
 * The reader is `@feasibleone/blong-browser`'s now: this page and a ticket comment draw the same
 * markdown, so the parsing, the highlighter and the diagram are one component. `agent` is the class
 * prefix, which is what keeps this page's stylesheet and its `pre.agent-code` selectors matching.
 */
function Message({text}: {text: string}): React.ReactElement {
    return (
        <Markdown
            className="agent-message"
            classPrefix="agent"
            text={text}
        />
    );
}

/**
 * A change's line counts, coloured the way a diff colours them (`@@D-1058`).
 *
 * `toolStatsOf` answers a sentence for every kind of call, and the one it answers for an edit is two
 * numbers a reader scans for: green for what was added, red for what was removed.
 */
function SplitStat({text}: {text: string}): React.ReactElement | null {
    if (text === '') return null;
    const match = /^\+(\d+)\s+−(\d+)$/.exec(text.trim());
    if (!match) return <span className="agent-tools-row-stats">{text}</span>;
    return (
        <span className="agent-tools-row-stats">
            <span className="agent-stat-add">+{match[1]}</span>{' '}
            <span className="agent-stat-del">−{match[2]}</span>
        </span>
    );
}

/** What a run of calls changed together, summed from what each call said it changed. */
const changeOf = (calls: readonly ISessionSection[]): {added: number; removed: number} => {
    let added = 0;
    let removed = 0;
    for (const call of calls) {
        const match = /^\+(\d+)\s+−(\d+)$/.exec(toolStatsOf(call.title, call.detail).trim());
        if (!match) continue;
        added += Number(match[1]);
        removed += Number(match[2]);
    }
    return {added, removed};
};

/**
 * One event of the transcript.
 *
 * The header is the control: a caret that turns, the kind's icon, what the section is and — while it
 * is folded — the first line of what it holds, so a reader can decide whether to open it. A message
 * has no caret: it is the answer, and it is always shown.
 */
function Section({
    section,
    open,
    onToggle,
    latest,
    workspace,
}: {
    section: ISessionSection;
    open: boolean;
    onToggle: () => void;
    latest: boolean;
    /** The directory the session works in, so a tool's path is shown from the workspace down. */
    workspace?: string;
}): React.ReactElement {
    // A message is the answer and a note is the thing a person has to act on — a question, a state —
    // so both are always shown. A tool and a reasoning block are the working out, and their header is
    // the control that folds them.
    const foldable = section.kind !== 'message' && section.kind !== 'note';
    const shown = foldable ? open : true;
    const duration =
        section.kind === 'tool' && section.startedAt !== undefined && section.endedAt !== undefined
            ? section.endedAt - section.startedAt
            : undefined;
    const head =
        section.kind === 'message' ? (
            <div className="agent-section-head">
                <span className="agent-section-label">assistant</span>
            </div>
        ) : (
            <div className="agent-section-head">
                {foldable ? (
                    <i className={`agent-caret pi ${open ? 'pi-angle-down' : 'pi-angle-right'}`} />
                ) : (
                    <span className="agent-caret" />
                )}
                <i className={`agent-icon ${ICONS[section.kind]}`} />
                {/* Thinking is not a section a reader scans for by name: the icon says it, and a
                    heading reading "reasoning" above every thought is noise (`@@T-827`). */}
                {section.kind !== 'reasoning' && (
                    <span className="agent-section-title">{section.title ?? section.kind}</span>
                )}
                {!shown && summaryOf(section, workspace) !== '' && (
                    <span className="agent-section-summary">{summaryOf(section, workspace)}</span>
                )}
                <Elapsed ms={duration} />
            </div>
        );
    return (
        <section
            className={`agent-section agent-section-${section.kind}`}
            data-done={section.done ? 'yes' : 'no'}
            data-interrupt={
                section.kind === 'note' && section.title === 'awaiting' ? 'yes' : undefined
            }
            data-kind={section.kind}
            data-latest={latest ? 'yes' : 'no'}
            data-open={shown ? 'yes' : 'no'}
            data-role={ROLES[section.kind]}
            data-title={section.title}
        >
            {foldable ? (
                <button
                    className="agent-section-head"
                    onClick={onToggle}
                    type="button"
                >
                    <i className={`agent-caret pi ${open ? 'pi-angle-down' : 'pi-angle-right'}`} />
                    <i className={`agent-icon ${ICONS[section.kind]}`} />
                    {section.kind !== 'reasoning' && (
                        <span className="agent-section-title">{section.title ?? section.kind}</span>
                    )}
                    {!open && summaryOf(section, workspace) !== '' && (
                        <span className="agent-section-summary">
                            {summaryOf(section, workspace)}
                        </span>
                    )}
                    <Elapsed ms={duration} />
                </button>
            ) : (
                head
            )}
            {shown && (
                <div className="agent-section-body">
                    {section.args !== undefined && (
                        <CodeBlock
                            language="json"
                            text={section.args}
                        />
                    )}
                    {section.text !== '' &&
                        (section.kind === 'message' || section.kind === 'reasoning' ? (
                            // A reasoning block is markdown too — models write lists and code in
                            // their narration — and a page that drew its asterisks and backticks
                            // literally was showing the source of a paragraph it could render
                            // (`@@D-1058`).
                            <Message text={section.text} />
                        ) : (
                            <p className="agent-section-text">{section.text}</p>
                        ))}
                    {section.result !== undefined && (
                        <CodeBlock
                            language="text"
                            text={section.result}
                        />
                    )}
                </div>
            )}
        </section>
    );
}

/**
 * A run of tool calls, as one row (`@@D-1010`).
 *
 * The header says what the run did and how long it took; opening it shows a row per call, and a row
 * opens to the arguments it was made with and the output it answered with. That is the shape
 * CopilotKit's message view calls a grouped tool-call card, and the reason to have it is that a
 * turn's work is otherwise a wall of near-identical boxes.
 */
function ToolRun({
    run,
    open,
    onToggle,
    latest,
    workspace,
    now,
}: {
    run: Extract<SessionRow, {kind: 'tools'}>;
    open: boolean;
    onToggle: () => void;
    latest: boolean;
    workspace?: string;
    /** The clock a run that has not answered is measured against, which the page ticks. */
    now: number;
}): React.ReactElement {
    const startedAt = run.calls[0]?.startedAt;
    const change = changeOf(run.calls);
    const duration =
        run.done === false && startedAt !== undefined
            ? Math.max(0, now - startedAt)
            : run.durationMs;
    return (
        <section
            className="agent-section agent-tools"
            data-done={run.done ? 'yes' : 'no'}
            data-kind="tools"
            data-latest={latest ? 'yes' : 'no'}
            data-open={open ? 'yes' : 'no'}
            data-role="tool"
        >
            <button
                className="agent-section-head"
                onClick={onToggle}
                type="button"
            >
                <i className={`agent-caret pi ${open ? 'pi-angle-down' : 'pi-angle-right'}`} />
                <i className="agent-icon pi pi-wrench" />
                <span className="agent-section-title">{run.title}</span>
                {!open && (
                    <span className="agent-section-summary">
                        {run.calls
                            .map(call => summaryOf(call, workspace))
                            .filter(Boolean)
                            .join(' · ')}
                    </span>
                )}
                {/* A run of edits says what the whole run changed, not only what its last call did. */}
                <SplitStat
                    text={
                        change.added === 0 && change.removed === 0
                            ? ''
                            : `+${change.added} −${change.removed}`
                    }
                />
                <Elapsed ms={duration} />
            </button>
            {open && (
                <div className="agent-section-body">
                    {run.calls.map(call => (
                        <ToolCallRow
                            call={call}
                            key={call.key}
                            now={now}
                            workspace={workspace}
                        />
                    ))}
                </div>
            )}
        </section>
    );
}

/**
 * Whether the call worked (`@@T-824`, `@@T-827`).
 *
 * A shell's exit code is the answer, and almost every one is zero: a bordered pill reading `✓ 0` on
 * every row was nine-tenths of the marks on the page, so a zero is the tick alone and a failure is
 * the one that keeps its pill and its number.
 */
function ExitPill({detail}: {detail?: ISessionToolDetail}): React.ReactElement | null {
    const code = detail?.exitCode;
    const failed = code !== undefined ? code !== 0 : detail?.success === false;
    const said =
        code !== undefined
            ? String(code)
            : detail?.success === undefined
              ? undefined
              : failed
                ? 'failed'
                : 'ok';
    if (said === undefined) return null;
    return (
        <span
            className={failed ? 'agent-pill agent-exit agent-exit-bad' : 'agent-exit agent-exit-ok'}
            data-exit={code ?? (failed ? 1 : 0)}
            title={code !== undefined ? `exit ${code}` : said}
        >
            {failed ? `✗${code !== undefined ? ` ${said}` : ''}` : '✓'}
        </span>
    );
}

/** A unified diff, coloured by what each line does (`@@T-824`). */
function Diff({text}: {text: string}): React.ReactElement {
    const lines = useMemo(() => text.split('\n'), [text]);
    return (
        <pre className="agent-diff">
            {lines.map((line, index) => {
                const mark = /^\+\+\+|^---/.test(line)
                    ? 'file'
                    : line.startsWith('+')
                      ? 'add'
                      : line.startsWith('-')
                        ? 'del'
                        : line.startsWith('@@')
                          ? 'hunk'
                          : 'context';
                return (
                    <div
                        className={`agent-diff-line agent-diff-${mark}`}
                        key={index}
                    >
                        {line === '' ? '\u00a0' : line}
                    </div>
                );
            })}
        </pre>
    );
}

/** One call inside a run: what it was asked to do, then — opened — what it did. */
function ToolCallRow({
    call,
    workspace,
    latest,
    active,
    now,
    icon,
}: {
    call: ISessionSection;
    workspace?: string;
    /** Whether this is the newest row of the transcript, which is the one that stays open. */
    latest?: boolean;
    /** Whether the session is still running, which is the only time a row opens on its own. */
    active?: boolean;
    /** The clock a call that has not answered is measured against, which the page ticks. */
    now: number;
    /**
     * Whether the row stands on its own and carries the tool icon.
     *
     * A call inside a run sits under a header that already shows the wrench, so repeating it on every
     * row would be one icon per line; a call that *is* the section needs it, or it lines up with
     * nothing (`@@D-1058`).
     */
    icon?: boolean;
}): React.ReactElement {
    // The newest row is shown open *while the session runs* — a call that just started is the only
    // thing happening. Once the run has settled nothing opens by itself: the page then reads as a
    // record, and a record that unfolds a file on open buries the answer a reader came for. The
    // moment a person folds or unfolds a card, their choice wins, which is why the state is
    // "touched" rather than "open".
    const [touched, setTouched] = useState(false);
    const [chosen, setChosen] = useState(false);
    const open = touched ? chosen : latest === true && active === true;
    const detail = call.detail;
    const kind = toolKindOf(call.title);
    const stats = toolStatsOf(call.title, detail);
    // A call that has not answered has no duration to read, so its time is "how long it has been
    // going" — measured against the transcript's clock, which ticks while the run does (`@@D-1056`).
    const duration =
        call.done === false
            ? call.startedAt === undefined
                ? undefined
                : Math.max(0, now - call.startedAt)
            : (call.durationMs ??
              (call.startedAt !== undefined && call.endedAt !== undefined
                  ? call.endedAt - call.startedAt
                  : undefined));
    // A call whose payload the page understood never falls back to its raw result (`@@T-827`): the
    // runtime's answer for a silent command is a JSON envelope, and a reader who asked for
    // `sleep 15` was shown `{"content":"\n", "detailedContent":…}` under it.
    const output = detail === undefined ? (call.result ?? '') : (detail.output ?? '');
    const body =
        kind === 'shell' ? (
            <>
                {detail?.command !== undefined && (
                    <CodeBlock
                        language="bash"
                        text={detail.command}
                    />
                )}
                {output !== '' && (
                    <CodeBlock
                        language="text"
                        text={output}
                    />
                )}
            </>
        ) : kind === 'write' ? (
            detail?.content !== undefined ? (
                <CodeBlock
                    language={languageOfPath(detail.path)}
                    text={detail.content}
                />
            ) : detail?.diff !== undefined ? (
                <Diff text={detail.diff} />
            ) : (
                <>
                    {call.args !== undefined && (
                        <CodeBlock
                            language="json"
                            text={call.args}
                        />
                    )}
                </>
            )
        ) : kind === 'edit' ? (
            detail?.diff !== undefined ? (
                <Diff text={detail.diff} />
            ) : (
                <>
                    {detail?.oldText !== undefined && (
                        <CodeBlock
                            language={languageOfPath(detail.path)}
                            text={detail.oldText}
                        />
                    )}
                    {detail?.newText !== undefined && (
                        <CodeBlock
                            language={languageOfPath(detail.path)}
                            text={detail.newText}
                        />
                    )}
                    {detail?.oldText === undefined && call.args !== undefined && (
                        <CodeBlock
                            language="json"
                            text={call.args}
                        />
                    )}
                </>
            )
        ) : kind === 'read' ? (
            <CodeBlock
                language={languageOfPath(detail?.path)}
                text={detail?.content ?? call.result ?? ''}
            />
        ) : kind === 'ask' ? (
            <>
                {detail?.question !== undefined ? (
                    <p className="agent-ask-question">{detail.question}</p>
                ) : (
                    call.args !== undefined && (
                        <CodeBlock
                            language="json"
                            text={call.args}
                        />
                    )
                )}
                {detail?.options !== undefined && (
                    <div className="agent-ask-options">
                        {detail.options.map(option => (
                            <span
                                className="agent-pill"
                                key={option}
                            >
                                {option}
                            </span>
                        ))}
                    </div>
                )}
                {detail?.answer !== undefined && (
                    <p className="agent-ask-answer">
                        <span className="agent-ask-answer-label">answer</span>
                        {detail.answer}
                    </p>
                )}
            </>
        ) : (
            <>
                {call.args !== undefined && (
                    <CodeBlock
                        language="json"
                        text={call.args}
                    />
                )}
                {call.result !== undefined && (
                    <CodeBlock
                        language="text"
                        text={call.result}
                    />
                )}
            </>
        );
    return (
        <div
            className="agent-tools-row"
            data-done={call.done ? 'yes' : 'no'}
            data-kind={kind}
            data-open={open ? 'yes' : 'no'}
            data-tool={call.title ?? 'tool'}
        >
            <button
                className="agent-tools-row-head"
                onClick={() => {
                    setTouched(true);
                    setChosen(!open);
                }}
                type="button"
            >
                <i className={`agent-caret pi ${open ? 'pi-angle-down' : 'pi-angle-right'}`} />
                {icon === true && <i className="agent-icon pi pi-wrench" />}
                <span className="agent-tools-row-name">{call.title ?? 'tool'}</span>
                <span className="agent-tools-row-command">{summaryOf(call, workspace)}</span>
                <ExitPill detail={detail} />
                {stats !== '' && kind !== 'shell' && <SplitStat text={stats} />}
                <Elapsed ms={duration} />
            </button>
            {open && <div className="agent-tools-row-body">{body}</div>}
        </div>
    );
}

/**
 * The bar: what the session is, and what it has cost (`@@T-800`).
 *
 * One line, at a status bar's size: the title, the state, the host and the model, then the numbers.
 * They are the answer to "is this going well" while the transcript is what a person is reading, so
 * they stay out of its way rather than sitting above it at heading size.
 */
/**
 * The ticket a session works, when it has one.
 *
 * A prompt session stands its own id in the column, and a chat session names its channel's; only a
 * session a ticket opened carries an id that is a ticket (`@@D-1054`).
 */
const ticketOf = (row: ISessionRow | undefined): string | undefined =>
    row?.ticketId &&
    row.ticketId !== row.sessionId &&
    (row.source === 'ticket' || row.source === 'issue')
        ? row.ticketId
        : undefined;

/**
 * The chat channel a session answers in, as its address and the link to it.
 *
 * A chat session is named after the conversation it was opened from — `#<id>` when the realm never
 * learned the channel's name — and a name that cannot be clicked is a dead end for the reader who
 * wants to see what was said around it. Slack's `app_redirect` is what `blong-dev` sends a person
 * too, so a session's link and a plan's channel link open the same place (`@@D-1177`).
 */
const channelOf = (
    row: ISessionRow | undefined,
    identity?: {teamId?: string; url?: string},
): {id: string; href: string} | undefined => {
    const key = row?.channelKey ?? (row?.source === 'chat' ? row?.ticketId : undefined);
    const [platform, , ...rest] = String(key ?? '').split(':');
    const conversationId = rest.join(':');
    if (platform !== 'slack' || conversationId === '') return undefined;
    return {
        id: conversationId,
        // The workspace is what tells a reader signed in to several of them which one to open
        // (`@@D-1252`); without it the client guesses, and a channel of another workspace opens
        // nothing.
        href:
            chatChannelUrl({
                platform,
                conversationId,
                team: identity?.teamId,
                workspaceUrl: identity?.url,
            }) ?? `https://slack.com/app_redirect?channel=${encodeURIComponent(conversationId)}`,
    };
};

/** The account a session's channel runs on, from the key `platform:account:conversationId`. */
const accountOf = (row: ISessionRow | undefined): string => {
    const key = row?.channelKey ?? (row?.source === 'chat' ? row?.ticketId : undefined);
    const [, account] = String(key ?? '').split(':');
    return String(account ?? '').trim();
};

function StatusBar({row, events}: {row: ISessionRow | undefined; events: ISessionEvent[]}) {
    // The clock that makes a running tool's elapsed time move. One tick a second, and only while a
    // tool is out: a bar that re-rendered a settled session would be work nobody asked for.
    const [now, setNow] = useState(() => Date.now());
    const live = useMemo(() => sessionHeaderOf(events, {now}), [events, now]);
    const running = live.runningTool !== undefined;
    useEffect(() => {
        if (!running) return undefined;
        const timer = setInterval(() => setNow(Date.now()), 1_000);
        return () => clearInterval(timer);
    }, [running]);
    /**
     * The Slack workspace the channel belongs to (`@@D-1252`).
     *
     * A deep link without it sends a reader who is signed in to several workspaces to whichever one
     * their client used last, where the channel id means nothing. The workspace is the platform's
     * answer — the account row's `workspace` is this repository's record key, not the workspace's
     * name — so it is asked of the chat realm, which asks Slack once and remembers it.
     */
    const {handler} = useBlong();
    const [identity, setIdentity] = useState<{teamId?: string; url?: string} | undefined>(
        undefined,
    );
    const channelAccount = channelOf(row) === undefined ? '' : accountOf(row);
    useEffect(() => {
        if (channelAccount === '') return undefined;
        let cancelled = false;
        void (async () => {
            try {
                const answer = (await (handler as unknown as Record<string, ICall | undefined>)[
                    'chat.account.identity'
                ]?.({accountAlias: channelAccount}, {})) as
                    | {identity?: {teamId?: string; url?: string}}
                    | undefined;
                if (!cancelled && answer?.identity) setIdentity(answer.identity);
            } catch {
                // The unscoped link is what a single-workspace reader never notices the absence of.
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [channelAccount, handler]);

    const metric = row?.metric;
    const header = sessionHeaderMerge(
        metric && {...metric, tools: sessionToolsOf(metric.tools)},
        live,
    );
    const cells = [
        {label: 'turns', value: String(header.turns)},
        // An em dash is a cell the engine never answered, which is not the same fact as a run that
        // cost nothing (`@@T-820`).
        {label: 'tokens', value: header.tokensReported ? String(header.tokensOut) : '—'},
        {label: 'context', value: header.tokensReported ? String(header.contextLength) : '—'},
        {label: 'tools', value: String(header.tools.reduce((sum, tool) => sum + tool.count, 0))},
        {label: 'tool time', value: elapsedOf(header.toolTotalMs) || '0s'},
        ...(header.runningTool
            ? [
                  {
                      label: 'running',
                      value: `${header.runningTool.name} · ${header.runningTool.elapsedMs} ms`,
                  },
              ]
            : []),
    ];
    return (
        <div
            className="agent-statusbar"
            data-metrics={header.source}
        >
            <h2 className="agent-session-title">
                {/* A chat session's name is its channel, and the channel is somewhere a reader can
                    go: the bar links it rather than printing an id nobody can act on (`@@D-1177`). */}
                {channelOf(row, identity) ? (
                    <a
                        href={channelOf(row, identity)?.href}
                        target="_blank"
                        rel="noreferrer"
                        className="agent-session-channel"
                    >
                        {row?.ticketTitle ?? `#${channelOf(row, identity)?.id}`}
                    </a>
                ) : (
                    (row?.ticketTitle ?? row?.ticketId ?? 'Session')
                )}
            </h2>
            {/* The way back to the work: a session a ticket opened can open that ticket, which is
                the same page-open the menu makes of a page (`@@T-928`). */}
            {ticketOf(row) !== undefined && (
                <ActionButton
                    label="Ticket"
                    icon="pi pi-external-link"
                    className="p-button-sm p-button-text agent-session-ticket"
                    openPage="ticket.ticket.open"
                    params={{ticketId: ticketOf(row)}}
                />
            )}
            {/* The plan this conversation produced: a chat session's own row carries the channel
                rather than a ticket, so the plan it published is recorded by `agent.session.link`
                and shown here — the ticket's page when there is one, the issue otherwise
                (`@@D-1113`). */}
            {row?.planTicketId && (
                <ActionButton
                    label={row.planSlug ? `Plan: ${row.planSlug}` : 'Plan'}
                    icon="pi pi-list-check"
                    className="p-button-sm p-button-text agent-session-plan"
                    openPage="ticket.ticket.open"
                    params={{ticketId: row.planTicketId}}
                />
            )}
            {!row?.planTicketId && row?.planUrl && (
                <a
                    className="agent-session-plan"
                    href={row.planUrl}
                    target="_blank"
                    rel="noreferrer"
                >
                    {row.planSlug ? `Plan: ${row.planSlug}` : 'Plan'}
                </a>
            )}
            <span
                className="agent-pill"
                data-status={row?.status}
            >
                {row?.status ?? 'unknown'}
            </span>
            {row?.workerId !== undefined && <span className="agent-pill">{row.workerId}</span>}
            {/* A session whose account names no model has nothing to say here, and an empty pill
                is a gap a reader reads as a bug in the page rather than in the record. */}
            {row?.modelName ? <span className="agent-pill">{row.modelName}</span> : null}
            <span className="agent-pill">{since(row?.lastActivityAt ?? row?.updatedAt)}</span>
            <dl className="agent-metrics">
                {cells.map(cell => (
                    <div
                        data-metric={cell.label}
                        key={cell.label}
                    >
                        <dt>{cell.label}</dt>
                        <dd>{cell.value}</dd>
                    </div>
                ))}
            </dl>
        </div>
    );
}

/** A person's own turn: what they asked, said before the answer (`@@D-1056`). */
function PromptSection({text}: {text: string}): React.ReactElement {
    return (
        <section
            className="agent-section agent-section-prompt"
            data-kind="prompt"
            data-role="user"
        >
            <div className="agent-section-head">
                <i className="agent-icon pi pi-user" />
                <span className="agent-section-title">you</span>
            </div>
            <div className="agent-section-body">
                {/* A prompt is markdown when a person wrote one, and a prompt a ticket carried is
                    often a whole plan: rendered as one paragraph it arrived as a wall of hashes and
                    stars, which is the one place in the transcript a reader could not scan. The
                    same reader draws it as the answers beside it (`@@D-1082`). */}
                <Message text={text} />
            </div>
        </section>
    );
}

/**
 * The transcript of one session, streamed while it is open (`@@D-1054`).
 *
 * Exported because the model's New and Open pages embed it: the page that used to own it is
 * generated now and the chat widget is what it renders. `onStatus` reports the state the events
 * imply, so the composer beside it can hold Send while a run is in flight.
 */
export function AgentTranscript({
    sessionId,
    row,
    onStatus,
}: {
    sessionId: string;
    row?: ISessionRow;
    onStatus?: (status: string | undefined) => void;
}): React.ReactElement {
    const {handler} = useBlong();
    const call = handler as unknown as Record<string, ICall | undefined>;
    const [events, setEvents] = useState<ISessionEvent[]>([]);
    const [stream, setStream] = useState<{open: boolean; end?: string}>({open: false});
    /**
     * Where what is on screen came from.
     *
     * `telemetry` is the live feed — reasoning deltas, timings, token usage. `recorded` is the
     * session's own trace (`agent.event.find`), which is all that is left when the feed itself is
     * gone: a process-local ring that ended with its process, or a topic whose tail no longer holds
     * the run. A session row must never open on an empty page while its trace still exists
     * (`@@D-1054`).
     */
    const [source, setSource] = useState<'telemetry' | 'recorded'>('telemetry');
    const [error, setError] = useState<string | undefined>(undefined);
    /**
     * A status the session's own row reported, which the feed could not.
     *
     * An engine that fails before it reports anything — a provider answering 400, a runtime that
     * drops the socket — leaves the row `failed` and the feed with no event to say so, so a page
     * that trusted the feed alone showed a dead run as a running one forever (`@@D-1056`).
     */
    const [settled, setSettled] = useState<string | undefined>(undefined);
    /** The poll's answer about staleness; undefined falls back to the row the page opened with. */
    const [polledStalled, setPolledStalled] = useState<boolean | undefined>(undefined);
    /** Whether an active row stopped moving long enough to be a run that died with its process. */
    const stalled = polledStalled ?? staleRunOf(row);
    /** The clock a running call is measured against, so its elapsed time moves while it runs. */
    const [now, setNow] = useState(() => Date.now());
    // The latest count, read by the fallback timer without making the effect depend on it.
    const eventCountRef = useRef(0);
    eventCountRef.current = events.length;
    // What this reader has opened or closed, over what the reducer opened: a person who expands an
    // old card keeps it expanded while new events arrive, and the newest stays open until they say
    // otherwise.
    const [toggled, setToggled] = useState<Record<string, boolean>>({});
    // The cursor the stream resumes from: a reconnect asks for what it has not rendered, and the
    // server's own tail arithmetic decides what "the start" means (`@@T-793`).
    const cursorRef = useRef<string | undefined>(undefined);
    // The state the events imply, read by the reconnect loop without making it restart on every
    // status change.
    const liveStatusRef = useRef<string | undefined>(row?.status);
    // The scroll anchor: a transcript that keeps its reader at the bottom while they were at the
    // bottom, and leaves them where they scrolled to when they were not.
    const scrollRef = useRef<HTMLDivElement | null>(null);
    const stickRef = useRef(true);
    /** The last scroll position seen, so a scroll that moved up can be told from one that followed. */
    const lastTopRef = useRef(0);
    const sections = useMemo(() => sessionSectionsOf(events), [events]);
    // Grouped for display only: the sections stay the list the reducer produced, so what the page
    // shows and what a test reduces are the same thing seen two ways (`@@T-798`).
    const rows = useMemo(() => sessionRowsOf(sections), [sections]);

    /**
     * The state the transcript implies, when the engine reported one.
     *
     * A session a person started has no ticket to release, so the row is not moved by a release:
     * the engine's own `status` events are what say a turn began or ended (`@@D-1054`). The row's
     * value is the fallback, for a session whose feed has not reported anything yet.
     */
    const liveStatus = useMemo(() => {
        // The record outranks the feed: a run that died before reporting anything is a failure the
        // row knows about and the events do not (`@@D-1057`).
        let base: string | undefined;
        if (settled !== undefined) base = settled;
        else {
            let fromEvents: string | undefined;
            for (let index = events.length - 1; index >= 0; index -= 1) {
                const event = events[index]!;
                if (event.kind !== 'status') continue;
                const state = (event.payload as {state?: string} | undefined)?.state;
                if (state === 'running') fromEvents = 'running';
                else if (state === 'finished') fromEvents = 'done';
                else if (state === 'failed') fromEvents = 'failed';
                else if (state === 'awaiting') fromEvents = 'awaiting';
                else if (state === 'stopped') fromEvents = 'stopped';
                if (fromEvents !== undefined) break;
            }
            // A feed whose last word is `running` describes a run that may have died before it could
            // say otherwise, and only the row knows that; so the row wins over that one word.
            if (
                fromEvents === 'running' &&
                (row?.status === 'done' || row?.status === 'failed' || row?.status === 'stopped')
            )
                base = row.status;
            else base = fromEvents ?? row?.status;
        }
        // A row that stopped moving is not work happening now: the page says so, and the composer
        // lets a person send a prompt to resume it.
        return isActiveStatus(base) && stalled ? 'stalled' : base;
    }, [events, row?.status, settled, stalled]);

    /**
     * The reason a run failed, read from its trace.
     *
     * The feed carries nothing when the engine throws — the failure is written to `agent_event` by the
     * detached run — so a page that only watched the feed showed a session that stopped for no stated
     * reason (`@@T-854`). One read when the status turns `failed` is enough: a failure is not a
     * stream.
     */
    useEffect(() => {
        if (liveStatus !== 'failed') return undefined;
        let cancelled = false;
        void (async () => {
            try {
                const found = (await call['agent.event.find']?.({sessionId, limit: 500}, {})) as
                    | {events?: Array<Record<string, unknown>>}
                    | undefined;
                const rows = found?.events ?? [];
                const failure = [...rows]
                    .reverse()
                    .find(row => String(row.kind ?? '') === 'failed');
                if (!failure || cancelled) return;
                const [event] = sessionEventsRecorded([failure]);
                if (!event) return;
                setEvents(current => sessionEventsMerge(current, [event]));
            } catch {
                // A trace this build cannot read leaves the status pill to say what happened.
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [call, sessionId, liveStatus]);

    /**
     * Ask the row whether the run is still alive, once every ten seconds.
     *
     * Cheaper than a websocket for the one question the feed cannot answer, and the only thing that
     * distinguishes a slow step from a dead engine when neither reports (`@@D-1056`).
     */
    useEffect(() => {
        // `undefined` is a page whose row has not arrived yet: one read settles it, and without it
        // the bar sat on whatever the feed's last word was — which for a run that died before
        // reporting anything is `running`, the one status nobody can act on (`@@F-938`).
        if (
            liveStatus !== undefined &&
            liveStatus !== 'running' &&
            liveStatus !== 'claimed' &&
            liveStatus !== 'awaiting' &&
            liveStatus !== 'stalled'
        )
            return undefined;
        const timer = setInterval(() => {
            void (async () => {
                try {
                    const found = (await call['agent.session.get']?.({sessionId}, {})) as
                        | {
                              session?: {
                                  status?: string;
                                  updatedAt?: string;
                                  lastActivityAt?: string;
                              };
                          }
                        | undefined;
                    const session = found?.session;
                    const status = session?.status;
                    if (status === undefined) return;
                    setPolledStalled(
                        staleRunOf({
                            status,
                            ...(session?.updatedAt && {updatedAt: session.updatedAt}),
                            ...(session?.lastActivityAt && {
                                lastActivityAt: session.lastActivityAt,
                            }),
                        }),
                    );
                    if (status === 'running') {
                        // A revived run is fresh again, and a retry moves the row back to `running`,
                        // so the page follows it out of the failure it was showing (`@@D-1057`).
                        setSettled(undefined);
                    } else if (status !== liveStatus) {
                        setSettled(status);
                    }
                } catch {
                    // A read that failed says nothing about the run; the next tick asks again.
                }
            })();
        }, 10_000);
        return () => clearInterval(timer);
    }, [call, sessionId, liveStatus, row]);

    // The clock behind a running call's elapsed time: five seconds is fine for a number a reader
    // watches while it works, and a settled session does not tick at all.
    useEffect(() => {
        if (liveStatus !== 'running') return undefined;
        const timer = setInterval(() => setNow(Date.now()), 5_000);
        return () => clearInterval(timer);
    }, [liveStatus]);
    useEffect(() => {
        onStatus?.(liveStatus);
    }, [liveStatus, onStatus]);
    liveStatusRef.current = liveStatus;

    /**
     * Keep the newest line in sight.
     *
     * A reader who is at the bottom is watching the answer arrive and has to stay there; one who
     * scrolled up is reading something and must not be dragged back. The test is whether the reader
     * moved *up*, not how far from the end they are: a transcript that grows under a reader who
     * never touched it is momentarily "not at the bottom", and scrolling on that distance is how the
     * page gave up on following after the first batch.
     *
     * A page that opens a session lands at its newest line — the end of the conversation the reader
     * came to see — so the stick starts on and the scroll is repeated over the next second and a
     * half: a row grows when its markdown, its diagram or its syntax colouring lands.
     */
    useEffect(() => {
        const element = scrollRef.current;
        if (!element) return undefined;
        const toBottom = (): void => {
            if (stickRef.current) element.scrollTop = element.scrollHeight;
        };
        const frame = requestAnimationFrame(toBottom);
        const soon = setTimeout(toBottom, 120);
        const later = setTimeout(toBottom, 450);
        const last = setTimeout(toBottom, 1_500);
        return () => {
            cancelAnimationFrame(frame);
            clearTimeout(soon);
            clearTimeout(later);
            clearTimeout(last);
        };
    }, [rows.length, sections.length, stream.open]);

    /**
     * Keep the portal session alive while this page watches (`@@D-1058`).
     *
     * A watch is one long request, and the token that authorised it ages on its own schedule: a page
     * left open on a session stops receiving when the next request it makes is refused, which is a
     * transcript that simply goes quiet. One cheap authorised call every four minutes restores the
     * session from its cookie and mints a fresh token, whether the run is working or not.
     */
    useEffect(() => {
        const timer = setInterval(() => {
            void Promise.resolve(call['auth.session.get']?.({}, {})).catch(() => undefined);
        }, 240_000);
        return () => clearInterval(timer);
    }, [call]);

    useEffect(() => {
        const controller = new AbortController();
        let cancelled = false;
        let attempt = 0;
        /**
         * Reopen the watch until the session has nothing left to say (`@@T-793`).
         *
         * The server ends a watch when its own consumer goes quiet or the broker answers an error,
         * and a page that took that for the end of the session froze mid-run: the header stopped at
         * the calls it had and the transcript showed no progress while the agent kept working. The
         * cursor the reader already holds is the resume — a reopened watch answers the tail and
         * filters what this page rendered — so the loop is a tail read plus a backoff, and it stops
         * once an event says the run settled.
         */
        // The wait between two attempts, held so the cleanup can end it: a page that leaves while
        // the loop is between attempts would otherwise keep a timer alive until it fired, and the
        // loop would sit on a promise nobody settles.
        let backoff: ReturnType<typeof setTimeout> | undefined;
        let resume: (() => void) | undefined;
        const pause = (ms: number): Promise<void> =>
            new Promise(resolve => {
                resume = resolve;
                backoff = setTimeout(() => {
                    backoff = undefined;
                    resume = undefined;
                    resolve();
                }, ms);
            });
        void (async () => {
            while (!cancelled) {
                try {
                    const frames = (await call['agent.session.watch']?.(
                        {
                            sessionId,
                            tail: 500,
                            ...(cursorRef.current === undefined ? {} : {after: cursorRef.current}),
                        },
                        {stream: 'binary', abort: controller.signal},
                    )) as AsyncIterable<IFeedFrame> | undefined;
                    if (!frames) {
                        setError('the session stream is not available in this build');
                        return;
                    }
                    setStream({open: true});
                    setError(undefined);
                    attempt = 0;
                    for await (const frame of frames) {
                        if (cancelled) return;
                        if (frame.last !== undefined) cursorRef.current = frame.last;
                        if (!frame.events || frame.events.length === 0) continue;
                        // The frame's own token is what makes an event an event: the engine's `seq`
                        // restarts with every run of a session (`@@D-1056`).
                        const stamped = frame.events.map(event => ({
                            ...event,
                            ...(frame.last === undefined ? {} : {cursor: frame.last}),
                        }));
                        setEvents(current => sessionEventsMerge(current, stamped));
                    }
                    if (cancelled) return;
                    setStream({open: false, end: 'ended'});
                } catch (problem) {
                    if (cancelled) return;
                    setStream({open: false, end: 'failed'});
                    setError(String((problem as Error)?.message ?? problem).slice(0, 200));
                }
                // A settled session is not asked again: its status is known and its tail has been
                // read. Everything else — running, awaiting, or a status the feed never reported —
                // is a reason to look again.
                const settled = ['done', 'failed', 'stopped'].includes(
                    String(liveStatusRef.current ?? ''),
                );
                if (settled) return;
                attempt += 1;
                await pause(Math.min(1_000 * attempt, 5_000));
            }
        })();
        return () => {
            cancelled = true;
            controller.abort();
            // Ending the wait is what lets the loop resume and see `cancelled`; clearing the timer
            // first is what stops it from doing so on its own later.
            if (backoff !== undefined) {
                clearTimeout(backoff);
                backoff = undefined;
            }
            resume?.();
        };
    }, [call, sessionId]);

    /**
     * The fallback, when the feed produced nothing (`@@D-1054`).
     *
     * A watch that never yields is indistinguishable from a slow one, so the trace is read after a
     * short grace window and used only if no telemetry arrived. It is coarser — a call, its result
     * and the answer, without the deltas and timings — but it is the run.
     */
    useEffect(() => {
        const timer = setTimeout(() => {
            // The feed answered within the grace window: its events are the better transcript, and
            // the trace is not read at all.
            if (eventCountRef.current > 0) return;
            void (async () => {
                try {
                    const found = (await call['agent.event.find']?.(
                        {sessionId, limit: 500},
                        {},
                    )) as {events?: Array<Record<string, unknown>>} | undefined;
                    const recorded = sessionEventsRecorded(
                        (found?.events ?? []) as Parameters<typeof sessionEventsRecorded>[0],
                    );
                    if (recorded.length === 0 || eventCountRef.current > 0) return;
                    setEvents(recorded);
                    setSource('recorded');
                } catch {
                    // A trace this build cannot read is not an error the page must announce: the
                    // feed may still answer, and the empty state is the same as before.
                }
            })();
        }, 2_500);
        return () => clearTimeout(timer);
    }, [call, sessionId]);

    /** The prompt that opened the session, when a person started it. */
    const openingPrompt =
        row?.source === 'prompt' || row?.source === 'issue' ? row?.ticketTitle : undefined;
    /**
     * Whether the conversation already says what was asked.
     *
     * The run reports the person's turn into the feed and writes it into the trace, so a session this
     * build recorded opens with it (`@@D-1054`). The row's title is only what a session recorded
     * before that rule, or a chat session, has — and drawing it beside the prompt event would show
     * the opening task twice.
     */
    const hasPrompt = useMemo(
        () => sections.some(section => section.kind === 'prompt'),
        [sections],
    );

    return (
        <div
            className="agent-session-view"
            data-events={events.length}
            data-sections={sections.length}
            data-source={source}
            data-stream={stream.open ? 'open' : (stream.end ?? 'closed')}
        >
            <StatusBar
                events={events}
                row={row ? {...row, status: liveStatus} : undefined}
            />
            <div
                className="agent-transcript"
                onScroll={() => {
                    const element = scrollRef.current;
                    if (!element) return;
                    const top = element.scrollTop;
                    const previous = lastTopRef.current;
                    lastTopRef.current = top;
                    const atEnd = element.scrollHeight - top - element.clientHeight < 48;
                    // Following is about intent, not distance: the reader moved up (a real gesture,
                    // and never something our own scroll can look like), so they are reading; they
                    // came back to the end, so they are watching again.
                    if (top < previous - 2) stickRef.current = false;
                    else if (atEnd) stickRef.current = true;
                }}
                ref={scrollRef}
            >
                {openingPrompt !== undefined && !hasPrompt && (
                    <PromptSection text={openingPrompt} />
                )}
                {error !== undefined && (
                    <p
                        className="agent-error"
                        role="alert"
                    >
                        {error}
                    </p>
                )}
                {rows.map((displayRow, index) => {
                    const latest = index === rows.length - 1;
                    // A lone call is a card, not a group of one, but it is the same card: the row's
                    // header, its badges and its body are what a call *is*, and a section that drew
                    // its arguments as JSON again would undo every shape the run card learned
                    // (`@@T-827`).
                    if (displayRow.kind === 'section' && displayRow.section.kind === 'tool')
                        return (
                            <section
                                className="agent-section agent-section-tool"
                                data-done={displayRow.section.done ? 'yes' : 'no'}
                                data-kind="tool"
                                data-latest={latest ? 'yes' : 'no'}
                                data-role="tool"
                                key={displayRow.key}
                            >
                                <ToolCallRow
                                    active={liveStatus === 'running'}
                                    call={displayRow.section}
                                    icon
                                    latest={latest}
                                    now={now}
                                    workspace={row?.workspacePath}
                                />
                            </section>
                        );
                    if (displayRow.kind === 'tools')
                        return (
                            <ToolRun
                                key={displayRow.key}
                                latest={latest}
                                onToggle={() =>
                                    setToggled(current => ({
                                        ...current,
                                        [displayRow.key]: !(
                                            current[displayRow.key] ??
                                            (latest && liveStatus === 'running')
                                        ),
                                    }))
                                }
                                open={
                                    toggled[displayRow.key] ?? (latest && liveStatus === 'running')
                                }
                                now={now}
                                run={displayRow}
                                workspace={row?.workspacePath}
                            />
                        );
                    return (
                        <Section
                            key={displayRow.key}
                            latest={latest}
                            onToggle={() =>
                                setToggled(current => ({
                                    ...current,
                                    [displayRow.key]: !(
                                        current[displayRow.key] ??
                                        (latest &&
                                            displayRow.section.open &&
                                            liveStatus === 'running')
                                    ),
                                }))
                            }
                            open={
                                toggled[displayRow.key] ??
                                (latest && displayRow.section.open && liveStatus === 'running')
                            }
                            section={displayRow.section}
                            workspace={row?.workspacePath}
                        />
                    );
                })}
                {/*
                 * The cursor, when the session is still working: a chat that stopped mid-turn looks
                 * exactly like a chat that finished unless something says otherwise. It is withheld
                 * when the last section is reasoning, which is itself the sign of work in progress —
                 * the rule CopilotKit's message view uses, and the reason it exists.
                 */}
                {source === 'telemetry' &&
                    liveStatus === 'running' &&
                    sections[sections.length - 1]?.kind !== 'reasoning' && (
                        <span
                            aria-label="working"
                            className="agent-cursor"
                            data-testid="agent-cursor"
                        />
                    )}
                {sections.length === 0 && stream.open && source === 'telemetry' && (
                    <p className="agent-session-footnote">waiting for the first event…</p>
                )}
                {source === 'recorded' && (
                    <p className="agent-session-footnote">
                        recorded steps — this session's live feed is no longer available
                    </p>
                )}
            </div>
        </div>
    );
}

/**
 * The chat the model's New and Open pages embed (`@@D-1054`).
 *
 * The model supplies the session id through the widget's `value`; this component owns the one
 * action a form's Save cannot express: a prompt. On the New page, sending opens the session
 * (`agent.session.start`) and the same composer continues it (`agent.session.prompt`); on the Open
 * page the id is already there, so the first send is a follow-up.
 *
 * The transcript above the composer is `AgentTranscript`, so a session opened here is read exactly
 * as it was before the pages became model-generated: the same watch stream, the same grouping and
 * the same cards.
 *
 * `ticketId` and `ticketTitle` are the reference a ticket-initiated session shows above the
 * transcript. Nothing passes them yet — the ticket page and the widget's `params` binding are the
 * deferred half (`@@T-851`) — but the component is where the future flow plugs in.
 *
 * The composer deliberately does not write the form: a prompt is an action, not a field, and a form
 * that went dirty would enable a Save button with nothing to save.
 */
export interface IAgentSessionChatProps {
    value?: unknown;
    onChange?: (value: unknown) => void;
    readOnly?: boolean;
    disabled?: boolean;
    /** The pre-fill seam a ticket-initiated session opens with. */
    ticketId?: string;
    ticketTitle?: string;
}

export function AgentSessionChat({
    value,
    readOnly,
    disabled,
    ticketId,
    ticketTitle,
}: IAgentSessionChatProps): React.ReactElement {
    const {handler} = useBlong();
    const call = handler as unknown as Record<string, ICall | undefined>;
    // The field's value is the id the form loaded; a session the composer started is kept beside it,
    // because writing the form (or dirtying it) is not what a prompt should do. The field wins when
    // both exist: an Open page is about the record it loaded.
    const fieldId = typeof value === 'string' && value.length > 0 ? value : undefined;
    const [startedId, setStartedId] = useState<string | undefined>(undefined);
    const activeId = fieldId ?? startedId;
    const [row, setRow] = useState<ISessionRow | undefined>(undefined);
    const [status, setStatus] = useState<string | undefined>(undefined);
    const [prompt, setPrompt] = useState('');
    const [account, setAccount] = useState('');
    const [error, setError] = useState<string | undefined>(undefined);
    const [starting, setStarting] = useState(false);
    const [stopping, setStopping] = useState(false);

    // The bar draws the row before the first event arrives; a model page has only the id, so the
    // record is read once here rather than making the transcript discover its own title.
    useEffect(() => {
        if (!activeId) return undefined;
        let cancelled = false;
        void (async () => {
            try {
                const found = (await call['agent.session.get']?.({sessionId: activeId}, {})) as
                    | {session?: ISessionRow}
                    | undefined;
                if (!cancelled && found?.session) setRow(found.session);
            } catch {
                // The id is still watchable; a header without a title is not a reason to fail.
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [activeId, call]);

    const running = status === 'running';
    const stalled = status === 'stalled';
    const failed = status === 'failed';
    /** A status whose run can still be steered or stopped. */
    const active = running || status === 'claimed' || status === 'awaiting';
    /**
     * Try the failed session's last turn again (`@@T-854`).
     *
     * The prompt is not sent: the run repeats the one its trace already holds, and the engine resumes
     * the conversation it kept, so a retry is one turn again rather than a second session.
     */
    const retry = async () => {
        if (!activeId || !failed) return;
        setError(undefined);
        setStatus('running');
        try {
            await call['agent.session.retry']?.({sessionId: activeId}, {});
        } catch (problem) {
            setStatus('failed');
            setError(String((problem as Error)?.message ?? problem).slice(0, 300));
        }
    };
    /**
     * Stop the turn that is working, or the question that is waiting.
     *
     * The run's own live control is what the server talks to, so the row moves to `stopped` when the
     * engine lets go rather than when this click lands; the feed and the poll both carry that end.
     */
    const stop = async () => {
        if (!activeId || stopping) return;
        setError(undefined);
        setStopping(true);
        try {
            const answered = (await call['agent.session.stop']?.({sessionId: activeId}, {})) as
                | {stopped?: boolean; status?: string}
                | undefined;
            if (answered?.status) setStatus(answered.status);
        } catch (problem) {
            setError(String((problem as Error)?.message ?? problem).slice(0, 300));
        } finally {
            setStopping(false);
        }
    };
    const send = async () => {
        const text = prompt.trim();
        if (!text || starting || stopping) return;
        setError(undefined);
        if (activeId) {
            setPrompt('');
            if (active) {
                // A prompt sent while a turn works is a steering prompt: it reaches the run that is
                // already open instead of waiting for it to finish.
                void Promise.resolve(
                    call['agent.session.steer']?.(
                        {sessionId: activeId, prompt: text, mode: 'immediate'},
                        {},
                    ),
                )
                    .then((answer: unknown) => {
                        const result = answer as {steered?: boolean; reason?: string} | undefined;
                        if (result && result.steered === false)
                            setError(
                                result.reason ??
                                    'The session is no longer running; send the prompt again.',
                            );
                    })
                    .catch((problem: unknown) =>
                        setError(String((problem as Error)?.message ?? problem).slice(0, 300)),
                    );
                return;
            }
            setStatus('running');
            // The turn itself arrives on the watch stream, so a real task never holds an HTTP
            // connection open for its minutes; the run reports the prompt into that same feed, which
            // is why the page no longer keeps a copy of what it sent (`@@D-1054`).
            void Promise.resolve(
                call['agent.session.prompt']?.({sessionId: activeId, prompt: text}, {}),
            ).catch((problem: unknown) =>
                setError(String((problem as Error)?.message ?? problem).slice(0, 300)),
            );
            return;
        }
        setStarting(true);
        try {
            const started = (await call['agent.session.start']?.(
                {
                    prompt: text,
                    ...(account.trim() && {engineAccount: account.trim()}),
                    ...(ticketId && {ticketId}),
                    ...(ticketTitle && {ticketTitle}),
                },
                {},
            )) as {session?: ISessionRow} | undefined;
            const created = started?.session;
            if (created?.sessionId) {
                setRow(created);
                setStartedId(created.sessionId);
                setStatus(created.status ?? 'running');
                setPrompt('');
            }
        } catch (problem) {
            setError(String((problem as Error)?.message ?? problem).slice(0, 300));
        } finally {
            setStarting(false);
        }
    };

    return (
        <div
            className="agent-session-page agent-session-chat"
            data-session-id={activeId}
        >
            {(ticketId || ticketTitle) && (
                <p className="agent-session-reference">
                    Ticket {ticketId ?? ''} {ticketTitle ?? ''}
                </p>
            )}
            {activeId ? (
                <AgentTranscript
                    key={activeId}
                    onStatus={setStatus}
                    row={row}
                    sessionId={activeId}
                />
            ) : (
                <div className="agent-transcript">
                    <p className="agent-session-footnote">
                        Give the agent a task. It starts a session in a workspace of its own.
                    </p>
                </div>
            )}
            {stalled && (
                <p
                    className="agent-session-footnote agent-composer-stalled"
                    data-stalled="yes"
                >
                    This run stopped reporting. Send a prompt (for example “continue”) to resume it.
                </p>
            )}
            <div
                className="agent-composer"
                data-active={active || starting ? 'yes' : 'no'}
            >
                {!activeId && (
                    <input
                        aria-label="engine account"
                        className="agent-composer-account"
                        disabled={starting || readOnly === true || disabled === true}
                        onChange={event => setAccount(event.target.value)}
                        placeholder="engine account (e.g. nuc)"
                        value={account}
                    />
                )}
                <textarea
                    aria-label="prompt"
                    className="agent-composer-input"
                    disabled={starting || readOnly === true || disabled === true}
                    onChange={event => setPrompt(event.target.value)}
                    onKeyDown={event => {
                        if (event.key === 'Enter' && !event.shiftKey) {
                            event.preventDefault();
                            void send();
                        }
                    }}
                    placeholder={activeId ? 'Send a follow-up…' : 'What should the agent do?'}
                    rows={2}
                    value={prompt}
                />
                {failed && (
                    <button
                        className="agent-composer-retry"
                        disabled={starting || disabled === true}
                        onClick={() => void retry()}
                        title="Try the last turn again"
                        type="button"
                    >
                        Retry
                    </button>
                )}
                {activeId && (active || stalled) && (
                    <button
                        className="agent-composer-stop"
                        disabled={stopping || disabled === true}
                        onClick={() => void stop()}
                        title="Stop the running turn"
                        type="button"
                    >
                        {stopping ? 'stopping…' : 'Stop'}
                    </button>
                )}
                <button
                    className="agent-composer-send"
                    disabled={
                        prompt.trim().length === 0 || starting || stopping || disabled === true
                    }
                    onClick={() => void send()}
                    type="button"
                >
                    {starting ? 'starting…' : active ? 'Steer' : 'Send'}
                </button>
            </div>
            {error !== undefined && (
                <p
                    className="agent-error"
                    role="alert"
                >
                    {error}
                </p>
            )}
        </div>
    );
}
