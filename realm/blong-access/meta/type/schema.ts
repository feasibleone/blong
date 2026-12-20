import {schema} from '@feasibleone/blong';

export default schema(async ({lib: {type}}) => ({
    /**
     * User profiles attached to core.resource records.
     *
     * `core.resource.typeId` discriminates between 'person', 'organization', and 'system'
     * profiles.  The PK `userId` is also a FK to core.resource.resourceId,
     * so every user corresponds to a resource entity.
     */
    user: type.Object(
        {
            userId: type.uidNotNull(),
            emailAddress: type.stringNull(),
            /**
             * OAuth client id this subject authenticates with.
             *
             * Normally NULL — an application's clientId is its resource name.  A
             * service account (a profile attached to a unit or an organization)
             * needs one because its resource name belongs to the party hierarchy,
             * so `access.user.merge` stores the client id here and
             * `access.credential.checkClient` resolves the subject by it.
             */
            clientId: type.stringNull(),
            isActive: type.booleanNotNull(),
        },
        {
            constraints: {
                primaryKey: 'userId',
                // MySQL allows many NULLs in a unique index, so ordinary users
                // (clientId NULL) are unaffected.
                unique: {
                    clientId: {},
                },
                foreign: {
                    userId: 'core.resource.resourceId',
                },
            },
        },
    ),

    /**
     * Authenticator records bound to a user or an application.
     *
     * `credentialType` is 'password', 'clientSecret' or 'google'.  The secret is
     * hashed with PBKDF2 (or a stronger algorithm) before storage.  The FK is
     * to `core.resource.resourceId` so a credential can be bound to either an
     * `access.user` or a `gateway.application` (both are core.resource-backed).
     */
    credential: type.Object(
        {
            credentialId: type.increment(),
            userId: type.uidNotNull(),
            credentialType: type.stringNotNull(),
            credentialHash: type.stringNotNull(),
            credentialSalt: type.stringNotNull(),
            /**
             * Credential function parameters as a JSON document (string column,
             * auto-(de)serialized by the knex adapter for `*JSON` columns).
             * Contains the function name and its parameters, e.g.
             * `{"function":"hash","algorithm":"pbkdf2","iterations":100000,
             * "keyLength":64,"digest":"sha512"}` — stored so verification
             * re-uses the exact parameters that produced `credentialHash`.
             */
            credentialParamsJSON: type.stringNull(),
            isActive: type.booleanNotNull(),
            expiresAt: type.dateTimeNull(),
        },
        {
            constraints: {
                foreign: {
                    userId: 'core.resource.resourceId',
                },
            },
        },
    ),

    /**
     * Registered actions that the backend supports.
     *
     * The action name is stored in core.resource.resourceName and follows
     * the semantic-triple naming convention (subjectObjectPredicate) to
     * match API methods.
     */
    action: type.Object(
        {
            actionId: type.uidNotNull(),
            description: type.stringNull(),
            ...type.audit('action'),
        },
        {
            constraints: {
                primaryKey: 'actionId',
                foreign: {
                    actionId: 'core.resource.resourceId',
                },
            },
        },
    ),

    /**
     * Named business capabilities that group low-level actions.
     *
     * Capabilities are the "what" — they bundle related actions into
     * a meaningful concept (e.g. "userManagement", "reportViewing").
     * The capability name is stored in core.resource.resourceName.
     */
    capability: type.Object(
        {
            capabilityId: type.uidNotNull(),
            description: type.stringNull(),
            ...type.audit('capability'),
        },
        {
            constraints: {
                primaryKey: 'capabilityId',
                foreign: {
                    capabilityId: 'core.resource.resourceId',
                },
            },
        },
    ),

    /**
     * Named roles that group capabilities.
     *
     * Roles are the intermediate link between users and capabilities.
     * Users are assigned roles, roles carry capabilities.
     * The role name is stored in core.resource.resourceName.
     */
    role: type.Object(
        {
            roleId: type.uidNotNull(),
            roleBit: type.integerNotNull({min: 0, max: 1023}),
            description: type.stringNull(),
        },
        {
            constraints: {
                primaryKey: 'roleId',
                unique: {
                    roleBit: {},
                },
                foreign: {
                    roleId: 'core.resource.resourceId',
                },
            },
        },
    ),

    /**
     * Access rules applicable to the system.
     *
     * Each access record defines conditions that must be satisfied
     * for access to be granted — e.g. time restrictions, IP allow
     * lists, geo-fencing.  `accessRule` holds the rule configuration
     * as a JSON string.  The access rule name is stored in
     * core.resource.resourceName.
     */
    access: type.Object(
        {
            accessId: type.uidNotNull(),
            accessType: type.stringNotNull(),
            accessRule: type.stringNotNull(),
            isActive: type.booleanNotNull(),
            ...type.audit('access'),
        },
        {
            constraints: {
                primaryKey: 'accessId',
                foreign: {
                    accessId: 'core.resource.resourceId',
                },
            },
        },
    ),

    /**
     * Credential policy rules.
     *
     * Defines complexity requirements and lifecycle constraints per
     * credential type (e.g. minimum password length, required
     * character classes, max age, max failed attempts).
     * The policy name is stored in core.resource.resourceName.
     */
    policy: type.Object(
        {
            policyId: type.uidNotNull(),
            credentialType: type.stringNotNull(),
            minLength: type.integerNull(),
            requireSpecialChar: type.booleanNull(),
            requireNumber: type.booleanNull(),
            requireUppercase: type.booleanNull(),
            maxAgeDays: type.integerNull(),
            maxAttempts: type.integerNull(),
            /**
             * Credential function parameters the policy dictates for new
             * credentials of this type (JSON document, `*JSON` column — see
             * `credential.credentialParamsJSON`).  A parameter the policy leaves
             * out falls back to `config.db.password`; the shipped policy omits
             * `iterations` for that reason, so the environment decides how
             * expensive the derivation is.
             */
            credentialParamsJSON: type.stringNull(),
            isActive: type.booleanNotNull(),
            ...type.audit('policy'),
        },
        {
            constraints: {
                primaryKey: 'policyId',
                foreign: {
                    policyId: 'core.resource.resourceId',
                },
            },
        },
    ),

    /**
     * Authentication flows that define multi-factor login steps.
     *
     * `flowSteps` is a JSON array of step definitions — e.g.
     * `["password", "totp"]` for a two-factor flow.
     * The flow name is stored in core.resource.resourceName.
     */
    flow: type.Object(
        {
            flowId: type.uidNotNull(),
            flowSteps: type.stringNotNull(),
            isActive: type.booleanNotNull(),
            ...type.audit('flow'),
        },
        {
            constraints: {
                primaryKey: 'flowId',
                foreign: {
                    flowId: 'core.resource.resourceId',
                },
            },
        },
    ),

    /**
     * Active user sessions (ephemeral runtime records).
     *
     * Session records are created upon successful authentication and
     * are not persisted as core.resource entries — the PK is a
     * standalone uid.
     */
    session: type.Object(
        {
            sessionId: type.uidNotNull(),
            userId: type.uidNotNull(),
            credentialId: type.bigIntNotNull(),
            /**
             * SHA-256 hex digest of the current refresh token.  Rotated on
             * every token renewal so a stolen refresh token can be detected
             * and the session revoked.
             */
            tokenHash: type.stringNotNull(),
            issuedAt: type.dateTimeNotNull(),
            /**
             * Absolute expiry of the refresh token (issuedAt + refresh TTL).
             * Renewal is refused once this passes.
             */
            expiresAt: type.dateTimeNotNull(),
            /**
             * Last activity timestamp.  Updated on token renewal and by
             * explicit `access.session.verify` (critical ops).  Sessions whose
             * last activity is older than the inactivity timeout are refused
             * renewal and reported as inactive by `verify`.
             */
            lastActivityAt: type.dateTimeNotNull(),
            ipAddress: type.stringNull(),
            isRevoked: type.booleanNotNull(),
            /** When the session was revoked (logout / security action). */
            revokedAt: type.dateTimeNull(),
            /**
             * SHA-256 hex digest of the opaque restore-cookie handle (set on
             * login, cleared on revoke, rotated on restore).  Only the restore
             * endpoint (path-scoped cookie) can use it.
             */
            cookieHash: type.stringNull(),
        },
        {
            constraints: {
                foreign: {
                    userId: 'access.user.userId',
                    credentialId: 'access.credential.credentialId',
                },
            },
        },
    ),

    /**
     * Append-only audit log for authentication events.
     *
     * Each entry records an attempt (success or failure) with context
     * for security analysis.  Uses a ULID PK to avoid
     * core.resource overhead.
     */
    audit: type.Object({
        auditId: type.ulid(),
        /** Binary user key (base64 on the wire) — used by login events. */
        userId: type.uidNull(),
        /**
         * Readable actor reference (crockford/base64 actorId from the JWT)
         * — used by gateway access-check events where the raw binary key is
         * not available.
         */
        actorId: type.stringNull(),
        /** Session id (dashed UUID string) the event belongs to, if any. */
        sessionId: type.stringNull(),
        /**
         * The operation recorded — a semantic-triple method name for
         * access-check/DML events, or a label like 'login' / 'logout'.
         */
        actionName: type.stringNotNull(),
        credentialType: type.stringNull(),
        ipAddress: type.stringNull(),
        isSuccess: type.booleanNotNull(),
        failureReason: type.stringNull(),
        /** HTTP status code for access-check events (200 allow / 403 deny). */
        statusCode: type.integerNull(),
        /**
         * Optional JSON context — for access-table DML events a sanitised
         * summary of the affected entity key(s), never full params.
         */
        detail: type.stringNull(),
        occurredAt: type.dateTimeNotNull(),
        ...type.audit('audit'),
    }),

    /**
     * Record-level access control list.
     *
     * One row grants or refuses one action on one target for one principal:
     *
     * - `principalId` — a user, role or unit resource.  A row on the
     *   **user** is an *explicit* grant; a row on a role/unit the user inherits is
     *   the *implicit* half of the ACL (the hierarchy-derived grant).  A capability
     *   is not a principal: the filter resolves the caller, their effective roles
     *   and their units, so a capability rule would match nobody.
     * - `actionId` — the `access_action` resource, i.e. the guarded method.
     * - `targetKind` — `record` (a single row of the guarded table), `scope`
     *   (every record linked to that scope through the table's declared scope
     *   predicates, e.g. `belongsTo` / `isPartOf`), or `all` (the wildcard target).
     * - `effect` — `allow` / `deny`.  A deny wins over the grant, except on a
     *   record that participates in no scope, where the unscoped term short-circuits
     *   the whole guard (the same property that makes `mode: 'scoped'` safe to opt
     *   into).  A deny is the way an implicitly enabled record is explicitly
     *   forbidden.
     *
     * The effective ACL is evaluated in SQL at query time (no materialized rule
     * table, though the verdict does read the materialized `access.effectiveScope`
     * and `access.effectiveRole` paths, so a hierarchy change still needs
     * `access_pathRefresh()`) — see `ISchemaTable.acl` and the adapter's `acl`
     * helpers. A ULID PK is used because the row is a rule, not a named entity.
     */
    acl: type.Object(
        {
            aclId: type.ulid(),
            /** The principal the rule applies to (user / role / unit). */
            principalId: type.uidNotNull(),
            /** The guarded action resource (`access_action`). */
            actionId: type.uidNotNull(),
            /** The guarded record, or a scope node when `targetKind` is `scope`. */
            targetId: type.uidNotNull(),
            /** `record` — a single record; `scope` — every record in that scope. */
            targetKind: type.stringNotNull({maxLength: 8}),
            /** `allow` or `deny`; a deny beats a grant for a record in a scope. */
            effect: type.stringNotNull({maxLength: 8}),
            isActive: type.booleanNotNull(),
            ...type.audit('acl'),
        },
        {
            constraints: {
                foreign: {
                    principalId: 'core.resource.resourceId',
                    actionId: 'access.action.actionId',
                    targetId: 'core.resource.resourceId',
                },
                unique: {
                    principalActionTarget: {
                        columns: ['principalId', 'actionId', 'targetKind', 'targetId'],
                    },
                },
                index: {
                    target: {columns: ['actionId', 'targetKind', 'targetId']},
                },
            },
        },
    ),
}));
