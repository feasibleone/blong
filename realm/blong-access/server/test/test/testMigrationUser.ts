import {MIGRATION_ACTOR_ID, type IAssert, type IMeta, handler} from '@feasibleone/blong';

const base64Of = (uuid: string) => Buffer.from(uuid.replace(/-/g, ''), 'hex').toString('base64');
const comparable = (value: unknown) =>
    value == null
        ? String(value)
        : value instanceof Date
          ? value.toISOString()
          : Buffer.isBuffer(value)
            ? value.toString('base64')
            : String(value);

/**
 * `test.migration.user` — the credential-less seed actor created by the access
 * seed: it must exist with the fixed id, carry no credential or role edge, and
 * stay untouched when the seed runs again.
 */
export default handler(
    ({
        lib: {group},
        handler: {
            accessMigrationUserMerge,
            accessUserGet,
            accessCredentialCheck,
            accessPermissionList,
        },
    }) => ({
        testMigrationUser: ({name = 'migration user'}: {name?: string} = {}) =>
            group(name)([
                async function migrationUserExists(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    const user = await accessUserGet<{
                        user: {
                            userId: string;
                            emailAddress: string | null;
                            isActive: boolean;
                            resourceCreatedAt?: string;
                            resourceCreatedBy?: string;
                            resourceUpdatedAt?: string;
                            resourceUpdatedBy?: string;
                        };
                        credential: unknown[];
                        role: unknown[];
                    }>({userId: MIGRATION_ACTOR_ID}, $meta);
                    assert.equal(
                        user.user.userId,
                        base64Of(MIGRATION_ACTOR_ID),
                        'the migration user exists with the fixed id',
                    );
                    assert.equal(user.user.emailAddress, null, 'it has no email address');
                    assert.equal(Boolean(user.user.isActive), true, 'it is active');
                    assert.equal(user.credential.length, 0, 'it has no access_credential row');
                    assert.equal(user.role.length, 0, 'it has no hasRole edge');
                    assert.ok(
                        user.user.resourceCreatedAt,
                        'the resource row carries its created timestamp',
                    );
                    assert.ok(
                        user.user.resourceUpdatedAt,
                        'the resource row carries its updated timestamp',
                    );
                    assert.equal(
                        comparable(user.user.resourceCreatedBy),
                        comparable(base64Of(MIGRATION_ACTOR_ID)),
                        'the resource row carries the migration actor as creator',
                    );
                    assert.equal(
                        comparable(user.user.resourceUpdatedBy),
                        comparable(base64Of(MIGRATION_ACTOR_ID)),
                        'the resource row carries the migration actor as updater',
                    );
                    return user.user;
                },

                async function credentialCheckRefuses(
                    assert: IAssert,
                    {$meta}: {$meta: IMeta},
                ) {
                    let type = '';
                    try {
                        await accessCredentialCheck(
                            {username: 'migration', password: 'anything'},
                            {...$meta, expect: ['credential.notFound']},
                        );
                    } catch (error) {
                        type = (error as {type?: string}).type ?? '';
                    }
                    assert.equal(type, 'credential.notFound', 'access.credential.check refuses it');
                },

                async function noLoginRoleGrants(
                    assert: IAssert,
                    {$meta}: {$meta: IMeta},
                ) {
                    const permissions = await accessPermissionList<{
                        roleBits: number[];
                        actions: string[];
                    }>({userId: MIGRATION_ACTOR_ID}, $meta);
                    assert.equal(permissions.roleBits.length, 0, 'it holds no role bits');
                    assert.equal(
                        permissions.actions.includes('accessLogin'),
                        false,
                        'no role grants it accessLogin',
                    );
                },

                async function seedAgainKeepsRow(
                    assert: IAssert,
                    {
                        $meta,
                        migrationUserExists: beforeUser,
                    }: {
                        $meta: IMeta;
                        migrationUserExists: Promise<{
                            resourceCreatedAt?: string;
                            resourceCreatedBy?: string;
                            resourceUpdatedAt?: string;
                            resourceUpdatedBy?: string;
                        }>;
                    },
                ) {
                    const before = await beforeUser;
                    await accessMigrationUserMerge({}, $meta);
                    const after = await accessUserGet<{
                        user: {
                            userId: string;
                            resourceCreatedAt?: string;
                            resourceCreatedBy?: string;
                            resourceUpdatedAt?: string;
                            resourceUpdatedBy?: string;
                        };
                    }>({userId: MIGRATION_ACTOR_ID}, $meta);
                    assert.equal(
                        after.user.userId,
                        base64Of(MIGRATION_ACTOR_ID),
                        'the second seed keeps the same row',
                    );
                    for (const key of [
                        'resourceCreatedAt',
                        'resourceCreatedBy',
                        'resourceUpdatedAt',
                        'resourceUpdatedBy',
                    ] as const) {
                        assert.equal(
                            comparable(after.user[key]),
                            comparable(before[key]),
                            `the second seed keeps ${key} unchanged`,
                        );
                    }
                },
            ]),
    }),
);
