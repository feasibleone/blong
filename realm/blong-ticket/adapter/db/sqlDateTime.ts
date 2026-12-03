import {library} from '@feasibleone/blong';

/**
 * `adapter/db/sqlDateTime.ts` — the one conversion the db handlers share.
 *
 * A gateway param arrives as an ISO string; MySQL takes `YYYY-MM-DD HH:mm:ss`. The generic builder
 * converts dates it discovers from the schema, but a value a handler writes itself goes straight
 * through, so the conversion belongs where the row is built (`@@F-892`).
 */
export default library(() => ({
    sqlDateTime: (value: string | undefined | null): string | null =>
        value ? new Date(value).toISOString().slice(0, 19).replace('T', ' ') : null,
}));
