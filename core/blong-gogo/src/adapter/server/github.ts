import {adapter, type Errors, type IErrorMap, type IMeta} from '@feasibleone/blong/types';
import {Octokit} from '@octokit/rest';

export interface IConfig {
    /**
     * The port's own settings, read the way every other adapter's are: a suite writes
     * `github: {auth, baseUrl}` and the port config holds those keys. The nested `github` block is
     * kept as a fallback for a deployment that configured the driver before issues were added.
     */
    auth?: string;
    baseUrl?: string;
    userAgent?: string;
    github?: {
        auth?: string;
        baseUrl?: string;
        userAgent?: string;
    };
    context?: {
        octokit?: Octokit;
    };
}

const errorMap: IErrorMap = {
    'github.generic': 'GitHub Error',
    'github.invalid': 'Invalid GitHub Operation',
    'github.notFound': 'GitHub Resource Not Found',
    'github.exists': 'GitHub Resource Already Exists',
    'github.unauthorized': 'GitHub Unauthorized',
    'github.forbidden': 'GitHub Forbidden',
    'github.missingParameter': 'Missing required parameter: {parameter}',
    'github.validationFailed': 'GitHub Validation Failed: {message}',
};

let _errors: Errors<typeof errorMap>;

export default adapter<IConfig>(({utError}) => {
    _errors ||= utError.register(errorMap);

    return {
        activation: {
            default: {
                type: 'github',
                github: {},
            },
        },
        start() {
            const settings = {
                auth: this.config.auth ?? this.config.github?.auth,
                baseUrl: this.config.baseUrl ?? this.config.github?.baseUrl,
                userAgent: this.config.userAgent ?? this.config.github?.userAgent,
            };
            this.config.context = {
                octokit: new Octokit({
                    auth: settings.auth,
                    baseUrl: settings.baseUrl,
                    userAgent: settings.userAgent || 'blong-gogo-github-adapter',
                }),
            };
            super.connect();
            return super.start();
        },
        async stop(...params: unknown[]) {
            this.config.context = {};
            return await super.stop(...params);
        },
        async exec(
            params: {
                owner?: string;
                repo?: string;
                releaseId?: number;
                tag?: string;
                tagName?: string;
                targetCommitish?: string;
                name?: string;
                body?: string;
                draft?: boolean;
                prerelease?: boolean;
                generateReleaseNotes?: boolean;
                page?: number;
                perPage?: number;
                /** The issue operations' own params (`@@doc:patterns/ticket#mirroring-three-columns-of-truth`). */
                issueNumber?: number;
                /** The issue's GraphQL node id, when the caller already holds it. */
                issueId?: string;
                title?: string;
                state?: 'open' | 'closed' | 'all';
                /**
                 * The issue's planning status, by name — `In progress`, `Done`, `Not planned`.
                 *
                 * REST takes the name (against the deprecated-in-favour-of-nothing GraphQL
                 * mutation, which takes an id), and the two closing statuses close the issue on their
                 * own; a caller that sends this with a disagreeing `state` gets both applied, which is
                 * how the mirror keeps `externalState` and the status in step (`@@D-1106`).
                 */
                status?: string;
                labels?: string[];
                assignees?: string[];
                assignee?: string;
                since?: string;
            } & Record<string, unknown>,
            $meta: IMeta,
        ) {
            const {method} = $meta;
            // `github.<object>.<predicate>`, and `github.<predicate>` still names a release one, so the
            // method a caller already wrote keeps answering the same operation (`@@doc:patterns/ticket#mirroring-three-columns-of-truth`).
            const parts = method!.split('.');
            const [object, operation] =
                parts.length > 2 ? [parts[1], parts[2]] : ['release', parts[1]];
            const {octokit} = this.config.context;

            const mapGithubError = (
                error: unknown,
            ): ReturnType<(typeof _errors)[keyof typeof _errors]> => {
                // An error the driver already declared — a missing parameter raised inside the call —
                // is the answer, not something a transport mapper should relabel as `generic`.
                const declared = (error as {type?: string}).type;
                if (declared?.startsWith('github.') && _errors[declared as keyof typeof _errors]) {
                    return error as ReturnType<(typeof _errors)[keyof typeof _errors]>;
                }
                const e = error as {status?: number; message?: string};
                // A 410 is a resource that was deleted where the caller may read the repository:
                // for a removal it is the same answer as a 404, and for a read it is gone rather
                // than missing.
                if (e.status === 404 || e.status === 410) return _errors['github.notFound'](error);
                if (e.status === 401) return _errors['github.unauthorized'](error);
                if (e.status === 403) return _errors['github.forbidden'](error);
                if (e.status === 422) {
                    const vErr = _errors['github.validationFailed']({
                        params: {message: e.message || 'Validation failed'},
                    });
                    if (error instanceof Error) vErr.cause = error;
                    return vErr;
                }
                return _errors['github.generic'](error);
            };

            switch (object) {
                case 'issue': {
                    const {
                        owner,
                        repo,
                        issueNumber,
                        issueId,
                        title,
                        body,
                        state,
                        status,
                        labels,
                        assignees,
                        assignee,
                        since,
                        page = 1,
                        perPage = 30,
                    } = params;
                    if (!owner) {
                        throw this.error(
                            _errors['github.missingParameter']({parameter: 'owner'}),
                            $meta,
                        );
                    }
                    if (!repo) {
                        throw this.error(
                            _errors['github.missingParameter']({parameter: 'repo'}),
                            $meta,
                        );
                    }
                    try {
                        switch (operation) {
                            case 'add':
                            case 'create': {
                                if (!title) {
                                    throw this.error(
                                        _errors['github.missingParameter']({parameter: 'title'}),
                                        $meta,
                                    );
                                }
                                const response = await octokit!.rest.issues.create({
                                    owner,
                                    repo,
                                    title,
                                    body,
                                    labels,
                                    assignees,
                                    ...(status !== undefined && {status}),
                                });
                                return response.data;
                            }
                            case 'get':
                            case 'fetch': {
                                if (!issueNumber) {
                                    throw this.error(
                                        _errors['github.missingParameter']({
                                            parameter: 'issueNumber',
                                        }),
                                        $meta,
                                    );
                                }
                                const response = await octokit!.rest.issues.get({
                                    owner,
                                    repo,
                                    issue_number: issueNumber,
                                });
                                return response.data;
                            }
                            case 'edit':
                            case 'update': {
                                if (!issueNumber) {
                                    throw this.error(
                                        _errors['github.missingParameter']({
                                            parameter: 'issueNumber',
                                        }),
                                        $meta,
                                    );
                                }
                                const response = await octokit!.rest.issues.update({
                                    owner,
                                    repo,
                                    issue_number: issueNumber,
                                    ...(title !== undefined && {title}),
                                    ...(body !== undefined && {body}),
                                    // `all` is a filter an issue cannot be set to, whatever the
                                    // listing call accepts.
                                    ...((state === 'open' || state === 'closed') && {state}),
                                    ...(status !== undefined && {status}),
                                    ...(labels !== undefined && {labels}),
                                    ...(assignees !== undefined && {assignees}),
                                });
                                return response.data;
                            }
                            case 'find':
                            case 'list': {
                                const response = await octokit!.rest.issues.listForRepo({
                                    owner,
                                    repo,
                                    ...(state !== undefined && {state}),
                                    ...(assignee !== undefined && {assignee}),
                                    ...(since !== undefined && {since}),
                                    page,
                                    per_page: perPage,
                                });
                                return response.data;
                            }
                            // A comment belongs to one issue, so it is the issue's own operation: a
                            // proxy name `githubIssueCommentAdd` reaches `github.issue.commentAdd`
                            // (the framework splits the leading words only), and this is where it lands.
                            case 'commentAdd':
                            case 'commentCreate': {
                                if (!issueNumber) {
                                    throw this.error(
                                        _errors['github.missingParameter']({
                                            parameter: 'issueNumber',
                                        }),
                                        $meta,
                                    );
                                }
                                if (body === undefined) {
                                    throw this.error(
                                        _errors['github.missingParameter']({parameter: 'body'}),
                                        $meta,
                                    );
                                }
                                const response = await octokit!.rest.issues.createComment({
                                    owner,
                                    repo,
                                    issue_number: issueNumber,
                                    body,
                                });
                                return response.data;
                            }
                            case 'commentFind':
                            case 'commentList': {
                                if (!issueNumber) {
                                    throw this.error(
                                        _errors['github.missingParameter']({
                                            parameter: 'issueNumber',
                                        }),
                                        $meta,
                                    );
                                }
                                const response = await octokit!.rest.issues.listComments({
                                    owner,
                                    repo,
                                    issue_number: issueNumber,
                                    page,
                                    per_page: perPage,
                                });
                                return response.data;
                            }
                            case 'delete':
                            case 'remove': {
                                // GitHub's REST API has no endpoint that deletes an issue; the
                                // GraphQL `deleteIssue` mutation is the only API that removes one,
                                // and it takes the issue's node id. The node id is read first when
                                // the caller did not hold one, and a gone issue is a 404 or a 410
                                // there — the outcome this wanted, which the caller maps to
                                // "already deleted" (`@@D-1102`).
                                if (!issueNumber && !issueId) {
                                    throw this.error(
                                        _errors['github.missingParameter']({
                                            parameter: 'issueNumber',
                                        }),
                                        $meta,
                                    );
                                }
                                let nodeId = issueId;
                                if (!nodeId) {
                                    const found = await octokit!.rest.issues.get({
                                        owner,
                                        repo,
                                        issue_number: issueNumber!,
                                    });
                                    nodeId = found.data.node_id;
                                }
                                await octokit!.graphql(
                                    'mutation DeleteIssue($issueId: ID!) {' +
                                        ' deleteIssue(input: {issueId: $issueId}) { clientMutationId } }',
                                    {issueId: nodeId},
                                );
                                return {success: true};
                            }
                            default:
                                throw this.error(_errors['github.invalid']({operation}), $meta);
                        }
                    } catch (error: unknown) {
                        throw this.error(mapGithubError(error), $meta);
                    }
                }
                case 'issueComment': {
                    const {owner, repo, issueNumber, body, page = 1, perPage = 30} = params;
                    if (!owner) {
                        throw this.error(
                            _errors['github.missingParameter']({parameter: 'owner'}),
                            $meta,
                        );
                    }
                    if (!repo) {
                        throw this.error(
                            _errors['github.missingParameter']({parameter: 'repo'}),
                            $meta,
                        );
                    }
                    try {
                        switch (operation) {
                            case 'add':
                            case 'create': {
                                if (!issueNumber) {
                                    throw this.error(
                                        _errors['github.missingParameter']({
                                            parameter: 'issueNumber',
                                        }),
                                        $meta,
                                    );
                                }
                                if (body === undefined) {
                                    throw this.error(
                                        _errors['github.missingParameter']({parameter: 'body'}),
                                        $meta,
                                    );
                                }
                                const response = await octokit!.rest.issues.createComment({
                                    owner,
                                    repo,
                                    issue_number: issueNumber,
                                    body,
                                });
                                return response.data;
                            }
                            case 'find':
                            case 'list': {
                                if (!issueNumber) {
                                    throw this.error(
                                        _errors['github.missingParameter']({
                                            parameter: 'issueNumber',
                                        }),
                                        $meta,
                                    );
                                }
                                const response = await octokit!.rest.issues.listComments({
                                    owner,
                                    repo,
                                    issue_number: issueNumber,
                                    page,
                                    per_page: perPage,
                                });
                                return response.data;
                            }
                            default:
                                throw this.error(_errors['github.invalid']({operation}), $meta);
                        }
                    } catch (error: unknown) {
                        throw this.error(mapGithubError(error), $meta);
                    }
                }
                case 'release':
                default: {
                    switch (operation) {
                        case 'get':
                        case 'fetch': {
                            // Get a release by ID or tag
                            const {owner, repo, releaseId, tag} = params;

                            if (!owner) {
                                throw this.error(
                                    _errors['github.missingParameter']({parameter: 'owner'}),
                                    $meta,
                                );
                            }
                            if (!repo) {
                                throw this.error(
                                    _errors['github.missingParameter']({parameter: 'repo'}),
                                    $meta,
                                );
                            }

                            try {
                                if (releaseId) {
                                    // Get release by ID
                                    const response = await octokit!.repos.getRelease({
                                        owner,
                                        repo,
                                        release_id: releaseId,
                                    });
                                    return response.data;
                                } else if (tag) {
                                    // Get release by tag
                                    const response = await octokit!.repos.getReleaseByTag({
                                        owner,
                                        repo,
                                        tag,
                                    });
                                    return response.data;
                                } else {
                                    // Get latest release
                                    const response = await octokit!.repos.getLatestRelease({
                                        owner,
                                        repo,
                                    });
                                    return response.data;
                                }
                            } catch (error: unknown) {
                                throw this.error(mapGithubError(error), $meta);
                            }
                        }
                        case 'list': {
                            // List releases for a repository
                            const {owner, repo, page = 1, perPage = 30} = params;

                            if (!owner) {
                                throw this.error(
                                    _errors['github.missingParameter']({parameter: 'owner'}),
                                    $meta,
                                );
                            }
                            if (!repo) {
                                throw this.error(
                                    _errors['github.missingParameter']({parameter: 'repo'}),
                                    $meta,
                                );
                            }

                            try {
                                const response = await octokit!.repos.listReleases({
                                    owner,
                                    repo,
                                    page,
                                    per_page: perPage,
                                });
                                return response.data;
                            } catch (error: unknown) {
                                throw this.error(mapGithubError(error), $meta);
                            }
                        }
                        case 'create':
                        case 'add': {
                            // Create a new release
                            const {
                                owner,
                                repo,
                                tagName,
                                targetCommitish,
                                name,
                                body,
                                draft = false,
                                prerelease = false,
                                generateReleaseNotes = false,
                            } = params;

                            if (!owner) {
                                throw this.error(
                                    _errors['github.missingParameter']({parameter: 'owner'}),
                                    $meta,
                                );
                            }
                            if (!repo) {
                                throw this.error(
                                    _errors['github.missingParameter']({parameter: 'repo'}),
                                    $meta,
                                );
                            }
                            if (!tagName) {
                                throw this.error(
                                    _errors['github.missingParameter']({parameter: 'tagName'}),
                                    $meta,
                                );
                            }

                            try {
                                const response = await octokit!.repos.createRelease({
                                    owner,
                                    repo,
                                    tag_name: tagName,
                                    target_commitish: targetCommitish,
                                    name,
                                    body,
                                    draft,
                                    prerelease,
                                    generate_release_notes: generateReleaseNotes,
                                });
                                return response.data;
                            } catch (error: unknown) {
                                throw this.error(mapGithubError(error), $meta);
                            }
                        }
                        case 'update':
                        case 'edit': {
                            // Update an existing release
                            const {
                                owner,
                                repo,
                                releaseId,
                                tagName,
                                targetCommitish,
                                name,
                                body,
                                draft,
                                prerelease,
                            } = params;

                            if (!owner) {
                                throw this.error(
                                    _errors['github.missingParameter']({parameter: 'owner'}),
                                    $meta,
                                );
                            }
                            if (!repo) {
                                throw this.error(
                                    _errors['github.missingParameter']({parameter: 'repo'}),
                                    $meta,
                                );
                            }
                            if (!releaseId) {
                                throw this.error(
                                    _errors['github.missingParameter']({parameter: 'releaseId'}),
                                    $meta,
                                );
                            }

                            try {
                                const response = await octokit!.repos.updateRelease({
                                    owner,
                                    repo,
                                    release_id: releaseId,
                                    tag_name: tagName,
                                    target_commitish: targetCommitish,
                                    name,
                                    body,
                                    draft,
                                    prerelease,
                                });
                                return response.data;
                            } catch (error: unknown) {
                                throw this.error(mapGithubError(error), $meta);
                            }
                        }
                        case 'delete':
                        case 'remove': {
                            // Delete a release
                            const {owner, repo, releaseId} = params;

                            if (!owner) {
                                throw this.error(
                                    _errors['github.missingParameter']({parameter: 'owner'}),
                                    $meta,
                                );
                            }
                            if (!repo) {
                                throw this.error(
                                    _errors['github.missingParameter']({parameter: 'repo'}),
                                    $meta,
                                );
                            }
                            if (!releaseId) {
                                throw this.error(
                                    _errors['github.missingParameter']({parameter: 'releaseId'}),
                                    $meta,
                                );
                            }

                            try {
                                await octokit!.repos.deleteRelease({
                                    owner,
                                    repo,
                                    release_id: releaseId,
                                });
                                return {success: true};
                            } catch (error: unknown) {
                                throw this.error(mapGithubError(error), $meta);
                            }
                        }
                        default: {
                            throw this.error(_errors['github.invalid']({operation}), $meta);
                        }
                    }
                }
            }
        },
    };
});
