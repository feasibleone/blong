/**
 * error/error.ts — `sport` typed errors.
 *
 * Errors are namespace-prefixed (`subject.predicate`) and parameterized with
 * `{param}` placeholders; handlers throw them via the `errors` runtime
 * destructure, e.g. `{errors: {errorSportInvalidStatus}}`.
 */
export default {
    'sport.notFound': 'Athlete {id} not found',
    'sport.invalidStatus': 'Invalid athlete status {status}',
    // A related-detail change envelope the profile handlers cannot apply: a wrong
    // shape, an unknown envelope key, or an added row missing a column the table
    // requires. Refused here rather than by the database so the caller gets a
    // typed 400 instead of a raw `Column 'x' cannot be null`.
    'sport.invalidDetail': {message: 'Invalid sport detail: {reason}', statusCode: 400},
};
