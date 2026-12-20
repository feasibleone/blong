import {test} from 'tap';

import {secretEncrypt, secretSeal} from '@feasibleone/blong-fn/secret';
import {isSecretKeyPath, openYaml, sealMarked, sealYaml, sealedPaths} from './secretYaml.ts';

const key = 'a'.repeat(64);

await test('sealing a file touches the named paths and nothing else', async t => {
    const yaml = [
        'srv:',
        '  db:',
        '    knex:',
        '      connection:',
        '        host: db',
        '        password: hunter2',
        'agent:',
        '  engine:',
        '    accounts:',
        '      main:',
        "        apiKey: ${decrypt('" + secretEncrypt(key, 'already') + "')}",
        '',
    ].join('\n');
    const {text, sealed, missing, already} = sealYaml(
        yaml,
        ['srv.db.knex.connection.password', 'agent.engine.accounts.main.apiKey', 'srv.db.nope'],
        key,
    );
    t.same(sealed, ['srv.db.knex.connection.password'], 'the plaintext value is sealed');
    t.same(already, ['agent.engine.accounts.main.apiKey'], 'a sealed one is left alone');
    t.same(missing, ['srv.db.nope'], 'a path that reads nothing is reported, not invented');
    t.not(text, yaml, 'the file changed');
    t.not(text.includes('hunter2'), true, 'and the plaintext is gone from it');
    t.equal(
        openYaml(text, ['srv.db.knex.connection.password'], key).opened[0].value,
        'hunter2',
        'while the value a reader opens is the plaintext',
    );
    t.equal(
        sealYaml(text, ['srv.db.knex.connection.password'], key).text,
        text,
        'a second seal is a no-op',
    );
});

await test('a value is sealed when it asks, or when its name says so', async t => {
    const text = [
        'srv:',
        '  db:',
        '    connection:',
        '      user: bob',
        '      password: hunter2   # seal',
        'agent:',
        '  accounts:',
        '    main:',
        '      runtimeToken: tkn-123',
        '  label: plain',
        '',
    ].join('\n');
    const sealed = sealMarked(text, key);
    t.same(sealed.marked, ['srv.db.connection.password'], 'a marked value is sealed');
    t.same(sealed.known, ['agent.accounts.main.runtimeToken'], 'and one under a secret name too');
    t.not(sealed.text.includes('hunter2'), true, 'the plaintext is gone');
    t.not(sealed.text.includes('# seal'), true, 'and the marker with it');
    t.equal(sealed.text.includes('user: bob'), true, 'a value that is neither is left alone');
    t.equal(isSecretKeyPath('a.b.apiKey'), true, 'a conventional name is one');
    t.equal(isSecretKeyPath('a.b.hostName'), false, 'and an ordinary one is not');
    t.equal(sealMarked(sealed.text, key).text, sealed.text, 'a second run changes nothing');
    // An empty value overrides a default, so it is reported rather than sealed (D-1026).
    const empty = sealMarked('a:\n  password: ""\n', key);
    t.same(empty.missing, ['a.password'], 'an empty value is reported');
    t.equal(empty.text.includes('decrypt'), false, 'and nothing is written for it');
});

await test('a template this tool did not write is reported, not sealed inside itself', async t => {
    const yaml = [
        'a:',
        '  password: ${env.DB_PASSWORD}',
        `  token: ${secretSeal(key, 'one')}`,
        '',
    ].join('\n');
    const marked = sealMarked(yaml, key);
    t.same(marked.templated, ['a.password'], 'a foreign template is reported, not encrypted');
    t.equal(marked.text, yaml, 'and the file is left exactly as it was');
    const sealed = sealYaml(yaml, ['a.password', 'a.token'], key);
    t.same(sealed.templated, ['a.password'], 'a named path that is a template is reported too');
    t.same(sealed.already, ['a.token'], 'while the envelope already in the file is left alone');
    t.equal(sealed.text, yaml, 'so nothing is written');
});

await test('a reader can list what a file hides without opening it', async t => {
    const yaml = [
        'a:',
        `  b: ${secretSeal(key, 'one')}`,
        '  c: plain',
        'd:',
        `  - ${secretSeal(key, 'two')}`,
        '',
    ].join('\n');
    t.same(sealedPaths(yaml), ['a.b', 'd.0'], 'every sealed path, in document order');
    t.same(
        openYaml(yaml, ['a.b', 'd.0', 'a.c'], key).plain,
        ['a.c'],
        'and a path that is not sealed is reported as plain rather than as an error',
    );
});
