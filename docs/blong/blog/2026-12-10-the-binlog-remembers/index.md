---
slug: the-binlog-remembers
title: The binlog remembers
authors: [kalinkrustev]
tags: [data, tooling]
---

An import path can undo a week of careful data entry in one second. It usually looks harmless: a row
is built from a spreadsheet, the upsert writes what the payload names, and a column nobody sent
becomes `NULL` — quietly, on every row the import touches. The records are still there. The files
they pointed at are still there. Only the pointers are gone.

This is the story of putting those pointers back from the one place a relational database always
writes them down: the replication log. The tools are a Kubernetes dev cluster, `kubectl`, `podman`
and a binlog decoder — nothing the application has to do, and no downtime.

<!-- truncate -->

## Separate the pointer from the payload

The first twenty minutes are not about recovery at all, they are about deciding what was actually
lost.

```mermaid
flowchart LR
    A["damage report<br/>which rows, which column"] --> B["newest backup<br/>recent enough?"]
    B -- no --> C["row-based binlog<br/>the before images"]
    B -- yes --> D["restore from the backup"]
    C --> E["grep the log files<br/>for the table name"]
    E --> F["copy the file out<br/>of the pod"]
    F --> G["podman run<br/>a binlog decoder"]
    G --> H["parse WHERE and SET<br/>build a timeline"]
    H --> I["targeted UPDATE<br/>WHERE pk AND col IS NULL"]
    I --> J["verify the pointer<br/>not just the row"]
```

Two facts change the whole approach. First, if the column is a reference to content held elsewhere —
an object store, a bucket, an encrypted blob directory — the content itself was never touched. This
is a repair of a column, not a restore of a system. Second, the newest backup may predate the data
you need: list the backups and check their dates before choosing a strategy. A backup that is recent
enough is always the cheaper answer; anything older than the last write needs a finer record.

## What the server keeps

Whether a row's old value survives is decided by three settings, and they are worth knowing before
an incident rather than during one:

| Setting            | What it decides                     | The value that makes recovery possible |
| ------------------ | ----------------------------------- | -------------------------------------- |
| `log_bin`          | whether changes are recorded at all | `ON`                                   |
| `binlog_format`    | how they are recorded               | `ROW`                                  |
| `binlog_row_image` | how much of each row is recorded    | `FULL`                                 |

Asking is one SQL round trip each:

```sql
SHOW VARIABLES LIKE 'log_bin';
SHOW VARIABLES LIKE 'binlog_format';
SHOW VARIABLES LIKE 'binlog_row_image';
SHOW VARIABLES LIKE 'binlog_expire_logs_seconds';
SHOW BINARY LOGS;
```

`ROW` plus `FULL` is the combination that matters: every `UPDATE` carries the entire row as it was
before and as it is after, column by column. That is a before-image of the value you just lost. The
retention setting is the clock on the whole exercise — in a cluster left at defaults it can be a
month, and when it runs out the files are rotated away and the evidence with them. Check it first,
copy what you need, and only then start writing scripts.

## Find the file before you decode it

A rotated binlog is hundreds of megabytes, and decoding is the expensive half of the work. Do not
decode everything and search the output; search the raw files first. Each row event is preceded by a
`Table_map` line naming the table, so a byte-wise `grep` over the files is enough to locate the one
that matters:

```bash
for f in /tmp/binlog.0*; do
    echo "$f $(grep -a -c 'the_table' "$f")"
done
```

Then decode only the match. Two things to keep in mind while looking:

- **The database name is part of the search.** A shared cluster usually holds a database per
  environment or per developer, and the deployment writes to `app` while a local run writes to
  `app-dev`. A decoder filtered on one silently finds nothing in the other, and "no events" looks
  exactly like "the event never happened".
- **Rotation is time, not size.** The file that holds your event is the one whose name sits between
  the incident and the previous file's last timestamp, and the timestamps are in the file. Copy the
  last few rather than guessing.

## Copy it out, then use a decoder you actually have

The MySQL server image does not necessarily ship `mysqlbinlog` — some minimal images carry only the
server and the shell client, and the pod is not a good place to install anything anyway. Copying the
file out is seconds:

```bash
kubectl -n app exec mysql-0 -c mysql -- cat /var/lib/mysql/binlog.000014 > /tmp/binlog.000014
```

The server is still writing, so the copy's size will drift from what `ls` reports in the pod, and
the file may not end on an event boundary. That is fine as long as the events you need are earlier;
the decoder reports the partial tail and carries on.

For decoding, run a container that has a binlog reader instead of installing one on the host. The
MariaDB image's `mariadb-binlog` reads a MySQL 8 binlog:

```bash
podman pull docker.io/library/mariadb:11
podman run --rm -v /tmp:/b docker.io/library/mariadb:11 \
    mariadb-binlog --base64-output=DECODE-ROWS -v /b/binlog.000014
```

`--base64-output=DECODE-ROWS -v` is the flag pair that matters: without them the row events are an
opaque base64 payload, and with them they are readable blocks of column values.

## Parse rows, not lines

The decoded output has a shape, and once you recognise it the recovery is mechanical:

```text
### UPDATE `app`.`record`
### WHERE
###   @1='...'      /* the row before */
###   @7='...'
### SET
###   @1='...'      /* the row after */
###   @7=NULL
```

- `@N` is positional, and the order is whatever `SHOW COLUMNS` returns for the table. Write that
  list down once and index into it rather than trusting a guess.
- For an `UPDATE`, the before image sits under `WHERE` and the after image under `SET`. An `INSERT`
  has only a `SET` block; a `DELETE` has only a `WHERE` block.
- A `binary(16)` primary key is printed as a quoted literal: control bytes are escaped, high bytes
  are raw. A line-oriented UTF-8 parser trips on the first of those, so read the stream as bytes,
  unescape the literal, and turn the key into hex.

A small state machine is enough: track the current event type and whether you are in the `WHERE` or
`SET` section, then emit one tab-separated record per row — timestamp, key, old value, new value.
Filter to the table you care about at this point; the rest is noise.

## Build a timeline, not a guess

Decode every retained file in order and concatenate. Then ask one question per row: what was the
last non-`NULL` value anyone wrote here? That is the value to restore. The wipe event itself is a
shortcut — its before image is a complete list of what was lost, provided you found the right file.

The timeline also names the category that would otherwise be misreported as loss: values that were
written once and never bound to a row. Nothing ever set them, so no before image holds them and no
backup can map them. Saying "these three artifacts were never attached" is part of the report, and
it is a different sentence from "these three were lost".

## Write it back surgically

Before the first `UPDATE`, take a backup — even a throwaway one — so the repair has a rollback.

```bash
blong-dev db backup --database app
```

Then write one statement per row, guarded so it is idempotent and cannot clobber newer work:

```sql
UPDATE record
SET referenceColumn = 'store://namespace/key'
WHERE recordId = x'0123456789abcdef0123456789abcdef'
  AND referenceColumn IS NULL;
```

The `IS NULL` predicate is the important half: a second run changes nothing, and a value someone set
by hand after the incident wins.

Verification is two steps. Join against the parent table and read the rows back — a count of
affected rows is not a verification. Then, if the column points at encrypted content, prove the
pointer works end to end: decrypt one record with the key the deployment actually uses and compare
its size and file signature with the metadata that describes it. A URL that is syntactically right
and cryptographically wrong looks exactly like success in `SELECT`.

## What made it possible, and what to change

- **An upsert that writes every column is destructive by default.** A validated payload that fills
  absent fields with `undefined` turns "I did not send this field" into "set it to `NULL`". A merge
  should own its columns, or read the row it does not own and merge into that.
- **`ROW` with `FULL` row images is cheap insurance.** It costs a little log volume and repays it
  the first time a column disappears.
- **Retention is the real backup window for a column-level mistake.** A month of binlog files is a
  month of undo; know the number before you need it, and copy the files out as soon as you do.

Nothing in this needed the application stopped, and nothing needed the original bug fixed first. The
database had already written down every old value, one row event at a time. The work was reading it.
