import {validation} from '@feasibleone/blong';
import {PREDICATES} from '../../engine.ts';
import {
    describePrimitives,
    type OperationResult,
    type OperationParams,
} from '../../operation.ts';

type GatewayValidation = () => {
    params: unknown;
    result: unknown;
    description: string;
    /** Kukum is local tooling that mutates source files, like `systemDebug`. */
    auth: false;
};

/**
 * Gateway routes for the kukum API, generated from the primitive catalogue.
 *
 * Registration is by the dotted triple the gateway resolves
 * (`kukum.handler.add` → `/rpc/kukum/handler/add`) and `Registry._validations()`
 * reads the name from each function, so a computed literal key is deliberate —
 * the same contract `blong-mock.validation(models)` relies on.
 */
export default validation(async ({lib: {type}}) => {
    const result: Record<string, GatewayValidation> = {};

    const open = () => type.Object({}, {additionalProperties: true});
    const predicate = type.Union(PREDICATES.map(value => type.Literal(value)));

    const operationParams = type.Object({
        target: type.Optional(type.String()),
        subject: type.Optional(type.String()),
        object: type.Optional(type.String()),
        kind: type.Optional(type.String()),
        layer: type.Optional(type.String()),
        group: type.Optional(type.String()),
        platform: type.Optional(
            type.Union([type.Literal('server'), type.Literal('browser')]),
        ),
        name: type.Optional(type.String()),
        members: type.Optional(type.Array(type.String())),
        // A primitive accepts arbitrary primitive-specific params; the outer contract is typed.
        params: type.Optional(open()),
        instructions: type.Optional(type.Array(type.String())),
        dryRun: type.Optional(type.Boolean()),
        force: type.Optional(type.Boolean()),
        mode: type.Optional(type.Union([type.Literal('auto'), type.Literal('replace')])),
        path: type.Optional(type.String()),
        content: type.Optional(type.String()),
        files: type.Optional(type.Array(type.String())),
    } satisfies Record<keyof OperationParams, object>);

    const diagnostic = type.Object(
        {
            tool: type.String(),
            severity: type.Union([type.Literal('error'), type.Literal('warning')]),
            file: type.Optional(type.String()),
            line: type.Optional(type.Number()),
            column: type.Optional(type.Number()),
            message: type.String(),
            rule: type.Optional(type.String()),
        },
        {additionalProperties: true},
    );
    const diagnosticReport = type.Object(
        {
            diagnostics: type.Array(diagnostic),
            errors: type.Number(),
            warnings: type.Number(),
            skipped: type.Optional(type.String()),
        },
        {additionalProperties: true},
    );
    const operationResult = type.Object(
        {
            primitive: type.String(),
            predicate,
            kind: type.String(),
            files: type.Array(
                type.Object(
                    {
                        path: type.String(),
                        content: type.String(),
                        action: type.String(),
                        handWritten: type.Boolean(),
                        merged: type.Optional(type.Boolean()),
                    },
                    {additionalProperties: true},
                ),
            ),
            written: type.Array(type.String()),
            skipped: type.Array(type.String()),
            diagnostics: type.Optional(diagnosticReport),
            messages: type.Optional(type.Array(type.String())),
            findings: type.Optional(type.Array(open())),
            summary: type.Optional(open()),
            warnings: type.Optional(type.Array(type.String())),
        } satisfies Record<keyof OperationResult, object>,
        {additionalProperties: true},
    );

    // `params` may be absent (a predicate with no arguments) but `result` must
    // always be a real schema — the gateway turns it into a fastify response
    // schema, and `undefined` crashes route registration.
    //
    // The name is set EXPLICITLY: `Registry._validations()` takes the method key
    // from the function's `.name`, and JavaScript's `SetFunctionName` only fires
    // for a function literal assigned directly to a property — not for a value
    // returned from a helper call (which would silently collapse every route
    // onto one empty key).
    const entry = (
        method: string,
        description: string,
        resultSchema: ReturnType<typeof type.Object> = operationResult,
    ): GatewayValidation => {
        const fn = () => ({
            params: operationParams,
            result: resultSchema,
            description,
            auth: false as const,
        });
        Object.defineProperty(fn, 'name', {value: method});
        return fn;
    };

    for (const primitive of describePrimitives()) {
        for (const predicate of PREDICATES) {
            const method = `kukum.${primitive.id}.${predicate}`;
            result[method] = entry(method, `${predicate} ${primitive.id} — ${primitive.summary}`);
        }
    }

    const primitiveRow = type.Object(
        {
            id: type.String(),
            title: type.String(),
            skill: type.String(),
            summary: type.String(),
            kinds: type.Array(type.String()),
            defaultKind: type.String(),
            predicates: type.Array(type.String()),
        },
        {additionalProperties: true},
    );
    result['kukum.primitive.find'] = entry(
        'kukum.primitive.find',
        'List the primitive catalogue',
        type.Array(primitiveRow) as unknown as ReturnType<typeof type.Object>,
    );
    result['kukum.activation.find'] = entry(
        'kukum.activation.find',
        'Layer to intent activation table',
        open(),
    );
    result['kukum.method.find'] = entry(
        'kukum.method.find',
        'Runtime-registered method groups, folders and files',
        type.Object(
            {
                available: type.Boolean(),
                groups: type.Optional(type.Array(open())),
                folders: type.Optional(type.Array(open())),
                files: type.Optional(type.Array(open())),
            },
            {additionalProperties: true},
        ),
    );
    result['kukum.tree.find'] = entry(
        'kukum.tree.find',
        'Realm to group to file structure of the loaded graph',
        type.Object(
            {
                available: type.Boolean(),
                realms: type.Optional(type.Array(open())),
                ports: type.Optional(type.Array(type.String())),
                layerFiles: type.Optional(type.Array(open())),
                groups: type.Optional(type.Array(open())),
                discovery: type.Optional(open()),
            },
            {additionalProperties: true},
        ),
    );
    result['kukum.source.get'] = entry(
        'kukum.source.get',
        'Read an artifact source and its instructions',
        type.Object(
            {
                path: type.String(),
                source: type.String(),
                instructions: type.Array(type.String()),
                generated: type.Boolean(),
            },
            {additionalProperties: true},
        ),
    );
    result['kukum.source.check'] = entry(
        'kukum.source.check',
        'Lint artifacts and report structured diagnostics',
        type.Object(
            {
                target: type.String(),
                files: type.Array(type.String()),
                diagnostics: type.Optional(diagnosticReport),
            },
            {additionalProperties: true},
        ),
    );
    result['kukum.instruction.find'] = entry(
        'kukum.instruction.find',
        'Artifacts carrying coding-agent instructions',
        type.Object(
            {
                target: type.String(),
                files: type.Array(
                    type.Object(
                        {
                            path: type.String(),
                            instructions: type.Array(type.String()),
                        },
                        {additionalProperties: true},
                    ),
                ),
            },
            {additionalProperties: true},
        ),
    );

    return result;
});
