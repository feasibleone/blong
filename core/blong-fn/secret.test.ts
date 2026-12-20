import {test} from 'tap';

import {
    MASTER_KEY_ENV,
    cipherPair,
    masterKeyFrom,
    masterKeyGenerate,
    secretDecrypt,
    secretEncrypt,
    secretEnvelopeExpression,
    secretExpression,
    secretFingerprint,
    secretIsSealed,
    secretOpenEnvelope,
    secretRandom,
    secretRenderContext,
    secretSeal,
    secretSealEnvelope,
} from './secret.ts';

const key = 'a'.repeat(64);
const otherKey = 'b'.repeat(64);

/** The message of a refusal: `t.throws` here cannot take the pattern, so the text is matched. */
const refusal = (fn: () => unknown): string => {
    try {
        fn();
    } catch (error) {
        return (error as Error).message;
    }
    return '';
};

await test('the master key is 32 bytes of hex, and a wrong one is refused', async t => {
    t.equal(masterKeyFrom({[MASTER_KEY_ENV]: key}), key, 'a 64-character hex key is read');
    t.match(
        refusal(() => masterKeyFrom({})),
        /BLONG_MASTER_KEY is not set/,
        'nothing set is a refusal that says how to make one',
    );
    t.match(
        refusal(() => masterKeyFrom({[MASTER_KEY_ENV]: 'a'.repeat(32)})),
        /not 64 hex characters/,
        'a 32-character key is the mistake that looks right: aes-256 takes 32 *bytes*',
    );
    const generated = masterKeyGenerate();
    t.equal(generated.length, 64, 'a generated key is 64 hex characters');
    t.not(generated, masterKeyGenerate(), 'and a second one is different');
    t.equal(secretRandom(16).length, 32, 'a random value is hex of the bytes it was asked for');
});

await test('a sealed value is an authenticated envelope the renderer opens', async t => {
    const sealed = secretSeal(key, 'pass word');
    t.ok(secretIsSealed(sealed), 'the file form is recognised');
    // The renderer is what resolves it at load; its only part in the form is the expression, so the
    // envelope it wraps is what this checks.
    const opened = /\$\{open\('(v1\.[^']*)'\)\}$/.exec(sealed);
    t.ok(opened, 'the expression names `open` and holds a v1 envelope');
    const envelope = opened?.[1] ?? '';
    t.equal(secretOpenEnvelope(key, envelope), 'pass word', 'and the envelope opens to the value');
    t.equal(
        envelope.split('.')[1],
        secretFingerprint(key),
        'the envelope says which key sealed it, in the clear',
    );
    // Both forms are read: the expression a file holds and the bare ciphertext somebody pastes.
    t.equal(
        secretDecrypt(key, secretEncrypt(key, 's3cr3t')),
        's3cr3t',
        'a bare legacy ciphertext still decrypts',
    );
    t.equal(secretDecrypt(key, sealed), 'pass word', 'and so does the envelope expression');
    t.equal(secretDecrypt(key, secretSealEnvelope(key, 'bare')), 'bare', 'and a bare envelope');
    const legacy = `\${decrypt('${secretEncrypt(key, 'old')}')}`;
    t.ok(secretIsSealed(legacy), 'the legacy expression is still recognised as sealed');
    t.equal(secretDecrypt(key, legacy), 'old', 'and still opens — files in the field hold it');
    t.equal(
        cipherPair(key).decrypt(secretEncrypt(key, 'old')),
        'old',
        'the CBC pair the renderer spreads still opens that expression at load',
    );
    // Two seals of one plaintext differ by design (a fresh nonce each time), so the expression is
    // checked against the envelope it was given rather than against a second seal.
    const bare = secretSealEnvelope(key, 'x');
    t.equal(
        secretEnvelopeExpression(bare),
        `\${open('${bare}')}`,
        'the expression is the envelope in the call the renderer resolves',
    );
    t.equal(
        secretExpression(secretEncrypt(key, 'x')).startsWith("${decrypt('"),
        true,
        'the legacy expression is still available for a value written by an older tool',
    );
    const sealedOnce = secretSeal(key, 'x');
    t.ok(secretIsSealed(sealedOnce), 'and sealing wraps the envelope in that call');
    t.equal(secretDecrypt(key, sealedOnce), 'x', 'which decrypts back');
});

await test('a value written by the package this cipher replaced still opens', async t => {
    // Captured from `ut-function.cbc` before it was removed: the form is not standard, so these are
    // the values a file in the field holds, and opening them is the whole point of reproducing its
    // layout. Each was sealed with `key` above.
    t.equal(
        cipherPair(key).decrypt('9df6fba54ec2534ce8f95ce3d31153a4720b21774eff1f856fc11e78f73bceb9'),
        'pass word',
        'a padded plaintext opens',
    );
    t.equal(
        cipherPair(key).decrypt('ee00ff7a2a37e8d301bd22f773a60938f4b1da2225fc55450663b3971bc764fd'),
        '1234567890abcdef',
        'and one that needed no padding',
    );
    t.equal(cipherPair(key).decrypt('9a9850ba3c40c0feb2fca130fe3afdb5'), '', 'and an empty one');
    // `blong-login` wraps this ciphertext in base64 and hands the bytes back on the next request, so
    // the Buffer spelling is a real input and not a convenience.
    const token = cipherPair(key).encrypt('{"refresh":1}').toString('base64');
    t.equal(
        cipherPair(key).decrypt(Buffer.from(token, 'base64')),
        '{"refresh":1}',
        'and a Buffer, in and out of base64',
    );
    // What makes that work, and what keeps a value this module writes readable by the old package: a
    // 16-byte prefix before the plaintext, and a space pad to a whole number of 16-byte blocks.
    t.equal(
        cipherPair(key).encrypt('1234567890abcdef').length,
        32,
        'a plaintext of one block writes two: the prefix and itself',
    );
    t.equal(
        cipherPair(key).encrypt('a').length,
        32,
        'and a short one is padded up to the same two',
    );
    t.throws(
        () => cipherPair(key).decrypt('9df6fba5'),
        /not a whole number of cipher blocks/,
        'a ciphertext that is not whole blocks is refused, not half-read',
    );
});

await test('a context without a key names the key rather than the function', async t => {
    // Spread into the render context without a key, these three are what a sealed value meets — and
    // the sentence has to be about the key that is missing, not about a `decrypt` function the
    // template engine cannot find (`F-918`). It names both places a key lives, because the same
    // loader runs on a developer's machine and in a cluster.
    const keyless = secretRenderContext(undefined);
    for (const name of ['encrypt', 'decrypt', 'open'] as const) {
        const message = refusal(() => keyless[name]('anything'));
        t.match(message, /BLONG_MASTER_KEY is not set/, `${name} says the key is missing`);
        t.match(
            message,
            new RegExp(`sealed with ${name}\\(…\\)`),
            `${name} says which function the value names`,
        );
        t.match(message, /needs the key/, 'and that the key is what opens it');
        t.match(message, /system\/provision\/\.master_key/, 'the local copy of the key is named');
        t.match(message, /blong-master-key/, 'and the Secret a cluster keeps it in');
    }
    t.match(
        refusal(() => secretRenderContext('').decrypt('ab')),
        /BLONG_MASTER_KEY is not set/,
        'an empty key is the same as none — it throws before answering',
    );
});

await test('the envelope refuses another key, a change, and a version it cannot read', async t => {
    const sealed = secretSealEnvelope(key, 'token');
    t.match(
        refusal(() => secretOpenEnvelope(otherKey, sealed)),
        new RegExp(
            `sealed with key ${secretFingerprint(key)}, and the key in hand is ${secretFingerprint(otherKey)}`,
        ),
        'a wrong key names both fingerprints rather than returning rubbish',
    );
    const [version, fingerprint, iv, tag, ciphertext] = sealed.split('.');
    const flipped = `${ciphertext.slice(0, -1)}${ciphertext.endsWith('0') ? '1' : '0'}`;
    const changed = [version, fingerprint, iv, tag, flipped].join('.');
    t.not(changed, sealed, 'the change is real, whatever the last digit happened to be');
    t.match(
        refusal(() => secretOpenEnvelope(key, changed)),
        /did not authenticate/,
        'a changed ciphertext fails the tag instead of opening',
    );
    t.match(
        refusal(() => secretOpenEnvelope(key, sealed.replace('v1.', 'v2.'))),
        /speaks 'v1'/,
        'an envelope from a newer writer is refused with the version it names',
    );
    t.match(
        refusal(() => secretOpenEnvelope(key, secretEncrypt(key, 'legacy'))),
        /v1\.<key>\.<iv>\.<tag>\.<ciphertext>/,
        'and a legacy ciphertext is not mistaken for an envelope',
    );
});

await test('base64 is refused because cbc would answer an empty string', async t => {
    // The defect this guards: `cbc.decrypt` reads a key and a ciphertext as hex, so a base64 blob
    // decrypts to '' rather than failing — a configuration that starts and holds an empty password.
    const base64 = Buffer.from(secretEncrypt(key, 's3cr3t'), 'hex').toString('base64');
    t.match(
        refusal(() => secretDecrypt(key, base64)),
        /hex ciphertext/,
        'a base64 value is refused with the reason',
    );
    t.match(
        refusal(() => secretExpression(base64)),
        /hex ciphertext/,
        'and it cannot be written either',
    );
});
