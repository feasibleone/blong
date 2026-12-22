import {rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

/** The separate rc file used to exercise ConfigRuntime without racing the live watcher. */
export const runtimeRcPath = (): string =>
    join(process.cwd(), '.blong_config_hot_reload_runtime_devrc');

/** Write the standalone ConfigRuntime probe rc; the caller deletes it in `finally`. */
export function writeRuntimeRc(marker: string): void {
    writeFileSync(
        runtimeRcPath(),
        `configReload:\n  namespace:\n    config:\n      reload:\n        marker: ${marker}\n`,
        'utf8',
    );
}

export function removeRuntimeRc(): void {
    rmSync(runtimeRcPath(), {force: true});
}
