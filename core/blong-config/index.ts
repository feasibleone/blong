import {secretRenderContext} from '@feasibleone/blong-fn/secret';
import {renderAll} from '@feasibleone/blong-template';
import minimist from 'minimist';
import rc from 'rc';
import stripJsonComments from 'strip-json-comments';
import merge from 'ut-function.merge';
import yaml from 'yaml';

/** One contradiction between `name` and `name?` in a single configuration source. */
export interface IOptionalKeyIssue {
    /** Dotted path of the object holding both keys; `(root)` for the source itself. */
    path: string;
    /** A sentence naming the source and both keys. */
    message: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Report an object that holds both `name` and `name?` at the same level.
 *
 * Detected per source before sources merge, because merging loses which file
 * contributed a key; two different sources carrying the two forms are a valid
 * merge with the explicit key winning (`@@D-1421`).
 */
export function checkOptionalKeyPairs(
    source: unknown,
    sourceLabel?: string,
    basePath = '',
): IOptionalKeyIssue[] {
    const issues: IOptionalKeyIssue[] = [];
    const visit = (node: unknown, path: string): void => {
        if (Array.isArray(node)) {
            node.forEach((item, index) => visit(item, path ? `${path}[${index}]` : `[${index}]`));
            return;
        }
        if (!isPlainObject(node)) return;
        for (const key of Object.keys(node)) {
            if (key.length > 1 && key.endsWith('?')) {
                const name = key.slice(0, -1);
                if (Object.hasOwn(node, name)) {
                    const level = path || '(root)';
                    issues.push({
                        path: level,
                        message:
                            `contradictory keys '${name}' and '${key}' in the same configuration ` +
                            `source${sourceLabel ? ` '${sourceLabel}'` : ''} at '${level}' — ` +
                            `use one form of the key`,
                    });
                }
            }
            visit(node[key], path ? `${path}.${key}` : key);
        }
    };
    visit(source, basePath);
    return issues;
}

/** Format a per-source check failure in the same shape config validation uses. */
function formatSourceIssues(sourceLabel: string, issues: IOptionalKeyIssue[]): string {
    return (
        `Invalid configuration for ${sourceLabel}:` +
        issues.map(issue => `\n  ${issue.path}: ${issue.message}`).join('')
    );
}

/** Throw when one source carries both forms of the same key. */
export function assertOptionalKeyPairs(source: unknown, sourceLabel: string): void {
    const issues = checkOptionalKeyPairs(source, sourceLabel);
    if (issues.length) throw new Error(formatSourceIssues(sourceLabel, issues));
}

function parse(content: string): object {
    if (/^\s*{/.test(content)) return JSON.parse(stripJsonComments(content));
    let result: object | undefined;
    let yamlError: (Error & {source?: string}) | undefined;
    try {
        result = yaml.parse(content);
    } catch (error) {
        yamlError = error as Error & {source?: string};
        delete yamlError.source;
    }
    if (result && typeof result !== 'string') return result;
    if (yamlError) throw yamlError;
    return {};
}

type Config = {
    configName?: string;
    suite?: string;
    merge?: object;
};

/**
 * What a load read, reported to the caller so a process can say where its
 * configuration came from. Names only — never values, so a secret in an rc file
 * or an environment variable is not copied into a log line.
 *
 * `files` are the rc files `rc` actually found and read, in the order it merged
 * them; `env` are the environment variable names it matched (by the
 * `BLONG_<suffix>_` / `BLONG_<suite>_<suffix>_` prefixes, plus the four the
 * loader reads itself); `argv` are the command-line keys (without the leading
 * dashes) that carried a value.
 */
export interface ConfigSources {
    files: string[];
    env: string[];
    argv: string[];
    cwd: string | undefined;
}

/**
 * The environment variable names a load consumed, in a stable order.
 *
 * The prefixes are the ones `rc` matches against when it is asked for a name
 * (`name + '_'`, compared case-insensitively), plus the four the loader reads
 * directly. Collected here rather than read off `process.env` by the caller, so
 * one definition of "what this load read" exists.
 */
function collectEnv(names: string[]): string[] {
    const env = (globalThis as {process?: {env?: Record<string, string | undefined>}}).process?.env;
    if (!env) return [];
    const prefixes = names.map(name => `${name}_`.toLowerCase());
    const direct = ['BLONG_PLATFORM', 'BLONG_METHOD', 'BLONG_ENV', 'BLONG_MASTER_KEY'];
    return Object.keys(env)
        .filter(
            key =>
                env[key] !== undefined &&
                (direct.includes(key) ||
                    prefixes.some(prefix => key.toLowerCase().startsWith(prefix))),
        )
        .sort();
}

function load({
    params,
    app,
    method,
    env,
    version,
    config,
    context,
    defaultConfig,
    onSources,
}: {
    params?: object;
    app?: string;
    method?: string;
    env?: string;
    version?: string;
    config?: Config | Config[];
    context?: object;
    defaultConfig?: Config;
    /** Called once with what the load read (files, env names, argv keys). */
    onSources?: (sources: ConfigSources) => void;
} = {}) {
    const argv = merge([{}, minimist(process.argv.slice(2))], {convert: true}) as unknown as {
        _: string[];
        env?: string;
        [key: string]: unknown;
    };
    const platform = process.env.BLONG_PLATFORM || app || argv._[0] || 'server';
    const baseConfig = {
        version,
        platform,
        method: process.env.BLONG_METHOD || method || argv._[1] || 'debug',
        env: (process.env.BLONG_ENV || env || argv.env || 'microservice,integration,dev').split(
            ',',
        ),
        configName: '',
    };
    const configs = [defaultConfig].filter(Boolean);
    if (config) {
        if (Array.isArray(config)) configs.push(...config);
        else configs.push(config);
    }

    if (params) configs.push(params);

    const _merged = merge<{configName?: string; mergeOptions?: object; suite?: string}>(
        {} as {configName?: string; mergeOptions?: object; suite?: string},
        ...configs.map((config = {}) => {
            return {
                configName: config?.configName,
                mergeOptions: config?.merge,
                suite: config?.suite,
            };
        }),
    );
    const mergeOptions = _merged.mergeOptions ?? {};
    const suite = _merged.suite ?? 'blong';
    let configName = _merged.configName;

    const suffix = baseConfig.env[baseConfig.env.length - 1] || 'dev';
    if (!configName) {
        baseConfig.configName = configName = `blong_${suite.replace(/[-/\\]/g, '_')}_${suffix}`;
    }
    // Record every rc file as its own source so the same-source check below can
    // tell one file carrying both `name` and `name?` from two files carrying one
    // form each (`@@D-1421`).
    const rcSources: {label: string; source: object}[] = [];
    const recordingParse =
        (base: string, index: {count: number}) =>
        (content: string): object => {
            index.count += 1;
            const parsed = parse(content);
            rcSources.push({label: `${base} file ${index.count}`, source: parsed});
            return parsed;
        };
    const rcShared = rc(
        `blong_${suffix}`,
        {},
        argv,
        recordingParse(`shared rc (blong_${suffix})`, {count: 0}),
    ) as Config & {configs?: string[]};
    const rcSuite = rc(
        configName,
        {},
        argv,
        recordingParse(`suite rc (${configName})`, {count: 0}),
    ) as Config & {configs?: string[]};
    configs.push(rcShared);
    configs.push(rcSuite);

    // Report what the load read, before the merge throws away the bookkeeping
    // keys `rc` adds (`configs`, `config`). Files are deduplicated because an
    // argv `--config=` is appended by both calls.
    onSources?.({
        files: [...new Set([...(rcShared.configs ?? []), ...(rcSuite.configs ?? [])])],
        env: collectEnv([`blong_${suffix}`, configName]),
        argv: Object.keys(argv)
            .filter(key => key !== '_')
            .sort(),
        cwd: (globalThis as {process?: {cwd: () => string}}).process?.cwd(),
    });

    configs.unshift(baseConfig);

    // One source carrying both `name` and `name?` is contradictory and is
    // rejected before the merge, while provenance still exists (`@@D-1421`).
    const checkSource = (source: unknown, label: string): void => {
        if (source) assertOptionalKeyPairs(source, label);
    };
    checkSource(defaultConfig, 'default configuration');
    const explicitConfigs = Array.isArray(config) ? config : config ? [config] : [];
    explicitConfigs.forEach((entry, index) => checkSource(entry, `configuration source ${index}`));
    checkSource(params, 'loader parameters');
    for (const {label, source} of rcSources) checkSource(source, label);
    checkSource(argv, 'command line');

    // The key a sealed value opens with: `decrypt` is the pair an earlier version's files hold
    // (`${decrypt('…')}`), `open` the authenticated envelope this one writes (`${open('v1.…')}`).
    // A process with no key gets the same three names throwing the sentence that says so — a value
    // sealed in the file it was asked to render must not fail as `decrypt is not defined`.
    const masterKey = process.env.BLONG_MASTER_KEY;

    return !context && !masterKey
        ? merge(configs, mergeOptions)
        : renderAll(merge(configs, mergeOptions), {
              ...context,
              ...secretRenderContext(masterKey),
          });
}

export default load;
