import {library} from '@feasibleone/blong';
import {sqlDateTime} from '@feasibleone/blong-lib';

/**
 * `adapter/db/sqlDateTime.ts` — the one conversion the db handlers share.
 *
 * A gateway param arrives as an ISO string; MySQL takes `YYYY-MM-DD HH:mm:ss`. The generic builder
 * converts dates it discovers from the schema, but a value a handler writes itself goes straight
 * through, so the conversion belongs where the row is built (`@@F-892`).
 *
 * The conversion itself is the shared library's, because the orchestrator that compares a remote
 * revision with a stored one needs the same answer and may not reach into a group's libraries
 * (`@@F-916`). This file stays as the injection seam the db handlers destructure.
 */
export default library(() => ({sqlDateTime}));
