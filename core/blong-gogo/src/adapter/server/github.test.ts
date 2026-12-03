import {test} from 'tap';

import type {IMeta} from '@feasibleone/blong/types';

import github from './github.ts';

/**
 * The issue half of the github driver (`@@T-870`).
 *
 * The adapter is one `exec` that dispatches on the object in the method name, so the operations are
 * asserted through it rather than through a helper beside it: what a caller writes is
 * `github.issue.add`, and that is what these tests call. Octokit is stubbed — the point is the call
 * the driver makes and the error it raises, not GitHub's answer.
 */
interface ICall {
    method: string;
    params: Record<string, unknown>;
}

const errorMap: Record<string, string> = {};

const utError = {
    register: (map: Record<string, string>) => {
        Object.assign(errorMap, map);
        return Object.fromEntries(
            Object.keys(map).map(name => [
                name,
                (params?: Record<string, unknown>) => ({
                    ...(params && 'params' in params ? {params: params.params} : {}),
                    ...(params && !('params' in params) ? {params} : {}),
                    type: name,
                    message: map[name],
                }),
            ]),
        );
    },
};

const calls: ICall[] = [];

const answer = (data: unknown) => async (params: Record<string, unknown>) => {
    calls.push({method: 'issues', params});
    return {data};
};

const octokit = {
    rest: {
        issues: {
            create: answer({number: 41}),
            get: answer({number: 41, title: 'Mirrored'}),
            update: answer({number: 41, title: 'Edited'}),
            listForRepo: answer([{number: 41}]),
            createComment: answer({id: 5}),
            listComments: answer([{id: 5}]),
        },
    },
};

const definition = github({utError} as unknown as Parameters<typeof github>[0]);
const exec = definition.exec as (
    this: unknown,
    params: Record<string, unknown>,
    $meta: IMeta,
) => Promise<unknown>;

const run = async (method: string, params: Record<string, unknown> = {}) => {
    calls.length = 0;
    const port = {
        config: {github: {}, context: {octokit}},
        error: (error: unknown) => {
            throw error;
        },
    };
    return await exec.call(port, {owner: 'feasibleone', repo: 'blong', ...params}, {
        method,
    } as IMeta);
};

const failureOf = async (run: Promise<unknown>): Promise<Record<string, unknown>> => {
    try {
        await run;
        return {};
    } catch (error) {
        return error as Record<string, unknown>;
    }
};

test('an issue is created with its labels and assignees', async t => {
    const created = await run('github.issue.add', {
        title: 'Mirrored ticket',
        body: 'from the ticket',
        labels: ['plan'],
        assignees: ['blong-bot'],
    });
    t.same(created, {number: 41}, 'the issue GitHub answered is returned');
    t.same(
        calls[0]?.params,
        {
            owner: 'feasibleone',
            repo: 'blong',
            title: 'Mirrored ticket',
            body: 'from the ticket',
            labels: ['plan'],
            assignees: ['blong-bot'],
        },
        'one create call carrying what the ticket says',
    );
    t.end();
});

test('one issue is read by number', async t => {
    const issue = await run('github.issue.get', {issueNumber: 41});
    t.same(issue, {number: 41, title: 'Mirrored'}, 'the issue is returned');
    t.equal(calls[0]?.params.issue_number, 41, 'and the call names the issue');
    t.end();
});

test('an edit sends only the fields it was given', async t => {
    await run('github.issue.edit', {issueNumber: 41, title: 'Edited', state: 'closed'});
    t.same(
        calls[0]?.params,
        {owner: 'feasibleone', repo: 'blong', issue_number: 41, title: 'Edited', state: 'closed'},
        'a field the caller left out is not sent as undefined',
    );
    t.end();
});

test('the listing passes the filter through', async t => {
    await run('github.issue.find', {
        state: 'open',
        assignee: 'blong-bot',
        since: '2026-12-01T00:00:00Z',
        page: 2,
        perPage: 10,
    });
    t.same(
        calls[0]?.params,
        {
            owner: 'feasibleone',
            repo: 'blong',
            state: 'open',
            assignee: 'blong-bot',
            since: '2026-12-01T00:00:00Z',
            page: 2,
            per_page: 10,
        },
        'the issue filter and the page are the call',
    );
    t.end();
});

test('a comment is the issue operation the proxy name reaches', async t => {
    await run('github.issue.commentAdd', {issueNumber: 41, body: 'the summary'});
    t.same(
        calls[0]?.params,
        {owner: 'feasibleone', repo: 'blong', issue_number: 41, body: 'the summary'},
        'a proxy name splits into the issue object, not a comment object',
    );
    await run('github.issue.commentFind', {issueNumber: 41});
    t.equal(calls[0]?.params.issue_number, 41, 'and the listing names the issue');
    t.end();
});

test('a comment is posted and read', async t => {
    const added = await run('github.issueComment.add', {issueNumber: 41, body: 'the summary'});
    t.same(added, {id: 5}, 'the comment GitHub answered is returned');
    t.same(
        calls[0]?.params,
        {owner: 'feasibleone', repo: 'blong', issue_number: 41, body: 'the summary'},
        'and the body is the text the caller sent',
    );
    const found = await run('github.issueComment.find', {issueNumber: 41});
    t.same(found, [{id: 5}], 'a comment listing answers the comments');
    t.equal(calls[0]?.params.issue_number, 41, 'of the issue it named');
    t.end();
});

test('a 422 is the declared validation error', async t => {
    const rejecting = {
        rest: {
            issues: {
                create: async () => {
                    throw Object.assign(new Error('Validation Failed'), {status: 422});
                },
            },
        },
    };
    const port = {
        config: {github: {}, context: {octokit: rejecting}},
        error: (error: unknown) => {
            throw error;
        },
    };
    const failure = await failureOf(
        exec.call(port, {owner: 'feasibleone', repo: 'blong', title: 'Mirrored'}, {
            method: 'github.issue.add',
        } as IMeta),
    );
    t.equal(failure.type, 'github.validationFailed', 'the mapped error names the 422');
    t.end();
});

test('a missing parameter is named', async t => {
    const failure = await failureOf(run('github.issue.get'));
    t.equal(failure.type, 'github.missingParameter', 'the error names the missing parameter');
    t.same(failure.params, {parameter: 'issueNumber'}, 'and which parameter it is');
    t.end();
});
