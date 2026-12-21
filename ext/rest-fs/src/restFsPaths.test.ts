import assert from 'node:assert/strict';
import test from 'node:test';

import {
    parseShellTarget,
    restFsCopyBody,
    restFsDeleteUrl,
    restFsErrorFromResponse,
    restFsOperationUrl,
    restFsPlaces,
    restFsRenameBody,
    restFsRootNames,
    restFsTargets,
    restFsTargetsUrl,
    restfsUriFromHandler,
    shellCwdRelative,
} from './restFsPaths.ts';

test('workspace, pod and root directory paths map to the realm routes', () => {
    const base = 'https://suite.example/rpc/fs';
    assert.equal(restFsTargetsUrl(base), 'https://suite.example/rpc/fs/targets');
    assert.deepEqual(restFsPlaces('/'), {segments: []});
    assert.deepEqual(restFsPlaces('/pod-a'), {pod: 'pod-a', segments: []});
    assert.deepEqual(restFsPlaces('/pod-a/suite'), {pod: 'pod-a', root: 'suite', segments: []});
    assert.deepEqual(restFsPlaces('/pod-a/gogo/a b/c.txt'), {
        pod: 'pod-a',
        root: 'gogo',
        segments: ['a b', 'c.txt'],
    });
    assert.equal(
        restFsOperationUrl(base, 'pod-a', 'read', 'suite', ['a b', 'c.txt']),
        'https://suite.example/rpc/fs/pod-a/read/suite/a%20b/c.txt',
    );
    assert.equal(
        restFsOperationUrl(base, 'pod-a', 'roots'),
        'https://suite.example/rpc/fs/pod-a/roots',
    );
    assert.deepEqual(
        restFsTargets({targets: [{podName: 'pod-a', nodeName: 'n1', ready: true}, {nope: true}]}),
        [{podName: 'pod-a', nodeName: 'n1', ready: true}],
    );
    assert.deepEqual(restFsRootNames({roots: ['suite', 'gogo', 3]}), ['suite', 'gogo']);
});

test('rename and copy carry the root and overwrite in the JSON body', () => {
    assert.deepEqual(
        JSON.parse(restFsRenameBody('suite', ['a', 'b'], ['c'], false)) as unknown,
        {root: 'suite', oldPath: 'a/b', newPath: 'c', overwrite: false},
    );
    assert.deepEqual(
        JSON.parse(restFsCopyBody('gogo', ['a'], ['b', 'c'], true)) as unknown,
        {root: 'gogo', source: 'a', destination: 'b/c', overwrite: true},
    );
    assert.equal(
        restFsDeleteUrl('https://suite.example/rpc/fs', 'pod-a', 'suite', ['dir'], false),
        'https://suite.example/rpc/fs/pod-a/delete/suite/dir?recursive=false',
    );
    assert.equal(
        restFsDeleteUrl('https://suite.example/rpc/fs', 'pod-a', 'suite', ['dir'], true),
        'https://suite.example/rpc/fs/pod-a/delete/suite/dir?recursive=true',
    );
    assert.deepEqual(
        JSON.parse(restFsRenameBody('suite', ['a'], ['b'], true)) as unknown,
        {root: 'suite', oldPath: 'a', newPath: 'b', overwrite: true},
    );
});

test('status codes map to matching editor error kinds', () => {
    assert.equal(restFsErrorFromResponse(401).kind, 'auth');
    assert.equal(restFsErrorFromResponse(403, {error: {type: 'gateway.notAllowed'}}).kind, 'auth');
    assert.equal(restFsErrorFromResponse(404, {error: {type: 'fs.notFound'}}).kind, 'notFound');
    assert.equal(restFsErrorFromResponse(409, {error: {type: 'fs.exists'}}).kind, 'exists');
    assert.equal(
        restFsErrorFromResponse(422, {error: {type: 'fs.pathOutsideRoot'}}).kind,
        'path',
    );
    assert.equal(restFsErrorFromResponse(413, {error: {type: 'fs.tooLarge'}}).kind, 'size');
    assert.equal(restFsErrorFromResponse(502, {error: {type: 'fs.forwardFailed'}}).kind, 'unavailable');
    const jsonRpc = restFsErrorFromResponse(403, {
        jsonrpc: '2.0',
        error: {type: 'gateway.notAllowed', message: 'not allowed'},
    });
    assert.equal(jsonRpc.message, 'not allowed');
});

test('shell target parsing and URI handler authority', () => {
    assert.deepEqual(parseShellTarget('/pod-a/suite'), {pod: 'pod-a', root: 'suite'});
    assert.deepEqual(parseShellTarget('pod-a/gogo/sub'), {pod: 'pod-a', root: 'gogo'});
    assert.equal(parseShellTarget('/pod-a'), undefined);
    assert.equal(shellCwdRelative('/pod-a/suite/src', 'pod-a', 'suite'), 'src');
    assert.equal(shellCwdRelative('src', 'pod-a', 'suite'), 'src');
    assert.equal(restfsUriFromHandler({authority: 'ops', path: '/pa/suite/a.txt'}), 'restfs://ops/pa/suite/a.txt');
    assert.equal(restfsUriFromHandler({path: '/pa/suite/a.txt'}), 'restfs:/pa/suite/a.txt');
});
