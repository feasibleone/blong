import {createServer, type IncomingMessage, type ServerResponse} from 'node:http';

/**
 * `githubFake.ts` — the GitHub REST surface the mirror is tested against (`@@T-872`).
 *
 * The driver is real: Octokit, the real paths, the real status codes. What stands in is the service
 * behind them, so a push, a pull and a webhook are exercised end to end without a token, a network or
 * somebody else's repository. One process serves the fake and runs the realm, so a test changes the
 * issue directly and the next call sees it.
 */
export interface IFakeIssue {
    number: number;
    title: string;
    body: string;
    state: 'open' | 'closed';
    /** The planning status, as GitHub answers it: an object with an id, a name and a category. */
    status?: {id: number; name: string; category: string} | null;
    labels: Array<{name: string}>;
    assignees: Array<{login: string}>;
    updated_at: string;
    html_url: string;
    comments: number;
}

/** A status as GitHub answers it: an object with an id, a name and a category. */
export interface IFakeStatus {
    id: number;
    name: string;
    category: string;
}

export interface IFakeComment {
    id: number;
    issueNumber: number;
    body: string;
    updated_at: string;
    /** The login that wrote it — absent for one this realm posted, which has no name of its own. */
    user?: {login: string};
    html_url?: string;
}

export const fake = {
    issues: [] as IFakeIssue[],
    comments: [] as IFakeComment[],
    /** Answer 401 to every call, which is what a missing or wrong token produces. */
    unauthorized: false,
    /**
     * The address this fake answers on, once it is listening.
     *
     * Every issue it issues names this host rather than `github.com`: a stand-in that borrowed the
     * real host wrote a dead link into each ticket it mirrored, indistinguishable from a genuine
     * one until somebody followed it (`@@D-1105`).
     */
    origin: '',
    // The numbers a previous run wrote stay in the ticket table, and (`mirrorId`, `externalId`) is
    // unique: a fake that restarted at 1 would collide with the tickets the last run mirrored.
    nextIssue: 100_000 + Math.floor(Math.random() * 800_000),
    nextComment: 100_000 + Math.floor(Math.random() * 800_000),
};

/**
 * The address of issue `number` on the fake.
 *
 * A test that writes an issue into `fake.issues`, or a delivery it hands the webhook, uses this
 * rather than spelling a host: one helper keeps every link in a run naming the same system.
 */
export const fakeIssueUrl = (number: number): string =>
    `${fake.origin}/feasibleone/blong/issues/${number}`;

const issueUrl = (issue: IFakeIssue): string => fakeIssueUrl(issue.number);

/** The repository's planning statuses, as the real one answers them (`planning-statuses`). */
const FAKE_STATUSES: IFakeStatus[] = [
    {id: 2, name: 'Backlog', category: 'backlog'},
    {id: 3, name: 'Todo', category: 'planned'},
    {id: 4, name: 'In progress', category: 'started'},
    {id: 8, name: 'In review', category: 'started'},
    {id: 5, name: 'Done', category: 'completed'},
    {id: 6, name: 'Not planned', category: 'not_planned'},
    {id: 7, name: 'Duplicate', category: 'duplicate'},
];

/** The status a name means, matched the way GitHub matches it: case and extra spaces do not count. */
const statusByName = (name: unknown): IFakeStatus | undefined => {
    const wanted = String(name ?? '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');
    return FAKE_STATUSES.find(entry => entry.name.toLowerCase() === wanted);
};

/** The status a bare close or reopen lands on, which is what GitHub does to an issue's status. */
const DEFAULT_CLOSED = {id: 5, name: 'Done', category: 'completed'};
const DEFAULT_OPEN = {id: 2, name: 'Backlog', category: 'backlog'};

/** The status whose category closes the issue, which is how a status can close as well as open. */
const statusCategoryCloses = (status: IFakeStatus): boolean =>
    status.category === 'completed' ||
    status.category === 'not_planned' ||
    status.category === 'duplicate';

/**
 * What GitHub does when a status is set: the issue follows the category.
 *
 * Setting a closing status closes the issue, setting an open one reopens it, and a bare
 * `state` change moves the status to that category's default — Done for a close, Backlog for a
 * reopen. All three are what the real API did when probed (`@@D-1106`).
 */
const applyStatus = (issue: IFakeIssue, status: IFakeStatus): void => {
    issue.status = {...status};
    issue.state = statusCategoryCloses(status) ? 'closed' : 'open';
};

/**
 * Close an issue the way the API does: the state closes and the status becomes Done.
 *
 * A test that writes an issue into `fake.issues` and then closes it must move both, or the pull
 * sees a `closed` issue that still claims to be in Todo — which is a state GitHub never produces
 * (`@@D-1106`).
 */
export const fakeCloseIssue = (issue: IFakeIssue): void => {
    applyStatus(issue, DEFAULT_CLOSED);
    issue.updated_at = new Date().toISOString();
};

/** Set an issue's planning status by name, as its own dropdown does. */
export const fakeSetStatus = (issue: IFakeIssue, name: string): void => {
    const status = statusByName(name);
    if (status) applyStatus(issue, status);
    issue.updated_at = new Date().toISOString();
};

const send = (response: ServerResponse, status: number, body: unknown): void => {
    const text = JSON.stringify(body);
    response.writeHead(status, {'content-type': 'application/json; charset=utf-8'});
    response.end(text);
};

const readBody = async (request: IncomingMessage): Promise<Record<string, unknown>> => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk as Buffer));
    const text = Buffer.concat(chunks).toString('utf8');
    return text ? (JSON.parse(text) as Record<string, unknown>) : {};
};

const issueOf = (number: number): IFakeIssue | undefined =>
    fake.issues.find(issue => issue.number === number);

/** The GraphQL node id GitHub would issue; the delete mutation takes it rather than the number. */
const nodeIdOf = (issue: IFakeIssue): string => `I_${issue.number}`;

/** One issue as a REST answer carries it — with the node id a GraphQL mutation needs. */
const withNodeId = (issue: IFakeIssue): IFakeIssue & {node_id: string} => ({
    ...issue,
    node_id: nodeIdOf(issue),
});

/** One request, answered from the in-memory issues. */
const answer = async (
    method: string,
    path: string,
    body: Record<string, unknown>,
    response: ServerResponse,
): Promise<void> => {
    if (fake.unauthorized) {
        send(response, 401, {message: 'Bad credentials'});
        return;
    }
    // GitHub's GraphQL endpoint is how an issue is deleted — the REST API has no delete — and it
    // takes the node id rather than the number (`@@D-1102`).
    if (path === '/graphql' && method === 'POST') {
        const query = String(body.query ?? '');
        const variables = (body.variables ?? {}) as {issueId?: unknown};
        if (query.includes('deleteIssue')) {
            const number = Number(String(variables.issueId ?? '').replace(/^I_/, ''));
            const index = fake.issues.findIndex(issue => issue.number === number);
            if (index < 0) {
                send(response, 200, {errors: [{message: 'Could not resolve to a node'}]});
                return;
            }
            fake.issues.splice(index, 1);
            fake.comments = fake.comments.filter(comment => comment.issueNumber !== number);
            send(response, 200, {data: {deleteIssue: {clientMutationId: null}}});
            return;
        }
        send(response, 200, {errors: [{message: `Unknown query: ${query}`}]});
        return;
    }
    const parts = path.split('/').filter(Boolean);
    // /repos/<owner>/<repo>/issues[/<number>[/comments]]
    if (parts[0] !== 'repos' || parts[3] !== 'issues') {
        send(response, 404, {message: 'Not Found'});
        return;
    }
    const number = parts[4] ? Number(parts[4]) : undefined;
    const commentPath = parts[5] === 'comments';
    const now = new Date().toISOString();

    if (method === 'POST' && number === undefined) {
        const issue: IFakeIssue = {
            number: fake.nextIssue++,
            title: String(body.title ?? ''),
            body: String(body.body ?? ''),
            state: 'open',
            status: statusByName(body.status) ?? statusByName('Backlog'),
            labels: ((body.labels as string[] | undefined) ?? []).map(name => ({name})),
            assignees: ((body.assignees as string[] | undefined) ?? []).map(login => ({login})),
            updated_at: now,
            html_url: '',
            comments: 0,
        };
        if (issue.status && statusCategoryCloses(issue.status)) issue.state = 'closed';
        issue.html_url = issueUrl(issue);
        fake.issues.push(issue);
        send(response, 201, withNodeId(issue));
        return;
    }
    if (method === 'GET' && number === undefined) {
        send(response, 200, fake.issues.map(withNodeId));
        return;
    }
    const issue = number === undefined ? undefined : issueOf(number);
    if (!issue) {
        send(response, 404, {message: 'Not Found'});
        return;
    }
    if (method === 'GET' && !commentPath) {
        send(response, 200, withNodeId(issue));
        return;
    }
    if (method === 'PATCH' && !commentPath) {
        if (body.title !== undefined) issue.title = String(body.title);
        if (body.body !== undefined) issue.body = String(body.body);
        // The status is applied first, so a caller that sends both gets the status's own answer to
        // the state and then the state it asked for — the real API's order, and the case the mirror
        // relies on when a status closes an issue (`@@D-1106`).
        const asked = statusByName(body.status);
        if (asked) applyStatus(issue, asked);
        if (body.state === 'open' || body.state === 'closed') {
            issue.state = body.state;
            if (!asked) applyStatus(issue, body.state === 'closed' ? DEFAULT_CLOSED : DEFAULT_OPEN);
        }
        if (Array.isArray(body.labels)) {
            issue.labels = (body.labels as string[]).map(name => ({name}));
        }
        if (Array.isArray(body.assignees)) {
            issue.assignees = (body.assignees as string[]).map(login => ({login}));
        }
        issue.updated_at = now;
        send(response, 200, issue);
        return;
    }
    if (method === 'POST' && commentPath) {
        const comment: IFakeComment = {
            id: fake.nextComment++,
            issueNumber: issue.number,
            body: String(body.body ?? ''),
            updated_at: now,
        };
        fake.comments.push(comment);
        issue.comments += 1;
        issue.updated_at = now;
        send(response, 201, comment);
        return;
    }
    if (method === 'GET' && commentPath) {
        send(
            response,
            200,
            fake.comments.filter(comment => comment.issueNumber === issue.number),
        );
        return;
    }
    if (method === 'DELETE' && !commentPath) {
        // GitHub answers 204 with no body; a second delete of the same number is the 404 above.
        const index = fake.issues.indexOf(issue);
        if (index >= 0) fake.issues.splice(index, 1);
        fake.comments = fake.comments.filter(comment => comment.issueNumber !== issue.number);
        response.writeHead(204);
        response.end();
        return;
    }
    send(response, 404, {message: 'Not Found'});
};

/**
 * Point the realm at a fake through the configuration system, not around it.
 *
 * The realm reads what its config says and nothing from the environment; `blong-config` merges an
 * rc file's own env convention over the source, one key per path segment separated by a double
 * underscore, under the prefix of the rc file a run reads (`blong_<trailing intent>_`). A test
 * therefore supplies the fake address exactly the way a deployment supplies the real one — the
 * mechanism, not a bespoke variable (`@@D-1086`).
 */
export const pointTicketConfigAt = (
    trailingIntent: string,
    values: Record<string, string>,
): void => {
    for (const [path, value] of Object.entries(values)) {
        process.env[`blong_${trailingIntent}_${path.replace(/\./g, '__')}`] = value;
    }
};

/** Start the fake on a free port; the caller hands the address to the suite before it loads. */
export const startFakeGithub = async (): Promise<{url: string; stop: () => Promise<void>}> => {
    const server = createServer((request, response) => {
        void (async () => {
            const url = new URL(request.url ?? '/', 'http://127.0.0.1');
            const body = await readBody(request);
            await answer(request.method ?? 'GET', url.pathname, body, response);
        })().catch(error => send(response, 500, {message: String(error)}));
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    // Known only once the kernel has picked the port, and every issue after this names it.
    fake.origin = `http://127.0.0.1:${port}`;
    return {
        url: fake.origin,
        stop: () =>
            new Promise<void>((resolve, reject) =>
                server.close(error => (error ? reject(error) : resolve())),
            ),
    };
};
