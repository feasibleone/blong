import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {dirname, isAbsolute, join} from 'node:path';
import {fileURLToPath} from 'node:url';

/**
 * Structured lint diagnostics for Blong packages.
 *
 * This module is the reusable core of `blong-dev lint` (which keeps its
 * print-and-exit CLI behaviour) and is also importable by the runtime so that
 * `blong-kukum` can report tsc / cspell / eslint problems back to an API caller
 * after it scaffolds or edits source.
 *
 * It intentionally shells out to the same three tools the CLI uses — there is
 * no second, drifting implementation of "what lint means" in the monorepo.
 */

export type LintTool = 'tsc' | 'cspell' | 'eslint' | 'markdown';

export interface Diagnostic {
    /** Which tool produced the diagnostic. */
    tool: LintTool;
    severity: 'error' | 'warning';
    /** Absolute or cwd-relative path, as reported by the tool. */
    file?: string;
    line?: number;
    column?: number;
    message: string;
    /** ESLint rule id / cspell issue type / tsc code (e.g. `TS2345`). */
    rule?: string;
}

export interface LintCollectOptions {
    /**
     * Files to check, relative to `cwd`. When omitted, every tool runs with its
     * default (whole-package) scope.
     */
    files?: string[];
    /**
     * `changed` (default) scopes cspell/eslint to {@link files} while tsc still
     * type-checks the whole package (individual files break tsconfig
     * inheritance and cross-file resolution). `package` ignores `files` and
     * runs every tool over the package.
     */
    scope?: 'changed' | 'package';
    /** Restrict which tools run. Defaults to all three (when applicable). */
    tools?: LintTool[];
    /** Extra `node_modules/.bin` directories, searched before the defaults. */
    binPaths?: string[];
    /** Per-tool timeout in milliseconds. Defaults to 180000. */
    timeoutMs?: number;
    /** Explicit cspell config path (otherwise discovered by walking up). */
    cspellConfig?: string;
}

export interface LintResult {
    diagnostics: Diagnostic[];
    /** 0 when every tool exited cleanly. */
    exitCode: number;
    /** Tools that actually ran, in execution order. */
    ran: LintTool[];
}

const TS_EXT = /\.[cm]?tsx?$/i;
const SPELL_EXT = /\.([cm]?tsx?|md)$/i;
const LINT_EXT = /\.[cm]?[jt]sx?$/i;
const MD_EXT = /\.md$/i;

/** Extensions prettier is willing to write. */
const FORMAT_EXT = /\.[cm]?[jt]sx?$|\.(md|markdown|json|jsonc|ya?ml|css|scss|less|html?)$/i;

/**
 * True when at least one tool would read this path.
 *
 * A path that no tool matches is the other half of the silent-pass bug: the run
 * skips every tool, finds nothing to report and exits 0, which reads exactly like
 * a clean package.
 */
export function checkable(file: string): boolean {
    return SPELL_EXT.test(file) || LINT_EXT.test(file) || TS_EXT.test(file) || MD_EXT.test(file);
}

/**
 * The named files that do not exist, relative to `cwd`.
 *
 * A caller-supplied path is checked before anything runs, so a run that would have
 * examined nothing refuses the argument instead of reporting success.
 */
export function missingFiles(cwd: string, files: readonly string[]): string[] {
    return files.filter(file => !existsSync(isAbsolute(file) ? file : join(cwd, file)));
}

/** The binary is not named after the tool, so a name can be linted by a package. */
const TOOL_BIN: Partial<Record<LintTool, string>> = {markdown: 'markdownlint-cli2'};
const PATH_SEP = process.platform === 'win32' ? ';' : ':';
const DEFAULT_TIMEOUT = 180_000;

/** `node_modules/.bin` of this package — owns the pinned tool versions. */
const ownBin = fileURLToPath(new URL('./node_modules/.bin', import.meta.url));

interface RunResult {
    code: number;
    stdout: string;
    stderr: string;
}

/** `node_modules/.bin` directories from `startDir` up to the filesystem root. */
function* walkUpBin(startDir: string): Generator<string> {
    let dir = startDir;
    for (;;) {
        const bin = join(dir, 'node_modules', '.bin');
        if (existsSync(bin)) yield bin;
        const parent = dirname(dir);
        if (parent === dir) return;
        dir = parent;
    }
}

function resolveBin(tool: LintTool, cwd: string, extra: string[]): string | undefined {
    const name = TOOL_BIN[tool] ?? tool;
    const exe = process.platform === 'win32' ? `${name}.cmd` : name;
    for (const dir of [...extra, ownBin, ...walkUpBin(cwd)]) {
        const candidate = join(dir, exe);
        if (existsSync(candidate)) return candidate;
    }
    return undefined;
}

function run(
    command: string,
    args: string[],
    cwd: string,
    timeoutMs: number,
    env: NodeJS.ProcessEnv,
): Promise<RunResult> {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, {cwd, env, stdio: ['ignore', 'pipe', 'pipe']});
        let stdout = '';
        let stderr = '';
        const timer = setTimeout(() => {
            child.kill('SIGKILL');
        }, timeoutMs);
        child.stdout?.on('data', chunk => (stdout += String(chunk)));
        child.stderr?.on('data', chunk => (stderr += String(chunk)));
        child.on('error', error => {
            clearTimeout(timer);
            reject(error);
        });
        child.on('close', code => {
            clearTimeout(timer);
            resolve({code: code ?? 0, stdout, stderr});
        });
    });
}

/** Tolerant JSON parse: tolerates leading/trailing chatter on the stream. */
function parseJson(text: string): unknown {
    const trimmed = text.trim();
    if (!trimmed) return undefined;
    try {
        return JSON.parse(trimmed);
    } catch {
        // fall through to bracket extraction
    }
    for (const open of ['[', '{']) {
        const start = trimmed.indexOf(open);
        if (start < 0) continue;
        const close = open === '[' ? ']' : '}';
        const end = trimmed.lastIndexOf(close);
        if (end <= start) continue;
        try {
            return JSON.parse(trimmed.slice(start, end + 1));
        } catch {
            // try the next bracket flavour
        }
    }
    return undefined;
}

function hasTsConfig(dir: string): boolean {
    return existsSync(join(dir, 'tsconfig.json'));
}

const ESLINT_CONFIG_FILES = [
    'eslint.config.js',
    'eslint.config.mjs',
    'eslint.config.cjs',
    'eslint.config.ts',
    '.eslintrc.js',
    '.eslintrc.cjs',
    '.eslintrc.yaml',
    '.eslintrc.yml',
    '.eslintrc.json',
    '.eslintrc',
];

function hasEslintConfig(dir: string): boolean {
    return ESLINT_CONFIG_FILES.some(file => existsSync(join(dir, file)));
}

function findUp(startDir: string, filename: string): string | undefined {
    let dir = startDir;
    for (;;) {
        const candidate = join(dir, filename);
        if (existsSync(candidate)) return candidate;
        const parent = dirname(dir);
        if (parent === dir) return undefined;
        dir = parent;
    }
}

/** Parse `path(line,col): error TS1234: message` lines from `tsc --pretty false`. */
function parseTsc(stdout: string): Diagnostic[] {
    const diagnostics: Diagnostic[] = [];
    const withLocation = /^(.+?)\((\d+),(\d+)\): (error|warning) (TS\d+): (.*)$/gm;
    for (const match of stdout.matchAll(withLocation)) {
        diagnostics.push({
            tool: 'tsc',
            severity: match[4] === 'warning' ? 'warning' : 'error',
            file: match[1],
            line: Number(match[2]),
            column: Number(match[3]),
            rule: match[5],
            message: match[6].trim(),
        });
    }
    const withoutLocation = /^(error|warning) (TS\d+): (.*)$/gm;
    for (const match of stdout.matchAll(withoutLocation)) {
        diagnostics.push({
            tool: 'tsc',
            severity: match[1] === 'warning' ? 'warning' : 'error',
            rule: match[2],
            message: match[3].trim(),
        });
    }
    return diagnostics;
}

interface CspellIssue {
    line?: number;
    column?: number;
    text?: string;
    message?: string;
    severity?: string;
}

/** `path:line:col - message` — cspell's default (non-JSON) reporter format. */
const CSPELL_LINE = /^(.*?):(\d+):(\d+)\s+-\s+(.*)$/;

function parseCspell(stdout: string): Diagnostic[] {
    const raw = parseJson(stdout);
    if (raw) return parseCspellJson(raw);
    const diagnostics: Diagnostic[] = [];
    for (const line of stdout.split(/\r?\n/)) {
        const match = CSPELL_LINE.exec(line.trim());
        if (!match) continue;
        diagnostics.push({
            tool: 'cspell',
            severity: 'error',
            file: match[1],
            line: Number(match[2]),
            column: Number(match[3]),
            message: match[4].trim(),
        });
    }
    return diagnostics;
}

function parseCspellJson(raw: unknown): Diagnostic[] {
    const entries: unknown[] = Array.isArray(raw)
        ? raw
        : Array.isArray((raw as {issues?: unknown[]}).issues)
          ? (raw as {issues: unknown[]}).issues
          : Array.isArray((raw as {errors?: unknown[]}).errors)
            ? (raw as {errors: unknown[]}).errors
            : [];
    const diagnostics: Diagnostic[] = [];
    for (const entry of entries) {
        if (!entry || typeof entry !== 'object') continue;
        const record = entry as {file?: string; uri?: string; errors?: CspellIssue[]} & CspellIssue;
        const file = record.file ?? record.uri;
        const issues = Array.isArray(record.errors) ? record.errors : [record];
        for (const issue of issues) {
            const message = issue.text ?? issue.message;
            if (!message) continue;
            diagnostics.push({
                tool: 'cspell',
                severity: 'error',
                file,
                line: issue.line,
                column: issue.column,
                message: String(message).trim(),
                rule: issue.severity,
            });
        }
    }
    return diagnostics;
}

interface EslintMessage {
    line?: number;
    column?: number;
    severity?: number;
    message?: string;
    ruleId?: string | null;
}

function parseEslint(stdout: string): Diagnostic[] {
    const raw = parseJson(stdout);
    if (!Array.isArray(raw)) return [];
    const diagnostics: Diagnostic[] = [];
    for (const entry of raw) {
        if (!entry || typeof entry !== 'object') continue;
        const record = entry as {filePath?: string; messages?: EslintMessage[]};
        for (const message of record.messages ?? []) {
            diagnostics.push({
                tool: 'eslint',
                severity: message.severity === 1 ? 'warning' : 'error',
                file: record.filePath,
                line: message.line,
                column: message.column,
                rule: message.ruleId ?? undefined,
                message: message.message ?? 'eslint problem',
            });
        }
    }
    return diagnostics;
}

interface MarkdownlintIssue {
    file: string;
    line: number;
    column?: number;
    severity: 'error' | 'warning';
    rule: string;
    message: string;
}

/**
 * `path:line[:col] error MD013/rule/rule message` — markdownlint's default
 * (non-JSON) reporter, one issue per line.
 *
 * The rule is matched loosely on purpose: markdownlint ids carry a variable number
 * of segments (`MD041/first-line-heading/first-line-h1`), and a pattern that
 * expected exactly two dropped the whole diagnostic — leaving the run printing a
 * green tick with a non-zero exit code behind it.
 */
const isWhitespace = (char: string | undefined): boolean =>
    char !== undefined && /\s/.test(char);
const allDigits = (value: string): boolean => {
    if (value === '') return false;
    for (const char of value) if (char < '0' || char > '9') return false;
    return true;
};

/** Parse a `file:line[:column]` prefix and the rest of a markdownlint diagnostic line. */
function parseMarkdownlintLine(line: string): MarkdownlintIssue | null {
    let fieldEnd = 0;
    while (fieldEnd < line.length && !isWhitespace(line[fieldEnd])) fieldEnd += 1;
    if (fieldEnd === 0 || fieldEnd >= line.length) return null;
    const location = line.slice(0, fieldEnd);
    let fieldIndex = fieldEnd;
    while (fieldIndex < line.length && isWhitespace(line[fieldIndex])) fieldIndex += 1;
    let severity: 'error' | 'warning' | undefined;
    if (line.startsWith('error', fieldIndex) && isWhitespace(line[fieldIndex + 5])) {
        severity = 'error';
        fieldIndex += 5;
    } else if (line.startsWith('warning', fieldIndex) && isWhitespace(line[fieldIndex + 7])) {
        severity = 'warning';
        fieldIndex += 7;
    } else {
        return null;
    }
    const whitespaceStart = fieldIndex;
    while (fieldIndex < line.length && isWhitespace(line[fieldIndex])) fieldIndex += 1;
    if (fieldIndex === whitespaceStart || fieldIndex >= line.length) return null;
    const ruleStart = fieldIndex;
    while (fieldIndex < line.length && !isWhitespace(line[fieldIndex])) fieldIndex += 1;
    const rule = line.slice(ruleStart, fieldIndex);
    const ruleWhitespaceStart = fieldIndex;
    while (fieldIndex < line.length && isWhitespace(line[fieldIndex])) fieldIndex += 1;
    if (fieldIndex === ruleWhitespaceStart || fieldIndex >= line.length) return null;
    const message = line.slice(fieldIndex);

    const lastColon = location.lastIndexOf(':');
    if (lastColon <= 0) return null;
    const lastPart = location.slice(lastColon + 1);
    if (!allDigits(lastPart)) return null;
    const previousColon = location.lastIndexOf(':', lastColon - 1);
    if (previousColon > 0) {
        const middle = location.slice(previousColon + 1, lastColon);
        if (allDigits(middle)) {
            return {
                file: location.slice(0, previousColon),
                line: Number(middle),
                column: Number(lastPart),
                severity,
                rule,
                message,
            };
        }
    }
    return {
        file: location.slice(0, lastColon),
        line: Number(lastPart),
        severity,
        rule,
        message,
    };
}

/** Parse markdownlint-cli2 output. Exported so its own rules are unit-tested. */
export function parseMarkdownlint(text: string): Diagnostic[] {
    const diagnostics: Diagnostic[] = [];
    for (const raw of text.split('\n')) {
        const issue = parseMarkdownlintLine(raw.trim());
        if (!issue) continue;
        diagnostics.push({
            tool: 'markdown',
            file: issue.file,
            line: issue.line,
            column: issue.column,
            severity: issue.severity,
            rule: issue.rule,
            message: issue.message,
        });
    }
    return diagnostics;
}

/**
 * Run tsc / cspell / eslint / markdownlint over `cwd` and return structured
 * diagnostics.
 *
 * Never calls `process.exit` — callers decide what to do with {@link LintResult.exitCode}.
 * Tools that cannot be resolved are skipped rather than failing the run.
 */
export async function lintCollect(
    cwd: string,
    options: LintCollectOptions = {},
): Promise<LintResult> {
    const scope = options.scope ?? (options.files?.length ? 'changed' : 'package');
    const staged = scope === 'changed';
    const files = options.files ?? [];
    const enabled = new Set<LintTool>(options.tools ?? ['tsc', 'cspell', 'eslint', 'markdown']);
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT;
    const binPaths = options.binPaths ?? [];

    const tsFiles = files.filter(file => TS_EXT.test(file));
    const spellFiles = files.filter(file => SPELL_EXT.test(file));
    const lintFiles = files.filter(file => LINT_EXT.test(file));
    const markdownFiles = files.filter(file => MD_EXT.test(file));

    const env: NodeJS.ProcessEnv = {
        ...process.env,
        PATH: [ownBin, join(cwd, 'node_modules', '.bin'), process.env['PATH'] ?? ''].join(PATH_SEP),
    };

    const diagnostics: Diagnostic[] = [];
    const ran: LintTool[] = [];
    let exitCode = 0;

    const failure = async (tool: LintTool, args: string[]): Promise<RunResult | undefined> => {
        const bin = resolveBin(tool, cwd, binPaths);
        if (!bin) return undefined;
        ran.push(tool);
        const result = await run(bin, args, cwd, timeoutMs, env);
        if (result.code !== 0) exitCode = 1;
        return result;
    };

    // ── tsc ──────────────────────────────────────────────────────────────────
    // Always the full package: passing individual files breaks tsconfig
    // inheritance and cross-file type resolution.
    if (enabled.has('tsc') && hasTsConfig(cwd) && (!staged || tsFiles.length > 0)) {
        const result = await failure('tsc', ['--noEmit', '--pretty', 'false']);
        if (result) diagnostics.push(...parseTsc(result.stdout + '\n' + result.stderr));
    }

    // ── cspell ───────────────────────────────────────────────────────────────
    if (enabled.has('cspell')) {
        const cspellConfig = options.cspellConfig ?? findUp(cwd, 'cspell.config.yaml');
        const targets = spellFiles.length > 0 ? spellFiles : ['**/*.ts', '**/*.tsx', '**/*.md'];
        if (!staged || spellFiles.length > 0) {
            const args = ['--no-progress', '--no-summary', '--no-must-find-files'];
            if (cspellConfig) args.push('--config', cspellConfig);
            args.push(...targets);
            const result = await failure('cspell', args);
            if (result) diagnostics.push(...parseCspell(result.stdout));
        }
    }

    // ── eslint ───────────────────────────────────────────────────────────────
    if (enabled.has('eslint') && hasEslintConfig(cwd)) {
        const targets = staged ? lintFiles : ['.'];
        if (targets.length > 0) {
            const result = await failure('eslint', [
                '--max-warnings',
                '0',
                // Naming an ignored file on the command line makes eslint warn about it, and a
                // warning fails the run: skip it, exactly as a whole-package run would.
                '--no-warn-ignored',
                '-f',
                'json',
                ...targets,
            ]);
            if (result) diagnostics.push(...parseEslint(result.stdout));
        }
    }

    // ── markdown ─────────────────────────────────────────────────────────────
    // Only for the files the caller named: markdownlint reports the whole file
    // and a package can carry thousands of pre-existing markdown files (the docs
    // site does), so a package-wide run would drown the diagnostics the caller
    // asked about.
    if (enabled.has('markdown') && staged && markdownFiles.length > 0) {
        // markdownlint resolves its config from the working directory, which is the
        // package being linted — so the repository's config has to be named, exactly
        // as cspell's is above.
        const config = findUp(cwd, '.markdownlint.jsonc') ?? findUp(cwd, '.markdownlint.json');
        const args = ['--no-globs'];
        if (config) args.push('--config', config);
        args.push(...markdownFiles);
        const result = await failure('markdown', args);
        if (result) diagnostics.push(...parseMarkdownlint(result.stdout + '\n' + result.stderr));
    }

    return {diagnostics, exitCode, ran};
}

/** Options for {@link lintFix}. */
export interface LintFixOptions {
    /** Extra `node_modules/.bin` directories, searched before the defaults. */
    binPaths?: string[];
    /**
     * Absolute path of the pinned prettier, omitted when it is not installed.
     *
     * The repository pins prettier v3 in a rush autoinstaller while packages carry
     * their own (v2) copy, and the wrong major rewrites list markers and prose
     * wraps — so the caller resolves it and this never guesses.
     */
    prettierBin?: string;
    /** Per-tool timeout in milliseconds. Defaults to 180000. */
    timeoutMs?: number;
}

/** What a repair pass did. */
export interface LintFixResult {
    /** Tools that ran, in order. */
    ran: string[];
    /** Notes for the reader — a tool that could not be found is not a failure. */
    notes: string[];
}

/**
 * Repair the named files, in the order that leaves them lint-clean.
 *
 * Prettier runs first and last: it is what aligns a table and re-wraps prose to the
 * configured width, while markdownlint's own fixes are not written to that width.
 * Without the final pass the next `lint` reports the file as still unformatted, and
 * without the first one markdownlint reports alignment prettier would have fixed —
 * which is exactly the manual `edit, prettier, lint` order F-241 described.
 *
 * Never throws and never decides the exit code: the report that follows is what a
 * caller reads.
 */
export async function lintFix(
    cwd: string,
    files: readonly string[],
    options: LintFixOptions = {},
): Promise<LintFixResult> {
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT;
    const binPaths = options.binPaths ?? [];
    const env: NodeJS.ProcessEnv = {
        ...process.env,
        PATH: [ownBin, join(cwd, 'node_modules', '.bin'), process.env['PATH'] ?? ''].join(PATH_SEP),
    };
    const formattable = files.filter(file => FORMAT_EXT.test(file));
    const markdown = files.filter(file => MD_EXT.test(file));
    const ran: string[] = [];
    const notes: string[] = [];

    const prettier = async (): Promise<void> => {
        if (!options.prettierBin || formattable.length === 0) return;
        await run(options.prettierBin, ['--write', ...formattable], cwd, timeoutMs, env);
        if (!ran.includes('prettier')) ran.push('prettier');
    };

    if (!options.prettierBin) {
        notes.push(
            'prettier was not found (the rush-prettier autoinstaller is not installed) — ' +
                'table alignment may still be reported',
        );
    }

    await prettier();

    if (markdown.length > 0) {
        const bin = resolveBin('markdown', cwd, binPaths);
        if (bin) {
            const config = findUp(cwd, '.markdownlint.jsonc') ?? findUp(cwd, '.markdownlint.json');
            const args = ['--fix', '--no-globs'];
            if (config) args.push('--config', config);
            args.push(...markdown);
            await run(bin, args, cwd, timeoutMs, env);
            ran.push('markdownlint --fix');
        } else {
            notes.push('markdownlint was not found — markdown rules were not repaired');
        }
    }

    await prettier();

    return {ran, notes};
}

/** Convenience: true when {@link lintCollect} found neither errors nor warnings. */
export function hasProblems(result: LintResult): boolean {
    return result.diagnostics.length > 0 || result.exitCode !== 0;
}

/**
 * The markdown rules `markdownlint --fix` repairs itself.
 *
 * The list is markdownlint's own fixable set, and it is here so a run can *say* that a finding is
 * mechanical instead of leaving the reader to repair it by hand — which is how a session ends up
 * with a throwaway script for re-aligning a table.
 */
export const FIXABLE_MARKDOWN_RULES: ReadonlySet<string> = new Set([
    'MD004',
    'MD005',
    'MD007',
    'MD009',
    'MD010',
    'MD011',
    'MD012',
    'MD014',
    'MD018',
    'MD019',
    'MD020',
    'MD021',
    'MD022',
    'MD023',
    'MD026',
    'MD027',
    'MD030',
    'MD031',
    'MD032',
    'MD034',
    'MD037',
    'MD038',
    'MD039',
    'MD044',
    'MD047',
    'MD049',
    'MD050',
    'MD051',
    'MD053',
    'MD054',
    'MD058',
]);

/**
 * The rules {@link lintFix} repairs, which is one set larger than markdownlint's.
 *
 * `MD013` (line length) and `MD060` (table alignment) have no fixer in markdownlint, because only a
 * formatter knows the configured width — prettier is what aligns the pipes and re-wraps the prose,
 * and `lintFix` runs it before and after. Naming them here is what makes the CLI's hint honest.
 */
export const REPAIRED_MARKDOWN_RULES: ReadonlySet<string> = new Set([
    ...FIXABLE_MARKDOWN_RULES,
    'MD013',
    'MD060',
]);

/** The bare rule id of a markdownlint diagnostic (`MD060/table-column-style` → `MD060`). */
export function markdownRuleId(rule: string | undefined): string {
    return (rule ?? '').split('/')[0] ?? '';
}

/** How many of these diagnostics `--fix` would repair without a decision from a person. */
export function repairableCount(diagnostics: readonly Diagnostic[]): number {
    return diagnostics.filter(
        diagnostic =>
            diagnostic.tool === 'markdown' &&
            REPAIRED_MARKDOWN_RULES.has(markdownRuleId(diagnostic.rule)),
    ).length;
}

/**
 * One diagnostic as a single terminal line.
 *
 * A rendering of {@link Diagnostic}, so it belongs beside the type — and both
 * `blong-dev lint` and this package's own `bin/lint.ts` need it.
 */
export function formatDiagnostic(diagnostic: Diagnostic): string {
    const location =
        diagnostic.file == null
            ? ''
            : `${diagnostic.file}${diagnostic.line == null ? '' : `:${diagnostic.line}`}${
                  diagnostic.column == null ? '' : `:${diagnostic.column}`
              }  `;
    const rule = diagnostic.rule ? ` [${diagnostic.rule}]` : '';
    const mark = diagnostic.severity === 'warning' ? '⚠️' : '❌';
    return `  ${mark} ${location}${diagnostic.tool}${rule}: ${diagnostic.message}`;
}
