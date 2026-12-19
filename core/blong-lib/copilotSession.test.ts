import {test} from 'tap';

import {
    copilotSessionFilename,
    copilotSessionMarkdown,
    copilotSessionShortId,
    copilotSessionStats,
    copilotSessionTranscript,
    parseCopilotSessionJsonl,
    type ICopilotEvent,
} from './copilotSession.ts';

const jsonl = (events: unknown[]): string => events.map(event => JSON.stringify(event)).join('\n');

const event = (
    type: string,
    timestamp: string,
    data: Record<string, unknown> = {},
): ICopilotEvent => ({type, timestamp, data});

test('parses JSONL and counts malformed lines without throwing', t => {
    const text = [
        JSON.stringify({type: 'user.message', timestamp: '2026-12-14T10:00:00Z', data: {content: 'hi'}}),
        '',
        'not json at all',
        JSON.stringify({noType: true}),
        JSON.stringify({type: 'unknown.event', timestamp: '2026-12-14T10:00:01Z', data: {}}),
    ].join('\n');
    const parsed = parseCopilotSessionJsonl(text);
    t.equal(parsed.events.length, 2, 'the valid lines survive');
    t.equal(parsed.malformedLines, 2, 'the broken lines are counted');
    t.equal(parsed.totalLines, 4, 'and every non-empty line is accounted for');
    t.end();
});

test('empty session renders a valid empty transcript', t => {
    const markdown = copilotSessionMarkdown('');
    t.match(markdown, /^# Copilot session\n/, 'a default title');
    t.match(markdown, /## Conversation\n\n_No conversation messages\._\n/, 'an explicit empty body');
    const stats = copilotSessionStats('');
    t.same(stats.turns, {user: 0, assistant: 0, modelCalls: 0});
    t.equal(stats.tools.length, 0);
    t.end();
});

test('keeps user and assistant content, drops reasoning and other tool traffic', t => {
    const events: ICopilotEvent[] = [
        event('user.message', '2026-12-14T10:00:00Z', {content: 'Please fix the bug.'}),
        event('assistant.turn_start', '2026-12-14T10:00:01Z', {turnId: '0'}),
        event('assistant.message', '2026-12-14T10:00:02Z', {
            content: '',
            reasoningText: 'SECRET REASONING',
            toolRequests: [{name: 'bash', arguments: {command: 'SECRET COMMAND'}}],
        }),
        event('tool.execution_start', '2026-12-14T10:00:03Z', {
            toolCallId: 'call-1',
            toolName: 'bash',
            arguments: {command: 'SECRET COMMAND'},
        }),
        event('tool.execution_complete', '2026-12-14T10:00:05Z', {
            toolCallId: 'call-1',
            success: true,
            result: {content: 'SECRET OUTPUT'},
        }),
        event('assistant.message', '2026-12-14T10:00:06Z', {
            content: 'Fixed the bug.',
            reasoningText: 'SECRET REASONING',
        }),
    ];
    const markdown = copilotSessionMarkdown(events);
    t.match(markdown, /### 1 · User · 2026-12-14 10:00:00\n\nPlease fix the bug\./);
    t.match(markdown, /### 2 · Assistant · 2026-12-14 10:00:06\n\nFixed the bug\./);
    t.notMatch(markdown, /SECRET REASONING/, 'reasoning text never reaches the document');
    t.notMatch(markdown, /SECRET COMMAND/, 'tool arguments never reach the document');
    t.notMatch(markdown, /SECRET OUTPUT/, 'tool results never reach the document');
    const stats = copilotSessionStats(events);
    t.same(stats.turns, {user: 1, assistant: 1, modelCalls: 0});
    t.equal(stats.tools[0]?.name, 'bash');
    t.equal(stats.tools[0]?.calls, 1);
    t.equal(stats.tools[0]?.totalMs, 2000, 'the paired start and complete are timed');
    t.end();
});

test('questions and answers are kept once whichever event carries the answer', t => {
    const fromTool: ICopilotEvent[] = [
        event('user.message', '2026-12-14T10:00:00Z', {content: 'Go on.'}),
        event('tool.execution_start', '2026-12-14T10:00:01Z', {
            toolCallId: 'ask-1',
            toolName: 'askHuman',
            arguments: {question: 'Which fix?', options: ['a', 'b']},
        }),
        event('tool.execution_complete', '2026-12-14T10:00:11Z', {
            toolCallId: 'ask-1',
            success: true,
            result: {content: '{"promptId":"p-1","answerText":"b"}'},
        }),
        // The native prompt repeats the same answer as a user turn; it must not appear twice.
        event('user.message', '2026-12-14T10:00:12Z', {
            content:
                'The person answered the question "Which fix?":\nb\nContinue the ticket with that answer.',
        }),
        event('assistant.message', '2026-12-14T10:00:13Z', {content: 'Applied b.'}),
    ];
    const toolMarkdown = copilotSessionMarkdown(fromTool);
    t.match(toolMarkdown, /> \*\*Question:\*\* Which fix\?/);
    t.match(toolMarkdown, /> \*\*Options:\*\* a · b/);
    t.match(toolMarkdown, /> \*\*Answer:\*\* b _\(after 10s\)_/);
    t.equal(
        (toolMarkdown.match(/Which fix\?/g) ?? []).length,
        1,
        'the question is rendered once',
    );
    t.notMatch(toolMarkdown, /Continue the ticket with that answer/, 'the follow-up is folded in');
    const toolStats = copilotSessionStats(fromTool);
    t.same(toolStats.questions, {asked: 1, answered: 1});

    const fromUser: ICopilotEvent[] = [
        event('tool.execution_start', '2026-12-14T10:00:01Z', {
            toolCallId: 'ask-2',
            toolName: 'askHuman',
            arguments: {question: 'Proceed?'},
        }),
        event('tool.execution_complete', '2026-12-14T10:00:02Z', {
            toolCallId: 'ask-2',
            success: true,
            result: {content: '{"error":"this session has no tool dispatch"}'},
        }),
        event('user.message', '2026-12-14T10:00:03Z', {
            content: 'The person answered the question "Proceed?":\nyes\nContinue the ticket with that answer.',
        }),
    ];
    const userMarkdown = copilotSessionMarkdown(fromUser);
    t.match(userMarkdown, /> \*\*Answer:\*\* yes/, 'the follow-up user message supplies the answer');
    t.notMatch(userMarkdown, /### 1 · User/, 'and is not repeated as a user turn');
    t.same(copilotSessionStats(fromUser).questions, {asked: 1, answered: 1});
    t.end();
});

test('usage records supply tokens, model time, peak input and per-model breakdown', t => {
    const events: ICopilotEvent[] = [
        event('session.start', '2026-12-14T10:00:00Z', {
            sessionId: 'sess-1',
            startTime: '2026-12-14T10:00:00Z',
            selectedModel: 'deepseek-flash',
            context: {repository: 'feasibleone/blong', branch: 'main', cwd: '/work'},
        }),
        event('user.message', '2026-12-14T10:00:01Z', {content: 'Hello'}),
        event('assistant.message', '2026-12-14T10:00:02Z', {content: 'Hi'}),
        event('session.usage_record', '2026-12-14T10:00:03Z', {
            usage: {
                model: 'deepseek-flash',
                inputTokens: 1000,
                outputTokens: 100,
                reasoningTokens: 20,
                cacheReadTokens: 300,
                cacheWriteTokens: 50,
                cost: 0.012,
                duration: 1500,
            },
        }),
        event('session.usage_record', '2026-12-14T10:00:05Z', {
            usage: {
                model: 'other-model',
                inputTokens: 2000,
                outputTokens: 200,
                reasoningTokens: 30,
                cacheReadTokens: 400,
                cacheWriteTokens: 60,
                duration: 2500,
            },
        }),
        event('session.shutdown', '2026-12-14T10:00:10Z', {}),
    ];
    const stats = copilotSessionStats(events);
    t.equal(stats.turns.modelCalls, 2);
    t.equal(stats.time.modelMs, 4000);
    t.equal(stats.time.wallMs, 10000);
    t.same(
        {
            input: stats.tokens.input,
            output: stats.tokens.output,
            reasoning: stats.tokens.reasoning,
            cacheRead: stats.tokens.cacheRead,
            cacheWrite: stats.tokens.cacheWrite,
            peakInput: stats.tokens.peakInput,
        },
        {
            input: 3000,
            output: 300,
            reasoning: 50,
            cacheRead: 700,
            cacheWrite: 110,
            peakInput: 2000,
        },
    );
    t.equal(stats.tokens.costReported, true);
    t.equal(stats.tokens.cost, 0.012);
    t.equal(stats.models.length, 2, 'different models are broken out');
    t.equal(stats.running, false, 'a shutdown ends the session');
    const markdown = copilotSessionMarkdown(events, {title: 'My session'});
    t.match(markdown, /^# My session\n/);
    t.match(markdown, /> sess-1 · deepseek-flash · feasibleone\/blong@main/);
    t.match(markdown, /- Models: deepseek-flash ×1/);
    t.end();
});

test('skills, resets, compaction and unmatched tool starts are counted', t => {
    const events: ICopilotEvent[] = [
        event('skill.invoked', '2026-12-14T10:00:01Z', {name: 'blong-plan'}),
        event('skill.invoked', '2026-12-14T10:00:02Z', {name: 'blong-plan'}),
        event('skill.invoked', '2026-12-14T10:00:03Z', {name: 'blong-dev'}),
        event('session.context_cleared', '2026-12-14T10:00:04Z', {}),
        event('session.compaction_start', '2026-12-14T10:00:05Z', {
            compactionAttemptId: 'c-1',
            currentTokens: 500,
            tokenLimit: 1000,
        }),
        event('session.compaction_complete', '2026-12-14T10:00:06Z', {
            compactionAttemptId: 'c-1',
            messagesRemoved: 4,
            success: true,
        }),
        event('session.resume', '2026-12-14T10:00:07Z', {}),
        event('tool.execution_start', '2026-12-14T10:00:08Z', {
            toolCallId: 'open-1',
            toolName: 'bash',
            arguments: {},
        }),
        event('unknown.future.event', '2026-12-14T10:00:09Z', {}),
    ];
    const stats = copilotSessionStats(events);
    t.same(stats.skills, [
        {name: 'blong-plan', count: 2},
        {name: 'blong-dev', count: 1},
    ]);
    t.same(stats.resets, {contextCleared: 1, compactions: 1, resumes: 1});
    t.equal(stats.tools[0]?.inFlight, 1, 'an unclosed start is still in flight');
    t.equal(stats.unknownEvents, 1, 'unknown event types are ignored but counted');
    t.equal(stats.running, true, 'a session with no shutdown is a running snapshot');
    const markdown = copilotSessionMarkdown(events);
    t.match(markdown, /_In flight: bash ×1\._/);
    t.match(markdown, /- Context resets: context_cleared ×1, compaction ×1, resumes ×1/);
    t.match(markdown, /- Session state: running \(snapshot\)/);
    t.end();
});

test('identical messages get unique headings and a stable filename', t => {
    const events: ICopilotEvent[] = [
        event('user.message', '2026-12-14T10:00:00Z', {content: 'Again'}),
        event('assistant.message', '2026-12-14T10:00:01Z', {content: 'Same'}),
        event('user.message', '2026-12-14T10:00:02Z', {content: 'Again'}),
        event('assistant.message', '2026-12-14T10:00:03Z', {content: 'Same'}),
    ];
    const markdown = copilotSessionMarkdown(events);
    t.match(markdown, /### 1 · User · 2026-12-14 10:00:00/);
    t.match(markdown, /### 2 · Assistant · 2026-12-14 10:00:01/);
    t.match(markdown, /### 3 · User · 2026-12-14 10:00:02/);
    t.match(markdown, /### 4 · Assistant · 2026-12-14 10:00:03/);
    t.equal(copilotSessionShortId('ABCD-ef12-3456'), 'abcd-ef1');
    t.equal(copilotSessionFilename('0339fd3b-4cc6-4d46-8b91-02254cd4496a'), 'copilot-session-0339fd3b.md');
    t.end();
});

test('golden transcript locks the conversation and statistics layout', t => {
    const raw = jsonl([
        event('session.start', '2026-12-14T19:29:13Z', {
            sessionId: '0339fd3b-4cc6-4d46-8b91-02254cd4496a',
            startTime: '2026-12-14T19:29:13Z',
            selectedModel: 'deepseek-flash',
            context: {repository: 'feasibleone/blong', branch: 'main'},
        }),
        event('user.message', '2026-12-14T19:29:15Z', {content: 'Make the transcript.'}),
        event('assistant.turn_start', '2026-12-14T19:29:16Z', {turnId: '0'}),
        event('assistant.message', '2026-12-14T19:29:17Z', {
            content: 'I will read the file.',
            reasoningText: 'hidden reasoning',
        }),
        event('tool.execution_start', '2026-12-14T19:29:18Z', {
            toolCallId: 'call-1',
            toolName: 'bash',
            arguments: {command: 'SECRET-COMMAND'},
        }),
        event('tool.execution_complete', '2026-12-14T19:29:19Z', {
            toolCallId: 'call-1',
            success: false,
            result: {content: 'SECRET-RESULT'},
        }),
        event('tool.execution_start', '2026-12-14T19:29:20Z', {
            toolCallId: 'ask-1',
            toolName: 'askHuman',
            arguments: {question: 'Save it?', options: ['yes', 'no']},
        }),
        event('tool.execution_complete', '2026-12-14T19:29:25Z', {
            toolCallId: 'ask-1',
            success: true,
            result: {content: '{"promptId":"p-1","answerText":"yes"}'},
        }),
        event('user.message', '2026-12-14T19:29:26Z', {
            content:
                'The person answered the question "Save it?":\nyes\nContinue the ticket with that answer.',
        }),
        event('skill.invoked', '2026-12-14T19:29:27Z', {name: 'blong-agent'}),
        event('session.usage_record', '2026-12-14T19:29:28Z', {
            usage: {
                model: 'deepseek-flash',
                inputTokens: 120,
                outputTokens: 30,
                reasoningTokens: 5,
                cacheReadTokens: 40,
                cacheWriteTokens: 0,
                cost: 0.0012,
                duration: 2000,
            },
        }),
        event('assistant.message', '2026-12-14T19:29:30Z', {content: 'Saved the transcript.'}),
        event('session.shutdown', '2026-12-14T19:29:35Z', {}),
    ]);
    const markdown = copilotSessionMarkdown(raw);
    const expected = [
        '# Make the transcript.',
        '',
        '> 0339fd3b-4cc6-4d46-8b91-02254cd4496a · deepseek-flash · feasibleone/blong@main · 2026-12-14 19:29:13 → 2026-12-14 19:29:35 · 22s',
        '',
        '## Summary',
        '',
        '- Turns: 1 user, 1 assistant, 1 model calls',
        '- Time: wall 22s, active 17s, model 2s, tools 6s, question wait 5s',
        '- Tokens: input 120, output 30, reasoning 5, cache read 40, cache write 0, peak input 120, cost $0.0012',
        '- Skills: blong-agent ×1',
        '- Context resets: context_cleared ×0, compaction ×0, resumes ×0',
        '- Questions: asked 1, answered 1',
        '',
        '| Tool | Calls | Total | Avg | Max | Failed |',
        '| --- | --- | --- | --- | --- | --- |',
        '| bash | 1 | 1s | 1s | 1s | 1 |',
        '| askHuman | 1 | 5s | 5s | 5s | 0 |',
        '',
        '## Conversation',
        '',
        '### 1 · User · 2026-12-14 19:29:15',
        '',
        'Make the transcript.',
        '',
        '### 2 · Assistant · 2026-12-14 19:29:17',
        '',
        'I will read the file.',
        '',
        '> **Question:** Save it?',
        '> **Options:** yes · no',
        '> **Answer:** yes _(after 5s)_',
        '',
        '### 3 · Assistant · 2026-12-14 19:29:30',
        '',
        'Saved the transcript.',
        '',
    ].join('\n');
    t.equal(markdown, expected, 'the deterministic document matches its golden copy');
    t.notMatch(markdown, /hidden reasoning/);
    t.notMatch(markdown, /SECRET-COMMAND/);
    t.notMatch(markdown, /SECRET-RESULT/);
    t.equal(
        copilotSessionTranscript(raw).sessionId,
        '0339fd3b-4cc6-4d46-8b91-02254cd4496a',
    );
    t.end();
});

test('golden transcript covers resets, compaction, multiple models, in-flight and malformed lines', t => {
    const raw = [
        jsonl([
            event('session.start', '2026-12-14T19:29:13Z', {
                sessionId: '0339fd3b-4cc6-4d46-8b91-02254cd4496a',
                startTime: '2026-12-14T19:29:13Z',
                selectedModel: 'deepseek-flash',
                context: {repository: 'feasibleone/blong', branch: 'main'},
            }),
            event('user.message', '2026-12-14T19:29:15Z', {content: 'Make the transcript.'}),
            event('assistant.turn_start', '2026-12-14T19:29:16Z', {turnId: '0'}),
            event('assistant.message', '2026-12-14T19:29:17Z', {
                content: 'I will read the file.',
                reasoningText: 'hidden reasoning',
            }),
            event('tool.execution_start', '2026-12-14T19:29:18Z', {
                toolCallId: 'call-1',
                toolName: 'bash',
                arguments: {command: 'SECRET-COMMAND'},
            }),
            event('tool.execution_complete', '2026-12-14T19:29:19Z', {
                toolCallId: 'call-1',
                success: false,
                result: {content: 'SECRET-RESULT'},
            }),
            event('tool.execution_start', '2026-12-14T19:29:20Z', {
                toolCallId: 'ask-1',
                toolName: 'askHuman',
                arguments: {question: 'Save it?', options: ['yes', 'no']},
            }),
            event('tool.execution_complete', '2026-12-14T19:29:25Z', {
                toolCallId: 'ask-1',
                success: true,
                result: {content: '{"error":"this session has no tool dispatch"}'},
            }),
            event('user.message', '2026-12-14T19:29:26Z', {
                content:
                    'The person answered the question "Save it?":\nyes\nContinue the ticket with that answer.',
            }),
            event('skill.invoked', '2026-12-14T19:29:27Z', {name: 'blong-agent'}),
            event('session.context_cleared', '2026-12-14T19:29:28Z', {}),
            event('session.compaction_start', '2026-12-14T19:29:29Z', {
                compactionAttemptId: 'c-1',
                currentTokens: 500,
                tokenLimit: 1000,
            }),
            event('session.compaction_complete', '2026-12-14T19:29:30Z', {
                compactionAttemptId: 'c-1',
                messagesRemoved: 4,
                success: true,
            }),
            event('session.resume', '2026-12-14T19:29:31Z', {}),
            event('session.usage_record', '2026-12-14T19:29:32Z', {
                usage: {
                    model: 'deepseek-flash',
                    inputTokens: 120,
                    outputTokens: 30,
                    reasoningTokens: 5,
                    cacheReadTokens: 40,
                    cacheWriteTokens: 0,
                    cost: 0.0012,
                    duration: 2000,
                },
            }),
            event('session.usage_record', '2026-12-14T19:29:33Z', {
                usage: {
                    model: 'other-model',
                    inputTokens: 10,
                    outputTokens: 2,
                    reasoningTokens: 0,
                    cacheReadTokens: 0,
                    cacheWriteTokens: 0,
                    duration: 1000,
                },
            }),
            event('assistant.message', '2026-12-14T19:29:34Z', {content: 'Saved the transcript.'}),
            event('tool.execution_start', '2026-12-14T19:29:34Z', {
                toolCallId: 'call-2',
                toolName: 'bash',
                arguments: {command: 'SECRET-LATE-COMMAND'},
            }),
            event('session.shutdown', '2026-12-14T19:29:35Z', {}),
        ]),
        'not json',
    ].join('\n');
    const markdown = copilotSessionMarkdown(raw);
    const expected = [
        '# Make the transcript.',
        '',
        '> 0339fd3b-4cc6-4d46-8b91-02254cd4496a · deepseek-flash · feasibleone/blong@main · 2026-12-14 19:29:13 → 2026-12-14 19:29:35 · 22s',
        '',
        '## Summary',
        '',
        '- Turns: 1 user, 1 assistant, 2 model calls',
        '- Time: wall 22s, active 16s, model 3s, tools 6s, question wait 6s',
        '- Tokens: input 130, output 32, reasoning 5, cache read 40, cache write 0, peak input 120, cost $0.0012',
        '- Models: deepseek-flash ×1 (input 120, output 30, reasoning 5, 2s); other-model ×1 (input 10, output 2, reasoning 0, 1s)',
        '- Skills: blong-agent ×1',
        '- Context resets: context_cleared ×1, compaction ×1, resumes ×1',
        '- Questions: asked 1, answered 1',
        '- Malformed lines: 1',
        '',
        '| Tool | Calls | Total | Avg | Max | Failed |',
        '| --- | --- | --- | --- | --- | --- |',
        '| bash | 2 | 1s | 500ms | 1s | 1 |',
        '| askHuman | 1 | 5s | 5s | 5s | 0 |',
        '',
        '_In flight: bash ×1._',
        '',
        '## Conversation',
        '',
        '### 1 · User · 2026-12-14 19:29:15',
        '',
        'Make the transcript.',
        '',
        '### 2 · Assistant · 2026-12-14 19:29:17',
        '',
        'I will read the file.',
        '',
        '> **Question:** Save it?',
        '> **Options:** yes · no',
        '> **Answer:** yes _(after 6s)_',
        '',
        '### 3 · Assistant · 2026-12-14 19:29:34',
        '',
        'Saved the transcript.',
        '',
    ].join('\n');
    t.equal(markdown, expected, 'every statistic and the conversation layout match the golden copy');
    t.notMatch(markdown, /hidden reasoning/);
    t.notMatch(markdown, /SECRET-COMMAND/);
    t.notMatch(markdown, /SECRET-RESULT/);
    t.notMatch(markdown, /SECRET-LATE-COMMAND/);
    t.end();
});

test('short ids and native answer prompts handle long repeated markers', t => {
    t.equal(copilotSessionShortId('---abc---'), 'abc', 'hyphens at both ends are trimmed');
    t.equal(copilotSessionShortId('-'.repeat(3000)), 'unknown', 'only hyphens become unknown');
    const longQuestion = `answered the question "a${'"a'.repeat(1500)}`;
    const events: ICopilotEvent[] = [
        event('tool.execution_start', '2026-12-14T10:00:01Z', {
            toolCallId: 'ask-long',
            toolName: 'askHuman',
            arguments: {question: longQuestion},
        }),
        event('user.message', '2026-12-14T10:00:03Z', {
            content:
                `The person answered the question "${longQuestion}":\r\n` +
                `${'\t'.repeat(2000)}yes\r\nContinue the ticket with that answer.`,
        }),
    ];
    const markdown = copilotSessionMarkdown(events);
    t.match(markdown, /> \*\*Answer:\*\* yes/, 'the long follow-up supplies the answer');
    t.equal(copilotSessionStats(events).questions.answered, 1, 'one answered question');
    t.end();
});
