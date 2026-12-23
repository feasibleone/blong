import ts from 'typescript';
import {parse as parseYaml} from 'yaml';

import type {PrimitiveHost} from './engine.ts';

/**
 * Static capability coverage: every RBAC-guarded gateway method a realm
 * publishes must be named by a capability in the realm's own production seed
 * (or, for the two library realms, the shared access seed). @@D-1258 @@D-1259
 * @@D-1261
 */

export type DefinitionKind = 'validation' | 'model' | 'handler' | 'unparseable';

export interface PublicMethod {
    realm: string;
    /** Dotted method name (the triple the gateway serves). */
    method: string;
    /** Normalized method id: dots stripped, lower-cased (what authorize compares). */
    methodId: string;
    /** Realm-relative defining file. */
    file: string;
    kind: DefinitionKind;
    /** The action a capability must name (`authorizeAs ?? method`). */
    requiredAction: string;
    requiredActionId: string;
    /** True when the implementation lives in a test-only folder. */
    testOnly: boolean;
}

export interface CapabilityGrant {
    action: string;
    actionId: string;
    capability: string;
    /** The seed file, relative to the realm (or shared access realm). */
    seed: string;
    /** Realm that owns the seed, or `shared` for the shared access seed. */
    owner: string;
    kind: 'prod' | 'test';
}

export interface CapabilityFinding {
    realm: string;
    method: string;
    file: string;
    kind: DefinitionKind | 'exemption';
    requiredAction?: string;
    message: string;
    /** Where an otherwise-unaccepted grant named the action, when one exists. */
    grantedBy?: Array<{seed: string; owner: string; capability: string}>;
}

export interface MethodCoverage extends PublicMethod {
    covered: boolean;
    grantedBy?: {seed: string; owner: string; capability: string};
}

export interface CapabilityCoverageSummary {
    realms: number;
    methods: number;
    findings: number;
}

export interface CapabilityCoverageResult {
    target: string;
    realms: string[];
    findings: CapabilityFinding[];
    methods: MethodCoverage[];
    summary: CapabilityCoverageSummary;
}

export interface CapabilityCoverageOptions {
    /** Override the shared access realm root (tests, or a checkout without rush.json). */
    sharedAccessSeedRoot?: string;
}

/** Copy of the framework's `methodId` (`blong-gogo/src/lib.ts`). */
export function methodId(name: string): string {
    return name.replace(/\./g, '').toLowerCase();
}

/**
 * Copy of the framework's `methodParts` (`blong-gogo/src/lib.ts`).
 *
 * Kept verbatim so the scanner names a validation exactly as the registry
 * does; kukum cannot import the runtime module because it is not an exported
 * entry point.
 */
export function methodParts(what: string): string {
    if (what.includes('.')) return what;
    const glued = what.replace(
        /([-_])([A-Z])/g,
        (_, separator: string, letter: string) => separator + letter.toLowerCase(),
    );
    if (!glued.includes('$')) {
        const lowercase = (match: string, word1: string, word2: string, letter: string): string =>
            `${word1}.${word2.toLowerCase()}${letter ? '.' + letter.toLowerCase() : ''}`;
        const capitalWords = /^([^A-Z]+)([A-Z][^A-Z]+)([A-Z])?/;
        return glued.replace(capitalWords, lowercase);
    }
    const words: string[] = [];
    let current = '';
    for (let i = 0; i < glued.length; i++) {
        const ch = glued[i];
        const next = glued[i + 1];
        if (ch === '$') {
            if (current && next && /[A-Z]/.test(next)) {
                words.push(current);
                current = '$';
            } else {
                current += '$';
            }
        } else if (/[A-Z]/.test(ch)) {
            const prev = current[current.length - 1];
            if (current && prev && (prev === '$' || /[A-Z]/.test(prev))) {
                current += ch;
            } else if (current) {
                words.push(current);
                current = ch;
            } else {
                current = ch;
            }
        } else {
            current += ch;
        }
    }
    if (current) words.push(current);
    return [words[0], ...words.slice(1).map(w => w.toLowerCase())].join('.');
}

// ────────────────────────────────────────────────────────────────────────────
// Walking & discovery
// ────────────────────────────────────────────────────────────────────────────

const IGNORED_DIRS = new Set([
    'node_modules',
    'dist',
    '.rush',
    '.tap',
    '.ci-report',
    'rush-logs',
    'allure-results',
    'allure-results-tap',
    'reports',
    'coverage',
    '.git',
    '.kukum-test',
    '.storybook',
    '.github',
]);

const IGNORED_PATHS = ['test/fixture'];

function isIgnoredRelative(relative: string): boolean {
    const normalized = relative.split('\\').join('/');
    if (IGNORED_PATHS.some(path => normalized === path || normalized.startsWith(`${path}/`))) {
        return true;
    }
    return normalized.split('/').some(segment => IGNORED_DIRS.has(segment));
}

async function listFiles(host: PrimitiveHost, root: string): Promise<string[]> {
    const found: string[] = [];
    const visit = async (dir: string, relative: string): Promise<void> => {
        let entries;
        try {
            entries = await host.scan(dir);
        } catch {
            return;
        }
        for (const entry of entries) {
            const rel = relative ? `${relative}/${entry.name}` : entry.name;
            if (entry.isDirectory()) {
                if (IGNORED_DIRS.has(entry.name)) continue;
                if (isIgnoredRelative(rel)) continue;
                await visit(host.join(dir, entry.name), rel);
            } else if (entry.isFile()) {
                if (isIgnoredRelative(rel)) continue;
                found.push(rel);
            }
        }
    };
    await visit(root, '');
    return found.sort();
}

function isRealmRoot(host: PrimitiveHost, root: string): boolean {
    return (
        host.existsSync(host.join(root, 'gateway')) ||
        host.existsSync(host.join(root, 'meta')) ||
        host.existsSync(host.join(root, 'server.ts'))
    );
}

function findRepoRoot(host: PrimitiveHost, start: string): string | undefined {
    let current = host.resolve(start);
    for (;;) {
        if (host.existsSync(host.join(current, 'rush.json'))) return current;
        const parent = host.dirname(current);
        if (!parent || parent === current) return undefined;
        current = parent;
    }
}

interface RealmRef {
    name: string;
    root: string;
    relative: string;
}

async function discoverRealmsAsync(host: PrimitiveHost, root: string): Promise<RealmRef[]> {
    if (isRealmRoot(host, root)) {
        return [{name: host.basename(root), root, relative: host.basename(root)}];
    }
    const found: RealmRef[] = [];
    const candidates: Array<{root: string; relative: string}> = [];
    const realmDir = host.join(root, 'realm');
    if (host.existsSync(realmDir)) {
        try {
            for (const entry of await host.scan(realmDir)) {
                if (!entry.isDirectory()) continue;
                const childRoot = host.join(realmDir, entry.name);
                if (isRealmRoot(host, childRoot)) {
                    candidates.push({root: childRoot, relative: `realm/${entry.name}`});
                }
            }
        } catch {
            // unreadable realm dir: nothing to discover
        }
    }
    const frameworkRoot = host.join(root, 'core', 'blong-realm');
    if (isRealmRoot(host, frameworkRoot)) {
        candidates.push({root: frameworkRoot, relative: 'core/blong-realm'});
    }
    for (const candidate of candidates) {
        found.push({
            name: host.basename(candidate.root),
            root: candidate.root,
            relative: candidate.relative,
        });
    }
    return found.sort((a, b) => a.relative.localeCompare(b.relative));
}

/** Folder names that are library realms and may rely on the shared access seed. @@D-1259 */
const LIBRARY_REALMS = new Set(['realm/blong-core', 'core/blong-realm']);

function isLibraryRealm(host: PrimitiveHost, realm: RealmRef, repoRoot?: string): boolean {
    if (repoRoot) {
        const rel = host.relative(repoRoot, realm.root).split('\\').join('/');
        if (LIBRARY_REALMS.has(rel)) return true;
    }
    const normalized = realm.root.split('\\').join('/');
    return [...LIBRARY_REALMS].some(suffix => normalized.endsWith(`/${suffix}`));
}

// ────────────────────────────────────────────────────────────────────────────
// TypeScript source parsing (surface extraction)
// ────────────────────────────────────────────────────────────────────────────

function unwrap(node: ts.Expression): ts.Expression {
    let current = node;
    for (;;) {
        if (ts.isParenthesizedExpression(current)) current = current.expression;
        else if (ts.isAsExpression(current)) current = current.expression;
        else if (ts.isSatisfiesExpression(current)) current = current.expression;
        else if (ts.isNonNullExpression(current)) current = current.expression;
        else if (ts.isTypeAssertionExpression(current)) current = current.expression;
        else return current;
    }
}

function isFunctionNode(node: ts.Node): node is ts.FunctionLikeDeclaration {
    return (
        ts.isFunctionDeclaration(node) ||
        ts.isFunctionExpression(node) ||
        ts.isArrowFunction(node) ||
        ts.isMethodDeclaration(node)
    );
}

function returnedExpressions(fn: ts.FunctionLikeDeclaration): ts.Expression[] {
    if (ts.isArrowFunction(fn) && !ts.isBlock(fn.body)) return [unwrap(fn.body)];
    const found: ts.Expression[] = [];
    const visit = (node: ts.Node): void => {
        if (isFunctionNode(node) && node !== fn) return;
        if (ts.isReturnStatement(node) && node.expression) {
            found.push(unwrap(node.expression));
            return;
        }
        ts.forEachChild(node, visit);
    };
    if (fn.body) ts.forEachChild(fn.body, visit);
    return found;
}

interface ReturnedObject {
    object: ts.ObjectLiteralExpression;
    fn?: ts.FunctionLikeDeclaration;
}

/**
 * Follow a factory's returned functions until one of them returns an object
 * literal: `validation(async () => function foo() { return {...}; })`.
 */
function locateReturnedObject(expression: ts.Expression): ReturnedObject | undefined {
    let current: ts.Expression | undefined = unwrap(expression);
    const seen = new Set<ts.Node>();
    while (current && !seen.has(current)) {
        seen.add(current);
        if (ts.isObjectLiteralExpression(current)) return {object: current};
        if (!isFunctionNode(current)) return undefined;
        const values = returnedExpressions(current);
        const object = values.find((value): value is ts.ObjectLiteralExpression =>
            ts.isObjectLiteralExpression(value),
        );
        if (object) return {object, fn: current};
        const next = values.find(value => isFunctionNode(value));
        if (!next) return undefined;
        current = next;
    }
    return undefined;
}

function propertyOf(
    object: ts.ObjectLiteralExpression,
    name: string,
): ts.PropertyAssignment | undefined {
    for (const property of object.properties) {
        if (!ts.isPropertyAssignment(property)) continue;
        const key = property.name;
        const keyName = ts.isIdentifier(key)
            ? key.text
            : ts.isStringLiteral(key) || ts.isNoSubstitutionTemplateLiteral(key)
              ? key.text
              : undefined;
        if (keyName === name) return property;
    }
    return undefined;
}

type LiteralValue = string | boolean | number | null;

function literalValue(node: ts.Expression): LiteralValue | undefined {
    const value = unwrap(node);
    if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) return value.text;
    if (value.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (value.kind === ts.SyntaxKind.FalseKeyword) return false;
    if (value.kind === ts.SyntaxKind.NullKeyword) return null;
    if (ts.isNumericLiteral(value)) return Number(value.text);
    return undefined;
}

interface ParsedValidation {
    status: 'skip' | 'method' | 'unparseable';
    method?: string;
    authorizeAs?: string;
    file: string;
    reason?: string;
}

function parseGatewayFile(source: string, fileName: string, rel: string): ParsedValidation | undefined {
    const sourceFile = ts.createSourceFile(rel, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    let exported: ts.Expression | undefined;
    for (const statement of sourceFile.statements) {
        if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
            exported = unwrap(statement.expression);
            break;
        }
    }
    if (!exported || !ts.isCallExpression(exported)) return undefined;
    const callee = exported.expression;
    const calleeName = ts.isIdentifier(callee)
        ? callee.text
        : ts.isPropertyAccessExpression(callee)
          ? callee.name.text
          : undefined;
    if (calleeName === 'api') return {status: 'skip', file: rel};
    if (calleeName !== 'validation') return undefined;
    const arg = exported.arguments[0];
    if (!arg) return {status: 'unparseable', file: rel, reason: 'validation() has no definition'};
    const located = locateReturnedObject(arg);
    if (!located) {
        return {
            status: 'unparseable',
            file: rel,
            reason: 'validation() does not return an object literal',
        };
    }
    const fnName =
        located.fn && 'name' in located.fn && located.fn.name && ts.isIdentifier(located.fn.name)
            ? located.fn.name.text
            : undefined;
    const fallback = fileName.replace(/\.[mc]?[tj]sx?$/i, '');
    const method = methodParts(fnName || fallback);
    const object = located.object;
    const props: Record<string, LiteralValue> = {};
    for (const key of ['auth', 'skipAuthorize', 'authorizeAs'] as const) {
        const property = propertyOf(object, key);
        if (!property) continue;
        const value = literalValue(property.initializer);
        if (value === undefined) {
            return {
                status: 'unparseable',
                file: rel,
                method,
                reason: `route option '${key}' is not a literal`,
            };
        }
        props[key] = value;
    }
    if (props.auth !== undefined) {
        if (typeof props.auth !== 'boolean' && typeof props.auth !== 'string') {
            return {
                status: 'unparseable',
                file: rel,
                method,
                reason: "route option 'auth' must be a literal string or boolean",
            };
        }
        if (props.auth === false || (typeof props.auth === 'string' && props.auth !== 'jwt')) {
            return {status: 'skip', file: rel, method};
        }
    }
    if (props.skipAuthorize !== undefined) {
        if (typeof props.skipAuthorize !== 'boolean') {
            return {
                status: 'unparseable',
                file: rel,
                method,
                reason: "route option 'skipAuthorize' must be a boolean literal",
            };
        }
        if (props.skipAuthorize) return {status: 'skip', file: rel, method};
    }
    if (props.authorizeAs !== undefined && typeof props.authorizeAs !== 'string') {
        return {
            status: 'unparseable',
            file: rel,
            method,
            reason: "route option 'authorizeAs' must be a string literal",
        };
    }
    return {
        status: 'method',
        file: rel,
        method,
        authorizeAs: props.authorizeAs as string | undefined,
    };
}

interface ParsedModel {
    subject?: string;
    object?: string;
    public?: boolean;
    reason?: string;
}

function parseModelFile(source: string, rel: string): ParsedModel | undefined {
    const sourceFile = ts.createSourceFile(rel, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    let exported: ts.Expression | undefined;
    for (const statement of sourceFile.statements) {
        if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
            exported = unwrap(statement.expression);
            break;
        }
    }
    if (!exported || !ts.isCallExpression(exported)) return undefined;
    const callee = exported.expression;
    const calleeName = ts.isIdentifier(callee)
        ? callee.text
        : ts.isPropertyAccessExpression(callee)
          ? callee.name.text
          : undefined;
    if (calleeName !== 'model') return undefined;
    const arg = exported.arguments[0];
    const located = arg ? locateReturnedObject(arg) : undefined;
    if (!located) return {reason: 'model() does not return an object literal'};
    const object = located.object;
    const publicProp = propertyOf(object, 'public');
    let isPublic = false;
    if (publicProp) {
        const value = literalValue(publicProp.initializer);
        if (typeof value !== 'boolean') return {reason: "'public' is not a boolean literal"};
        isPublic = value;
    }
    const subjectProp = propertyOf(object, 'subject');
    const objectProp = propertyOf(object, 'object');
    const subject = subjectProp ? literalValue(subjectProp.initializer) : undefined;
    const objectName = objectProp ? literalValue(objectProp.initializer) : undefined;
    if (subjectProp && typeof subject !== 'string') {
        return {reason: "'subject' is not a string literal"};
    }
    if (objectProp && typeof objectName !== 'string') {
        return {reason: "'object' is not a string literal"};
    }
    if (!isPublic) return {public: false};
    if (typeof subject !== 'string' || typeof objectName !== 'string') {
        return {reason: 'public model has no literal subject/object'};
    }
    return {subject, object: objectName, public: true};
}

// ────────────────────────────────────────────────────────────────────────────
// Surface extraction
// ────────────────────────────────────────────────────────────────────────────

const TEST_SEGMENTS = new Set(['dbTest', 'test', 'sim']);

function isTestOnlyPath(relative: string): boolean {
    const segments = relative.split('/');
    return segments.some(
        segment => TEST_SEGMENTS.has(segment) || segment.endsWith('.dev'),
    );
}

/** True when the source declares a top-level `type Handler = (...` function type. */
function hasHandlerTypeDeclaration(source: string, fileName: string): boolean {
    const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    return sourceFile.statements.some(
        statement =>
            ts.isTypeAliasDeclaration(statement) &&
            statement.name.text === 'Handler' &&
            ts.isFunctionTypeNode(statement.type),
    );
}

interface SurfaceResult {
    methods: PublicMethod[];
    unparseable: Array<{realm: string; method: string; file: string; message: string}>;
}

const AUTHORIZE_HOOK_ID = methodId('access.authorization.list');
const FRAMEWORK_SCHEMA_ID = methodId('subject.object.schema');

async function extractSurface(
    host: PrimitiveHost,
    realm: RealmRef,
    files: string[],
): Promise<SurfaceResult> {
    const methods = new Map<string, PublicMethod>();
    const unparseable: SurfaceResult['unparseable'] = [];
    const implementationIndex = new Map<string, string[]>();
    for (const rel of files) {
        if (!/\.tsx?$/.test(rel) || rel.endsWith('.d.ts')) continue;
        if (/\.(test|play)\.tsx?$/.test(rel)) continue;
        if (rel.startsWith('gateway/') || rel.startsWith('meta/')) continue;
        const stem = host.basename(rel).replace(/\.[mc]?[tj]sx?$/i, '');
        const key = methodParts(stem);
        const list = implementationIndex.get(key) ?? [];
        list.push(rel);
        implementationIndex.set(key, list);
    }

    const testOnlyFor = (method: string, definingFile: string): boolean => {
        const candidates = (implementationIndex.get(method) ?? []).filter(
            candidate => candidate !== definingFile,
        );
        if (!candidates.length) return false;
        return candidates.every(isTestOnlyPath);
    };

    // Models first: generated operations are overlaid by explicit validations below.
    const dropdownSubjects = new Set<string>();
    for (const rel of files) {
        if (!/^meta\/model\/[^/]+\.ts$/.test(rel)) continue;
        if (/\.(test|play)\.ts$/.test(rel)) continue;
        const source = String(host.readFileSync(host.join(realm.root, rel), {encoding: 'utf-8'}));
        const parsed = parseModelFile(source, rel);
        if (!parsed) continue;
        if (parsed.reason) {
            unparseable.push({
                realm: realm.name,
                method: host.basename(rel).replace(/\.ts$/, ''),
                file: rel,
                message: `${realm.name}: model ${rel} is unparseable — ${parsed.reason}`,
            });
            continue;
        }
        if (!parsed.public || !parsed.subject || !parsed.object) continue;
        const {subject, object} = parsed;
        const base = `${subject}.${object}`;
        const add = (method: string, kind: DefinitionKind, authorizeAs?: string): void => {
            const requiredAction = authorizeAs ?? method;
            methods.set(methodId(method), {
                realm: realm.name,
                method,
                methodId: methodId(method),
                file: rel,
                kind,
                requiredAction,
                requiredActionId: methodId(requiredAction),
                testOnly: false,
            });
        };
        for (const operation of ['find', 'get', 'report', 'edit', 'add', 'remove']) {
            add(`${base}.${operation}`, 'model');
        }
        add(`${base}.scan`, 'model', `${base}.remove`);
        if (!dropdownSubjects.has(subject)) {
            dropdownSubjects.add(subject);
            add(`${subject}.dropdown.list`, 'model');
        }
    }

    // Handler files with a `type Handler = (` declaration publish a generated validation.
    for (const rel of files) {
        if (!/\.tsx?$/.test(rel) || rel.endsWith('.d.ts')) continue;
        if (/\.(test|play)\.tsx?$/.test(rel)) continue;
        if (rel.startsWith('gateway/') || rel.startsWith('meta/')) continue;
        const source = String(host.readFileSync(host.join(realm.root, rel), {encoding: 'utf-8'}));
        if (!hasHandlerTypeDeclaration(source, rel)) continue;
        const stem = host.basename(rel).replace(/\.[mc]?[tj]sx?$/i, '');
        const method = methodParts(stem);
        methods.set(methodId(method), {
            realm: realm.name,
            method,
            methodId: methodId(method),
            file: rel,
            kind: 'handler',
            requiredAction: method,
            requiredActionId: methodId(method),
            testOnly: isTestOnlyPath(rel),
        });
    }

    // Explicit gateway validations overlay generated entries for the same methodId.
    for (const rel of files) {
        if (!rel.startsWith('gateway/') || !/\.tsx?$/.test(rel) || rel.endsWith('.d.ts')) continue;
        if (rel.endsWith('~.schema.ts')) continue;
        if (/\.(test|play)\.tsx?$/.test(rel)) continue;
        if (rel.split('/').some(segment => segment.endsWith('.dev'))) continue;
        const source = String(host.readFileSync(host.join(realm.root, rel), {encoding: 'utf-8'}));
        const parsed = parseGatewayFile(source, host.basename(rel), rel);
        if (!parsed) continue;
        if (parsed.status === 'unparseable') {
            const method = parsed.method ?? methodParts(host.basename(rel).replace(/\.ts$/, ''));
            methods.delete(methodId(method));
            unparseable.push({
                realm: realm.name,
                method,
                file: rel,
                message: `${realm.name}: validation ${rel} is unparseable — ${parsed.reason}`,
            });
            continue;
        }
        if (parsed.status === 'skip' || !parsed.method) {
            if (parsed.method) methods.delete(methodId(parsed.method));
            continue;
        }
        const method = parsed.method;
        const id = methodId(method);
        if (id === AUTHORIZE_HOOK_ID || id === FRAMEWORK_SCHEMA_ID) {
            methods.delete(id);
            continue;
        }
        const requiredAction = parsed.authorizeAs ?? method;
        methods.set(id, {
            realm: realm.name,
            method,
            methodId: id,
            file: rel,
            kind: 'validation',
            requiredAction,
            requiredActionId: methodId(requiredAction),
            testOnly: testOnlyFor(method, rel),
        });
    }

    // Drop framework/authorize hook entries that came from generated sources too.
    for (const id of [AUTHORIZE_HOOK_ID, FRAMEWORK_SCHEMA_ID]) methods.delete(id);

    return {methods: [...methods.values()], unparseable};
}

// ────────────────────────────────────────────────────────────────────────────
// Seed extraction
// ────────────────────────────────────────────────────────────────────────────

function splitGrantValues(value: unknown): string[] {
    if (value === undefined || value === null) return [];
    if (Array.isArray(value)) return value.flatMap(splitGrantValues);
    if (typeof value === 'string') {
        return value
            .split(/[,\n\r]+/)
            .map(token => token.trim())
            .filter(Boolean);
    }
    return [String(value)];
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function grantsFromDocument(
    document: unknown,
    dispatched: string,
    seedPath: string,
    owner: string,
    kind: 'prod' | 'test',
): CapabilityGrant[] {
    if (!isRecord(document)) return [];
    const grants: CapabilityGrant[] = [];
    const add = (capability: string, value: unknown): void => {
        for (const action of splitGrantValues(value)) {
            grants.push({
                action,
                actionId: methodId(action),
                capability,
                seed: seedPath,
                owner,
                kind,
            });
        }
    };
    if (dispatched === 'access.authorization.merge') {
        if (isRecord(document.capability)) {
            for (const [capability, value] of Object.entries(document.capability)) {
                add(capability, value);
            }
        }
        return grants;
    }
    if (dispatched === 'gateway.bundle.merge') {
        if (isRecord(document.capability)) {
            for (const [capability, value] of Object.entries(document.capability)) {
                add(capability, value);
            }
        }
        const bundles = document.bundle;
        const entries: Array<[string, unknown]> = Array.isArray(bundles)
            ? bundles.map((entry, index) => [
                  isRecord(entry) && typeof entry.name === 'string' ? entry.name : `bundle${index}`,
                  entry,
              ])
            : isRecord(bundles)
              ? Object.entries(bundles)
              : [];
        for (const [bundleName, config] of entries) {
            if (!isRecord(config)) continue;
            const capability =
                typeof config.capability === 'string' ? config.capability : bundleName;
            if (config.actions !== undefined) add(capability, config.actions);
        }
        return grants;
    }
    return [];
}

async function readRealmSeeds(
    host: PrimitiveHost,
    realmRoot: string,
    owner: string,
    seedPrefix = '',
): Promise<CapabilityGrant[]> {
    const grants: CapabilityGrant[] = [];
    for (const [folder, kind] of [
        ['meta/db', 'prod'],
        ['meta/dbTest', 'test'],
    ] as const) {
        const dir = host.join(realmRoot, folder);
        if (!host.existsSync(dir)) continue;
        const files = await listFiles(host, dir);
        for (const rel of files) {
            if (!/\.ya?ml$/.test(rel)) continue;
            const absolute = host.join(dir, rel);
            let document: unknown;
            try {
                document = parseYaml(String(host.readFileSync(absolute, {encoding: 'utf-8'})));
            } catch {
                continue;
            }
            const stem = host.basename(rel).replace(/\.ya?ml$/, '');
            const last = stem.split('-').pop() ?? stem;
            const dispatched = methodParts(last);
            const seedPath = seedPrefix ? `${seedPrefix}/${folder}/${rel}` : `${folder}/${rel}`;
            grants.push(...grantsFromDocument(document, dispatched, seedPath, owner, kind));
        }
    }
    return grants;
}

// ────────────────────────────────────────────────────────────────────────────
// Comparison
// ────────────────────────────────────────────────────────────────────────────

/** Realms that cannot use RBAC at all, declared once with a reason. @@D-1259 */
const EXEMPT_REALMS: Record<string, {reason: string}> = {
    'blong-kustomize': {
        reason: 'no database, no access dependency and no seed',
    },
};

function hasAccessDependency(host: PrimitiveHost, root: string): boolean {
    const pkgPath = host.join(root, 'package.json');
    if (!host.existsSync(pkgPath)) return false;
    try {
        const pkg = JSON.parse(String(host.readFileSync(pkgPath, {encoding: 'utf-8'}))) as Record<
            string,
            Record<string, unknown> | undefined
        >;
        for (const key of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
            if (pkg[key]?.['@feasibleone/blong-access']) return true;
        }
    } catch {
        return false;
    }
    return false;
}

function staleExemption(host: PrimitiveHost, root: string): string | undefined {
    if (host.existsSync(host.join(root, 'meta', 'db'))) return 'meta/db';
    if (hasAccessDependency(host, root)) return 'package.json @feasibleone/blong-access';
    return undefined;
}

function formatMissingMessage(
    method: PublicMethod,
    grants: CapabilityGrant[],
    isLibrary: boolean,
): string {
    const expected = [
        'the realm production seed (meta/db)',
        ...(method.testOnly ? ['meta/dbTest (test-only method)'] : []),
        ...(isLibrary ? ['the shared access seed'] : []),
    ].join(' or ');
    const base = `${method.realm}: ${method.method} (${method.kind} ${method.file}) has no capability grant in ${expected}`;
    if (!grants.length) return base;
    const places = grants
        .map(grant => `${grant.seed} capability '${grant.capability}' (${grant.owner})`)
        .join(', ');
    return `${base} — named only in ${places}`;
}

export async function checkCapabilityCoverage(
    host: PrimitiveHost,
    rootInput: string,
    options: CapabilityCoverageOptions = {},
): Promise<CapabilityCoverageResult> {
    const root = host.resolve(rootInput);
    const realms = await discoverRealmsAsync(host, root);
    const repoRoot = findRepoRoot(host, root);
    const isRepository = realms.length > 1 || !isRealmRoot(host, root);

    const sharedAccessRoot =
        options.sharedAccessSeedRoot ??
        (repoRoot ? host.join(repoRoot, 'realm', 'blong-access') : undefined);
    const sharedGrants =
        sharedAccessRoot && host.existsSync(host.join(sharedAccessRoot, 'meta', 'db'))
            ? await readRealmSeeds(host, sharedAccessRoot, 'blong-access', 'realm/blong-access')
            : [];

    // Grant index for diagnostics: owning realm seeds plus shared + siblings.
    const realmSeedGrants = new Map<string, CapabilityGrant[]>();
    for (const realm of realms) {
        const grants = await readRealmSeeds(
            host,
            realm.root,
            realm.name,
            isRepository ? realm.relative : '',
        );
        realmSeedGrants.set(realm.root, grants);
    }
    const otherGrants: CapabilityGrant[] = [...sharedGrants];
    if (isRealmRoot(host, root) && repoRoot) {
        const siblingRealms = await discoverRealmsAsync(host, repoRoot);
        for (const sibling of siblingRealms) {
            if (host.resolve(sibling.root) === root) continue;
            const grants = await readRealmSeeds(host, sibling.root, sibling.name, sibling.relative);
            realmSeedGrants.set(sibling.root, grants);
        }
    }
    for (const grants of realmSeedGrants.values()) otherGrants.push(...grants);

    const findings: CapabilityFinding[] = [];
    const coverage: MethodCoverage[] = [];
    const realmNames: string[] = [];

    for (const realm of realms) {
        realmNames.push(realm.name);
        const exemption = EXEMPT_REALMS[realm.name];
        if (exemption) {
            const stale = staleExemption(host, realm.root);
            if (stale) {
                const message = `${realm.name}: stale exemption (${exemption.reason}) — realm now has ${stale}`;
                findings.push({
                    realm: realm.name,
                    method: '-',
                    file: stale,
                    kind: 'exemption',
                    message,
                });
            }
            continue;
        }
        const files = await listFiles(host, realm.root);
        const surface = await extractSurface(host, realm, files);
        for (const bad of surface.unparseable) {
            findings.push({
                realm: bad.realm,
                method: bad.method,
                file: bad.file,
                kind: 'unparseable',
                message: bad.message,
            });
        }
        const grants = realmSeedGrants.get(realm.root) ?? [];
        const ownProd = grants.filter(grant => grant.kind === 'prod');
        const ownTest = grants.filter(grant => grant.kind === 'test');
        const library = isLibraryRealm(host, realm, repoRoot);
        for (const method of surface.methods) {
            const accepted = [
                ...ownProd,
                ...(method.testOnly ? ownTest : []),
                ...(library ? sharedGrants : []),
            ];
            const match = accepted.find(grant => grant.actionId === method.requiredActionId);
            if (match) {
                coverage.push({
                    ...method,
                    covered: true,
                    grantedBy: {
                        seed: match.seed,
                        owner: match.owner,
                        capability: match.capability,
                    },
                });
                continue;
            }
            const elsewhere = otherGrants.filter(
                grant =>
                    grant.actionId === method.requiredActionId &&
                    grant.owner !== realm.name,
            );
            const selfTest = ownTest.filter(
                grant => grant.actionId === method.requiredActionId,
            );
            const candidates = [...elsewhere, ...selfTest];
            const unique = new Map<string, CapabilityGrant>();
            for (const grant of candidates) {
                unique.set(`${grant.seed}|${grant.capability}`, grant);
            }
            const grantedBy = [...unique.values()].map(grant => ({
                seed: grant.seed,
                owner: grant.owner,
                capability: grant.capability,
            }));
            const message = formatMissingMessage(method, [...unique.values()], library);
            findings.push({
                realm: realm.name,
                method: method.method,
                file: method.file,
                kind: method.kind,
                requiredAction: method.requiredAction,
                message,
                ...(grantedBy.length ? {grantedBy} : {}),
            });
            coverage.push({...method, covered: false});
        }
    }

    return {
        target: root,
        realms: realmNames,
        findings,
        methods: coverage,
        summary: {
            realms: realmNames.length,
            methods: coverage.length,
            findings: findings.length,
        },
    };
}

/** One line per finding, in the order they were discovered. */
export function formatCapabilityCoverage(result: CapabilityCoverageResult): string[] {
    return result.findings.map(finding => finding.message);
}

/** Human summary for the CLI. */
export function summarizeCapabilityCoverage(result: CapabilityCoverageResult): string {
    const {realms, methods, findings} = result.summary;
    return `${findings} finding(s) across ${realms} realm(s), ${methods} public method(s) checked`;
}
