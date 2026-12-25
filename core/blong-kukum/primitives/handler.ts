import {
    capitalize,
    checkNames,
    checkObject,
    checkSubject,
    type PrimitiveDescriptor,
    tripleName,
} from '../engine.ts';
import {placementProblems} from '@feasibleone/blong-lib/placements';
import {checkLayer, STANDARD_PREDICATES} from './checks.ts';
import {
    isDefaultExport,
    isHandler,
    layerFiles,
    sourceKind,
} from './groupFiles.ts';
import {groupOf, layerOf} from './shared.ts';

/** `handler` — one function in one file, named with the semantic triple. */

const HANDLER_KINDS = ['api', 'library', 'db', 'super', 'libBindings'];

const handler: PrimitiveDescriptor = {
    id: 'handler',
    title: 'Handler / library function',
    skill: 'blong-handler',
    summary:
        'A single function in a single file, named with the subjectObjectPredicate triple. ' +
        'Kinds: api (gateway), library (shared helper), db (persistence), super (override), libBindings.',
    kinds: HANDLER_KINDS,
    defaultKind: 'api',
    roots: [],
    check(ctx) {
        const problems = [
            ...checkSubject(ctx.subject),
            ...checkObject(ctx.object),
            ...checkNames(String(ctx.params.predicate ?? ''), 'predicate'),
        ];
        if (ctx.params.predicate && !STANDARD_PREDICATES.includes(String(ctx.params.predicate))) {
            problems.push(
                `predicate '${ctx.params.predicate}' is not a standard predicate ` +
                    `(${STANDARD_PREDICATES.slice(0, 6).join('/')}) — reuse one before inventing`,
            );
        }
        if (ctx.kind === 'api') {
            problems.push(...checkLayer(ctx, ['orchestrator', 'gateway', 'adapter']));
        }
        if (ctx.kind === 'db') {
            problems.push(...checkLayer(ctx, ['adapter']));
        }
        return problems;
    },
    async discover(host, root) {
        return (await layerFiles(host, root))
            .filter(file => file.group !== undefined && isHandler(file.source))
            .map(file => file.path);
    },
    async audit({host, root}) {
        const messages: string[] = [];
        for (const file of await layerFiles(host, root)) {
            const kindValue = sourceKind(file.source);
            const hasDefault = isDefaultExport(file.source);
            if (!file.group) {
                if (kindValue) {
                    const problems = placementProblems(
                        file.layer,
                        undefined,
                        file.file,
                        kindValue,
                    );
                    if (problems.length) {
                        messages.push(
                            ...problems.map(problem =>
                                kindValue === 'handler'
                                    ? `${problem} — a handler belongs in a handler group folder`
                                    : problem,
                            ),
                        );
                    }
                } else if (!hasDefault) {
                    messages.push(
                        `${file.path} is a plain module at the ${file.layer} layer root: ` +
                            'move it out of the scanned layer folder, into a group folder, or make ' +
                            'it a library()/port definition',
                    );
                } else {
                    messages.push(
                        `${file.path} default-exports something the loader cannot classify: ` +
                            'make it a handler()/library() or move it out of the scanned layer folder',
                    );
                }
                continue;
            }
            if (!hasDefault) continue;
            if (!kindValue) {
                messages.push(
                    `${file.path} default-exports something the loader cannot classify: ` +
                        'make it a handler()/library() or move it out of the handler group',
                );
                continue;
            }
            messages.push(...placementProblems(file.layer, file.group, file.file, kindValue));
        }
        return messages;
    },
    files(ctx) {
        const predicate = capitalize(String(ctx.params.predicate ?? 'check'));
        const name = tripleName(ctx.subject, ctx.object, predicate);
        const layer = layerOf(ctx, ctx.kind === 'db' ? 'adapter' : 'orchestrator');
        const group = ctx.kind === 'db' ? 'db' : groupOf(ctx);
        const path = `${layer}/${group}/${name}.ts`;

        switch (ctx.kind) {
            case 'library':
                return [
                    {
                        path,
                        content: `import {library} from '@feasibleone/blong';

export default library(
    () =>
        function ${name}<Input>(input: Input): Input {
            return input;
        },
);
`,
                    },
                ];
            case 'libBindings':
                return [
                    {
                        path: `${layer}/${group}/${ctx.subject}Lib.ts`,
                        content: `import {library} from '@feasibleone/blong';

/**
 * Reusable logic for the ${ctx.subject} realm. Attached to the handler proxy as
 * \`lib.${ctx.subject}.*\` for every handler in this group.
 */
export default library(({config}) => ({
    /** Describe what this helper does. */
    ${ctx.subject}Describe<Input>(input: Input): Input {
        return input;
    },
}));
`,
                    },
                ];
            case 'db':
                return [
                    {
                        path,
                        content: `import {type IMeta, handler} from '@feasibleone/blong/types';
import type {Knex} from 'knex';

type ${capitalize(ctx.object)}Row = {${ctx.object}Id: string};

type Handler = (params: {${ctx.object}Id: string}) => Promise<${capitalize(ctx.object)}Row[]>;

/**
 * ${name} — persistence for ${ctx.subject}.${ctx.object}.
 * Reaches the shared pool through the injected query builder (REUSE_SERVER).
 */
export default handler(
    () =>
        async function ${name}(params: Parameters<Handler>[0], $meta: IMeta): ReturnType<Handler> {
            const queryBuilder = this.config?.context?.queryBuilder as Knex;
            const result = await queryBuilder('${ctx.subject}_${ctx.object}').where(params);
            return result;
        },
);
`,
                    },
                ];
            case 'super':
                return [
                    {
                        path,
                        content: `import {type IMeta, handler} from '@feasibleone/blong/types';

type Payload = {[key: string]: string | number | boolean | null};

/**
 * ${name} — overrides specific methods of the inherited adapter/orchestrator.
 * Return an object literal of method shorthand; only the listed names are replaced.
 */
export default handler(() => ({
    async ${name}(params: Payload, $meta: IMeta): Promise<Payload> {
        return params;
    },
}));
`,
                    },
                ];
            default:
                return [
                    {
                        path,
                        content: `import {type IMeta, handler} from '@feasibleone/blong/types';

// #region API
type Handler = (params: {${ctx.object}Id: string}) => Promise<{ok: boolean}>;
// #endregion

/**
 * ${name} — ${ctx.subject}.${ctx.object} ${predicate.toLowerCase()}.
 */
export default handler(
    () =>
        async function ${name}(params: Parameters<Handler>[0], $meta: IMeta): ReturnType<Handler> {
            return {ok: true};
        },
);
`,
                    },
                ];
        }
    },
};

export default handler;
