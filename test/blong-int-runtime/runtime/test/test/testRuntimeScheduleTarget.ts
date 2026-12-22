import {handler} from '@feasibleone/blong';

export interface IRuntimeScheduleState {
    calls: Array<{mode?: string; marker?: string}>;
}

const state = (): IRuntimeScheduleState => {
    const global = globalThis as {__runtimeScheduleState?: IRuntimeScheduleState};
    return (global.__runtimeScheduleState ??= {calls: []});
};

/** The method the schedule jobs dispatch to; it records the call and can fail or wait. */
export default handler(() => ({
    testRuntimeScheduleTarget: async (params: {mode?: string; marker?: string}) => {
        state().calls.push(params);
        if (params?.mode === 'fail') throw new Error(`scheduled failure ${params.marker ?? ''}`.trim());
        if (params?.mode === 'slow') await new Promise(resolve => setTimeout(resolve, 80));
        return {ok: true, marker: params?.marker};
    },
}));
