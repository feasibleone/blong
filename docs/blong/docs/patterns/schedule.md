# Schedule

## Overview

The `schedule` base is a clock port that reads cron jobs from a store and records what happened to
each run. It owns no namespace and no jobs of its own: the job list and the four state methods are
configuration, and a port with no store keeps the same state in memory. That is what lets one base
serve a deployment with a database, a single-process tool and a test without a second code path.

A job is a row (or a declared `job` entry) carrying the cron expression, the method and params to
dispatch, its parallelism and catch-up flag, and the outcome of its last run. A claim decides which
instance runs a due occurrence, and a lease says whether a run is still alive.

## Configuration

```yaml
# A deployment's rc file; the port id is `core.schedule`.
core:
    schedule:
        refreshMs: 30000 # re-read the schedule list at least this often; also the longest sleep
        leaseMs: 60000 # a claim nobody renews becomes free again after this
        heartbeatMs: 20000 # renewed well inside the lease
        retryMs: 5000 # a refused claim is tried again this soon
        timeZone: UTC # the zone a job that names none is evaluated in
        state: # omit the block for memory only; each member names a method
            find: core.schedule.find
            claim: core.schedule.claim
            complete: core.schedule.complete
            edit: core.schedule.edit

# A port with no store declares its jobs; this is what a test or one-process tool uses.
schedule:
    job:
        nightlyRollup:
            method: report.daily.rollup
            params: {days: 1}
            cron: '0 2 * * *'
            timeZone: Europe/Sofia
            catchUp: true
            parallelism: 1
```

The base's activation defaults are `refreshMs: 30000`, `leaseMs: 60000`, `heartbeatMs: 20000`,
`retryMs: 5000`, `timeZone: UTC`, `resultMaxBytes: 8192`, `start: true`, `state: {}`, `job: {}`. The
`start` flag arms the self-arming timer; a test sets it false and drives the manual verbs instead.

## The pass

One pass is one `tick`; everything a deployment cares about happens inside it:

```text
tick(now)
  ├─ now − lastRefresh ≥ refreshMs → refresh(now)
  │     state.find → replace the record list, keep each record's local in-flight count
  │     (a failed read keeps the old list and counts a signal; the next tick retries)
  ├─ for each record whose scheduleNextRunAt ≤ now and that is not in flight here
  │     plan: steps = cron occurrences between scheduleNextRunAt and now
  │       steps = 1  → run that occurrence, next = cronNext(occurrence)
  │       steps > 1  → missed: catchUp ? run once, next = cronNext(now) : edit only
  │     claim(scheduleId, occurrence, scheduleNextRunAt, scheduleRunningUntil)
  │       claimed: false means another instance or a full slot: retry at now + retryMs, write
  │       nothing
  │     dispatch the record's method with its params, $meta {method, mtid: 'request'}
  │       a heartbeat every heartbeatMs renews scheduleRunningUntil until the call settles
  │     complete(scheduleId, occurrence, status, durationMs, resultText, errorText)
  └─ arm at min(earliest scheduleNextRunAt − now, refreshMs), floor 0
```

Cron is five numeric fields in the job's zone, `7` accepted as Sunday, and Vixie's OR rule when both
day-of-month and day-of-week are restricted. Month and weekday names are refused. A missed
occurrence is counted in cron steps from the stored `scheduleNextRunAt`, not against a process start
time, so a restart does not fire every job whose interval elapsed while the process was down.

## The store contract

Four names, all optional, each called with `$meta` forwarded:

| method     | default                  | params                                                                                               | answers                       |
| ---------- | ------------------------ | ---------------------------------------------------------------------------------------------------- | ----------------------------- |
| `find`     | `core.schedule.find`     | `{}` — `filterBy`, `paging` and `orderBy` stay the adapter's own                                     | `IScheduleRecord[]`           |
| `claim`    | `core.schedule.claim`    | `{scheduleId, occurrence, scheduleNextRunAt, scheduleRunningUntil, now}`                             | `{claimed: boolean}`          |
| `complete` | `core.schedule.complete` | `{scheduleId, occurrence, status, durationMs, resultText, errorText, now}`                           | `{ok: boolean}`               |
| `edit`     | `core.schedule.edit`     | `{schedule: {scheduleId, <column>}}`, the column being `scheduleRunningUntil` or `scheduleNextRunAt` | `{schedule: IScheduleRecord}` |

`find` and `edit` are the knex adapter's own predicates when the record is the `schedule` object;
only `claim` and `complete` need handlers because neither is a generic write. `status` is `success`
or `failed`; `resultText` and `errorText` are JSON/text already truncated by the port
(`resultMaxBytes`, default 8192). A mock answers the same four shapes.

## The claim

One statement decides everything, which is why two instances cannot both win:

```sql
UPDATE core_schedule
   SET scheduleNextRunAt     = :scheduleNextRunAt,
       scheduleRunningCount  = IF(scheduleRunningUntil IS NULL OR scheduleRunningUntil < :now,
                                  1, scheduleRunningCount + 1),
       scheduleRunningUntil  = :scheduleRunningUntil,
       scheduleLastStartedAt = :now
 WHERE scheduleId           = :scheduleId
   AND scheduleEnabled      = 1
   AND scheduleNextRunAt    = :occurrence
   AND (scheduleRunningUntil IS NULL OR scheduleRunningUntil < :now
        OR scheduleRunningCount < scheduleParallelism)
```

`scheduleNextRunAt = :occurrence` is the optimism: an instance that read the row before another
claimed it matches nothing and reports `{claimed: false}`. `scheduleRunningUntil < :now` reclaims a
slot whose process died without a completion. `scheduleRunningCount < scheduleParallelism` reads the
row's own column, so the slot limit is per job.

The completion computes the lease clear after the decrement, because MySQL evaluates `SET` left to
right:

```sql
UPDATE core_schedule
   SET scheduleRunningCount   = GREATEST(scheduleRunningCount - 1, 0),
       scheduleRunningUntil   = IF(scheduleRunningCount = 0, NULL, scheduleRunningUntil),
       scheduleLastFinishedAt = :now,
       scheduleLastStatus     = :status,
       scheduleLastDurationMs = :durationMs,
       scheduleLastResult     = :resultText,
       scheduleLastError      = :errorText
 WHERE scheduleId             = :scheduleId
```

## Seeding a job

`blong-core` owns the `core.schedule` table and the first instance. No realm seeds a job yet; a
realm that owns a job adds a row through `core.schedule.add` with `scheduleNextRunAt: null` and the
port schedules it on the next refresh:

```ts
await coreScheduleAdd(
    {
        schedule: {
            scheduleName: 'nightlyRollup',
            scheduleMethod: 'report.daily.rollup',
            scheduleParamsJSON: {days: 1},
            scheduleCron: '0 2 * * *',
            scheduleTimeZone: 'UTC',
            scheduleParallelism: 1,
            scheduleCatchUp: true,
            scheduleEnabled: true,
            scheduleNextRunAt: null,
        },
    },
    $meta
);
```

The port computes `cronNext(now)` for a null `scheduleNextRunAt` and stores it through `edit`.

## Manual verbs

The port answers its own verbs beside the store names: `schedule.tick` runs one pass,
`schedule.refresh` re-reads the list, and `schedule.run` dispatches one job by name and answers the
outcome it recorded. A test drives those verbs with the clock off (`start: false`), so no assertion
waits on a real timer.

## Memory-only mode

Without a `state` block the port runs the jobs declared in `job` and records their outcomes in
memory, keyed by the job's name. Claims are honoured against the same `scheduleRunningCount` and
`scheduleRunningUntil` fields a database row carries. A test and a single-process tool use this
mode, and it proves the port never needs a store.

## Signals

An operator can tell a job that never ran from one that ran and failed through the framework's
signals: `frameworkScheduleJobStarted`, `frameworkScheduleJobFinished`,
`frameworkScheduleJobFailed`, `frameworkScheduleClaimRefused` (debug) and
`frameworkScheduleRefreshFailed`.
