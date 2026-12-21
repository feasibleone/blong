import {realm} from '@feasibleone/blong';

import {FS_DEFAULTS, FS_GOGO_ROOT, FS_SUITE_ROOT} from './fs/fsConfig.ts';

/**
 * `server.ts` — the `fs` realm entry point (server platform).
 *
 * The realm keeps no database: there is no `adapter/db`, no `meta/type` and no subject CRUD. The
 * layers `k8s` adapter, `orchestrator`, `gateway`, `error` and `server/test` are auto-discovered.
 *
 * It is a companion (`@@D-1308`): every process that carries it binds the `fs` namespace and can
 * answer the filesystem routes for itself, while a request naming another pod is forwarded through
 * the Kubernetes API server pod proxy. `enabled` defaults to false so a production deployment that
 * loads the package exposes nothing useful (`@@D-1307`).
 */
export default realm(blong => ({
    url: import.meta.url,
    validation: blong.type.Object({
        // The dispatch port's block is where the settings are written (`@@F-641`); the realm schema
        // declares its shape for the realm-level check and the port validates the block itself.
        fsDispatch: blong.type.Optional(
            blong.type.Object({
                enabled: blong.type.Optional(blong.type.Boolean()),
                roots: blong.type.Optional(
                    blong.type.Record(blong.type.String(), blong.type.String()),
                ),
                maxFileSize: blong.type.Optional(blong.type.Number()),
                gatewayPort: blong.type.Optional(blong.type.Number()),
                targetScope: blong.type.Optional(blong.type.String()),
                shell: blong.type.Optional(
                    blong.type.Object({
                        enabled: blong.type.Optional(blong.type.Boolean()),
                        timeoutMs: blong.type.Optional(blong.type.Number()),
                        maxOutputBytes: blong.type.Optional(blong.type.Number()),
                    }),
                ),
            }),
        ),
        // The realm declares its own deployment role, so the block it writes it in is part of the shape.
        k8s: blong.type.Optional(
            blong.type.Object({k8sRealmRole: blong.type.Optional(blong.type.String())}),
        ),
    }),
    config: {
        default: {
            // The realm's own defaults are written inside its own block, the way a suite writes them.
            k8s: {k8sRealmRole: 'companion'},
            fsDispatch: {
                enabled: false,
                roots: {suite: FS_SUITE_ROOT, gogo: FS_GOGO_ROOT},
                maxFileSize: FS_DEFAULTS.maxFileSize,
                gatewayPort: FS_DEFAULTS.gatewayPort,
                targetScope: FS_DEFAULTS.targetScope,
                shell: {...FS_DEFAULTS.shell},
            },
        },
    },
}));
