import {test} from 'tap';

import {withPublicKeyRetrieval} from './auth.ts';

/**
 * The connection option mysql2 refuses to guess (`@@D-1165`).
 *
 * A pure function, so the cases that matter are asserted rather than deployed: the one that broke CI
 * (no option, no TLS), the one that keeps a deployment's refusal, and the two that make the option
 * unnecessary.
 */
test('a plain connection is taught to fetch the server key', t => {
    t.same(
        withPublicKeyRetrieval({host: 'mysql', user: 'blong'}),
        {host: 'mysql', user: 'blong', allowPublicKeyRetrieval: true},
        'a MySQL 8 account with caching_sha2_password needs the key on a cold server',
    );
    t.same(
        withPublicKeyRetrieval({host: 'mysql', allowPublicKeyRetrieval: false}),
        {host: 'mysql', allowPublicKeyRetrieval: false},
        'a deployment that refuses the risk keeps its refusal',
    );
    t.same(
        withPublicKeyRetrieval({host: 'mysql', ssl: {rejectUnauthorized: true}}),
        {host: 'mysql', ssl: {rejectUnauthorized: true}},
        'TLS answers the question already',
    );
    t.same(
        withPublicKeyRetrieval({host: 'mysql', serverPublicKey: '-----BEGIN PUBLIC KEY-----'}),
        {host: 'mysql', serverPublicKey: '-----BEGIN PUBLIC KEY-----'},
        'and so does a pinned key',
    );
    t.equal(withPublicKeyRetrieval(undefined), undefined, 'no connection, nothing to change');
    t.end();
});
