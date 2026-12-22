import {handler} from '@feasibleone/blong';

/** Records telemetry batches dispatched by the engine adapter during the runtime tests. */
export default handler(() => ({
    testRuntimeRecord: async (params: Record<string, unknown>) => {
        const recorded = (
            globalThis as {__runtimeTelemetry?: Array<Record<string, unknown>>}
        ).__runtimeTelemetry;
        recorded?.push(params);
        return {recorded: true};
    },
}));
