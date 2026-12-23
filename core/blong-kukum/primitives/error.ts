import {capitalize, checkSubject, type PrimitiveDescriptor} from '../engine.ts';
import {isDefaultExport, isGroupSource, sourceKind} from './groupFiles.ts';

/** `error` — the domain error layer. */

const error: PrimitiveDescriptor = {
    id: 'error',
    title: 'Typed errors',
    skill: 'blong-error',
    summary: 'Domain error layer: parameterised messages, HTTP status codes, wrapping.',
    kinds: ['layer', 'inline', 'librarySet'],
    defaultKind: 'layer',
    roots: ['error'],
    check(ctx) {
        return checkSubject(ctx.subject);
    },
    async audit({host, root}) {
        const messages: string[] = [];
        const errorDir = host.join(root, 'error');
        if (!host.existsSync(errorDir)) return messages;
        for (const entry of await host.scan(errorDir)) {
            if (entry.isDirectory()) {
                for (const nested of await host.scan(host.join(errorDir, entry.name))) {
                    if (!nested.isFile() || !isGroupSource(nested.name)) continue;
                    const path = `error/${entry.name}/${nested.name}`;
                    const source = String(host.readFileSync(host.join(errorDir, entry.name, nested.name), {encoding: 'utf-8'}));
                    if (sourceKind(source) === 'handler') {
                        messages.push(`${path} is a handler in error/; handlers belong in a handler layer`);
                    }
                }
                continue;
            }
            if (!entry.isFile() || !isGroupSource(entry.name)) continue;
            const path = `error/${entry.name}`;
            const source = String(host.readFileSync(host.join(errorDir, entry.name), {encoding: 'utf-8'}));
            const kindValue = sourceKind(source);
            if (kindValue === 'handler') {
                messages.push(`${path} is a handler in error/; handlers belong in a handler layer`);
                continue;
            }
            if (!isDefaultExport(source) || !['error', 'lukaot', 'vocabulary'].includes(kindValue)) {
                messages.push(`${path} must default-export an error map or a declared vocabulary`);
            }
        }
        return messages;
    },
    files(ctx) {
        const name = ctx.object;
        return [
            {
                path: 'error/error.ts',
                content: `/**
 * ${ctx.subject} domain errors.
 * Keys are '<subject>.<entity>.<reason>' so they can be referenced as
 * errors.${ctx.subject}${capitalize(name)}NotFound etc.
 */
export default {
    '${name}.notFound': '${capitalize(name)} {${name}Id} not found',
    '${name}.invalid': {message: '${capitalize(name)} is invalid', statusCode: 400},
};
`,
            },
        ];
    },
};

export default error;
