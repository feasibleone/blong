/**
 * The blob calls a Storybook has no server for.
 *
 * A story renders the real pages against the mock adapter, which answers each model's CRUD from the
 * fixture and nothing else. A picture field is not a model read: it asks the store to reserve a key
 * (`blob.upload.prepare`), PUTs the bytes at the route that answers, and keeps the `blob://` reference
 * the commit returns (`@@D-840`). Without an answer the dialog reports a failure and the story shows an
 * error rather than a picture.
 *
 * So the storybook keeps the whole exchange in the browser: the reserved key names a mock route, the
 * PUT's bytes are held in memory, and the commit hands back the picture itself as a `data:` URI — the
 * shape the resolver leaves alone (`@@D-842`). A storybook has no route to serve a `blob://` reference
 * from, so this is what makes an uploaded photograph visible where a stored one cannot be.
 */

/** A mock handler, as both dispatch tables expect one. */
export type MockHandler = (params?: Record<string, unknown>) => Promise<unknown>;

/** Where the mock store's uploads go; intercepted in the page, never sent anywhere. */
const UPLOAD_PREFIX = '/__blong/mock-upload/';

/** What each reserved key's bytes are, until the commit reads them. */
const uploads = new Map<string, Blob>();

let keySeed = 0;
let routeInstalled = false;

/**
 * Answer the upload PUT in the page.
 *
 * The widget PUTs to the route `prepare` answered, so the mock is a `fetch` that recognises its own
 * prefix and keeps the body. Installed once, and only where there is a `fetch` to wrap — a storybook
 * runs one; a build that somehow loaded this module does not call it at all.
 */
function installUploadRoute(): void {
    if (routeInstalled || typeof window === 'undefined' || typeof window.fetch !== 'function')
        return;
    routeInstalled = true;
    const original = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const url =
            typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (!url.startsWith(UPLOAD_PREFIX)) return original(input, init);
        // Duck-typed rather than `instanceof Blob`: the file may come from the frame's own input
        // element, and a `File` from another realm is not this realm's `Blob`.
        const body = init?.body as Blob | null | undefined;
        if (body && typeof body.arrayBuffer === 'function') uploads.set(url, body);
        return new Response(null, {status: 200});
    };
}

/** The bytes as the value a picture field can show without a store. */
async function dataUriOf(blob: Blob): Promise<string> {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`;
}

/** A stored record, for the metadata a picture dialog shows beside the preview. */
function recordOf(namespace: string, key: string): Record<string, unknown> {
    return {
        key,
        namespace,
        uri: `blob://${namespace}/${key}`,
        contentType: 'image/png',
        size: 0,
        digest: '',
        // A fixed instant: a story's metadata is a picture, and a wall clock makes every run differ.
        createdAt: new Date(0).toISOString(),
        scopes: [],
        scopeMode: 'any',
        state: 'stored',
        temporary: false,
    };
}

/**
 * The four methods a picture field calls, answered locally.
 *
 * `prepare` and `commit` are one exchange here, so the key a commit names is the key the upload route
 * holds; `discard` has nothing to release (the bytes go when the page does), and `get` answers a record
 * so a stored reference still shows its name and type.
 */
export function blobMockHandlers(): Record<string, MockHandler> {
    return {
        'blob.upload.prepare': params => {
            installUploadRoute();
            const namespace = String(params?.namespace ?? 'party');
            keySeed += 1;
            const key = `story-${keySeed}`;
            return Promise.resolve({
                namespace,
                key,
                uri: `blob://${namespace}/${key}`,
                uploadUrl: `${UPLOAD_PREFIX}${namespace}/${key}`,
            });
        },
        'blob.upload.commit': params => {
            const namespace = String(params?.namespace ?? 'party');
            const key = String(params?.key ?? '');
            const url = `${UPLOAD_PREFIX}${namespace}/${key}`;
            const blob = uploads.get(url);
            uploads.delete(url);
            // The field keeps the picture itself, which is what a story can display.
            return blob
                ? dataUriOf(blob).then(uri => ({uri, namespace, key}))
                : Promise.resolve({uri: `blob://${namespace}/${key}`, namespace, key});
        },
        'blob.upload.discard': () => Promise.resolve({discarded: true}),
        'blob.blob.get': params =>
            Promise.resolve(
                recordOf(String(params?.namespace ?? 'party'), String(params?.key ?? '')),
            ),
    };
}
