import Fastify from 'fastify';
import {test} from 'tap';

import isPublic from './public.ts';
import swagger, {namespacesOf} from './swagger.ts';

test('namespacesOf collects the first dotted segment of non-wildcard methods once', t => {
    t.same(
        namespacesOf({
            'marine.species.find': {},
            'marine.tank.add': {},
            'core.party.find': {},
            'marine.*': {},
        }),
        ['marine', 'core'],
        'wildcards are skipped and namespaces are de-duplicated in first-seen order',
    );
    t.end();
});

test('every routed namespace has a Swagger UI alias beside the default documentation', async t => {
    const fastify = Fastify();
    await fastify.register(swagger, {version: '1.2.3', namespaces: ['marine', 'core', 'marine']});
    await fastify.ready();

    const defaultUi = await fastify.inject({method: 'GET', url: '/documentation'});
    t.equal(defaultUi.statusCode, 200, 'the default documentation stays reachable');
    t.match(defaultUi.headers['content-type'], /text\/html/, 'and is the Swagger UI page');
    t.match(defaultUi.body, /\/documentation\/static\/swagger-ui\.css/, 'with its assets under /documentation/static');

    const defaultJson = await fastify.inject({method: 'GET', url: '/documentation/json'});
    t.equal(defaultJson.statusCode, 200, 'the default spec is served');
    t.equal(defaultJson.json().info.version, '1.2.3', 'and carries the gateway version');

    for (const namespace of ['marine', 'core']) {
        const ui = await fastify.inject({
            method: 'GET',
            url: `/documentation/${namespace}`,
        });
        t.equal(ui.statusCode, 200, `${namespace} aliases the UI`);
        t.match(ui.headers['content-type'], /text\/html/, 'as HTML');
        t.match(
            ui.body,
            new RegExp(`/documentation/${namespace}/static/swagger-ui\\.css`),
            'with asset paths under the alias',
        );
        const json = await fastify.inject({
            method: 'GET',
            url: `/documentation/${namespace}/json`,
        });
        t.equal(json.statusCode, 200, `${namespace} aliases the JSON spec`);
        t.equal(json.json().info.version, '1.2.3', 'with the same gateway spec');
        const asset = await fastify.inject({
            method: 'GET',
            url: `/documentation/${namespace}/static/swagger-ui.css`,
        });
        t.equal(asset.statusCode, 200, `${namespace} aliases the static assets`);
        t.ok(isPublic(`/documentation/${namespace}`), 'the alias is public without a session');
        t.ok(isPublic(`/documentation/${namespace}/json`), 'including its spec');
    }

    const unknown = await fastify.inject({method: 'GET', url: '/documentation/unknown'});
    t.equal(unknown.statusCode, 404, 'an unknown namespace still answers 404');
    await fastify.close();
});
