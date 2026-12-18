import {type IMeta, handler} from '@feasibleone/blong';

/** Integration-only `test.athlete.add` — the in-memory multi-crud add contract. */
export default handler(({lib: {memoryAdd}}) => ({
    async testAthleteAdd(params: Record<string, unknown>, _meta: IMeta) {
        return memoryAdd(params) as Record<string, unknown>;
    },
}));
