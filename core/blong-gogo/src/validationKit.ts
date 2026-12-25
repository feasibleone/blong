/**
 * The `lib` and schema checker a validation unit test hands to a validation definition (`@@D-1468`).
 *
 * A gateway validation reads its helpers from the runtime-injected `lib`; a test that calls the
 * definition directly supplies the same object, so the test needs no `blong-lib` or `typebox`
 * dependency of its own. Lives here because every realm already depends on the runtime for its
 * platform test entry.
 */
import * as blongLib from '@feasibleone/blong-lib';
import type {TSchema} from 'typebox';
import {Value} from 'typebox/value';

export type {TSchema};

/** The same `lib` surface the runtime injects into handlers and validations. */
export const validationLib = blongLib;

/** Check a payload against a TypeBox schema. */
export const checkSchema = (schema: TSchema, value: unknown): boolean => Value.Check(schema, value);
