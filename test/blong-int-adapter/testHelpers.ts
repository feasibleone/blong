/** Normalise a handler failure that may be thrown, resolved, or wrapped in a packet array. */
const normalize = (value: unknown): Record<string, unknown> => {
    if (!value || typeof value !== 'object') return {};
    const record = value as Record<string, unknown>;
    return value instanceof Error ? {...record, message: value.message} : record;
};

export const errorOf = async (run: unknown): Promise<Record<string, unknown>> => {
    try {
        const result = await run;
        const value = Array.isArray(result) ? result[0] : result;
        return normalize(value);
    } catch (error) {
        const caught = Array.isArray(error) ? error[0] : error;
        return normalize(caught);
    }
};
