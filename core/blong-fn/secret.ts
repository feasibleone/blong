// A namespace import, not named bindings: this module is reachable from a browser build through
// `blong-config`, and Vite destructures a named import of an externalized builtin *at module load* —
// which throws before any code that would use it runs. The members are touched inside the functions
// below, which only a process holding a master key calls (`@@F-917`).
import * as nodeCrypto from 'node:crypto';

import type {ICipher} from '@feasibleone/blong';

export type {ICipher};

/** The block size of `aes-256-cbc`, and the length of the random prefix the old form carries. */
const BLOCK = 16;

/**
 * secret.ts — the master key, and the two value forms a configuration may hold a secret in.
 *
 * `BLONG_MASTER_KEY` switches the configuration renderer on: the merged configuration is rendered as
 * templates with the cipher functions in scope, so a value written as
 *
 *     password: ${open('v1.<key>.<iv>.<tag>.<ciphertext>')}
 *
 * arrives at the component as the plaintext. That is the whole mechanism, and it is what makes an rc
 * file — or a `kubectl get secret -o yaml` — safe to read: what it holds is ciphertext, and the key
 * exists in exactly two places, the Secret the tenant keeps for it and the `.master_key` file its
 * provisioning seals with — the environment of a process is filled from that Secret.
 *
 * **Two forms are read, one is written** (`@@D-1091`). The form this module writes is an
 * authenticated envelope — AES-256-GCM, with the fingerprint of the key that sealed it in the clear
 * — so opening it with another key throws instead of returning rubbish, and a value that was altered
 * does not open either. The earlier form, `${decrypt('<hex>')}`, is an unauthenticated CBC
 * ciphertext: a wrong key produces bytes rather than an error, so a value read with the wrong key
 * used to travel as a credential (`@@F-907`). It is still opened, because files in the field hold it,
 * but nothing seals in it any more.
 *
 * The forms are not obvious from either side of the framework, which is why they live here rather
 * than being re-derived by every writer: **the ciphertext is hex**. The cipher answers an empty
 * string for a base64 blob rather than failing, so a tool that wrote base64 would produce a
 * configuration that starts and reads an empty password (`@@D-1023`). `secretDecrypt` refuses
 * anything that is not hex for that reason, and `secretIsSealed` recognises either file form so a
 * writer can be idempotent.
 */

/** The environment variable a process reads the master key from. */
export const MASTER_KEY_ENV = 'BLONG_MASTER_KEY';

/**
 * What a sealed value looks like in a file, as this module writes it: a template whose only
 * expression is `open`, holding the authenticated envelope.
 */
const AUTH_SEALED = /^\$\{open\('(v1\.[^']*)'\)\}$/;

/**
 * What a sealed value from an earlier version looks like: a template whose only expression is
 * `decrypt`, holding an unauthenticated CBC ciphertext.
 */
const SEALED = /^\$\{decrypt\('([0-9a-fA-F]+)'\)\}$/;

/**
 * The authenticated envelope, field by field: the version, the fingerprint of the key that sealed
 * it, the GCM nonce and tag, and the ciphertext — everything after the version hex.
 */
const ENVELOPE = /^v1\.([0-9a-fA-F]{8})\.([0-9a-fA-F]{24})\.([0-9a-fA-F]{32})\.([0-9a-fA-F]*)$/;

/** A template expression of any kind: a value no sealer may encrypt a second time. */
const TEMPLATE = /^\$\{[^}]*\}$/;

/** Hex only: what `cbc` reads correctly, and what a writer may therefore emit. */
const HEX = /^[0-9a-fA-F]+$/;

/** The key is 32 bytes, spelled as 64 hex characters — what `aes-256` takes. */
const KEY = /^[0-9a-fA-F]{64}$/;

/**
 * The master key from an environment, or a refusal that says what to do about it.
 *
 * Never logged, never included in an error: a message that quotes the key is a key in a log.
 */
export const masterKeyFrom = (env: Record<string, string | undefined> = process.env): string => {
    const key = env[MASTER_KEY_ENV];
    if (!key) {
        throw new Error(
            `${MASTER_KEY_ENV} is not set. It is the key that decrypts a configuration's secrets: ` +
                'export it from the Secret the tenant keeps for it, or generate one with ' +
                '`blong-dev secret key --new`.',
        );
    }
    if (!KEY.test(key)) {
        throw new Error(
            `${MASTER_KEY_ENV} is not 64 hex characters (32 bytes), which is the length aes-256-cbc ` +
                'takes. A key of another length encrypts nothing and decrypts nothing.',
        );
    }
    return key;
};

/** A new master key: 32 random bytes, hex. Written once and never rotated by a later run. */
export const masterKeyGenerate = (): string => nodeCrypto.randomBytes(32).toString('hex');

/** A random value — a password, a token — of the given byte length, hex. */
export const secretRandom = (bytes = 32): string => nodeCrypto.randomBytes(bytes).toString('hex');

/**
 * The pair alone, for a caller that seals or opens one value and has no template to render.
 *
 * Projected from `secretRenderContext`, so the cipher has exactly one definition and the key exactly
 * one validation — a tool that checks a value the way a load will is then checking the same code,
 * rather than a second copy of the form.
 */
export const cipherPair = (key: string): ICipher => secretRenderContext(key);

/** The ciphertext of a plaintext, hex, as the key encrypts it — the form earlier versions wrote. */
export const secretEncrypt = (key: string, plaintext: string): string =>
    cipherPair(key).encrypt(plaintext).toString('hex');

/**
 * A short fingerprint of a key: the first 8 hex characters of its SHA-256.
 *
 * It is what an envelope carries and what a refusal names, so a reader can tell "this value was
 * sealed with another key" from "this value was altered" without either key being printed. Eight
 * hex characters are 32 bits — enough to tell two keys on one machine apart, far too little to
 * attack a 256-bit key with.
 */
export const secretFingerprint = (key: string): string => {
    if (!KEY.test(key)) throw new Error(`${MASTER_KEY_ENV} is not 64 hex characters (32 bytes)`);
    return nodeCrypto
        .createHash('sha256')
        .update(Buffer.from(key, 'hex'))
        .digest('hex')
        .slice(0, 8);
};

/**
 * Seal a plaintext into an authenticated envelope: `v1.<fingerprint>.<iv>.<tag>.<ciphertext>`.
 *
 * AES-256-GCM rather than the CBC the older form used, because the tag is what makes a wrong key or
 * an altered value an error instead of bytes. The fingerprint is written in the clear so a reader can
 * say *which* key sealed it before it tries — the envelope is not secret, its contents are.
 */
export const secretSealEnvelope = (key: string, plaintext: string): string => {
    const fingerprint = secretFingerprint(key);
    const iv = nodeCrypto.randomBytes(12);
    const cipher = nodeCrypto.createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return [
        'v1',
        fingerprint,
        iv.toString('hex'),
        cipher.getAuthTag().toString('hex'),
        ciphertext.toString('hex'),
    ].join('.');
};

/**
 * Open an authenticated envelope, or say why it will not open.
 *
 * Two refusals, and they are different facts: a fingerprint that is not this key's names both, so a
 * wrong key is diagnosed rather than displayed; a tag that does not verify says the value or its
 * ciphertext was changed. Neither ever returns bytes the way the unauthenticated form did.
 */
export const secretOpenEnvelope = (key: string, envelope: string): string => {
    const fingerprint = secretFingerprint(key);
    const parsed = ENVELOPE.exec(envelope);
    if (!parsed) {
        const version = /^([^.]{1,16})\./.exec(envelope)?.[1];
        throw new Error(
            (version && version !== 'v1'
                ? `a sealed value is written at version '${version}'; this reader speaks 'v1' — it ` +
                  'was sealed by a version that is newer than the one reading it'
                : 'a sealed value is v1.<key>.<iv>.<tag>.<ciphertext>, all hex after the version') +
                `, so this is refused instead of opened to nothing: ${envelope.slice(0, 16)}…`,
        );
    }
    const [, sealedWith, iv, tag, ciphertext] = parsed;
    if (sealedWith !== fingerprint) {
        throw new Error(
            `the value is sealed with key ${sealedWith}, and the key in hand is ${fingerprint} — ` +
                'this is a different key, so it is refused rather than opened to rubbish',
        );
    }
    try {
        const decipher = nodeCrypto.createDecipheriv(
            'aes-256-gcm',
            Buffer.from(key, 'hex'),
            Buffer.from(iv, 'hex'),
        );
        decipher.setAuthTag(Buffer.from(tag, 'hex'));
        return Buffer.concat([
            decipher.update(Buffer.from(ciphertext, 'hex')),
            decipher.final(),
        ]).toString('utf8');
    } catch {
        throw new Error(
            `the envelope sealed with key ${sealedWith} did not authenticate: it, or the value ` +
                'inside it, was changed after it was sealed',
        );
    }
};

/** The two functions a sealed value may name, as a load spreads them into its render context. */
export interface ISecretRenderContext extends ICipher {
    open(sealed: string): string;
}

/**
 * What a load spreads into its render context, built once from the key it holds.
 *
 * The three functions share one closure on purpose: there is one place the key is read and validated,
 * and a renderer cannot spread the pair and forget the opener — a sealed value that stays template
 * text because one function was missing is a credential that is silently the literal string.
 *
 * The pair is written here rather than taken from `ut-function.cbc`, which this module used to
 * `require` because the package ships no types: the form is a dozen lines of `node:crypto`, and a
 * dependency whose only service is those lines is a dependency to type, to pin and to explain. **The
 * layout is the old package's, byte for byte** (`@@D-1092`): a random 16-byte prefix, the plaintext
 * padded with spaces to a 16-byte multiple, and a random IV — so a reader discards the first block,
 * the only one whose value depends on an IV it does not have. A value in the field only opens if
 * every one of those is reproduced, so this is a reimplementation and not a cleanup.
 *
 * It reuses one cipher and one decipher for the pair's lifetime, as the old package did: a cipher is
 * stateful, and a call that builds another one pays for an OpenSSL context to move sixteen bytes. The
 * state is invisible to a reader, because every value carries its own prefix and the block the IV
 * touches is the one discarded — so pooling them is a cost saving, not a format change.
 *
 * A process with no key gets the same three names, each of which throws the sentence that says what
 * is missing. They are spread into the render context *under* the real ones rather than left out: an
 * absent `decrypt` reaches the template engine as `decrypt is not defined`, which names a function
 * nobody wrote instead of the key nobody exported (@@D-1095).
 */
export const secretRenderContext = (key?: string): ISecretRenderContext => {
    if (!key) {
        const missing = (what: string) => (): never => {
            throw new Error(
                `${MASTER_KEY_ENV} is not set, so a configuration value sealed with ${what}(…) ` +
                    'cannot be opened: that function needs the key. Export the one that sealed it — ' +
                    'the tenant folder’s `system/provision/.master_key`, for example ' +
                    `\`export ${MASTER_KEY_ENV}=$(cat system/provision/.master_key)\` when the run ` +
                    'is local, and the `blong-master-key` Secret of its namespace when it is in a ' +
                    'cluster — and load the configuration again.',
            );
        };
        return {encrypt: missing('encrypt'), decrypt: missing('decrypt'), open: missing('open')};
    }
    if (!KEY.test(key)) throw new Error(`${MASTER_KEY_ENV} is not 64 hex characters (32 bytes)`);
    const raw = Buffer.from(key, 'hex');
    // Born once: the iv the cipher is created with, and the buffer its random prefix is drawn into.
    const prefix = Buffer.alloc(BLOCK);
    const cipher = nodeCrypto.createCipheriv('aes-256-cbc', raw, nodeCrypto.randomBytes(BLOCK));
    const decipher = nodeCrypto.createDecipheriv('aes-256-cbc', raw, Buffer.alloc(BLOCK));
    // The form pads with spaces, so the cipher must not look for a padding block of its own. With it
    // off, `update` answers every block it is given and `final()` is never called — which is what
    // lets one instance serve every value, in and out.
    decipher.setAutoPadding(false);
    return {
        encrypt: (value: string | Buffer): Buffer => {
            const body = Buffer.from(value);
            const rest = body.length % BLOCK;
            // Redrawn each call rather than the one buffer being reused as-is: the prefix is what
            // makes two seals of one plaintext differ.
            nodeCrypto.randomFillSync(prefix);
            return Buffer.concat([
                cipher.update(prefix),
                cipher.update(
                    rest ? Buffer.concat([body, Buffer.alloc(BLOCK - rest, 0x20)]) : body,
                ),
            ]);
        },
        decrypt: (value: string | Buffer): string => {
            // A string is hex, as every file form is; a Buffer arrives from `blong-login`, which
            // wraps this ciphertext in base64.
            const data = Buffer.isBuffer(value) ? value : Buffer.from(value, 'hex');
            // Without a padding strip there is nothing to hold the last block back for, but a
            // partial block would sit in the buffer and be dropped silently — so it is refused.
            if (data.length % BLOCK) throw new Error('not a whole number of cipher blocks');
            // The first block the stream answers is the iv's own; the plaintext starts after it.
            // `.trim()` is the old package's last act, and it is why a value with a leading or
            // trailing space comes back without it.
            return decipher.update(data).toString('utf8', BLOCK).trim();
        },
        open: (sealed: string): string => secretOpenEnvelope(key, sealed),
    };
};

/** What a file holds: the ciphertext wrapped in the expression the renderer resolves (legacy). */
export const secretExpression = (ciphertext: string): string =>
    HEX.test(ciphertext)
        ? `\${decrypt('${ciphertext}')}`
        : (() => {
              throw new Error('a sealed value is hex ciphertext; this is not');
          })();

/** What a file holds: the envelope wrapped in the expression the renderer resolves. */
export const secretEnvelopeExpression = (envelope: string): string =>
    ENVELOPE.test(envelope)
        ? `\${open('${envelope}')}`
        : (() => {
              throw new Error(
                  'a sealed value is a v1.<key>.<iv>.<tag>.<ciphertext> envelope; this is not',
              );
          })();

/** Whether a file value is already sealed, in either form, so a writer can leave it alone. */
export const secretIsSealed = (value: unknown): boolean =>
    typeof value === 'string' && (AUTH_SEALED.test(value) || SEALED.test(value));

/** Whether a file value is a template of any kind: something no sealer may encrypt again. */
export const secretIsTemplate = (value: unknown): boolean =>
    typeof value === 'string' && TEMPLATE.test(value);

/**
 * Decrypt a value as a file holds it, or as a bare ciphertext of either form.
 *
 * Every spelling is accepted because every one is in the wild: the expression a file holds and the
 * bare ciphertext somebody is checking by hand, in the authenticated envelope and in the earlier CBC
 * one. Anything else is refused rather than handed to the cipher, which answers an empty string for a
 * value it cannot read — a silent empty password is worse than a refusal.
 */
export const secretDecrypt = (key: string, value: string): string => {
    if (!KEY.test(key)) throw new Error(`${MASTER_KEY_ENV} is not 64 hex characters (32 bytes)`);
    const opened = AUTH_SEALED.exec(value);
    if (opened) return secretOpenEnvelope(key, opened[1]);
    const sealed = SEALED.exec(value);
    if (sealed) return cipherPair(key).decrypt(sealed[1]);
    if (value.startsWith('v1.')) return secretOpenEnvelope(key, value);
    if (!HEX.test(value)) {
        throw new Error(
            "a sealed value is a hex ciphertext or a v1 envelope, either bare or as ${open('…')}; " +
                'the cipher answers an empty string for a base64 blob rather than failing, ' +
                'so this is refused instead of decrypting to nothing',
        );
    }
    return cipherPair(key).decrypt(value);
};

/** Seal a plaintext for a file: encrypt it and wrap it in the expression the renderer resolves. */
export const secretSeal = (key: string, plaintext: string): string =>
    secretEnvelopeExpression(secretSealEnvelope(key, plaintext));
