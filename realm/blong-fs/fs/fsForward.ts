/**
 * `fs/fsForward.ts` — pure helpers for target selection and the streamed shell protocol.
 *
 * The pod list a cluster adapter returns is filtered against the configured label selector here as
 * well as by the API server: a fake endpoint in a test or a misconfigured server must not be able to
 * name a pod that does not carry the fs realm.
 */
export interface IFsPod {
    podName: string;
    nodeName?: string;
    labels?: Record<string, string>;
    ready?: boolean;
}

export interface IFsProxyResponse {
    statusCode: number;
    headers: Record<string, string | string[] | undefined>;
    stream: NodeJS.ReadableStream;
}

/** Parse `key=value,key2=value2` into its pairs. */
export function fsSelectorPairs(selector: string | undefined): Array<[string, string]> {
    if (!selector) return [];
    return selector
        .split(',')
        .map(entry => entry.trim())
        .filter(Boolean)
        .map(entry => {
            const [key, ...rest] = entry.split('=');
            return [key.trim(), rest.join('=').trim()] as [string, string];
        });
}

export function fsPodMatchesSelector(
    pod: IFsPod,
    selector: string | undefined,
): boolean {
    const pairs = fsSelectorPairs(selector);
    if (!pairs.length) return true;
    return pairs.every(([key, value]) => String(pod.labels?.[key] ?? '') === value);
}

/** The pods eligible as targets: carrying the fs label, filtered by any additional selector. */
export function fsEligiblePods(
    pods: IFsPod[],
    selector: string | undefined,
    scope: string | undefined,
): IFsPod[] {
    const scoped = pods.filter(pod => fsPodMatchesSelector(pod, selector));
    if (!scope || scope === 'suite') return scoped.filter(pod => pod.ready !== false);
    return scoped.filter(pod => pod.ready !== false && pod.labels?.scope === scope);
}

/**
 * Read server-sent-event frames from a streamed target response.
 *
 * The target pod's streamed shell route writes one `data:` frame per value. When a front pod forwards
 * that stream to its own streamed route it parses the target's frames and yields the decoded values,
 * so the front gateway encodes each value once in its own envelope.
 */
export async function* fsSseFrames(
    stream: NodeJS.ReadableStream,
): AsyncGenerator<unknown, void, void> {
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    for await (const chunk of stream as AsyncIterable<Buffer | string>) {
        buffer += typeof chunk === 'string' ? chunk : decoder.decode(chunk, {stream: true});
        let boundary = findBoundary(buffer);
        while (boundary !== undefined) {
            const raw = buffer.slice(0, boundary.start);
            buffer = buffer.slice(boundary.end);
            const payload = ssePayload(raw);
            if (payload !== undefined) {
                try {
                    yield JSON.parse(payload);
                } catch {
                    yield payload;
                }
            }
            boundary = findBoundary(buffer);
        }
    }
    buffer += decoder.decode();
    const payload = ssePayload(buffer);
    if (payload !== undefined) {
        try {
            yield JSON.parse(payload);
        } catch {
            yield payload;
        }
    }
}

function findBoundary(buffer: string): {start: number; end: number} | undefined {
    const lf = buffer.indexOf('\n\n');
    const crlf = buffer.indexOf('\r\n\r\n');
    if (lf === -1 && crlf === -1) return undefined;
    if (lf !== -1 && (crlf === -1 || lf < crlf)) return {start: lf, end: lf + 2};
    return {start: crlf, end: crlf + 4};
}

function ssePayload(raw: string): string | undefined {
    const dataLines: string[] = [];
    for (const line of raw.split(/\r?\n/)) {
        if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).replace(/^ /, ''));
        }
    }
    return dataLines.length ? dataLines.join('\n') : undefined;
}
