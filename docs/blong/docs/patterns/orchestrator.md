# Orchestrator

Blong includes the following commonly used orchestrators:

## Dispatch

The `dispatch` orchestrator enables calling the attached handlers using the configured namespace,
optionally falling back to the configured destination, when no handler is defined. This is often
used as an intermediate place to include some logic, before calling a database adapter or another
downstream adapter.

Configuration properties:

```yaml
destination:
    sql # call the method in another namespace when
    # no method handler exists in the orchestrator
```

```ts
import {orchestrator} from '@feasibleone/blong';

export default orchestrator(() => ({
    extends: 'orchestrator.dispatch',
}));
```

## Schedule

The `schedule` orchestrator is a clock port: cron jobs whose state lives in a configured store, or
in memory when no store is named. It owns no namespace and no jobs of its own. See the
[schedule pattern](./schedule.md) for the pass, the store contract, the claim SQL, memory-only mode
and how a realm seeds a job.

```yaml
core:
    schedule:
        refreshMs: 30000
        leaseMs: 60000
        heartbeatMs: 20000
        retryMs: 5000
        timeZone: UTC
        state:
            find: core.schedule.find
            claim: core.schedule.claim
            complete: core.schedule.complete
            edit: core.schedule.edit
```

```ts
import {orchestrator} from '@feasibleone/blong';

export default orchestrator(() => ({
    extends: 'orchestrator.schedule',
    activation: {
        default: {
            namespace: 'schedule',
            imports: [/\.schedule$/],
            state: {
                find: 'core.schedule.find',
                claim: 'core.schedule.claim',
                complete: 'core.schedule.complete',
                edit: 'core.schedule.edit',
            },
            job: {},
        },
    },
}));
```

## Configuration

All orchestrators share some common configuration properties, such as:

- `logLevel` - the log level for the orchestrator
- `namespace` - prefixes used to call the orchestrator API
- `imports` - handlers to attach in the orchestrator
- `validations` - validations to attach in the orchestrator

See the [configuration pattern](./configuration.md) for more details about the places where adapters
and orchestrators can be configured.
