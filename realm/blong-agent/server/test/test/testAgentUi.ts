import {randomUUID} from 'node:crypto';

import type {IAgentEventBatch, IAgentTelemetryEvent, IAssert, IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

/**
 * The conversation the session page is tested against (`@@T-801`).
 *
 * A browser run needs a session with a known transcript, and it cannot make one: the page's routes
 * are the realm's own, and a real turn needs an engine. So this group writes one — the row through
 * `agent.session.add`, the events through `agent.telemetry.insert`, which in the `playwright` intent
 * is configured to publish into the memory ring (`@@D-988`). The page then reads both routes exactly
 * as it does in a deployment, with nothing in it knowing a test is running (`@@D-1008`).
 *
 * The script is the whole set of things a reader has to see: a call that opened, reasoning, a tool
 * call with arguments and its result, a message carrying markdown with a table, a mermaid diagram and
 * three code blocks — TypeScript, a diff and a shell command — and a closing message. It is one step, because what the browser waits for is the
 * transcript, not the steps it took to write it.
 */
export default handler(context => {
    const {group} = context.lib;
    const {
        agentSessionAdd,
        agentSessionMetricEdit,
        agentSessionEdit,
        agentTelemetryInsert,
        agentEventAdd,
        agentToolRun,
    } = context.handler;

    /** The markdown a message carries: a table, a diagram and two fences. */
    const markdown = [
        '## Result',
        '',
        'Two files changed. The table below is what the work moved.',
        '',
        '| file | lines |',
        '| ---- | ----- |',
        '| `src/a.ts` | 12 |',
        '| `src/b.ts` | 4 |',
        '',
        'The call graph is short:',
        '',
        '```mermaid',
        // Left to right, because a diagram that stacks takes the height the prose beside it needs:
        // the picture is a way to check the shape, not the answer.
        'graph LR;',
        '  worker-->session;',
        '  session-->topic;',
        '```',
        '',
        'And the code that publishes it:',
        '',
        // A comment that spans two lines, because a fence highlighted a line at a time coloured the
        // second line as code: the fence is tokenized in one call and then cut (`@@D-1011`).
        '```ts',
        '/* the publish path — two lines, so the',
        '   comment has to be one comment */',
        'await agentTelemetryInsert({sessionId, events}, $meta);',
        '```',
        '',
        // A diff, because it is the one fence a coding session shows more often than code: the
        // added and the removed line are the two colours the transcript did not have.
        'Nothing else changed:',
        '',
        '```diff',
        '+ await agentTelemetryInsert({sessionId, events}, $meta);',
        '- await dispatch(events, sessionId);',
        '```',
        '',
        'And the command that says so:',
        '',
        '```bash',
        'git diff --stat',
        '```',
        '',
        'That is everything.',
    ].join('\n');

    return {
        testAgentUi: ({name = 'agent session ui'}: {name?: string} = {}) =>
            group(name)([
                async function seedConversation(assert: IAssert) {
                    const $meta = {} as IMeta;
                    const sessionId = randomUUID();
                    const at = Date.now();
                    await agentSessionAdd(
                        {
                            sessionId,
                            ticketId: `T-${sessionId.slice(0, 8)}`,
                            ticketTitle: 'Render the session',
                            status: 'done',
                            engineAdapter: 'engine',
                            engineAccount: 'sim',
                            engineMode: 'step',
                            modelName: 'sim',
                            workerId: 'ui-test',
                            // The directory the calls name, so the page shortens their paths to
                            // the workspace rather than repeating the prefix on every row
                            // (`@@T-820`).
                            workspacePath: '/var/lib/blong/workspaces',
                        },
                        $meta,
                    );

                    const said = (
                        seq: number,
                        kind: IAgentTelemetryEvent['kind'],
                        payload?: unknown,
                    ): IAgentTelemetryEvent => ({
                        sessionId,
                        seq,
                        kind,
                        ...(payload === undefined ? {} : {payload}),
                        at: at + seq * 100,
                    });
                    const fileDiff = [
                        'diff --git a/src/a.ts b/src/a.ts',
                        'index 0000000..0000000 100644',
                        '--- a/src/a.ts',
                        '+++ b/src/a.ts',
                        '@@ -1,3 +1,3 @@',
                        ' const sessionId = randomUUID();',
                        '-await dispatch(events, sessionId);',
                        '+await agentTelemetryInsert({sessionId, events}, $meta);',
                        ' return sessionId;',
                    ].join('\n');
                    const events: IAgentTelemetryEvent[] = [
                        said(0, 'status', {state: 'running'}),
                        said(1, 'reasoning', {text: 'The change touches two files. '}),
                        said(2, 'reasoning', {text: 'Let me check what moved.'}),
                        // A run of three calls, because a run is what a tool card has to summarise:
                        // one call would show a card and prove nothing about grouping (`@@D-1010`).
                        // The three are the shapes a row has to draw — a shell that took fifteen
                        // seconds and worked, an edit with a diff, a shell that failed — and the
                        // payloads are the runtime's own (`@@T-824`, `@@T-827`).
                        said(3, 'tool', {
                            toolName: 'bash',
                            toolCallId: 'call-1',
                            arguments: {command: 'git diff --stat', description: 'Show what moved'},
                        }),
                        said(4, 'tool-result', {
                            toolName: 'bash',
                            toolCallId: 'call-1',
                            // Forty-five seconds: the one duration on the page that the reader is
                            // meant to notice, and the case the page marks (`@@T-827`).
                            durationMs: 45_004,
                            success: true,
                            shellExecution: {exitCode: 0},
                            result: {
                                content:
                                    'src/a.ts | 12 ++\nsrc/b.ts |  4 +\n<shellId: tour completed with exit code 0>',
                            },
                        }),
                        said(5, 'tool', {
                            toolName: 'edit',
                            toolCallId: 'call-2',
                            arguments: {
                                path: '/var/lib/blong/workspaces/src/a.ts',
                                old_str: 'await dispatch(events, sessionId);',
                                new_str: 'await agentTelemetryInsert({sessionId, events}, $meta);',
                            },
                        }),
                        said(6, 'tool-result', {
                            toolName: 'edit',
                            toolCallId: 'call-2',
                            durationMs: 180,
                            success: true,
                            fileEdits: [{path: '/var/lib/blong/workspaces/src/a.ts', kind: 'edit'}],
                            result: {
                                content: 'File updated.',
                                detailedContent: `\n${fileDiff}`,
                            },
                        }),
                        said(7, 'tool', {
                            toolName: 'bash',
                            toolCallId: 'call-3',
                            arguments: {
                                command: 'git diff --check',
                                description: 'Check whitespace',
                            },
                        }),
                        said(8, 'tool-result', {
                            toolName: 'bash',
                            toolCallId: 'call-3',
                            durationMs: 420,
                            success: false,
                            shellExecution: {exitCode: 1},
                            result: {content: 'src/a.ts:12: trailing whitespace.'},
                        }),
                        // A message ends the run, which is what makes the next call its own card.
                        said(9, 'message', {text: 'The check found a trailing space.'}),
                        said(10, 'tool', {
                            toolName: 'view',
                            toolCallId: 'call-4',
                            arguments: {path: '/var/lib/blong/workspaces/src/a.ts'},
                        }),
                        said(11, 'tool-result', {
                            toolName: 'view',
                            toolCallId: 'call-4',
                            durationMs: 69,
                            success: true,
                            result: {
                                content: 'const sessionId = randomUUID();\nreturn sessionId;\n',
                            },
                        }),
                        // The human-in-the-loop beat: the turn stops and asks, and a second status
                        // opens the turn that answered.
                        said(12, 'status', {
                            state: 'awaiting',
                            question: 'Shall I apply the change?',
                        }),
                        said(13, 'status', {state: 'running'}),
                        // The question as the page draws it: the card carries the choices and the
                        // answer a person gave (`@@T-824`).
                        said(14, 'tool', {
                            toolName: 'askHuman',
                            toolCallId: 'call-5',
                            arguments: {
                                question: 'Shall I fix the trailing space?',
                                options: ['yes', 'no'],
                            },
                        }),
                        said(15, 'tool-result', {
                            toolName: 'askHuman',
                            toolCallId: 'call-5',
                            durationMs: 60,
                            success: true,
                            result: {content: '{"promptId":"p-1","answerText":"yes"}'},
                        }),
                        said(16, 'tool', {
                            toolName: 'create',
                            toolCallId: 'call-6',
                            arguments: {
                                path: '/var/lib/blong/workspaces/src/b.ts',
                                file_text: 'export const moved = true;\n',
                            },
                        }),
                        said(17, 'tool-result', {
                            toolName: 'create',
                            toolCallId: 'call-6',
                            durationMs: 85,
                            success: true,
                            fileEdits: [
                                {path: '/var/lib/blong/workspaces/src/b.ts', kind: 'create'},
                            ],
                            result: {
                                content: 'Created src/b.ts with 26 characters',
                                detailedContent:
                                    '\ndiff --git a/src/b.ts b/src/b.ts\n--- a/dev/null\n+++ b/src/b.ts\n@@ -1,0 +1,1 @@\n+export const moved = true;\n',
                            },
                        }),
                        // One event carries the whole answer: consecutive `message` events are deltas
                        // of one message, which is what the page's reducer assumes, so a second one
                        // would be glued to the first with no separator.
                        said(18, 'message', {text: markdown}),
                    ];

                    const published = (await agentTelemetryInsert(
                        {sessionId, events} as IAgentEventBatch,
                        $meta,
                    )) as {published?: number};
                    assert.equal(
                        published.published,
                        events.length,
                        'the scripted conversation reached the source the page reads',
                    );
                    // The carried partition belongs to a topic; the ring has none, and writing one
                    // would tell the page to read a partition that does not exist.
                    await agentSessionEdit(
                        {
                            sessionId,
                            patch: {
                                kafkaPartition: null,
                                // An hour before the run, so the page's relative "activity" cell reads
                                // the same on every run: a snapshot that pinned "2s ago" would fail on
                                // the next one for a reason the page is right about.
                                lastActivityAt: new Date(at - 3_600_000).toISOString(),
                            },
                        },
                        $meta,
                    );
                    await agentSessionMetricEdit(
                        {
                            sessionId,
                            metric: {
                                turnCount: 2,
                                messageTokens: 420,
                                toolCount: 3,
                                tools: {
                                    bash: {count: 2, durationMs: 620},
                                    edit: {count: 1, durationMs: 180},
                                },
                                lastEventAt: at + 600,
                            },
                        },
                        $meta,
                    );

                    // A second session with no telemetry at all: its trace is the only record, which
                    // is what a run leaves when its feed ended with the process that wrote it
                    // (`@@D-1054`). The page has to draw it from `agent.event.find`.
                    const recordedId = randomUUID();
                    await agentSessionAdd(
                        {
                            sessionId: recordedId,
                            ticketId: `T-${recordedId.slice(0, 8)}`,
                            ticketTitle: 'Recorded only',
                            status: 'done',
                            engineAdapter: 'engine',
                            engineAccount: 'sim',
                            engineMode: 'native',
                            modelName: 'sim',
                            workerId: 'ui-test',
                            workspacePath: '/var/lib/blong/workspaces',
                        },
                        $meta,
                    );
                    const trace = async (
                        sequence: number,
                        kind: string,
                        payload: unknown,
                    ): Promise<void> => {
                        await agentEventAdd(
                            {
                                eventId: randomUUID(),
                                sessionId: recordedId,
                                sequence,
                                kind,
                                payloadJSON: JSON.stringify(payload),
                            },
                            $meta,
                        );
                    };
                    await trace(1, 'tool', {
                        toolName: 'bash',
                        toolCallId: 'recorded-1',
                        arguments: {command: 'git status'},
                    });
                    await trace(2, 'tool-result', {
                        toolCallId: 'recorded-1',
                        success: true,
                        result: {content: 'nothing to commit, working tree clean'},
                    });
                    await trace(3, 'text', {text: 'The working tree is clean.'});

                    const batch = (
                        id: string,
                        base: number,
                        entries: Array<{kind: IAgentTelemetryEvent['kind']; payload?: unknown}>,
                    ): IAgentTelemetryEvent[] =>
                        entries.map((entry, index) => ({
                            sessionId: id,
                            seq: index,
                            kind: entry.kind,
                            ...(entry.payload === undefined ? {} : {payload: entry.payload}),
                            at: base + index * 100,
                        }));

                    // A running session the liveness spec ends server-side and links a plan to.
                    const liveId = randomUUID();
                    await agentSessionAdd(
                        {
                            sessionId: liveId,
                            ticketId: liveId,
                            ticketTitle: 'Live session',
                            source: 'prompt',
                            status: 'running',
                            engineAdapter: 'engine',
                            engineAccount: 'sim',
                            engineMode: 'step',
                            modelName: 'sim',
                            workerId: 'ui-test',
                            workspacePath: '/var/lib/blong/workspaces',
                        },
                        $meta,
                    );
                    await agentTelemetryInsert(
                        {
                            sessionId: liveId,
                            events: batch(liveId, at, [
                                {kind: 'prompt', payload: {text: 'Watch this run.'}},
                                {kind: 'status', payload: {state: 'running'}},
                                {kind: 'message', payload: {text: 'Working on it.'}},
                            ]),
                        },
                        $meta,
                    );
                    await agentSessionEdit(
                        {
                            sessionId: liveId,
                            patch: {
                                kafkaPartition: null,
                                // A minute ago: active enough not to be stalled, old enough that
                                // the update the stop makes is visible in the status bar.
                                lastActivityAt: new Date(Date.now() - 60_000).toISOString(),
                            },
                        },
                        $meta,
                    );

                    // A settled session the liveness spec prompts again, proving the watch reopens
                    // from its cursor without duplicate sections.
                    const resumableId = randomUUID();
                    await agentSessionAdd(
                        {
                            sessionId: resumableId,
                            ticketId: resumableId,
                            ticketTitle: 'Resumable session',
                            source: 'prompt',
                            status: 'done',
                            engineAdapter: 'engine',
                            engineAccount: 'sim',
                            engineMode: 'step',
                            modelName: 'sim',
                            workerId: 'ui-test',
                            workspacePath: '/var/lib/blong/workspaces',
                        },
                        $meta,
                    );
                    await agentTelemetryInsert(
                        {
                            sessionId: resumableId,
                            events: batch(resumableId, at, [
                                {kind: 'prompt', payload: {text: 'First prompt'}},
                                {kind: 'status', payload: {state: 'running'}},
                                {kind: 'message', payload: {text: 'First answer.'}},
                                {kind: 'status', payload: {state: 'finished'}},
                            ]),
                        },
                        $meta,
                    );
                    await agentSessionEdit(
                        {
                            sessionId: resumableId,
                            patch: {
                                kafkaPartition: null,
                                lastActivityAt: new Date(at - 3_600_000).toISOString(),
                            },
                        },
                        $meta,
                    );
                    // Prepare its workspace through the product path so the scripted run's tool call
                    // can spawn there when the liveness spec prompts the session.
                    await agentToolRun(
                        {
                            ticketId: resumableId,
                            sessionId: resumableId,
                            call: {
                                toolName: 'writeFile',
                                args: {path: 'notes.txt', content: 'ready'},
                            },
                        },
                        $meta,
                    );

                    // A running transcript long enough to overflow its box, with a tall shell output
                    // to scroll inside and a latest message that opens while running and collapses
                    // when the run settles.
                    const scrollId = randomUUID();
                    await agentSessionAdd(
                        {
                            sessionId: scrollId,
                            ticketId: scrollId,
                            ticketTitle: 'Scroll session',
                            source: 'prompt',
                            status: 'running',
                            engineAdapter: 'engine',
                            engineAccount: 'sim',
                            engineMode: 'step',
                            modelName: 'sim',
                            workerId: 'ui-test',
                            workspacePath: '/var/lib/blong/workspaces',
                        },
                        $meta,
                    );
                    const longOutput = Array.from(
                        {length: 120},
                        (_, index) =>
                            `line ${String(index + 1).padStart(3, '0')} — the scripted command printed this line`,
                    ).join('\n');
                    const longDiff = [
                        'diff --git a/src/long.ts b/src/long.ts',
                        '--- a/src/long.ts',
                        '+++ b/src/long.ts',
                        '@@ -0,0 +1,40 @@',
                        ...Array.from(
                            {length: 40},
                            (_, index) => `+const line${index + 1} = ${index + 1};`,
                        ),
                    ].join('\n');
                    const tallMarkdown = [
                        '## The long answer',
                        '',
                        ...Array.from(
                            {length: 24},
                            (_, index) =>
                                `Paragraph ${index + 1}: the transcript keeps the reader at its last line while this grows.`,
                        ),
                        '',
                        '```ts',
                        ...Array.from(
                            {length: 40},
                            (_, index) => `export const value${index + 1} = ${index + 1};`,
                        ),
                        '```',
                    ].join('\n');
                    await agentTelemetryInsert(
                        {
                            sessionId: scrollId,
                            events: batch(scrollId, at, [
                                {kind: 'status', payload: {state: 'running'}},
                                {kind: 'prompt', payload: {text: 'Show me the long output.'}},
                                {
                                    kind: 'tool',
                                    payload: {
                                        toolName: 'bash',
                                        toolCallId: 'scroll-shell',
                                        arguments: {
                                            command: 'seq 1 120',
                                            description: 'Print many lines',
                                        },
                                    },
                                },
                                {
                                    kind: 'tool-result',
                                    payload: {
                                        toolName: 'bash',
                                        toolCallId: 'scroll-shell',
                                        durationMs: 40,
                                        success: true,
                                        shellExecution: {exitCode: 0},
                                        result: {content: longOutput},
                                    },
                                },
                                {
                                    kind: 'message',
                                    payload: {text: 'The long output is above.'},
                                },
                                {
                                    kind: 'tool',
                                    payload: {
                                        toolName: 'edit',
                                        toolCallId: 'scroll-diff',
                                        arguments: {
                                            path: '/var/lib/blong/workspaces/src/long.ts',
                                            old_str: '',
                                            new_str: 'const line1 = 1;',
                                        },
                                    },
                                },
                                {
                                    kind: 'tool-result',
                                    payload: {
                                        toolName: 'edit',
                                        toolCallId: 'scroll-diff',
                                        durationMs: 30,
                                        success: true,
                                        fileEdits: [
                                            {
                                                path: '/var/lib/blong/workspaces/src/long.ts',
                                                kind: 'edit',
                                            },
                                        ],
                                        result: {
                                            content: 'File updated.',
                                            detailedContent: `\n${longDiff}`,
                                        },
                                    },
                                },
                                {kind: 'reasoning', payload: {text: tallMarkdown}},
                            ]),
                        },
                        $meta,
                    );
                    await agentSessionEdit(
                        {
                            sessionId: scrollId,
                            patch: {kafkaPartition: null},
                        },
                        $meta,
                    );

                    return {sessionId, recordedId, liveId, resumableId, scrollId};
                },
            ]),
    };
});
