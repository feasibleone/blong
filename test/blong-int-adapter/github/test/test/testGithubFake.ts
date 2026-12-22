import {handler, type IAssert} from '@feasibleone/blong';

import {fakeGithubState} from '../../fakeServer.ts';

type StepMeta = {$meta: Record<string, unknown>};

const failureOf = async (run: unknown): Promise<Record<string, unknown>> => {
    try {
        await run;
        return {};
    } catch (error) {
        return error as Record<string, unknown>;
    }
};

export default handler(
    ({
        lib: {group},
        handler: {
            githubIssueAdd,
            githubIssueGet,
            githubIssueEdit,
            githubIssueFind,
            githubIssueCommentAdd,
            githubIssueCommentFind,
            githubIssueDelete,
            githubReleaseCreate,
            githubReleaseGet,
            githubReleaseList,
            githubReleaseEdit,
            githubReleaseDelete,
        },
    }) => ({
        testGithubFake: ({name = 'github fake server'}: {name?: string} = {}) =>
            group(name)([
                async function issueOperations(assert: IAssert, {$meta}: StepMeta) {
                    fakeGithubState.calls.length = 0;
                    const created = (await githubIssueAdd(
                        {
                            owner: 'feasibleone',
                            repo: 'blong',
                            title: 'Fake mirrored issue',
                            body: 'from the fake',
                            labels: ['plan'],
                            assignees: ['blong-bot'],
                        },
                        $meta,
                    )) as {number?: number};
                    assert.equal(created.number, 41);
                    assert.match(
                        String(fakeGithubState.calls[0]?.authorization ?? ''),
                        /test-token/,
                        'Octokit sends the configured token',
                    );
                    assert.deepEqual(fakeGithubState.calls[0]?.body, {
                        title: 'Fake mirrored issue',
                        body: 'from the fake',
                        labels: ['plan'],
                        assignees: ['blong-bot'],
                    });
                    const fetched = (await githubIssueGet(
                        {owner: 'feasibleone', repo: 'blong', issueNumber: 41},
                        $meta,
                    )) as {number?: number; node_id?: string};
                    assert.equal(fetched.number, 41);
                    assert.equal(fetched.node_id, 'I_41');
                    const edited = (await githubIssueEdit(
                        {
                            owner: 'feasibleone',
                            repo: 'blong',
                            issueNumber: 41,
                            title: 'Edited issue',
                            state: 'closed',
                        },
                        $meta,
                    )) as {number?: number; title?: string; state?: string};
                    assert.equal(edited.title, 'Edited issue');
                    assert.equal(edited.state, 'closed');
                    const listed = (await githubIssueFind(
                        {
                            owner: 'feasibleone',
                            repo: 'blong',
                            state: 'open',
                            assignee: 'blong-bot',
                            since: '2026-12-01T00:00:00Z',
                            page: 2,
                            perPage: 5,
                        },
                        $meta,
                    )) as Array<{number?: number}>;
                    assert.equal(listed[0]?.number, 41);
                    const listCall = fakeGithubState.calls.find(
                        call =>
                            call.method === 'GET' &&
                            call.path === '/repos/feasibleone/blong/issues',
                    );
                    assert.deepEqual(listCall?.query, {
                        state: 'open',
                        assignee: 'blong-bot',
                        since: '2026-12-01T00:00:00Z',
                        page: '2',
                        per_page: '5',
                    });
                    const comment = (await githubIssueCommentAdd(
                        {owner: 'feasibleone', repo: 'blong', issueNumber: 41, body: 'hello'},
                        $meta,
                    )) as {id?: number; body?: string};
                    assert.equal(comment.id, 5);
                    assert.equal(comment.body, 'hello');
                    const comments = (await githubIssueCommentFind(
                        {owner: 'feasibleone', repo: 'blong', issueNumber: 41},
                        $meta,
                    )) as Array<{id?: number}>;
                    assert.equal(comments[0]?.id, 5);
                    const removed = (await githubIssueDelete(
                        {owner: 'feasibleone', repo: 'blong', issueNumber: 41},
                        $meta,
                    )) as {success?: boolean};
                    assert.equal(removed.success, true, 'GraphQL delete answers success');
                    const graphql = fakeGithubState.calls.find(call => call.path === '/graphql');
                    assert.match(JSON.stringify(graphql?.body), /DeleteIssue/);
                    return {created, edited};
                },

                async function releaseOperations(
                    assert: IAssert,
                    {$meta, issueOperations}: StepMeta & {issueOperations: Promise<unknown>},
                ) {
                    await issueOperations;
                    const created = (await githubReleaseCreate(
                        {
                            owner: 'feasibleone',
                            repo: 'blong',
                            tagName: 'v1.0.0',
                            name: 'First release',
                            draft: true,
                            prerelease: true,
                            generateReleaseNotes: true,
                        },
                        $meta,
                    )) as {id?: number; tag_name?: string};
                    assert.equal(created.id, 9);
                    assert.equal(created.tag_name, 'v1.0.0');
                    const createCall = fakeGithubState.calls.find(
                        call => call.method === 'POST' && call.path.endsWith('/releases'),
                    );
                    assert.equal(
                        (createCall?.body as Record<string, unknown>)?.generate_release_notes,
                        true,
                    );
                    const byId = (await githubReleaseGet(
                        {owner: 'feasibleone', repo: 'blong', releaseId: 9},
                        $meta,
                    )) as {id?: number};
                    assert.equal(byId.id, 9);
                    const byTag = (await githubReleaseGet(
                        {owner: 'feasibleone', repo: 'blong', tag: 'v1.0.0'},
                        $meta,
                    )) as {tag_name?: string};
                    assert.equal(byTag.tag_name, 'v1.0.0');
                    const latest = (await githubReleaseGet(
                        {owner: 'feasibleone', repo: 'blong'},
                        $meta,
                    )) as {tag_name?: string};
                    assert.equal(latest.tag_name, 'latest');
                    const listed = (await githubReleaseList(
                        {owner: 'feasibleone', repo: 'blong', page: 3, perPage: 7},
                        $meta,
                    )) as Array<{id?: number}>;
                    assert.equal(listed[0]?.id, 9);
                    const listCall = fakeGithubState.calls.find(
                        call =>
                            call.method === 'GET' &&
                            call.path === '/repos/feasibleone/blong/releases',
                    );
                    assert.equal(listCall?.query.page, '3');
                    assert.equal(listCall?.query.per_page, '7');
                    const updated = (await githubReleaseEdit(
                        {
                            owner: 'feasibleone',
                            repo: 'blong',
                            releaseId: 9,
                            name: 'Renamed',
                        },
                        $meta,
                    )) as {name?: string};
                    assert.equal(updated.name, 'Renamed');
                    const removed = (await githubReleaseDelete(
                        {owner: 'feasibleone', repo: 'blong', releaseId: 9},
                        $meta,
                    )) as {success?: boolean};
                    assert.equal(removed.success, true);
                    return {created, updated, removed};
                },

                async function errorMappingAndMissing(
                    assert: IAssert,
                    {$meta, releaseOperations}: StepMeta & {releaseOperations: Promise<unknown>},
                ) {
                    await releaseOperations;
                    for (const [status, expected] of [
                        [404, 'github.notFound'],
                        [410, 'github.notFound'],
                        [401, 'github.unauthorized'],
                        [403, 'github.forbidden'],
                        [422, 'github.validationFailed'],
                        [500, 'github.generic'],
                    ] as const) {
                        fakeGithubState.nextFault = {status, message: `fault ${status}`};
                        const failure = await failureOf(
                            githubIssueGet(
                                {owner: 'feasibleone', repo: 'blong', issueNumber: 41},
                                $meta,
                            ),
                        );
                        assert.equal(failure.type, expected, `HTTP ${status} maps to ${expected}`);
                    }
                    const missingOwner = await failureOf(
                        githubIssueAdd({title: 'No owner'}, $meta),
                    );
                    assert.equal(missingOwner.type, 'github.missingParameter');
                    const missingRepo = await failureOf(
                        githubIssueAdd({owner: 'feasibleone', title: 'No repo'}, $meta),
                    );
                    assert.equal(missingRepo.type, 'github.missingParameter');
                    const missingTitle = await failureOf(
                        githubIssueAdd({owner: 'feasibleone', repo: 'blong'}, $meta),
                    );
                    assert.equal(missingTitle.type, 'github.missingParameter');
                    const missingIssue = await failureOf(
                        githubIssueGet({owner: 'feasibleone', repo: 'blong'}, $meta),
                    );
                    assert.equal(missingIssue.type, 'github.missingParameter');
                    const missingRelease = await failureOf(
                        githubReleaseDelete({owner: 'feasibleone', repo: 'blong'}, $meta),
                    );
                    assert.equal(missingRelease.type, 'github.missingParameter');
                    return {mapped: true};
                },
            ]),
    }),
);
