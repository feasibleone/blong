import type {IPlatformApi} from '@feasibleone/blong';
import {secretRenderContext} from '@feasibleone/blong-fn/secret';
import * as lukaotVocabulary from '@feasibleone/lukaot';
import {watch} from 'chokidar';
import type {Dirent} from 'fs';
import {existsSync, mkdirSync, readFileSync, statSync, writeFileSync} from 'fs';
import {readdir} from 'fs/promises';
import minimist from 'minimist';
import {createRequire} from 'node:module';
import os from 'node:os';
import {hrtime} from 'node:process';
import {basename, dirname, extname, join, relative, resolve} from 'path';
import merge from 'ut-function.merge';
import ConfigRuntime from './ConfigRuntime.ts';
import './globals.d.ts';
import load from './load.ts';
import {attachVocabulary} from './responseContext.ts';
import timing from './timing.ts';

// The emitter's ambient context is `AsyncLocalStorage`-based, so the shared realm
// machinery reaches it by attachment rather than by import. Only the server has a
// vocabulary; in the browser every helper degrades to "no identity".
attachVocabulary(lukaotVocabulary);

const scan = async (...path: string[]): Promise<Dirent[]> =>
    (await readdir(join(...path), {withFileTypes: true})).sort((a, b) =>
        a < b ? -1 : a > b ? 1 : 0,
    );

/** The key a configuration's sealed values open with, from the environment the deployment sets. */
const masterKey = process.env.BLONG_MASTER_KEY;

const context = {
    platform: 'server',
    suite: 'blong',
    user: process.env.USER || os.userInfo().username || 'unknown',
    host: process.env.HOSTNAME || os.hostname() || 'unknown',
    // The pair an earlier version's files hold (`${decrypt('…')}`) and the function this one writes
    // (`${open('v1.…')}`): an authenticated envelope, so a wrong key throws rather than handing the
    // component bytes (`@@F-907` `@@D-1091`). With no key they are present and throwing, so a sealed
    // value names the missing key instead of `decrypt is not defined` (`@@D-1095`).
    ...secretRenderContext(masterKey),
};

const loadConfig: IPlatformApi['loadConfig'] = async (baseConfig, parentConfig, loadedConfigs) => {
    // ConfigRuntime is created only at the root call (when no api is provided)
    // and only when parentConfig is a string (suite name) so blong-config can
    // load external files that may change at runtime.
    if (typeof parentConfig === 'string') {
        context.suite = parentConfig;
        const configRuntime = new ConfigRuntime(baseConfig, loadedConfigs, parentConfig);
        return {
            loadedConfig: await configRuntime.load(),
            configRuntime,
        } as Awaited<ReturnType<IPlatformApi['loadConfig']>>;
    } else {
        return {
            loadedConfig: merge({}, baseConfig, ...loadedConfigs, parentConfig),
        } as Awaited<ReturnType<IPlatformApi['loadConfig']>>;
    }
};

// Parse CLI intents: first positional arg may be a file/folder target — exclude it from intents.
const allPositional = minimist(process.argv.slice(2))._ as string[];
const [maybeTarget, ...rest] = allPositional;
const targetIsFile = Boolean(maybeTarget && existsSync(resolve(maybeTarget)));
const cliIntents = targetIsFile ? rest : allPositional;

/**
 * `IPlatformApi.mkdirSync` — create a directory, parents included.
 *
 * Recursive and idempotent on purpose: callers use it to make sure a file's
 * parent exists before writing (kukum's `apply`), so a directory that is
 * already there must be a no-op rather than an `EEXIST`. Node's bare
 * `mkdirSync` throws on both an existing directory and a missing parent.
 */
const mkdirRecursiveSync = (path: string): void => {
    mkdirSync(path, {recursive: true});
};

const readFile = (path: string, options?: {encoding: BufferEncoding}): string | Buffer =>
    options ? readFileSync(path, {encoding: options.encoding}) : readFileSync(path);

export default load.bind(null, {
    platform: 'server',
    readdir: async (path: string) => readdir(path, {withFileTypes: true}),
    existsSync,
    createRequire,
    scan,
    join,
    basename,
    extname,
    dirname,
    loadConfig,
    resolve,
    relative,
    readFileSync: readFile,
    writeFileSync,
    mkdirSync: mkdirRecursiveSync,
    statSync,
    watch,
    timing: timing(hrtime),
    configs: ['server', ...cliIntents],
    context,
});
