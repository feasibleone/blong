import {test} from 'tap';

import {WELL_KNOWN_LAYER_NAMES} from './layers.ts';
import {PLACEMENTS, placementProblems} from './placements.ts';

test('the placement table covers every well-known layer', t => {
    for (const name of WELL_KNOWN_LAYER_NAMES) {
        t.ok(
            PLACEMENTS.some(placement => placement.pattern.startsWith(`${name}/`)),
            `${name} has at least one placement`,
        );
    }
    t.end();
});

test('a handler at a layer root is rejected and a port at the adapter root is accepted', t => {
    const handlerProblems = placementProblems('orchestrator', undefined, 'foo.ts', 'handler');
    t.equal(handlerProblems.length, 1, 'a handler at the orchestrator root is reported');
    t.match(handlerProblems[0], /orchestrator\/foo\.ts/, 'the message names the file');
    t.match(handlerProblems[0], /orchestrator\/<group>/, 'the message names the group it belongs in');

    t.same(
        placementProblems('orchestrator', undefined, 'foo.ts', 'orchestrator'),
        [],
        'an orchestrator port at the layer root is accepted',
    );
    t.same(
        placementProblems('adapter', undefined, 'foo.ts', 'adapter'),
        [],
        'an adapter at the layer root is accepted',
    );
    t.same(
        placementProblems('adapter', 'db', 'accountFind.ts', 'handler'),
        [],
        'a handler in a group folder is accepted',
    );
    t.end();
});

test('a definition outside its own folder is reported with the folder it belongs in', t => {
    const modelInAdapter = placementProblems('adapter', 'db', 'spec.ts', 'model');
    t.equal(modelInAdapter.length, 1, 'model() in adapter/db is reported');
    t.match(modelInAdapter[0], /adapter\/db\/spec\.ts/, 'the message names the file');
    t.match(modelInAdapter[0], /meta\/model/, 'the message names meta/model');

    const handlerInModel = placementProblems('meta', 'model', 'thing.ts', 'handler');
    t.equal(handlerInModel.length, 1, 'handler() in meta/model is reported');
    t.match(handlerInModel[0], /meta\/model\/thing\.ts/, 'the message names the file');

    t.same(
        placementProblems('meta', 'model', 'thingModel.ts', 'model'),
        [],
        'model() in meta/model is accepted',
    );
    t.same(
        placementProblems('meta', 'type', 'gadget.ts', 'schema'),
        [],
        'schema() in meta/type is accepted',
    );
    t.end();
});

test('structural files and .dev groups are handled', t => {
    t.same(
        placementProblems('orchestrator', 'db', 'handlerGroup.ts', ''),
        [],
        'handlerGroup.ts is structural',
    );
    t.same(
        placementProblems('adapter', 'db.dev', 'thing.ts', 'handler'),
        [],
        'a .dev group suffix is stripped before matching',
    );
    t.end();
});
