/**
 * Guard against untyped validation schemas (`@@D-1469` `@@D-1470` `@@D-1471`).
 *
 * Gateway validation files and generated `~.schema.ts` files must not introduce `Type.Unknown()`
 * or bare `unknown` handler types. An occurrence is allowed only when a nearby `@@D-` reference
 * records why the payload is genuinely opaque (for example an external callback body or a
 * binary/observer value), or when the path is listed in the allowlist below with a reason.
 * Generated schema files are also compared with the generator output so a hand edit cannot drift.
 */
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {dirname, isAbsolute, join, relative, resolve, sep} from 'node:path';

export interface ISchemaFinding {
    path: string;
    line: number;
    message: string;
}

export interface ISchemaGuardOptions {
    cwd?: string;
    files?: string[];
    /** Path (repository-relative or absolute) to the reason it may keep an unknown schema. */
    allow?: Record<string, string>;
}

/** Paths whose opaque payload is accepted, with the reason recorded beside the entry. */
export const SCHEMA_UNKNOWN_ALLOWLIST: Record<string, string> = {};

const SKIP_DIRS = new Set([
    'node_modules',
    'dist',
    '.git',
    '.tap',
    '.ci-report',
    '.playwright',
    'coverage',
    '.kukum-test',
]);

const toPosix = (path: string): string => path.split(sep).join('/');

export function isGatewayValidation(path: string): boolean {
    const normalized = toPosix(path);
    if (/\.(?:test|spec|play)\.tsx?$/.test(normalized)) return false;
    return /(^|\/)gateway\/.+\.tsx?$/.test(normalized);
}

export function isGeneratedSchema(path: string): boolean {
    return /(^|\/)~\.schema\.ts$/.test(toPosix(path));
}

function stripComments(text: string): string {
    return text
        .replace(/\/\*[\s\S]*?\*\//g, block => block.replace(/[^\n]/g, ' '))
        .replace(/\/\/[^\n]*/g, line => ' '.repeat(line.length));
}

function isAnnotated(lines: readonly string[], index: number): boolean {
    const from = Math.max(0, index - 3);
    const to = Math.min(lines.length, index + 4);
    for (let cursor = from; cursor < to; cursor += 1) {
        if (/@@D-\d+/.test(lines[cursor] ?? '')) return true;
    }
    return false;
}

function allowed(path: string, cwd: string, allow: Record<string, string>): boolean {
    const absolute = toPosix(path);
    const relativePath = toPosix(relative(cwd, path));
    return (
        Object.hasOwn(allow, absolute) ||
        Object.hasOwn(allow, relativePath) ||
        Object.hasOwn(allow, toPosix(path).replace(/^\.\//, '')) ||
        Object.hasOwn(allow, relativePath.replace(/^\.\//, ''))
    );
}

function findingsForFile(
    file: string,
    options: ISchemaGuardOptions,
): ISchemaFinding[] {
    const cwd = options.cwd ?? process.cwd();
    const allow = options.allow ?? SCHEMA_UNKNOWN_ALLOWLIST;
    if (allowed(file, cwd, allow)) return [];
    const text = readFileSync(file, 'utf8');
    const originalLines = text.split(/\r?\n/);
    const codeLines = stripComments(text).split(/\r?\n/);
    const findings: ISchemaFinding[] = [];
    const seen = new Set<string>();
    const push = (line: number, message: string): void => {
        const key = `${line}:${message}`;
        if (seen.has(key)) return;
        seen.add(key);
        findings.push({path: file, line, message});
    };
    const scan = (
        pattern: RegExp,
        message: string,
    ): void => {
        for (let index = 0; index < codeLines.length; index += 1) {
            const line = codeLines[index] ?? '';
            if (!pattern.test(line)) continue;
            if (isAnnotated(originalLines, index)) continue;
            push(index + 1, message);
        }
    };
    if (isGatewayValidation(file) || isGeneratedSchema(file)) {
        scan(
            /\b(?:type|Type)\.Unknown\s*\(\s*\)/,
            'Type.Unknown() leaves the schema untyped — use concrete TypeBox types or an open ' +
                'record, and annotate an opaque payload with @@D-1471 (@@D-1469)',
        );
        scan(
            /\bunknown\b/,
            "bare 'unknown' leaves the schema untyped — give the value a concrete type or an " +
                'open record, and annotate an opaque payload with @@D-1471 (@@D-1469)',
        );
    }
    return findings;
}

function normalizeSchemaSource(source: string): string {
    return source
        .replace(/\r\n/g, '\n')
        .replace(/\/\/[^\n]*/g, '')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\s+/g, '')
        .replace(/;+/g, '')
        .replace(/,([)\]}])/g, '$1');
}

function schemaHandlerFiles(directory: string): Array<{filename: string; name: string}> {
    let entries: string[];
    try {
        entries = readdirSync(directory);
    } catch {
        return [];
    }
    return entries
        .filter(
            entry =>
                entry.endsWith('.ts') &&
                entry !== '~.schema.ts' &&
                !entry.endsWith('.test.ts') &&
                !entry.endsWith('.play.ts'),
        )
        .sort()
        .map(entry => ({
            filename: join(directory, entry),
            name: entry.replace(/\.ts$/, ''),
        }));
}

async function generator(): Promise<{
    generateSchemaSource: (
        files: Array<{filename: string; name: string}>,
        options: {readFile: (filename: string) => string | undefined},
    ) => Promise<string | undefined>;
}> {
    const url = new URL('../../../../core/blong-gogo/src/schemaGen.ts', import.meta.url);
    return import(url.href);
}

export async function expectedSchemaForDirectory(
    directory: string,
): Promise<string | undefined> {
    const files = schemaHandlerFiles(directory);
    if (!files.length) return undefined;
    const {generateSchemaSource} = await generator();
    return generateSchemaSource(files, {
        readFile: filename => {
            try {
                return readFileSync(filename, 'utf8');
            } catch {
                return undefined;
            }
        },
    });
}

export async function schemaDrift(file: string): Promise<string | undefined> {
    const current = readFileSync(file, 'utf8');
    const expected = await expectedSchemaForDirectory(dirname(file));
    if (expected === undefined) return undefined;
    if (normalizeSchemaSource(current) === normalizeSchemaSource(expected)) return undefined;
    return (
        'generated ~.schema.ts is out of date — regenerate it from the handler types ' +
        '(@@D-1470), never hand-edit it'
    );
}

function isRelevant(path: string): boolean {
    return isGatewayValidation(path) || isGeneratedSchema(path);
}

function collectUnder(root: string): string[] {
    const found: string[] = [];
    const walk = (directory: string): void => {
        let entries;
        try {
            entries = readdirSync(directory, {withFileTypes: true});
        } catch {
            return;
        }
        for (const entry of entries) {
            if (entry.isDirectory()) {
                if (SKIP_DIRS.has(entry.name)) continue;
                walk(join(directory, entry.name));
                continue;
            }
            const path = join(directory, entry.name);
            if (isRelevant(path)) found.push(path);
        }
    };
    walk(root);
    return found;
}

export async function checkValidationSchemas(
    options: ISchemaGuardOptions = {},
): Promise<ISchemaFinding[]> {
    const cwd = options.cwd ?? process.cwd();
    const candidates: string[] = [];
    if (options.files?.length) {
        for (const value of options.files) {
            const absolute = isAbsolute(value) ? value : resolve(cwd, value);
            let stat;
            try {
                stat = statSync(absolute);
            } catch {
                continue;
            }
            if (stat.isDirectory()) candidates.push(...collectUnder(absolute));
            else if (isRelevant(absolute)) candidates.push(absolute);
        }
    } else {
        candidates.push(...collectUnder(cwd));
    }
    const unique = [...new Set(candidates)].sort();
    const findings: ISchemaFinding[] = [];
    for (const file of unique) {
        findings.push(...findingsForFile(file, options));
        if (isGeneratedSchema(file)) {
            let drift: string | undefined;
            try {
                drift = await schemaDrift(file);
            } catch (error) {
                drift =
                    'could not regenerate ~.schema.ts from its handlers: ' +
                    (error as Error).message;
            }
            if (drift) findings.push({path: file, line: 1, message: drift});
        }
    }
    return findings;
}
