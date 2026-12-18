import {realm} from '@feasibleone/blong';

/**
 * server.ts — `blong-browser`'s server half.
 *
 * A companion realm carried by every process: it owns no Service of its own, and the gateway that
 * serves the page answers `browser.config.get` from it (`@@D-1213`). The entry imports no browser
 * or React module, so a process that serves JSON never loads PrimeReact.
 */
export default realm(blong => ({
    url: import.meta.url,
    children: ['./serverConfig'],
    validation: blong.type.Object({
        config: blong.type.Optional(blong.type.Object({}, {additionalProperties: true})),
        k8s: blong.type.Optional(
            blong.type.Object({k8sRealmRole: blong.type.Optional(blong.type.String())}),
        ),
    }),
    config: {
        default: {
            k8s: {k8sRealmRole: 'companion'},
            serverConfig: {},
            // The root `adapter/`, `orchestrator/` and `lukaot/` folders belong to the browser
            // platform. Only the companion adapter in `serverConfig/` loads on the server.
            adapter: false,
            orchestrator: false,
            lukaot: false,
        },
    },
}));
