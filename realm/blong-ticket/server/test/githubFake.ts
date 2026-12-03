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
    labels: Array<{name: string}>;
    assignees: Array<{login: string}>;
    updated_at: string;
    html_url: string;
    comments: number;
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
    // The numbers a previous run wrote stay in the ticket table, and (`mirrorId`, `externalId`) is
    // unique: a fake that restarted at 1 would collide with the tickets the last run mirrored.
    nextIssue: 100_000 + Math.floor(Math.random() * 800_000),
    nextComment: 100_000 + Math.floor(Math.random() * 800_000),
};

const issueUrl = (issue: IFakeIssue): string =>
    `https://github.com/feasibleone/blong/issues/${issue.number}`;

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
            labels: ((body.labels as string[] | undefined) ?? []).map(name => ({name})),
            assignees: ((body.assignees as string[] | undefined) ?? []).map(login => ({login})),
            updated_at: now,
            html_url: '',
            comments: 0,
        };
        issue.html_url = issueUrl(issue);
        fake.issues.push(issue);
        send(response, 201, issue);
        return;
    }
    if (method === 'GET' && number === undefined) {
        send(response, 200, fake.issues);
        return;
    }
    const issue = number === undefined ? undefined : issueOf(number);
    if (!issue) {
        send(response, 404, {message: 'Not Found'});
        return;
    }
    if (method === 'GET' && !commentPath) {
        send(response, 200, issue);
        return;
    }
    if (method === 'PATCH' && !commentPath) {
        if (body.title !== undefined) issue.title = String(body.title);
        if (body.body !== undefined) issue.body = String(body.body);
        if (body.state === 'open' || body.state === 'closed') issue.state = body.state;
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
    return {
        url: `http://127.0.0.1:${port}`,
        stop: () =>
            new Promise<void>((resolve, reject) =>
                server.close(error => (error ? reject(error) : resolve())),
            ),
    };
};
