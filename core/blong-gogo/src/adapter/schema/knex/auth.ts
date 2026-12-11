/**
 * The one connection setting a MySQL 8 server needs, and why the adapter adds it (`@@D-1165`).
 *
 * An account created with MySQL's default `caching_sha2_password` plugin makes the client fetch the
 * server's RSA public key on the first login — the login after a restart, and the login a CI
 * container or a fresh deployment makes every time, because the fast path only exists once the
 * server has the password cached. mysql2 refuses that fetch over a plain connection:
 * `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED`, whose message points at `allowPublicKeyRetrieval`, `ssl` and
 * `serverPublicKey`. Until 3.26 it fetched the key when the option was unset, which is why an
 * untouched deployment worked and then stopped after a dependency update.
 *
 * The adapter therefore sets it for a connection that offers neither TLS nor a pinned key. That is a
 * decision, not a detail: retrieval over a plain connection lets anyone on the network path
 * substitute their own key and recover the password. It is taken because the database here is reached
 * over a private network (localhost, a pod network, a CI service) where it was already the effective
 * behaviour, and because the alternative is every MySQL 8 deployment failing on its first connection
 * until someone finds the option. A deployment that wants mysql2's refusal back sets
 * `allowPublicKeyRetrieval: false`, and one that has `ssl` or `serverPublicKey` never needs the
 * setting at all.
 */
import type {IKnexConnection} from './types.ts';

/**
 * The connection with `allowPublicKeyRetrieval` set, when nothing else answers the question.
 *
 * Pure and total: a connection that is not a plain object (a URI, a factory), one that already
 * names the option, and one that carries TLS or a pinned key all come back untouched.
 */
export const withPublicKeyRetrieval = (
    connection?: IKnexConnection,
): IKnexConnection | undefined => {
    if (connection === null || typeof connection !== 'object') return connection;
    const config = connection as Record<string, unknown>;
    if (config['allowPublicKeyRetrieval'] !== undefined) return connection;
    // Either of these makes the key exchange unnecessary or authenticated, so the option is moot.
    if (config['ssl'] || config['serverPublicKey']) return connection;
    return {...connection, allowPublicKeyRetrieval: true};
};
