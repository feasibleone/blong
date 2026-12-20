/**
 * The YAML half of the secret tooling: locating and sealing values in a tenant's rc file.
 *
 * These helpers live beside the `blong-kustomize` CLI that uses them so `@feasibleone/blong-fn/secret`
 * stays free of the `yaml` dependency. The value form itself (`secretSeal`/`secretDecrypt`) is the
 * one definition in `@feasibleone/blong-fn/secret`.
 */
import {parseDocument, type Document} from 'yaml';

import {
    secretDecrypt,
    secretIsSealed,
    secretIsTemplate,
    secretSeal,
} from '@feasibleone/blong-fn/secret';

/**
 * The marker that says a value is to be sealed: `password: hunter2   # seal`.
 *
 * It is a comment because the file has to be readable in an editor before it is sealed — a tenant
 * writes the value it knows and marks it, and nothing else in the file changes. Sealing removes the
 * marker, so a file that was sealed once does not say so twice.
 */
export const SEAL_MARK = 'seal';

/** The marker as a trailing comment matches it. */
const MARK = /(^|\W)seal(\W|$)/i;

/**
 * Key names that are secrets by convention, so a value under one is sealed without a marker.
 *
 * Deliberately a closed list of names rather than a pattern over values: a tool that guessed from the
 * shape of a value would seal an id or a version, and a sealed non-secret is a value nobody can read
 * or explain. `password`, `secret`, `token` and `key` cover the framework's own configuration; a
 * tenant with something else marks it. The list is words rather than one alternation so each name
 * reads as the name it is, and the match is case-insensitive because a key may be either spelling.
 */
const SECRET_KEY_NAMES = new RegExp(
    `^(${[
        'password',
        'passwd',
        'secret',
        'token',
        'apiKey',
        'api_key',
        'apiSecret',
        'api_secret',
        'signingSecret',
        'signing_secret',
        'runtimeToken',
        'runtime_token',
        'authToken',
        'auth_token',
        'privateKey',
        'private_key',
        'masterKey',
        'master_key',
        'clientSecret',
        'client_secret',
    ].join('|')})$`,
    'i',
);

/** Whether a path's last segment names a secret by convention. */
export const isSecretKeyPath = (path: string): boolean =>
    SECRET_KEY_NAMES.test(path.split('.').pop() ?? '');

/** A path inside a document, as `dots.indices`: `srv.db.knex.connection.password`. */
const documentOf = (text: string): Document => {
    const document = parseDocument(text);
    const problem = document.errors[0];
    if (problem) throw new Error(`the file is not valid YAML: ${problem.message}`);
    return document;
};

/**
 * Seal the values at the given paths, in place.
 *
 * A path that reads no string, that already holds a sealed value, or that holds a template this
 * tool did not write is left as it is and reported: the first is a typo in the path, the second
 * makes the call idempotent, and the third is the one case where sealing would nest an expression
 * inside another and hand the renderer a password made of template text. None of them is a reason
 * to write a file that changed nothing. The plaintext is never echoed.
 */
export const sealYaml = (
    text: string,
    paths: readonly string[],
    key: string,
): {text: string; sealed: string[]; missing: string[]; already: string[]; templated: string[]} => {
    const document = documentOf(text);
    const sealed: string[] = [];
    const missing: string[] = [];
    const already: string[] = [];
    const templated: string[] = [];
    for (const path of paths) {
        const value = document.getIn(path.split('.'));
        if (typeof value !== 'string') {
            missing.push(path);
            continue;
        }
        if (secretIsSealed(value)) {
            already.push(path);
            continue;
        }
        if (secretIsTemplate(value)) {
            templated.push(path);
            continue;
        }
        document.setIn(path.split('.'), secretSeal(key, value));
        sealed.push(path);
    }
    return {text: sealed.length ? document.toString() : text, sealed, missing, already, templated};
};

/** Read the values at the given paths back as plaintext, for a reader who holds the key. */
export const openYaml = (
    text: string,
    paths: readonly string[],
    key: string,
): {opened: Array<{path: string; value: string}>; missing: string[]; plain: string[]} => {
    const document = documentOf(text);
    const opened: Array<{path: string; value: string}> = [];
    const missing: string[] = [];
    const plain: string[] = [];
    for (const path of paths) {
        const value = document.getIn(path.split('.'));
        if (typeof value !== 'string') {
            missing.push(path);
            continue;
        }
        if (!secretIsSealed(value)) {
            plain.push(path);
            continue;
        }
        opened.push({path, value: secretDecrypt(key, value)});
    }
    return {opened, missing, plain};
};

/** Every sealed path in a document, so a reader can list what a file hides without opening it. */
export const sealedPaths = (text: string, prefix = ''): string[] => {
    const document = documentOf(text);
    const found: string[] = [];
    const walk = (value: unknown, path: string): void => {
        if (secretIsSealed(value)) {
            found.push(path);
            return;
        }
        if (Array.isArray(value)) {
            value.forEach((entry, index) => walk(entry, `${path}.${index}`));
            return;
        }
        if (value !== null && typeof value === 'object') {
            for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
                walk(entry, path ? `${path}.${key}` : key);
            }
        }
    };
    walk(document.toJS(), prefix);
    return found;
};

/**
 * Seal every value that asks for it: marked with `# seal`, or held under a name that is a secret by
 * convention.
 *
 * This is the one call a provisioning step needs, because the file a tenant edits is the file the
 * command seals — there is no second list to keep in step, and a value the tenant marked is a value
 * it meant. A path already sealed is left alone, as is a non-string value and a template this tool
 * did not write: the call is idempotent, which is what lets `provision` run on every pass.
 */
export const sealMarked = (
    text: string,
    key: string,
): {text: string; marked: string[]; known: string[]; missing: string[]; templated: string[]} => {
    const document = documentOf(text);
    const marked: string[] = [];
    const known: string[] = [];
    const missing: string[] = [];
    const templated: string[] = [];
    const walk = (value: unknown, path: string): void => {
        if (Array.isArray(value)) {
            value.forEach((entry, index) => walk(entry, `${path}.${index}`));
            return;
        }
        if (value === null || typeof value !== 'object') return;
        for (const [name, entry] of Object.entries(value as Record<string, unknown>)) {
            const at = path ? `${path}.${name}` : name;
            if (entry !== null && typeof entry === 'object') {
                walk(entry, at);
                continue;
            }
            if (typeof entry !== 'string') continue;
            const node = document.getIn(at.split('.'), true) as
                | {comment?: string; commentBefore?: string}
                | undefined;
            if (secretIsSealed(entry)) {
                // Sealed already: the marker has done its job and does not belong in the file.
                if (node && MARK.test(String(node.comment ?? ''))) node.comment = undefined;
                continue;
            }
            if (!entry) {
                // An empty value is an answer that overrides a default (@@D-1026), and there is
                // nothing to seal: it is reported so the tenant can comment the line out.
                missing.push(at);
                continue;
            }
            const asked = node ? MARK.test(String(node.comment ?? '')) : false;
            if (!asked && !isSecretKeyPath(at)) continue;
            // A template is a value the renderer resolves, not a plaintext: sealing it again would
            // put one expression inside the other and leave the tenant with template text where a
            // password belongs.
            if (secretIsTemplate(entry)) {
                templated.push(at);
                continue;
            }
            document.setIn(at.split('.'), secretSeal(key, entry));
            const written = document.getIn(at.split('.'), true) as {comment?: string} | undefined;
            if (written && asked) written.comment = undefined;
            (asked ? marked : known).push(at);
        }
    };
    walk(document.toJS(), '');
    return {
        text: marked.length || known.length ? document.toString() : text,
        marked,
        known,
        missing,
        templated,
    };
};
