import {test} from 'tap';

import {methodFromPath, methodPathOf, proxyErrorResponse} from './proxy.ts';

test('methodPathOf validates and encodes dotted identifiers', t => {
    t.equal(methodFromPath('/rpc/chat/prompt/ask'), 'chat.prompt.ask', 'a route path becomes a method');
    t.equal(methodFromPath('/rpc/chat/prompt/ask', 'chat.in.receive'), 'chat.in.receive', 'a body method wins');
    t.equal(methodPathOf('chat.prompt.ask'), 'chat/prompt/ask', 'valid segments are encoded');
    for (const invalid of ['chat..ask', '.lead', 'trail.', 'bad-name', 'a/b', '']) {
        t.equal(methodPathOf(invalid), null, `${JSON.stringify(invalid)} is refused`);
    }
    t.end();
});

test('proxyErrorResponse never echoes the error or a stack', t => {
    const error = new Error('secret stack detail');
    const response = proxyErrorResponse('2.0', 7);
    const text = JSON.stringify(response);
    t.equal(text.includes(error.message), false, 'the error message is not sent');
    t.equal(text.includes('stack'), false, 'no stack is sent');
    t.same(response, {
        jsonrpc: '2.0',
        error: {code: -32000, message: 'Internal proxy error'},
        id: 7,
    });
    t.end();
});
