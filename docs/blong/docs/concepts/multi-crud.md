# Multi-crud

**Multi-crud** is Blong's name for editing one main record together with the rows of its related
tables as a single operation: one data integrity aggregate read, one change payload and one database
transaction. It is an abstract pattern — the model system automates the common case, and the knex
adapter supplies the persistence.

The pattern has four moving parts:

- **Declaration.** A model names its related tables in `details`. Each related table points at the
  main key through one foreign key and reuses the related model's schema, cards and layouts instead
  of declaring them again.
- **Data integrity aggregate.** `get` returns the main object and the related rows as sibling keys
  (`{athlete, participation, …}`) — the whole record — and `add` and `edit` keep the main object
  complete, sending only the changed child rows in a per-table `{added, edited, deleted}` envelope.
- **One transaction.** The server owns keys, the foreign key and row scope. When persistence is
  opted in (`storedProcedure: true`), schema sync generates one private procedure
  `_<subject>_<object>MultiCrud`; a single call carries the data and the database performs every
  insert, update and delete atomically, returning the refreshed data integrity aggregate.
- **Dialect-neutral building blocks.** The procedure is built through a knex procedure builder from
  the same TypeBox declarations that define and sync the tables. The current implementation targets
  MySQL; keeping the builder and the schema-derived mapping separate from the dialect-specific SQL
  is what leaves room for more databases.

Models without the opt-in keep the generic path, and a custom handler can call the same procedure
directly — the athlete profile does, with its party half left in the party realm.

- How to declare and use it: [pattern guide](../patterns/multi-crud.md)
- Why it is built this way: [rationale](../rationale/multi-crud.md)
- The story behind it: [blog post](/blog/the-whole-record-in-one-round-trip)
