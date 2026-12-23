/**
 * Type assertions for the `model()` and `schema()` factories.
 *
 * `@ts-expect-error` is the test: remove the marker and the file stops compiling, so `tsc` proves
 * the definition shape is checked at the type level as well as at runtime (`@@D-1169`).
 */
import {model, schema} from '@feasibleone/blong';
import t from 'tap';
import {Type} from 'typebox';

const validModel = model(
    () =>
        async function demoItemModel() {
            return {subject: 'demo', object: 'item', nameField: 'item.itemName'};
        },
);

// @ts-expect-error — a model() result without `subject` is a compile error
const missingSubject = model(() => async () => ({object: 'item'}));

// @ts-expect-error — a model() result without `object` is a compile error
const missingObject = model(() => async () => ({subject: 'demo'}));

const validSchema = schema(async () => ({
    item: Type.Object({itemId: Type.String()}),
}));

// @ts-expect-error — schema() must return a record of tables, not a string
const notASchema = schema(async () => 'not a table map');

t.test('a valid model and schema definition carry their kind', async t => {
    const marker = Symbol.for('blong:kind');
    t.equal((validModel as unknown as Record<symbol, unknown>)[marker], 'model');
    t.equal((validSchema as unknown as Record<symbol, unknown>)[marker], 'schema');
    t.type(missingSubject, 'function', 'the rejected model still exists at runtime');
    t.type(missingObject, 'function', 'the rejected model still exists at runtime');
    t.type(notASchema, 'function', 'the rejected schema still exists at runtime');
    t.end();
});
