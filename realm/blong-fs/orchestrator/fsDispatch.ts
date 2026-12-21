import {orchestrator} from '@feasibleone/blong';

import {FS_DEFAULTS, fsSettings, fsValidateSettings} from '../fs/fsConfig.ts';

/**
 * `orchestrator/fs.ts` — the realm's one served namespace.
 *
 * The handler group `orchestrator/fs/` carries the operations on `fs.*`; the port owns the
 * realm's settings under `fs.fsDispatch` (`@@F-641`). The port refuses to start when the settings
 * cannot describe a usable filesystem.
 */
export default orchestrator(blong => ({
    extends: 'orchestrator.dispatch',
    validation: blong.type.Object({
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
        namespace: blong.type.Optional(blong.type.String()),
        nodeName: blong.type.Optional(blong.type.String()),
        podSelector: blong.type.Optional(blong.type.String()),
        imports: blong.type.Optional(blong.type.Array(blong.type.Unknown())),
    }),
    activation: {
        default: {
            namespace: 'fs',
            imports: ['fs.fs'],
            ...FS_DEFAULTS,
        },
    },
    start() {
        super.connect();
        const self = this as unknown as {config?: Record<string, unknown>};
        fsValidateSettings(fsSettings(undefined, self.config));
        return super.start();
    },
}));
