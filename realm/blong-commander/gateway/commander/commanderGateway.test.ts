import t from 'tap';

import {
    checkSchema,
    validationLib,
    type TSchema,
} from '@feasibleone/blong-gogo/validationKit.ts';
import commanderBranchList from './commanderBranchList.ts';
import commanderNodeAction from './commanderNodeAction.ts';
import commanderNodeGet from './commanderNodeGet.ts';
import commanderNodeViewer from './commanderNodeViewer.ts';
import commanderSourceList from './commanderSourceList.ts';

async function load(definition: unknown) {
    const fn = await (
        definition as (ctx: {lib: typeof validationLib}) => Promise<
            () => {params: TSchema; result: TSchema}
        >
    )({lib: validationLib});
    return fn();
}

const check = checkSchema;

const source = {
    name: 'access-db',
    label: 'Access database',
    icon: 'pi pi-database',
    permission: 'access.table.list',
    levels: [
        {
            resourceType: 'table',
            label: 'Table',
            labelField: 'tableName',
            list: {method: 'access.{tableName}.find', resultSet: 'items'},
        },
    ],
};

t.test('commander.source.list types source descriptors', async t => {
    const {params, result} = await load(commanderSourceList);
    t.ok(check(params, {}), 'empty params pass');
    t.ok(check(result, {items: [source]}), 'source descriptors pass');
    t.notOk(check(result, {items: [{...source, levels: 'nope'}]}), 'bad levels refused');
    t.notOk(check(result, {items: [{...source, name: 7}]}), 'bad source name refused');
    t.end();
});

t.test('commander.branch.list types scalar rows and paging', async t => {
    const {params, result} = await load(commanderBranchList);
    t.ok(
        check(params, {
            source: 'access-db',
            level: 0,
            parent: {tableName: 'user', count: 2, active: true, nullable: null},
            paging: {pageNumber: 1, pageSize: 20},
        }),
        'scalar parent and paging pass',
    );
    t.notOk(check(params, {source: 'access-db', paging: {pageNumber: 'one'}}), 'bad paging refused');
    t.ok(
        check(result, {items: [{tableName: 'user', 'metadata.name': 'user', count: 2}]}),
        'flattened scalar rows pass',
    );
    t.notOk(check(result, {items: 'nope'}), 'items must be an array');
    t.end();
});

t.test('node action, get and viewer validate their contracts', async t => {
    const action = await load(commanderNodeAction);
    t.ok(check(action.params, {source: 'access-db', level: 0, action: 'copyPath', node: {id: 't1'}}));
    t.notOk(check(action.params, {source: 'access-db', level: 0, action: 7}));
    t.ok(check(action.result, {items: [{name: 'copyPath', title: 'Copy path'}]}));
    t.ok(check(action.result, {name: 'open', title: 'Open'}));
    t.ok(check(action.result, {error: 'Unknown action'}));
    t.notOk(check(action.result, {name: 7}));

    const get = await load(commanderNodeGet);
    t.ok(check(get.params, {source: 'k8s-dev', level: 2, node: {namespace: 'default'}}));
    t.notOk(check(get.params, {source: 'k8s-dev', level: 'two'}));
    t.ok(check(get.result, {logs: 'line 1', extra: {nested: true}}), 'opaque leaf content stays open');

    const viewer = await load(commanderNodeViewer);
    t.ok(check(viewer.params, {source: 'k8s-dev', level: 2}));
    t.notOk(check(viewer.params, {source: 'k8s-dev'}), 'level required');
    t.ok(check(viewer.result, {viewer: 'json'}));
    t.ok(check(viewer.result, {viewer: 'model', model: {subject: 'ticket', object: 'ticket'}}));
    t.notOk(check(viewer.result, {viewer: 7}));
    t.end();
});
