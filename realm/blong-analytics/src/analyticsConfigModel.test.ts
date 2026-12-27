import {test} from 'tap';

import type {IModelSpec} from '@feasibleone/blong';

import {MEASUREMENT_ID_PATTERN} from './analytics.ts';
import definition from '../meta/model/analyticsConfigModel.ts';

test('the analytics config model exposes the browser document path', async t => {
    const factory = definition as unknown as () => () => Promise<IModelSpec>;
    const spec = await factory()();

    t.equal(spec.subject, 'analytics', 'the subject is the store and document key');
    t.equal(spec.object, 'config', 'the object is config');
    t.equal(spec.pages, 'none', 'a part model registers no page');

    const root = spec.schema?.properties?.analytics as
        | {properties?: Record<string, {pattern?: string}>}
        | undefined;
    const field = root?.properties?.measurementId;
    t.ok(field, 'the schema root is analytics and declares measurementId');
    t.equal(field?.pattern, MEASUREMENT_ID_PATTERN.source, 'the form rule shares the runtime pattern');

    t.same(
        spec.cards?.analytics?.widgets,
        ['analytics.measurementId'],
        'the card widget path is the browser document path',
    );

    const pattern = new RegExp(field?.pattern ?? '');
    t.ok(pattern.test('G-ABC123'), 'a GA4 id passes the pattern');
    t.notOk(pattern.test('UA-12345'), 'a Universal Analytics id is rejected');
    t.notOk(pattern.test('not-a-tag'), 'a malformed id is rejected');
    t.end();
});
