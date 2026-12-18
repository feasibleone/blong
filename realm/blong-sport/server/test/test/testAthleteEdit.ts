import {type IMeta, handler} from '@feasibleone/blong';

/** Integration-only `test.athlete.edit` — applies added/edited/deleted rows in memory. */
export default handler(({lib: {memoryEdit}}) => ({
    async testAthleteEdit(params: Record<string, unknown>, _meta: IMeta) {
        return memoryEdit(params) as Record<string, unknown>;
    },
}));
