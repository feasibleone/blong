import {describe, expect, it} from 'vitest';

import type {IEnrichedFieldSchema} from '@feasibleone/blong';

import {applyFieldOverride} from './fieldOverride.js';

/**
 * The merge behind a card entry's override.
 *
 * A property's schema is its default; an entry names only what this occurrence changes, and the
 * cases here are the ones a panel and a table actually ask for: no title, a widget flag, a
 * read-only row — and the defaults that must survive each of them.
 */
const schema: IEnrichedFieldSchema = {
    title: 'Title',
    type: 'string',
    widget: {type: 'input', hideLabel: false},
};

describe('applyFieldOverride', () => {
    it('is the schema when there is no override', () => {
        expect(applyFieldOverride(schema, undefined)).toBe(schema);
        expect(applyFieldOverride(undefined, {title: 'x'})).toBeUndefined();
    });

    it('replaces the title and keeps the rest', () => {
        const merged = applyFieldOverride(schema, {title: ''});
        expect(merged?.title).toBe('');
        expect(merged?.widget).toEqual(schema.widget);
    });

    it('merges widget settings over the schema’s', () => {
        const merged = applyFieldOverride(schema, {widget: {hideLabel: true}});
        expect(merged?.widget).toMatchObject({type: 'input', hideLabel: true});
        expect(schema.widget?.hideLabel).toBe(false);
    });

    it('marks one occurrence read-only without touching the schema', () => {
        const merged = applyFieldOverride(schema, {readOnly: true});
        expect(merged?.readOnly).toBe(true);
        expect(schema.readOnly).toBeUndefined();
    });
});
