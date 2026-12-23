---
name: blong-validation
description:
    Define input/output validation for Blong handlers using TypeScript types or TypeBox schemas.
    Automatic validation generates OpenAPI documentation and runtime checks. Use this skill whenever
    a handler needs typed parameters, you're generating API docs, or the user asks about schemas,
    validation rules, or TypeBox types in Blong — even if they don't mention 'validation' by name.
---

# Implementing Validation

> **Scaffold, don't transcribe.** Gateway overrides come from
> `kukum gateway add --subject=<realm> --object=<method> --kind=validation` (`[KUKUM_API]` in
> `_shared/conventions.md`).
>
> **`~.schema.ts` is GENERATED — never hand-write it.** The framework derives it from each handler's
> `type Handler` declaration (`Watch._generate()` + `TypeScriptToBox.Generate`); writing it by hand
> only creates drift. Declare the `Handler` type and let the runtime produce the file.

## [CRITICAL_GUARDRAILS]

- **Prefer automatic validation** (`Handler` type → `~.schema.ts`) over manual TypeBox.
- **`~.schema.ts` is auto-generated** — let the framework regenerate it; don't hand-edit.
- **Validate formats + constraints:** `format: 'email'|'uri'|'date'|'uuid'`, min/max, patterns.
- **Enums via union literals** for fixed value sets; make truly-optional fields optional.
- **Wire validations in the orchestrator `activation`:**
  `validations: ['realmname.entity.validation']` or regex `/^realmname\.\w+\.validation$/`.
- **A gateway validation means a capability grant** — every explicit `gateway/**/*.ts` validation
  (or `type Handler` generated validation) is RBAC-guarded by default and needs its required action
  (`authorizeAs ?? method`) named by a capability in the owning realm's production seed (`meta/db`);
  only `realm/blong-core` and `core/blong-realm` grant through the shared access seed, and
  `meta/dbTest` covers only test-only routes. `auth: false`, `auth: 'login'` and
  `skipAuthorize: true` opt out. Run `kukum gateway check --target=<realm>`.
- **Document error responses** (`responses`) for OpenAPI.

Canonical framework rules + archetype: `.github/skills/_shared/conventions.md` →
`[CRITICAL_GUARDRAILS]`, `[ARCHETYPE: HANDLER]`. See **blong-handler** for the `Handler`-type
pattern.

## Validation Approaches

### 1. Automatic Validation (Recommended)

- Define TypeScript `Handler` type
- Framework auto-generates validation schema
- Updates automatically when types change

### 2. Manual Validation

- Define validation using TypeBox
- Place in `gateway` layer
- Full control over validation rules

## Automatic Validation

### Step 1: Define Handler Type

```typescript
// realmname/orchestrator/entity/realmEntityAction.ts
import {IMeta, handler} from '@feasibleone/blong';

/** @description "Description for API documentation" */
type Handler = ({
    /** @description "Parameter 1 description" */
    param1: string;
    /** @description "Optional parameter description" */
    param2?: number;
    /** @description "Enum parameter" */
    status: 'active' | 'inactive';
}) => Promise<{
    /** @description "Result property description" */
    resultId: number;
    /** @description "Result message" */
    message: string;
}>;

export default handler(() =>
    async function realmEntityAction(
        params: Parameters<Handler>[0],
        $meta: IMeta
    ): ReturnType<Handler> {
        return {
            resultId: 123,
            message: 'Success'
        };
    }
);
```

### Step 2: Let the framework generate ~.schema.ts

**Do not write this file.** The runtime generates and updates `<group>/~.schema.ts` from the
`type Handler` declarations in the folder (`Watch._generate()` → `TypeScriptToBox.Generate`), and
`adapter.knex` consumes it. It regenerates when the file is older than the handler files or when a
handler type changes. Declaring the type (Step 1) is the whole job; a hand-written `~.schema.ts`
just drifts from the handlers.

To see what the framework produced for a realm:

```bash
kukum source get --target=<realm> --path=orchestrator/<group>/~.schema.ts
kukum method find          # which groups are registered, with handler counts
```

### Step 3: Configure Validation

```typescript
// In orchestrator/dispatch.ts - co-located config
export default orchestrator(blong => ({
    extends: 'orchestrator.dispatch',
    activation: {
        default: {
            namespace: ['entity'],
            imports: ['realmname.entity'],
            // Reference validation explicitly:
            validations: ['realmname.entity.validation']
            // Or use regex to match multiple validation groups:
            validations: [/^realmname\.\w+\.validation$/]
        }
    }
}));
```

**Regex Validation Patterns:**

The `validations` property can accept regex patterns to match multiple validation groups
automatically:

```typescript
// Match all validation groups in realmname:
validations: [/^realmname\.\w+\.validation$/];

// Match specific pattern:
validations: [/^realmname\.(entity1|entity2)\.validation$/];

// Mix strings and regex:
validations: ['realmname.entity1.validation', /^realmname\.entity2\./];
```

## Manual Validation

### Define in Gateway Layer

```typescript
// realmname/gateway/entity/realmEntityAction.ts
import {validation} from '@feasibleone/blong';

export default validation(
    async ({lib: {type}}) =>
        function realmEntityAction() {
            return {
                // Parameter validation
                params: type.Object({
                    param1: type.String({
                        description: 'Parameter 1',
                        minLength: 3,
                        maxLength: 50,
                    }),
                    param2: type.Optional(
                        type.Number({
                            description: 'Optional number',
                            minimum: 0,
                            maximum: 100,
                        }),
                    ),
                    email: type.String({
                        format: 'email',
                        description: 'Email address',
                    }),
                    status: type.Union([type.Literal('active'), type.Literal('inactive')]),
                }),

                // Result validation
                result: type.Object({
                    resultId: type.Number({description: 'ID'}),
                    message: type.String({description: 'Message'}),
                }),

                // Optional overrides
                description: 'Perform entity action',
                method: 'POST', // HTTP method (default: POST)
                path: '/entity/action', // Custom path
                auth: true, // Require authentication (default: true)
                tags: ['entity'], // OpenAPI tags
            };
        },
);
```

### Configure Manual Validation

```typescript
config: {
    default: {
        orchestratorDispatch: {
            namespace: ['entity'],
            imports: ['realmname.entity'],
            validations: ['realmname.gateway.entity']  // Gateway validation
        }
    }
}
```

## Complete Examples

### User Creation Handler

```typescript
// user/orchestrator/user/userUserAdd.ts
import {IMeta, handler} from '@feasibleone/blong';

/** @description "Create a new user" */
type Handler = ({
    /** @description "Username (3-20 characters)" */
    username: string;
    /** @description "Email address" */
    email: string;
    /** @description "User role" */
    role: 'admin' | 'user' | 'guest';
    /** @description "User profile" */
    profile?: {
        firstName: string;
        lastName: string;
        age?: number;
    };
}) => Promise<{
    /** @description "Created user ID" */
    userId: number;
    /** @description "Username" */
    username: string;
    /** @description "Creation timestamp" */
    createdAt: string;
}>;

export default handler(({handler: {sqlUserAdd}}) =>
    async function userUserAdd(
        params: Parameters<Handler>[0],
        $meta: IMeta
    ): ReturnType<Handler> {
        const result = await sqlUserAdd(params, $meta);
        return {
            userId: result.userId,
            username: result.username,
            createdAt: new Date().toISOString()
        };
    }
);
```

### Manual Validation with Custom Rules

```typescript
// payment/gateway/transfer/paymentTransferCreate.ts
import {validation} from '@feasibleone/blong';

export default validation(
    async ({lib: {type}}) =>
        function paymentTransferCreate() {
            return {
                params: type.Object({
                    fromAccount: type.String({
                        description: 'Source account number',
                        pattern: '^ACC[0-9]{6}$',
                    }),
                    toAccount: type.String({
                        description: 'Destination account number',
                        pattern: '^ACC[0-9]{6}$',
                    }),
                    amount: type.Number({
                        description: 'Transfer amount',
                        minimum: 0.01,
                        maximum: 1000000,
                        multipleOf: 0.01,
                    }),
                    currency: type.String({
                        description: 'Currency code',
                        pattern: '^[A-Z]{3}$',
                        default: 'USD',
                    }),
                    reference: type.Optional(
                        type.String({
                            description: 'Payment reference',
                            maxLength: 100,
                        }),
                    ),
                    metadata: type.Optional(type.Record(type.String(), type.Any())),
                }),

                result: type.Object({
                    transferId: type.String({
                        description: 'Transfer ID',
                        format: 'uuid',
                    }),
                    status: type.Literal('pending'),
                    createdAt: type.String({format: 'date-time'}),
                }),

                description: 'Create a new transfer',
                method: 'POST',
                path: '/transfer',
                tags: ['payment'],
            };
        },
);
```

### Array Validation

```typescript
/** @description "Calculate average of numbers" */
type Handler = ({
    /** @description "Array of numbers" */
    numbers: number[];
}) => Promise<{
    /** @description "Average value" */
    average: number;
}>;
```

Generates:

```typescript
const handler = Type.Function(
    [
        Type.Object({
            numbers: Type.Array(Type.Number(), {
                description: 'Array of numbers',
            }),
        }),
    ],
    Type.Promise(
        Type.Object({
            average: Type.Number({description: 'Average value'}),
        }),
    ),
);
```

## Validation Configuration

### Overriding Defaults

```typescript
export default validation(
    async ({lib: {type}}) =>
        function handlerName() {
            return {
                params: type.Object({/* ... */}),
                result: type.Object({/* ... */}),

                // Override defaults
                auth: false, // Disable authentication
                method: 'GET', // Use GET instead of POST
                path: '/custom/path', // Custom endpoint path
                description: 'Custom description',
                summary: 'Brief summary',
                tags: ['tag1', 'tag2'],
                deprecated: false,

                // Response codes
                responses: {
                    '200': {
                        description: 'Success',
                        content: type.Object({/* ... */}),
                    },
                    '400': {
                        description: 'Bad request',
                    },
                    '404': {
                        description: 'Not found',
                    },
                },
            };
        },
);
```

## OpenAPI Generation

Validations automatically generate OpenAPI documentation:

### Endpoint Path Convention

**Automatic (from semantic triple):**

- Handler: `userUserAdd`
- Path: `/rpc/user/user/add`

**Manual override:**

```typescript
path: '/users'; // Use /users instead
```

### HTTP Method

**Default:** POST for all handlers

**Override:**

```typescript
method: 'GET'; // GET request
method: 'PUT'; // PUT request
method: 'DELETE'; // DELETE request
```

### OpenAPI Tags

Group endpoints in documentation:

```typescript
tags: ['user', 'authentication'];
```

## Best Practices

- **Automatic over manual** validation; **descriptive JSDoc** on every property (feeds OpenAPI).
- **Formats + constraints** (`format`, min/max, patterns); **union literals** for fixed sets.
- **Let the framework regenerate `~.schema.ts`**; don't hand-edit.
- **Consistent types** for the same concepts across the API; **test that invalid inputs reject**.

## Validation in Tests

Test that validation works:

```typescript
async function testValidation(assert, {$meta}) {
    // Should reject invalid email
    await assert.rejects(
        userUserAdd(
            {
                username: 'test',
                email: 'invalid-email',
                role: 'user',
            },
            $meta,
        ),
        'Validation should reject invalid email',
    );

    // Should accept valid input
    const result = await userUserAdd(
        {
            username: 'test',
            email: 'test@example.com',
            role: 'user',
        },
        $meta,
    );

    assert.ok(result.userId);
}
```

## Examples from Codebase

- **Auto-validation:** `test/framework/demo/orchestrator/subject/~.schema.ts`
- **Handler with types:** `test/framework/demo/orchestrator/subject/subjectAge.ts`
- **Manual validation:** Check gateway folders in realms
