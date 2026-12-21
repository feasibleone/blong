import {library} from '@feasibleone/blong';
import fp from 'fastify-plugin';

/**
 * Install the target-pod token bridge on the gateway.
 *
 * The Kubernetes API server authenticates the pod-proxy caller with the pod's service account token
 * in `Authorization`, and forwards that header to the target pod. The suite bearer token therefore
 * travels in `x-blong-fs-authorization`; this hook installs it as `Authorization` for an `/rpc/fs/`
 * request before the gateway verifies the token, so the route keeps its default JWT authentication
 * (`@@D-1304`). A token that arrived directly in `Authorization` is untouched.
 */
export default library(({gateway}: {gateway?: {registerPlugin?: (plugin: unknown) => void}}) => {
    gateway?.registerPlugin?.(
        fp(
            async (server: {
                addHook: (
                    name: string,
                    hook: (request: {
                        url?: string;
                        headers: Record<string, string | string[] | undefined>;
                        auth?: {credentials?: Record<string, unknown>};
                        mleKeys?: unknown;
                    }) => Promise<void>,
                ) => void;
            }) => {
                server.addHook('onRequest', async request => {
                    const url = request.url ?? '';
                    if (url !== '/rpc/fs' && !url.startsWith('/rpc/fs/')) return;
                    const forwarded = request.headers['x-blong-fs-authorization'];
                    if (typeof forwarded === 'string' && forwarded) {
                        request.headers.authorization = forwarded;
                        delete request.headers['x-blong-fs-authorization'];
                    }
                });
                // The fs routes are plain restyled REST/JSON endpoints, not MLE envelopes: a
                // token minted through an MLE login carries the client's `mlek`/`mlsk`, and the
                // gateway's MLE plugin would otherwise encrypt every response (and require a
                // response schema for it). Dropping those two keys for `/rpc/fs` keeps the
                // responses plain while the RBAC actions from the same credentials stay in force.
                server.addHook('preValidation', async request => {
                    const url = request.url ?? '';
                    if (url !== '/rpc/fs' && !url.startsWith('/rpc/fs/')) return;
                    const credentials = request.auth?.credentials;
                    if (credentials && (credentials['mlek'] || credentials['mlsk'])) {
                        const next = {...credentials};
                        delete next['mlek'];
                        delete next['mlsk'];
                        request.auth = {credentials: next};
                    }
                    delete request.mleKeys;
                });
            },
            {name: 'blong-fs-token-bridge'},
        ),
    );
    return {};
});
