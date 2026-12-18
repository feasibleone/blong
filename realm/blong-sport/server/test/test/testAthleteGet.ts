import {type IMeta, handler} from '@feasibleone/blong';

/** Integration-only `test.athlete.get` — returns the stored aggregate. */
export default handler(({lib: {memoryGet}}) => ({
    async testAthleteGet(params: Record<string, unknown>, _meta: IMeta) {
        return memoryGet(params) as Record<string, unknown> | undefined;
    },
}));
