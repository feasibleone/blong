/**
 * error/error.ts — the `core` realm's typed errors.
 *
 * Errors are namespace-prefixed and parameterized with `{param}` placeholders; handlers throw them
 * through the `errors` runtime destructure.
 */
export default {
    'counter.invalidRange': {
        message:
            'count must be an integer between 1 and {maxCount}, and atLeast an integer between 0 and {maxAtLeast}',
        statusCode: 400,
    },
};
