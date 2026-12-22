import {handler, type IAssert, type IMeta} from '@feasibleone/blong';

import {errorOf} from '../../../testHelpers.ts';

export default handler(
    ({
        lib: {group},
        handler: {
            authTokenCreate,
            authTokenBogus,
            authNopeFind,
            authRealmFind,
            authRealmGet,
            authRealmAdd,
            authRealmRemove,
            authRealmBogus,
            authUserGet,
            brokenRealmFind,
            missingRealmFind,
        },
    }) => ({
        testKeycloakEdge: ({name = 'keycloak edge paths'}: {name?: string}) =>
            group(name)([
                async function tokenAndErrors(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    const token = (await authTokenCreate(
                        {
                            realm: 'blong-integration',
                            clientId: 'blong-test-client',
                            clientSecret: 'blong-test-secret',
                            grantType: 'client_credentials',
                        },
                        $meta,
                    )) as {access_token?: string; token_type?: string};
                    assert.ok(token.access_token, 'client credentials token is issued');
                    assert.match(String(token.token_type).toLowerCase(), /bearer/);
                    const missingRealm = await errorOf(authTokenCreate({}, $meta));
                    assert.equal(missingRealm.type, 'keycloak.missingKey');
                    const invalidTokenOp = await errorOf(authTokenBogus({}, $meta));
                    assert.equal(invalidTokenOp.type, 'keycloak.invalid');
                    const invalidResource = await errorOf(authNopeFind({}, $meta));
                    assert.equal(invalidResource.type, 'keycloak.invalid');
                    const invalidRealmOp = await errorOf(authRealmBogus({}, $meta));
                    assert.equal(invalidRealmOp.type, 'keycloak.invalid');
                    const missingUserKey = await errorOf(
                        authUserGet({realm: 'blong-integration'}, $meta),
                    );
                    assert.equal(missingUserKey.type, 'keycloak.missingKey');
                    const missingRealmKey = await errorOf(authRealmAdd({}, $meta));
                    assert.equal(missingRealmKey.type, 'keycloak.missingKey');
                    const notFound = await errorOf(
                        authRealmRemove(
                            {realm: `blong-missing-realm-${Date.now()}`},
                            $meta,
                        ),
                    );
                    assert.equal(notFound.type, 'keycloak.notFound');
                    const missingRealmRead = await errorOf(
                        authRealmGet({realm: `blong-missing-realm-${Date.now()}`}, $meta),
                    );
                    assert.ok(
                        Object.keys(missingRealmRead).length === 0 ||
                            missingRealmRead.type === 'keycloak.notFound',
                        'reading a missing realm answers nothing or notFound',
                    );
                    return {token};
                },

                async function realmConflictAndCleanup(
                    assert: IAssert,
                    {$meta, tokenAndErrors}: {$meta: IMeta; tokenAndErrors: Promise<unknown>},
                ) {
                    await tokenAndErrors;
                    const realm = `blong-edge-realm-${Date.now()}`;
                    try {
                        await authRealmAdd({realm, displayName: 'Edge Realm', enabled: true}, $meta);
                        const duplicate = await errorOf(
                            authRealmAdd(
                                {realm: `${realm}-dup`, displayName: 'dup', enabled: true},
                                $meta,
                            ),
                        );
                        assert.ok(duplicate);
                        const again = await errorOf(authRealmAdd({realm, enabled: true}, $meta));
                        assert.equal(again.type, 'keycloak.exists', 'duplicate realm maps 409');
                        const realms = (await authRealmFind({}, $meta)) as Array<{realm?: string}>;
                        assert.ok(
                            realms.some(item => item.realm === realm),
                            'created realm appears in the list',
                        );
                        await errorOf(
                            authRealmRemove({realm: `${realm}-dup`}, $meta),
                        );
                        return {realm};
                    } finally {
                        await errorOf(authRealmRemove({realm}, $meta));
                    }
                },

                async function failedAuthentication(
                    assert: IAssert,
                    {
                        $meta,
                        realmConflictAndCleanup,
                    }: {$meta: IMeta; realmConflictAndCleanup: Promise<unknown>},
                ) {
                    await realmConflictAndCleanup;
                    const wrongPassword = await errorOf(brokenRealmFind({}, $meta));
                    assert.equal(
                        wrongPassword.type,
                        'keycloak.authFailed',
                        'wrong credentials produce authFailed',
                    );
                    const missingCredentials = await errorOf(missingRealmFind({}, $meta));
                    assert.equal(
                        missingCredentials.type,
                        'keycloak.missingKey',
                        'missing credentials name the missing key',
                    );
                    return {wrongPassword, missingCredentials};
                },
            ]),
    }),
);
