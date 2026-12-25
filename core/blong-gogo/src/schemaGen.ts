/**
 * Generated handler schema pipeline (`@@D-1469` `@@D-1470`).
 *
 * Reads each handler file's `type Handler` plus the local or sibling-imported type declarations it
 * references, resolves every named type, and emits the TypeBox schema + ambient `ISchema` block.
 * Unresolved references and bare `unknown` fail with the handler and type named, never as a
 * silently generated `Type.Unknown()`.
 */
import type * as TS from 'typescript';

export interface IHandlerFile {
    filename: string;
    name: string;
}

export interface IGenerateSchemaOptions {
    readFile: (filename: string) => string | undefined;
}

interface IFileContext {
    filename: string;
    text: string;
    sourceFile: TS.SourceFile;
    declarations: Map<string, TS.TypeAliasDeclaration | TS.InterfaceDeclaration>;
    imports: Map<string, {module: string; importedName: string; localName: string}>;
    handler?: TS.TypeAliasDeclaration;
}

interface IRefNode {
    name: string;
    node: TS.Identifier | TS.QualifiedName;
    fullName: string;
}

interface ITypeRecord {
    key: string;
    file: IFileContext;
    name: string;
    node: TS.TypeAliasDeclaration | TS.InterfaceDeclaration;
    refs: IRefNode[];
    typeParams: Set<string>;
    unknown: boolean;
    refsByKey: Map<string, string> | undefined;
}

const codeGenPackage = (): string => ['@sinclair', 'typebox-codegen'].join('/');

const BUILTIN_TYPES = new Set([
    'Array',
    'ReadonlyArray',
    'Promise',
    'Record',
    'Partial',
    'Required',
    'Readonly',
    'Pick',
    'Omit',
    'Exclude',
    'Extract',
    'NonNullable',
    'ReturnType',
    'Parameters',
    'InstanceType',
    'ThisType',
    'Awaited',
    'Map',
    'Set',
    'WeakMap',
    'WeakSet',
    'Date',
    'RegExp',
    'Error',
    'Buffer',
    'Uint8Array',
    'Int8Array',
    'Uint16Array',
    'Int16Array',
    'Uint32Array',
    'Int32Array',
    'Float32Array',
    'Float64Array',
    'BigInt',
    'String',
    'Number',
    'Boolean',
    'Object',
    'Function',
    'Symbol',
    'BigIntConstructor',
    'JSON',
    'JSONValue',
]);

function capitalize(value: string): string {
    return value ? value[0]!.toUpperCase() + value.slice(1) : value;
}

function normalizePath(path: string): string {
    const parts = path.replaceAll('\\', '/').split('/');
    const out: string[] = [];
    for (const part of parts) {
        if (part === '' || part === '.') continue;
        if (part === '..') {
            if (out.length && out[out.length - 1] !== '..') out.pop();
            else out.push(part);
        } else out.push(part);
    }
    return (path.startsWith('/') ? '/' : '') + out.join('/');
}

function dirname(path: string): string {
    const normalized = path.replaceAll('\\', '/');
    const index = normalized.lastIndexOf('/');
    return index < 0 ? '' : normalized.slice(0, index);
}

function joinPath(base: string, relative: string): string {
    return normalizePath(`${base.replaceAll('\\', '/')}/${relative.replaceAll('\\', '/')}`);
}

function candidateFiles(from: string, specifier: string): string[] {
    const base = specifier.startsWith('/') ? specifier : joinPath(dirname(from), specifier);
    const candidates = [base];
    if (/\.(?:m|c)?js$/.test(base)) {
        candidates.push(base.replace(/\.(?:m|c)?js$/, '.ts'), base.replace(/\.(?:m|c)?js$/, '.tsx'));
    }
    if (!/\.[cm]?[tj]sx?$/.test(base)) {
        candidates.push(
            `${base}.ts`,
            `${base}.tsx`,
            `${base}.mts`,
            `${base}.cts`,
            joinPath(base, 'index.ts'),
            joinPath(base, 'index.tsx'),
        );
    }
    return candidates;
}

async function loadTypeScript(): Promise<typeof TS> {
    const mod = (await import(/* @vite-ignore */ 'typescript')) as unknown as {
        default?: typeof TS;
    } & typeof TS;
    return mod.default ?? mod;
}

function loadCodegen(): Promise<{
    Formatter: {Format: (source: string) => string};
    TypeScriptToTypeBox: {
        Generate: (source: string, options: {useTypeBoxImport: boolean}) => string;
    };
}> {
    return import(/* @vite-ignore */ codeGenPackage());
}

function leadingJsDoc(sourceFile: TS.SourceFile, node: TS.Node, ts: typeof TS): string | undefined {
    const ranges = ts.getLeadingCommentRanges(sourceFile.text, node.pos) ?? [];
    for (let index = ranges.length - 1; index >= 0; index -= 1) {
        const range = ranges[index]!;
        const comment = sourceFile.text.slice(range.pos, range.end);
        if (comment.startsWith('/**')) return comment;
    }
    return undefined;
}

function normalizeDescription(comment: string): string {
    return comment.replace(
        /@description\s+([\s\S]*?)(?=\s*\*\/)/,
        (_match, raw: string) => {
            const clean = raw
                .split('\n')
                .map(line => line.replace(/^\s*\*?\s?/, '').trim())
                .filter(Boolean)
                .join(' ');
            if (!clean) return '@description ""';
            if (clean.startsWith('"') && clean.endsWith('"')) return `@description ${clean}`;
            return `@description ${JSON.stringify(clean)}`;
        },
    );
}

function collectReferences(
    node: TS.Node,
    sourceFile: TS.SourceFile,
    ts: typeof TS,
): {refs: IRefNode[]; typeParams: Set<string>; unknown: boolean} {
    const refs: IRefNode[] = [];
    const typeParams = new Set<string>();
    let unknown = false;
    const visit = (current: TS.Node): void => {
        if (current.kind === ts.SyntaxKind.UnknownKeyword) unknown = true;
        if (ts.isTypeParameterDeclaration(current)) typeParams.add(current.name.text);
        if (ts.isTypeReferenceNode(current)) {
            const fullName = current.typeName.getText(sourceFile);
            const nodeRef = ts.isIdentifier(current.typeName)
                ? current.typeName
                : ts.isQualifiedName(current.typeName)
                  ? (current.typeName.right as TS.Identifier)
                  : current.typeName;
            refs.push({name: fullName, node: nodeRef, fullName});
        }
        if (
            ts.isExpressionWithTypeArguments(current) &&
            ts.isIdentifier(current.expression)
        ) {
            refs.push({
                name: current.expression.text,
                node: current.expression,
                fullName: current.expression.text,
            });
        }
        current.forEachChild(visit);
    };
    visit(node);
    return {refs, typeParams, unknown};
}

export async function generateSchemaSource(
    files: IHandlerFile[],
    options: IGenerateSchemaOptions,
): Promise<string | undefined> {
    const ts = await loadTypeScript();
    const contexts = new Map<string, IFileContext>();
    const readText = (filename: string): string | undefined => {
        try {
            return options.readFile(filename);
        } catch {
            return undefined;
        }
    };
    const contextFor = (filename: string): IFileContext | undefined => {
        const key = normalizePath(filename);
        const cached = contexts.get(key);
        if (cached) return cached;
        const text = readText(filename) ?? readText(key);
        if (text === undefined) return undefined;
        const sourceFile = ts.createSourceFile(
            key,
            text,
            ts.ScriptTarget.Latest,
            true,
            ts.ScriptKind.TS,
        );
        const declarations = new Map<
            string,
            TS.TypeAliasDeclaration | TS.InterfaceDeclaration
        >();
        const imports = new Map<
            string,
            {module: string; importedName: string; localName: string}
        >();
        let handler: TS.TypeAliasDeclaration | undefined;
        for (const statement of sourceFile.statements) {
            if (ts.isImportDeclaration(statement)) {
                const moduleSpecifier = statement.moduleSpecifier;
                if (!ts.isStringLiteral(moduleSpecifier)) continue;
                const bindings = statement.importClause?.namedBindings;
                if (!bindings || !ts.isNamedImports(bindings)) continue;
                for (const element of bindings.elements) {
                    const importedName = element.propertyName?.text ?? element.name.text;
                    const localName = element.name.text;
                    imports.set(localName, {
                        module: moduleSpecifier.text,
                        importedName,
                        localName,
                    });
                }
                continue;
            }
            if (
                (ts.isTypeAliasDeclaration(statement) ||
                    ts.isInterfaceDeclaration(statement)) &&
                statement.name.text === 'Handler' &&
                ts.isTypeAliasDeclaration(statement)
            ) {
                handler = statement;
                continue;
            }
            if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) {
                declarations.set(statement.name.text, statement);
            }
        }
        const context: IFileContext = {
            filename: key,
            text,
            sourceFile,
            declarations,
            imports,
            ...(handler ? {handler} : {}),
        };
        contexts.set(key, context);
        return context;
    };

    const records = new Map<string, ITypeRecord>();
    const handlerRecords = new Map<string, ITypeRecord>();

    const recordFor = (file: IFileContext, name: string): ITypeRecord | undefined => {
        const node = file.declarations.get(name);
        if (!node) return undefined;
        const key = `${file.filename}#${name}`;
        const cached = records.get(key);
        if (cached) return cached;
        const {refs, typeParams, unknown} = collectReferences(node, file.sourceFile, ts);
        const record: ITypeRecord = {
            key,
            file,
            name,
            node,
            refs,
            typeParams,
            unknown,
            refsByKey: undefined,
        };
        records.set(key, record);
        return record;
    };

    const handlerRecordFor = (
        file: IFileContext,
        _handlerName: string,
    ): ITypeRecord => {
        const key = `${file.filename}#Handler`;
        const cached = handlerRecords.get(key);
        if (cached) return cached;
        const node = file.handler!;
        const {refs, typeParams, unknown} = collectReferences(node, file.sourceFile, ts);
        const record: ITypeRecord = {
            key,
            file,
            name: 'Handler',
            node,
            refs,
            typeParams,
            unknown,
            refsByKey: undefined,
        };
        records.set(key, record);
        handlerRecords.set(key, record);
        return record;
    };

    const resolveSymbol = (
        file: IFileContext,
        name: string,
        handlerName: string,
        fromType: string,
    ): {file: IFileContext; decl: string} | undefined => {
        if (BUILTIN_TYPES.has(name)) return undefined;
        if (file.declarations.has(name)) return {file, decl: name};
        const imported = file.imports.get(name);
        if (imported) {
            if (!imported.module.startsWith('.') && !imported.module.startsWith('/')) {
                throw new Error(
                    `Handler '${handlerName}' references unresolved type '${name}' ` +
                        `(imported from '${imported.module}') in type '${fromType}'`,
                );
            }
            for (const candidate of candidateFiles(file.filename, imported.module)) {
                const target = contextFor(candidate);
                if (!target) continue;
                if (target.declarations.has(imported.importedName)) {
                    return {file: target, decl: imported.importedName};
                }
            }
            throw new Error(
                `Handler '${handlerName}' references unresolved type '${name}' ` +
                    `(imported as '${imported.importedName}' from '${imported.module}') ` +
                    `in type '${fromType}'`,
            );
        }
        if (name.includes('.')) {
            const head = name.split('.')[0]!;
            if (file.declarations.has(head) || file.imports.has(head)) {
                throw new Error(
                    `Handler '${handlerName}' references unresolved qualified type '${name}' ` +
                        `in type '${fromType}'`,
                );
            }
        }
        throw new Error(
            `Handler '${handlerName}' references unresolved type '${name}' in type '${fromType}'`,
        );
    };

    const resolveRecordRefs = (
        record: ITypeRecord,
        handlerName: string,
    ): Map<string, string> => {
        if (record.refsByKey) return record.refsByKey;
        const map = new Map<string, string>();
        for (const ref of record.refs) {
            if (record.typeParams.has(ref.fullName)) continue;
            if (BUILTIN_TYPES.has(ref.fullName)) continue;
            const target = resolveSymbol(record.file, ref.fullName, handlerName, record.name);
            if (!target) continue;
            const targetRecord = recordFor(target.file, target.decl);
            if (!targetRecord) {
                throw new Error(
                    `Handler '${handlerName}' references unresolved type '${ref.fullName}' ` +
                        `in type '${record.name}'`,
                );
            }
            map.set(ref.name, targetRecord.key);
            map.set(ref.fullName, targetRecord.key);
        }
        record.refsByKey = map;
        return map;
    };

    const collectClosure = (
        record: ITypeRecord,
        handlerName: string,
        closure: Map<string, ITypeRecord>,
    ): void => {
        if (record.unknown) {
            throw new Error(
                `Handler '${handlerName}' uses unsupported 'unknown' in type '${record.name}'`,
            );
        }
        const refs = resolveRecordRefs(record, handlerName);
        for (const ref of record.refs) {
            if (record.typeParams.has(ref.fullName)) continue;
            if (BUILTIN_TYPES.has(ref.fullName)) continue;
            const targetKey = refs.get(ref.fullName);
            if (!targetKey) continue;
            const target = records.get(targetKey)!;
            if (closure.has(targetKey)) continue;
            closure.set(targetKey, target);
            collectClosure(target, handlerName, closure);
        }
        if (!handlerRecords.has(record.key)) {
            closure.set(record.key, record);
        }
    };

    const handlers: Array<{
        name: string;
        file: IFileContext;
        handlerRecord: ITypeRecord;
        closure: Map<string, ITypeRecord>;
    }> = [];

    for (const fileEntry of [...files].sort((left, right) =>
        left.name.localeCompare(right.name),
    )) {
        const context = contextFor(fileEntry.filename);
        if (!context?.handler) continue;
        const handlerRecord = handlerRecordFor(context, fileEntry.name);
        const closure = new Map<string, ITypeRecord>();
        collectClosure(handlerRecord, fileEntry.name, closure);
        handlers.push({
            name: fileEntry.name,
            file: context,
            handlerRecord,
            closure,
        });
    }

    if (!handlers.length) return undefined;

    const keysByName = new Map<string, Set<string>>();
    const firstHandlerByKey = new Map<string, string>();
    for (const handler of handlers) {
        for (const record of handler.closure.values()) {
            if (!firstHandlerByKey.has(record.key)) firstHandlerByKey.set(record.key, handler.name);
            const group = keysByName.get(record.name) ?? new Set<string>();
            group.add(record.key);
            keysByName.set(record.name, group);
        }
    }

    const emittedName = new Map<string, string>();
    const usedNames = new Set(handlers.map(handler => handler.name));
    for (const [originalName, keys] of [...keysByName].sort(([a], [b]) => a.localeCompare(b))) {
        for (const key of [...keys].sort()) {
            let candidate =
                keys.size === 1
                    ? originalName
                    : `${firstHandlerByKey.get(key)!}${capitalize(originalName)}`;
            if (usedNames.has(candidate)) {
                let suffix = 1;
                while (usedNames.has(`${candidate}${suffix}`)) suffix += 1;
                candidate = `${candidate}${suffix}`;
            }
            usedNames.add(candidate);
            emittedName.set(key, candidate);
        }
    }

    const renameMapFor = (record: ITypeRecord, handlerName: string): Map<string, string> => {
        const refs = resolveRecordRefs(record, handlerName);
        const map = new Map<string, string>();
        for (const [localName, targetKey] of refs) {
            const targetName = emittedName.get(targetKey);
            if (targetName && targetName !== localName) map.set(localName, targetName);
        }
        return map;
    };

    const renderDeclaration = (
        record: ITypeRecord,
        handlerName: string,
        targetName: string,
        includeHandlerJsDoc: boolean,
    ): string => {
        const sourceFile = record.file.sourceFile;
        const node = record.node;
        const start = node.getStart(sourceFile);
        const raw = sourceFile.text.slice(start, node.end);
        const replacements: Array<{start: number; end: number; text: string}> = [];
        const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
        for (const modifier of modifiers ?? []) {
            if (
                modifier.kind === ts.SyntaxKind.ExportKeyword ||
                modifier.kind === ts.SyntaxKind.DeclareKeyword
            ) {
                replacements.push({start: modifier.getStart(sourceFile), end: modifier.end, text: ''});
            }
        }
        const nameNode = (node as {name?: TS.Node}).name;
        if (nameNode) {
            replacements.push({
                start: nameNode.getStart(sourceFile),
                end: nameNode.end,
                text: targetName,
            });
        }
        const renames = renameMapFor(record, handlerName);
        for (const ref of record.refs) {
            const replacement = renames.get(ref.fullName) ?? renames.get(ref.name);
            if (!replacement) continue;
            if (ref.node.getStart(sourceFile) < start || ref.node.end > node.end) continue;
            replacements.push({
                start: ref.node.getStart(sourceFile),
                end: ref.node.end,
                text: replacement,
            });
        }
        const seen = new Set<string>();
        const uniqueReplacements = replacements
            .filter(replacement => {
                const key = `${replacement.start}:${replacement.end}`;
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
            })
            .sort((left, right) => right.start - left.start);
        let text = raw;
        for (const replacement of uniqueReplacements) {
            text =
                text.slice(0, replacement.start - start) +
                replacement.text +
                text.slice(replacement.end - start);
        }
        if (includeHandlerJsDoc) {
            const jsDoc = leadingJsDoc(sourceFile, node, ts);
            if (jsDoc) text = `${normalizeDescription(jsDoc)}\n${text}`;
        }
        return text.trim();
    };

    const declarations: string[] = [];
    const allHelpers = new Map<string, ITypeRecord>();
    for (const handler of handlers) {
        for (const record of handler.closure.values()) allHelpers.set(record.key, record);
    }
    const orderedHelpers: ITypeRecord[] = [];
    const visited = new Set<string>();
    const visitHelper = (record: ITypeRecord): void => {
        if (visited.has(record.key)) return;
        visited.add(record.key);
        const refs = resolveRecordRefs(
            record,
            firstHandlerByKey.get(record.key) ?? handlers[0]!.name,
        );
        for (const targetKey of new Set(refs.values())) {
            if (targetKey === record.key) continue;
            const target = allHelpers.get(targetKey);
            if (target) visitHelper(target);
        }
        orderedHelpers.push(record);
    };
    for (const key of [...allHelpers.keys()].sort()) {
        visitHelper(allHelpers.get(key)!);
    }
    for (const record of orderedHelpers) {
        declarations.push(
            renderDeclaration(
                record,
                firstHandlerByKey.get(record.key) ?? handlers[0]!.name,
                emittedName.get(record.key)!,
                false,
            ),
        );
    }
    for (const handler of handlers) {
        declarations.push(
            renderDeclaration(
                handler.handlerRecord,
                handler.name,
                handler.name,
                true,
            ),
        );
    }

    const {Formatter, TypeScriptToTypeBox} = await loadCodegen();
    const generated = TypeScriptToTypeBox
        .Generate(declarations.join('\n\n'), {
            useTypeBoxImport: false,
        })
        .replace(/Type\.Undefined\(\)/g, 'Type.Null()')
        .trim();
    const names = handlers.map(handler => handler.name).sort();
    const ambient = names
        .map(
            name =>
                `${name}(params: Parameters<${name}>[0], $meta: IMeta): ReturnType<${name}>;`,
        )
        .join('\n');
    return Formatter.Format(`import {validationHandlers} from '@feasibleone/blong';
import { Type, type Static } from 'typebox';

${unwrapTypePromise(generated)}

export default validationHandlers({
${names.join(',\n')}
});

declare module '@feasibleone/blong' {
    interface ISchema {
${ambient}
    }
}
`);
}

export function unwrapTypePromise(source: string): string {
    let result = source;
    while (true) {
        const start = result.indexOf('Type.Promise(');
        if (start === -1) return result;
        const innerStart = start + 'Type.Promise('.length;
        let depth = 1;
        let index = innerStart;
        while (index < result.length && depth > 0) {
            const char = result[index];
            if (char === '(') depth += 1;
            else if (char === ')') depth -= 1;
            index += 1;
        }
        if (depth !== 0) return result;
        let inner = result.slice(innerStart, index - 1).trim();
        if (inner.endsWith(',')) inner = inner.slice(0, -1).trimEnd();
        result = result.slice(0, start) + inner + result.slice(index);
    }
}
