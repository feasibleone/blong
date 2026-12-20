import t from 'tap';

import {handler} from '@feasibleone/blong';

t.test('the public runtime API carries the primitive factories', async t => {
    t.type(handler, 'function', 'handler is exported from the package root');
    const marked = handler(() => ({}) as never);
    t.type(marked, 'function', 'a handler factory passes through the primitive');
    t.end();
});
