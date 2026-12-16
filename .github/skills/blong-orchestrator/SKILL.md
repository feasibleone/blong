---
name: blong-orchestrator
description:
    Implement business logic coordination in Blong, decoupled from integration protocols.
    Orchestrators coordinate between adapters, define API namespaces, and become Kubernetes
    services. Use this skill whenever implementing business workflows, coordinating multiple adapter
    calls, adding business rules, defining new namespaces, or translating sequence diagrams to code
    — even without the word 'orchestrator'.
---

# Implementing an Orchestrator

> **Scaffold, don't transcribe.** Generate it with
> `kukum orchestrator add --subject=<realm> --object=<name> --kind=dispatch|init|schedule`
> (`[KUKUM_API]` in `_shared/conventions.md`) and edit the result.

## [CRITICAL_GUARDRAILS]

- **Business logic only, decoupled from protocols** — adapters handle integrations.
- **Call other orchestrators and adapters; never another realm's adapters directly.**
- **Always forward `$meta`** on every downstream call.
- **One namespace per orchestrator** (namespace → K8s service in microservice mode).
- **Domain errors + compensation** for distributed transactions (saga).
- **Co-locate `activation` config** in the orchestrator file — not the realm `server.ts`.

Canonical framework rules + archetypes: `.github/skills/_shared/conventions.md` →
`[CRITICAL_GUARDRAILS]`, `[ARCHETYPE: ORCHESTRATOR_DISPATCH]`, `[CONFIG_EXAMPLE]`. For business
workflows see **blong-handler**; for adapters see **blong-adapter**.

## File Structure

```text
orchestrator/
├── dispatch.ts              # Orchestrator definition
├── entity1/                 # Handler group: realmname.entity1
│   ├── ~.schema.ts         # Auto-generated validation
│   ├── helper.ts           # Injected library function
│   ├── realmEntity1Add.ts  # Business handler
│   └── realmEntity1Edit.ts
└── entity2/                 # Handler group: realmname.entity2
    ├── ~.schema.ts
    ├── realmEntity2Find.ts
    └── validate.ts          # Injected library function
```

## Built-in Orchestrators

### 1. Dispatch Orchestrator

The most common orchestrator type. Enables calling attached handlers using configured namespaces,
with optional fallback to another destination.

**Use Cases:**

- Standard business logic implementation
- Coordinating between different entities
- Fallback to database adapter when no handler exists

**Implementation:**

```typescript
// realmname/orchestrator/dispatch.ts
import {orchestrator} from '@feasibleone/blong';

export default orchestrator(blong => ({
    extends: 'orchestrator.dispatch',

    // Co-located configuration (no need to add to server.ts)
    activation: {
        default: {
            namespace: ['entity1', 'entity2'], // Namespaces to expose
            imports: ['realmname.entity1', 'realmname.entity2'], // Handler groups
            validations: ['realmname.entity1.validation'], // Validation groups
            destination: 'sql', // Fallback when no handler exists
            logLevel: 'info',
        },
    },
}));
```

### 2. Schedule Orchestrator

The `schedule` orchestrator is a stateful clock port. It owns no namespace and no jobs of its own:
the job list and the four store method names are configuration. Jobs are cron expressions in a
five-field numeric dialect (Vixie's day-of-month OR day-of-week rule, `7` accepted as Sunday; no
month or weekday names).

**Use Cases:**

- Periodic batch processing
- Scheduled reports
- Cleanup tasks
- Health checks across replicas without duplicate runs

**Implementation:**

```typescript
// realmname/orchestrator/schedule.ts
import {orchestrator} from '@feasibleone/blong';

export default orchestrator(() => ({
    extends: 'orchestrator.schedule',

    activation: {
        default: {
            namespace: 'schedule', // the port's own verbs: schedule.tick/refresh/run
            imports: ['realmname.schedule'], // the handler group beside this file
            refreshMs: 30_000, // re-read the schedule list at least this often
            leaseMs: 60_000, // a claim nobody renews frees after this
            heartbeatMs: 20_000, // renewed inside the lease
            // Store names. `find` and `edit` are the knex adapter's own predicates when
            // the record is the `schedule` object; `claim` and `complete` are handlers.
            state: {
                find: 'core.schedule.find',
                claim: 'core.schedule.claim',
                complete: 'core.schedule.complete',
                edit: 'core.schedule.edit',
            },
            job: {}, // jobs for a port with no store
        },
    },
}));
```

**The store contract.** Four method names, all optional, each called with `$meta` forwarded:

| method     | default                  | params                                                                                               | answers                       |
| ---------- | ------------------------ | ---------------------------------------------------------------------------------------------------- | ----------------------------- |
| `find`     | `core.schedule.find`     | `{}` — `filterBy`, `paging` and `orderBy` stay the adapter's own                                     | `IScheduleRecord[]`           |
| `claim`    | `core.schedule.claim`    | `{scheduleId, occurrence, scheduleNextRunAt, scheduleRunningUntil, now}`                             | `{claimed: boolean}`          |
| `complete` | `core.schedule.complete` | `{scheduleId, occurrence, status, durationMs, resultText, errorText, now}`                           | `{ok: boolean}`               |
| `edit`     | `core.schedule.edit`     | `{schedule: {scheduleId, <column>}}`, the column being `scheduleRunningUntil` or `scheduleNextRunAt` | `{schedule: IScheduleRecord}` |

**The one rule that matters:** a port that names no store keeps its state in memory. With no `state`
block the jobs come from the `job` block and their outcomes are recorded in a local map — what a
test or a single-process tool uses. A missing member is a documented mode, not a misconfiguration.

A realm's handlers drive the port through `this as unknown as ISchedulePort`: `tick()` one pass,
`refresh()` re-read the list, and `run(name)` dispatch one job now and answer its outcome. A test
sets `start: false` on the `integration` intent and calls those verbs so no assertion waits on a
real timer.

See the [schedule pattern](../../../docs/blong/docs/patterns/schedule.md) for the pass, the claim SQL,
and how a realm seeds a job.

## Handler Implementation in Orchestrator

### Business Logic Handler

```typescript
// realmname/orchestrator/user/userUserAdd.ts
import {IMeta, handler} from '@feasibleone/blong';

type Handler = ({
    username: string;
    email: string;
    role: string;
}) => Promise<{
    userId: number;
    username: string;
}>;

export default handler(({
    lib: {
        validateEmail  // Injected library function
    },
    errors,
    handler: {
        sqlUserFind,   // Adapter handler
        sqlUserAdd     // Adapter handler
    }
}) =>
    async function userUserAdd(
        params: Parameters<Handler>[0],
        $meta: IMeta
    ): ReturnType<Handler> {
        // Validate input
        if (!validateEmail(params.email)) {
            throw errors.invalidEmail();
        }

        // Check if user exists
        const existing = await sqlUserFind({username: params.username}, $meta);
        if (existing.length > 0) {
            throw errors.userExists();
        }

        // Create user
        const result = await sqlUserAdd(params, $meta);

        return {
            userId: result.userId,
            username: result.username
        };
    }
);
```

### Injected Library Function

```typescript
// realmname/orchestrator/user/validateEmail.ts
import {library} from '@feasibleone/blong';

export default library(
    () =>
        function validateEmail(email: string): boolean {
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            return emailRegex.test(email);
        }
);
```

## Configuration Properties

`namespace`, `imports`, `destination`, `logLevel` — see the Dispatch `activation` above. Extras:

- `imports` / `validations` accept **regex** to match many groups: `imports: [/^realmname\./]`,
    `validations: [/^realmname\.\w+\.validation$/]`.

**A pattern is the form for a port that gathers groups from several realms** — `srv` subject, the
test dispatch ports, blong-browser's orchestrator — because it has to pick up whatever any realm
contributes. A dispatch port that serves one realm **names its groups**:

```typescript
activation: {
    default: {
        namespace: 'realmname',
        imports: ['realmname.entity1', 'realmname.entity2'],
        validations: ['realmname.entity1.validation'],
        destination: 'db',
    },
}
```

A tail pattern in that position reads as the intended form — it happens to match the realm's own
folders, so it works — and it quietly sweeps in any other folder that ends the same way, including
one nobody wrote for this port: the group is attached, the port answers methods it does not own, and
nothing warns (`@@F-796`). Naming the groups costs one line per group and buys two things: adding a
group becomes a visible edit rather than a silent match, and the list says which groups this port is
for. When you copy an example that legitimately uses a pattern, check which of the two shapes you
are copying.

### Schedule-Specific Properties

`state`, `job`, `refreshMs`, `leaseMs`, `heartbeatMs`, `retryMs`, `timeZone`, `resultMaxBytes` and
`start` configure the schedule base. The base's defaults are `refreshMs: 30000`, `leaseMs: 60000`,
`heartbeatMs: 20000`, `retryMs: 5000`, `timeZone: UTC`, `resultMaxBytes: 8192`, `start: true`,
`state: {}`, `job: {}`; a port without a `state` block runs its `job` block from memory.

## Orchestration Patterns

### Simple Orchestration

Single adapter call with transformation:

```typescript
export default handler(
    ({handler: {sqlUserFind}}) =>
        async function userUserGet(params, $meta) {
            const users = await sqlUserFind(params, $meta);
            return users.map(user => ({
                id: user.userId,
                name: user.username,
            }));
        }
);
```

### Multi-Adapter Orchestration

Coordinate between multiple adapters:

```typescript
export default handler(
    ({handler: {sqlUserFind, sqlPermissionFind, httpNotificationSend}}) =>
        async function userUserGrantPermission(params, $meta) {
            // Get user
            const user = await sqlUserFind({userId: params.userId}, $meta);

            // Grant permission
            await sqlPermissionFind(
                {
                    userId: params.userId,
                    permission: params.permission,
                },
                $meta
            );

            // Send notification
            await httpNotificationSend(
                {
                    email: user.email,
                    subject: 'Permission Granted',
                    body: `You have been granted ${params.permission}`,
                },
                $meta
            );

            return {success: true};
        }
);
```

### Cross-Realm Orchestration

Call orchestrators from other realms:

```typescript
export default handler(
    ({
        handler: {
            paymentTransferPrepare, // From payment realm
            ledgerAccountDebit, // From ledger realm
            sqlTransactionCreate, // Local adapter
        },
    }) =>
        async function transferMoneyBetweenAccounts(params, $meta) {
            // Create transaction record
            const tx = await sqlTransactionCreate(params, $meta);

            // Prepare payment
            const payment = await paymentTransferPrepare(
                {
                    transactionId: tx.id,
                    amount: params.amount,
                },
                $meta
            );

            // Update ledger
            await ledgerAccountDebit(
                {
                    accountId: params.fromAccount,
                    amount: params.amount,
                    reference: payment.id,
                },
                $meta
            );

            return {
                transactionId: tx.id,
                paymentId: payment.id,
            };
        }
);
```

### Saga Pattern (Distributed Transaction)

Implement compensation logic for failures:

```typescript
export default handler(
    ({
        handler: {
            paymentTransferPrepare,
            ledgerAccountDebit,
            paymentTransferCommit,
            paymentTransferCancel,
            ledgerAccountCredit,
        },
        errors,
    }) =>
        async function transferWithCompensation(params, $meta) {
            let payment, debit;

            try {
                // Step 1: Prepare payment
                payment = await paymentTransferPrepare(params, $meta);

                // Step 2: Debit account
                debit = await ledgerAccountDebit(
                    {
                        accountId: params.fromAccount,
                        amount: params.amount,
                    },
                    $meta
                );

                // Step 3: Commit payment
                await paymentTransferCommit({paymentId: payment.id}, $meta);

                return {success: true, paymentId: payment.id};
            } catch (error) {
                // Compensation: Undo what was done
                if (debit) {
                    await ledgerAccountCredit(
                        {
                            accountId: params.fromAccount,
                            amount: params.amount,
                        },
                        $meta
                    );
                }
                if (payment) {
                    await paymentTransferCancel({paymentId: payment.id}, $meta);
                }
                throw errors.transferFailed({cause: error});
            }
        }
);
```

## Multiple Orchestrators Per Realm

When a realm has multiple concerns, create separate orchestrators — each co-locates its own config:

```typescript
// orchestrator/userDispatch.ts
export default orchestrator(blong => ({
    extends: 'orchestrator.dispatch',
    activation: {default: {namespace: ['user'], imports: ['realmname.user']}},
}));

// orchestrator/roleDispatch.ts
export default orchestrator(blong => ({
    extends: 'orchestrator.dispatch',
    activation: {default: {namespace: ['role'], imports: ['realmname.role']}},
}));

// orchestrator/permissionDispatch.ts
export default orchestrator(blong => ({
    extends: 'orchestrator.dispatch',
    activation: {default: {namespace: ['permission'], imports: ['realmname.permission']}},
}));
```

```text
orchestrator/
├── userDispatch.ts
├── roleDispatch.ts
├── permissionDispatch.ts
├── user/
├── role/
└── permission/
```

## Best Practices

- **One namespace per orchestrator**; business logic only, no protocol detail.
- **Call current realms' adapters, any orchestrators, not other realms' adapters.**
- **Domain errors + saga compensation** for distributed transactions.
- **Extract shared logic to injected library functions**; minimal transformation.
- **Config over code** for destinations/fallbacks; `Handler` types for validation.
- **Test handlers** covering orchestration logic.

## Deployment Considerations

- Each orchestrator namespace becomes a Kubernetes service (microservice) or runs in-process
    (monolith) — same code. The framework ensures k8s handles the load balancing between the
    services.

## Examples from Codebase

- **Simple dispatch:** `test/framework/demo/orchestrator/subjectDispatch.ts`
- **Multi-entity:** `ml/agreement/orchestrator/agreementDispatch.ts`
- **Complex workflow:** `ml/payment/orchestrator/`
