import type {IByokReply, IByokRequest, IByokState, IByokTurnSpec} from './byokSim.ts';

/**
 * `byokScenario.ts` — the scripted model turns for the plan lifecycle.
 *
 * Every turn reads the real tool result the runtime sent back: the scope answer, the ticket id
 * printed by `plan draft`, the approval, the claim confirmation, the task id printed by `memory
 * show`, and the release outcome. An unexpected request fails with the request named, so a wire or
 * script mismatch is a clear error rather than a plausible turn (`@@D-1366`).
 */
export const BYOK_CHANNEL_NAME = 'plan-greeting';
export const BYOK_PERSON_PROMPT =
    'Create a plan for a greeting feature and draft it for review.';
export const BYOK_EXECUTE_PROMPT = 'Execute the greeting plan now.';
export const BYOK_SCOPE_QUESTION = 'What should the greeting say, and who is it for?';
export const BYOK_SCOPE_ANSWER = 'Say hello to a new user';
export const BYOK_SCOPE_OPTIONS = [BYOK_SCOPE_ANSWER, 'Say goodbye'];
export const BYOK_APPROVAL_QUESTION = 'Confirm the draft or leave it for review?';
export const BYOK_APPROVAL_OPTIONS = ['confirm', 'review'];
export const BYOK_APPROVAL_ANSWER = 'confirm';
export const BYOK_APPROVAL_CARD_PREFIX = 'Draft ready on ticket ';
export const BYOK_APPROVAL_ANNOUNCEMENT = 'Plan greeting approved';
export const BYOK_REVIEW_COMMENT = 'Mention the greeting file in the plan.';
export const BYOK_DELIVERY_QUESTION = 'How should the finished work be delivered?';
export const BYOK_DELIVERY_OPTIONS = ['commit', 'pr', 'review'];
export const BYOK_DELIVERY_ANSWER = 'pr';
export const BYOK_DELIVERY_SUMMARY =
    'Greeting plan complete: the greeting file is written and the task is closed.';
export const BYOK_CHECKPOINT_QUESTION = 'Checkpoint: apply the greeting change now?';
export const BYOK_CHECKPOINT_OPTIONS = ['Continue', 'Stop'];
export const BYOK_CHECKPOINT_ANSWER = 'Continue';
export const BYOK_FINAL_ANNOUNCEMENT = 'Execution complete';
export const BYOK_GREETING_FILE = 'src/greeting.ts';

const PLAN_TEXT = [
    '---',
    'slug: greeting',
    'title: Greeting feature',
    '---',
    '',
    '# Greeting feature',
    '',
    '## Work breakdown',
    '',
    '- [ ] Add the greeting feature · area: cross-cutting',
    '      Add a tiny greeting module at src/greeting.ts with a hello message for a new user.',
    '',
    '      - verify: `node -e "import(\'./src/greeting.ts\').then(m => m.greeting(\'Ada\'))"`',
    '',
    '### Decisions this plan takes',
    '',
    '- Use a standalone greeting module · area: cross-cutting',
    '      A one-function module keeps the greeting testable without the rest of the application.',
    '',
].join('\n');

const GREETING_SOURCE = [
    'export const greeting = (name: string): string => `Hello, ${name}!`;',
    '',
].join('\n');

const lastCallName = (request: IByokRequest): string => {
    const toolCallId = request.lastToolResult?.toolCallId;
    if (!toolCallId) return '';
    for (let index = request.messages.length - 1; index >= 0; index -= 1) {
        const call = (request.messages[index] as {tool_calls?: unknown}).tool_calls;
        if (!Array.isArray(call)) continue;
        for (const entry of call) {
            const item = entry as {
                id?: unknown;
                function?: {name?: unknown};
            };
            if (String(item?.id ?? '') === toolCallId) return String(item?.function?.name ?? '');
        }
    }
    return '';
};

const requireResult = (
    request: IByokRequest,
    name: string,
    pattern: RegExp,
    what: string,
): string => {
    const content = request.lastToolResult?.content ?? '';
    const actual = lastCallName(request);
    if (actual !== name || !pattern.test(content)) {
        throw new Error(
            `byokScenario: request #${request.index} expected ${what} — wanted tool "${name}" ` +
                `matching ${String(pattern)}, got tool "${actual}" with ` +
                `${JSON.stringify(content.slice(0, 400))}`,
        );
    }
    return content;
};

const FORBIDDEN_TEXT = (request: IByokRequest, text: string): string => {
    if (request.lastToolResult === undefined)
        throw new Error(
            `byokScenario: request #${request.index} expected ${text} but no tool result arrived`,
        );
    return request.lastToolResult.content;
};

/** Build the four-phase script and its shared state for one run. */
export const createByokScenario = (): {turns: IByokTurnSpec[]; state: IByokState} => {
    const state: IByokState = {};

    const requireTicket = (): string => {
        const ticketId = String(state['ticketId'] ?? '');
        if (!/^[0-9A-Za-z]{26}$/.test(ticketId))
            throw new Error(`byokScenario: no ticket id was learnt from plan draft (${ticketId})`);
        return ticketId;
    };
    const requireTask = (request: IByokRequest): string => {
        const content = requireResult(request, 'bash', /TASK=/i, 'the task id from memory show');
        const match = /TASK=(T-\d+)/.exec(content);
        if (!match?.[1])
            throw new Error(
                `byokScenario: request #${request.index} printed no task id — ` +
                    JSON.stringify(content.slice(0, 400)),
            );
        state['taskId'] = match[1];
        return match[1];
    };

    const turns: IByokTurnSpec[] = [
        // Phase 1a — the person asks for a plan; the model asks one scope question.
        (request: IByokRequest): IByokReply => {
            for (const tool of ['bash', 'askHuman', 'finish']) {
                if (!request.tools.includes(tool))
                    throw new Error(
                        `byokScenario: request #${request.index} advertised no "${tool}" tool ` +
                            `(tools: ${request.tools.join(', ')})`,
                    );
            }
            state['phase'] = 'scope';
            return {
                toolCalls: [
                    {
                        name: 'askHuman',
                        arguments: {
                            question: BYOK_SCOPE_QUESTION,
                            options: BYOK_SCOPE_OPTIONS,
                        },
                    },
                ],
            };
        },
        // Phase 1b — the scope answer arrives; write the plan and publish its draft.
        (request: IByokRequest): IByokReply => {
            requireResult(request, 'askHuman', new RegExp(BYOK_SCOPE_ANSWER), 'the scope answer');
            state['scopeAnswer'] = BYOK_SCOPE_ANSWER;
            state['phase'] = 'draft';
            const command = [
                'while [ ! -S .blong_channel.sock ]; do sleep 0.1; done',
                'mkdir -p plans/greeting',
                "cat > plans/greeting/plan.md <<'PLAN_EOF'",
                PLAN_TEXT.trimEnd(),
                'PLAN_EOF',
                'blong-dev plan draft greeting',
            ].join('\n');
            return {toolCalls: [{name: 'bash', arguments: {command}}]};
        },
        // Phase 1c — draft published; read its ticket id and ask for approval on the card.
        (request: IByokRequest): IByokReply => {
            const content = requireResult(
                request,
                'bash',
                /# ticket /,
                'the plan draft ticket output',
            );
            const ticketId =
                /# ticket ([0-9A-Za-z]{26})/.exec(content)?.[1] ??
                /# draft ([0-9A-Za-z]{26})/.exec(content)?.[1];
            if (!ticketId)
                throw new Error(
                    `byokScenario: request #${request.index} printed no ticket id — ` +
                        JSON.stringify(content.slice(0, 500)),
                );
            state['ticketId'] = ticketId;
            state['phase'] = 'approval';
            return {
                text:
                    `${BYOK_APPROVAL_CARD_PREFIX}${ticketId} ` +
                    '(plans/greeting/plan.md).',
                toolCalls: [
                    {
                        name: 'askHuman',
                        arguments: {
                            question: BYOK_APPROVAL_QUESTION,
                            options: BYOK_APPROVAL_OPTIONS,
                        },
                    },
                ],
            };
        },
        // Phase 1d — the person typed review comments into the channel, superseding the first card;
        // the draft is still waiting for a confirmation card.
        (request: IByokRequest): IByokReply => {
            const sawReview = request.messages.some(entry =>
                JSON.stringify(entry.content ?? '').includes(BYOK_REVIEW_COMMENT),
            );
            if (!sawReview)
                throw new Error(
                    `byokScenario: request #${request.index} arrived without the typed review — ` +
                        JSON.stringify(request.messages.at(-1) ?? null).slice(0, 300),
                );
            state['phase'] = 'review';
            state['reviewComment'] = BYOK_REVIEW_COMMENT;
            return {
                text: 'Review noted — the draft is ready for confirmation.',
                toolCalls: [
                    {
                        name: 'askHuman',
                        arguments: {
                            question: BYOK_APPROVAL_QUESTION,
                            options: BYOK_APPROVAL_OPTIONS,
                        },
                    },
                ],
            };
        },
        // Phase 2a — the person confirms; `plan approve` publishes the plan and commits memory.
        (request: IByokRequest): IByokReply => {
            requireResult(
                request,
                'askHuman',
                new RegExp(BYOK_APPROVAL_ANSWER),
                'the confirmation answer',
            );
            state['phase'] = 'approve';
            const command = [
                'while [ ! -S .blong_channel.sock ]; do sleep 0.1; done',
                'set -e',
                'blong-dev plan approve greeting',
            ].join('\n');
            return {toolCalls: [{name: 'bash', arguments: {command}}]};
        },
        // Phase 2b — the plan is approved; report it in the channel.
        (request: IByokRequest): IByokReply => {
            requireResult(request, 'bash', /approved/, 'the plan approve output');
            const ticketId = requireTicket();
            state['phase'] = 'approved';
            return {
                text:
                    `${BYOK_APPROVAL_ANNOUNCEMENT} on ticket ${ticketId}: the plan is finalized ` +
                    'and its memory entries are committed.',
            };
        },
        // Phase 3a — a person asks for execution; claim the plan.
        (request: IByokRequest): IByokReply => {
            FORBIDDEN_TEXT(request, 'the execution prompt');
            state['phase'] = 'claim';
            const command = [
                'while [ ! -S .blong_channel.sock ]; do sleep 0.1; done',
                'blong-dev plan claim greeting',
            ].join('\n');
            return {toolCalls: [{name: 'bash', arguments: {command}}]};
        },
        // Phase 3b — claimed; ask the checkpoint question while the ticket is in progress.
        (request: IByokRequest): IByokReply => {
            requireResult(request, 'bash', /in progress/i, 'the plan claim output');
            state['phase'] = 'checkpoint';
            return {
                toolCalls: [
                    {
                        name: 'askHuman',
                        arguments: {
                            question: BYOK_CHECKPOINT_QUESTION,
                            options: BYOK_CHECKPOINT_OPTIONS,
                        },
                    },
                ],
            };
        },
        // Phase 3c — the checkpoint answer arrives; read the task entry.
        (request: IByokRequest): IByokReply => {
            requireResult(
                request,
                'askHuman',
                new RegExp(BYOK_CHECKPOINT_ANSWER),
                'the checkpoint answer',
            );
            state['phase'] = 'read-task';
            const command = [
                "TASK=$(grep -o '@@T-[0-9]*' plans/greeting/plan.md | head -1 | sed 's/@@//')",
                'echo "TASK=$TASK"',
                'blong-dev memory show "$TASK"',
            ].join('\n');
            return {toolCalls: [{name: 'bash', arguments: {command}}]};
        },
        // Phase 3d — write the feature, close the task and sync the plan.
        (request: IByokRequest): IByokReply => {
            const taskId = requireTask(request);
            state['phase'] = 'execute';
            const command = [
                'set -e',
                'mkdir -p src',
                "cat > src/greeting.ts <<'GREETING_EOF'",
                GREETING_SOURCE.trimEnd(),
                'GREETING_EOF',
                `blong-dev memory close ${taskId} --note "Added ${BYOK_GREETING_FILE} with the greeting function."`,
                'blong-dev plan sync greeting',
            ].join('\n');
            return {toolCalls: [{name: 'bash', arguments: {command}}]};
        },
        // Phase 3e — the work is done: ask how it should be delivered.
        (request: IByokRequest): IByokReply => {
            requireResult(request, 'bash', /tick|task|done|0 missing/i, 'the plan sync output');
            state['phase'] = 'delivery';
            return {
                text: BYOK_DELIVERY_SUMMARY,
                toolCalls: [
                    {
                        name: 'askHuman',
                        arguments: {
                            question: BYOK_DELIVERY_QUESTION,
                            options: BYOK_DELIVERY_OPTIONS,
                        },
                    },
                ],
            };
        },
        // Phase 3f — create a PR branch, commit, push, open the PR, switch back to main and release.
        (request: IByokRequest): IByokReply => {
            requireResult(
                request,
                'askHuman',
                new RegExp(`\\b${BYOK_DELIVERY_ANSWER}\\b`),
                'the delivery answer',
            );
            state['phase'] = 'deliver';
            const command = [
                'set -e',
                'git switch -c feat/greeting',
                `git add ${BYOK_GREETING_FILE} .github/memory`,
                'git commit -m "feat: greeting feature"',
                'git push -u origin feat/greeting',
                './gh pr create --title "Greeting feature" --body "Adds the greeting feature."',
                'git switch main',
                'blong-dev plan release greeting',
            ].join('\n');
            return {toolCalls: [{name: 'bash', arguments: {command}}]};
        },
        // Phase 4 — report the execution outcome in the channel.
        (request: IByokRequest): IByokReply => {
            requireResult(request, 'bash', /in review/i, 'the plan release output');
            const ticketId = requireTicket();
            const taskId = String(state['taskId'] ?? '');
            state['phase'] = 'released';
            return {
                text:
                    `${BYOK_FINAL_ANNOUNCEMENT}: ${BYOK_GREETING_FILE} added, ${taskId} closed, ` +
                    `and ticket ${ticketId} is in review.`,
            };
        },
    ];
    return {turns, state};
};
