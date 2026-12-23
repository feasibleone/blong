/**
 * Pure definition-shape checks (@@D-1169).
 *
 * Each function inspects the value a primitive factory returned and names the
 * problem with a severity from one table. Nothing here imports the loader or
 * writes a log; the policy that decides what happens next lives in the gate.
 */

import type {IConformanceProblem} from '@feasibleone/blong/types';

export type ConformanceSeverity = 'error' | 'wip';

export interface CheckProblem {
    kind: string;
    severity: ConformanceSeverity;
    message: string;
}

/**
 * The one severity table (@@D-1169).
 *
 * `error` is a definition that cannot work; `wip` is coherent but incomplete
 * across files and expected while an entity is written. A new check adds an
 * entry here rather than deciding its own outcome.
 */
export const SEVERITY: Record<string, ConformanceSeverity> = {
    'model-not-object': 'error',
    'model-missing-subject': 'error',
    'model-missing-object': 'error',
    'model-invalid-nameField': 'error',
    'model-nameField-outside-schema': 'wip',
    'model-invalid-public': 'error',
    'model-invalid-details': 'error',
    'model-invalid-schema': 'error',
    'model-missing-table': 'wip',
    'schema-not-object': 'error',
    'schema-invalid-table': 'error',
    'schema-constraints-array': 'error',
    'validation-invalid': 'error',
    'api-invalid': 'error',
    'error-map-invalid': 'error',
    'factory-invalid': 'error',
    'fixture-invalid': 'error',
};

const severityOf = (kind: string): ConformanceSeverity => SEVERITY[kind] ?? 'error';

const problem = (kind: string, message: string): CheckProblem => ({
    kind,
    severity: severityOf(kind),
    message,
});

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/** Check the object a `model()` returns as an `IModelSpec`. */
export function checkModel(value: unknown): CheckProblem[] {
    if (!isPlainObject(value)) {
        return [problem('model-not-object', 'model() must return an object (IModelSpec)')];
    }
    const problems: CheckProblem[] = [];
    if (typeof value.subject !== 'string' || !value.subject) {
        problems.push(problem('model-missing-subject', "model() must declare a non-empty 'subject'"));
    }
    if (typeof value.object !== 'string' || !value.object) {
        problems.push(problem('model-missing-object', "model() must declare a non-empty 'object'"));
    }
    if (value.nameField !== undefined) {
        if (typeof value.nameField !== 'string' || !/^[^.]+\.[^.]+$/.test(value.nameField)) {
            problems.push(
                problem(
                    'model-invalid-nameField',
                    "model() nameField must be shaped '<object>.<name>' as a string",
                ),
            );
        } else if (
            typeof value.object === 'string' &&
            !value.nameField.startsWith(`${value.object}.`)
        ) {
            problems.push(
                problem(
                    'model-nameField-outside-schema',
                    `model() nameField '${value.nameField}' is not under '${value.object}'`,
                ),
            );
        }
    }
    if (value.public !== undefined && typeof value.public !== 'boolean') {
        problems.push(problem('model-invalid-public', "model() 'public' must be a boolean"));
    }
    if (value.details !== undefined && !Array.isArray(value.details)) {
        problems.push(problem('model-invalid-details', "model() 'details' must be an array"));
    }
    if (value.schema !== undefined && !isPlainObject(value.schema)) {
        problems.push(problem('model-invalid-schema', "model() 'schema' must be an object"));
    } else if (isPlainObject(value.schema) && value.schema.properties !== undefined) {
        if (!isPlainObject(value.schema.properties)) {
            problems.push(
                problem('model-invalid-schema', "model() 'schema.properties' must be an object"),
            );
        } else if (
            value.public === true &&
            typeof value.object === 'string' &&
            !isPlainObject(value.schema.properties[value.object])
        ) {
            problems.push(
                problem(
                    'model-missing-table',
                    `public model '${String(value.subject)}.${value.object}' has no ` +
                        `schema.properties.${value.object} table yet`,
                ),
            );
        }
    } else if (value.public === true && typeof value.object === 'string') {
        problems.push(
            problem(
                'model-missing-table',
                `public model '${String(value.subject)}.${value.object}' has no ` +
                    `schema.properties.${value.object} table yet`,
            ),
        );
    }
    return problems;
}

/** Check the map of TypeBox tables a `schema()` returns. */
export function checkSchema(value: unknown): CheckProblem[] {
    if (!isPlainObject(value)) {
        return [problem('schema-not-object', 'schema() must return an object of tables, not an array or primitive')];
    }
    const problems: CheckProblem[] = [];
    for (const [name, table] of Object.entries(value)) {
        if (!isPlainObject(table)) {
            problems.push(
                problem('schema-invalid-table', `schema() table '${name}' must be a TypeBox object schema`),
            );
            continue;
        }
        if (table.type !== 'object' || !isPlainObject(table.properties)) {
            problems.push(
                problem(
                    'schema-invalid-table',
                    `schema() table '${name}' must be a TypeBox object (type 'object' with properties)`,
                ),
            );
        }
        const constraints = (table as {constraints?: unknown}).constraints;
        if (constraints !== undefined) {
            if (!isPlainObject(constraints)) {
                problems.push(
                    problem(
                        'schema-constraints-array',
                        `schema() table '${name}' constraints must be an object keyed by column, not an array`,
                    ),
                );
            } else {
                for (const [kind, entry] of Object.entries(constraints)) {
                    if (Array.isArray(entry)) {
                        problems.push(
                            problem(
                                'schema-constraints-array',
                                `schema() table '${name}' constraint '${kind}' must be an object keyed by column, not an array`,
                            ),
                        );
                    }
                }
            }
        }
    }
    return problems;
}

/** Check the map a `validation()` returns: functions or TypeBox schemas. */
export function checkValidation(value: unknown): CheckProblem[] {
    if (typeof value === 'function') return [];
    if (!isPlainObject(value)) {
        return [
            problem(
                'validation-invalid',
                'validation() must return a function or a record of schemas',
            ),
        ];
    }
    const problems: CheckProblem[] = [];
    for (const [name, entry] of Object.entries(value)) {
        if (typeof entry === 'function') continue;
        if (isPlainObject(entry)) continue;
        problems.push(
            problem(
                'validation-invalid',
                `validation() entry '${name}' must be a function or a TypeBox schema`,
            ),
        );
    }
    return problems;
}

/** Check the namespace or url an `api()` returns. */
export function checkApi(value: unknown): CheckProblem[] {
    if (!isPlainObject(value)) {
        return [problem('api-invalid', 'api() must return an object with namespace or url')];
    }
    const ns = (value as {namespace?: unknown}).namespace;
    const url = (value as {url?: unknown}).url;
    const nsValid =
        typeof ns === 'string' ||
        Array.isArray(ns) ||
        isPlainObject(ns);
    if (!nsValid && typeof url !== 'string') {
        return [
            problem(
                'api-invalid',
                "api() must return an object with a string, array or record 'namespace' or a string 'url'",
            ),
        ];
    }
    return [];
}

/** Check an `error/` map: values are message strings or `{message, statusCode}` records. */
export function checkErrorMap(value: unknown): CheckProblem[] {
    if (!isPlainObject(value)) {
        return [problem('error-map-invalid', 'an error map must be an object of message definitions')];
    }
    const problems: CheckProblem[] = [];
    for (const [name, entry] of Object.entries(value)) {
        if (typeof entry === 'string') continue;
        if (isPlainObject(entry) && typeof (entry as {message?: unknown}).message === 'string') {
            continue;
        }
        problems.push(
            problem(
                'error-map-invalid',
                `error '${name}' must be a message string or an object with a message string`,
            ),
        );
    }
    return problems;
}

/** Check that a factory resolved to something the loader can register. */
export function checkFactory(value: unknown): CheckProblem[] {
    if (typeof value === 'function' || isPlainObject(value)) return [];
    return [
        problem(
            'factory-invalid',
            `a factory must resolve to a function or an object, got ${value === null ? 'null' : typeof value}`,
        ),
    ];
}

/** Convert a pure check problem into a file-tagged ledger problem. */
export function toConformanceProblem(
    file: string,
    kind: string,
    check: CheckProblem,
): IConformanceProblem {
    return {file, kind, severity: check.severity, message: check.message};
}
