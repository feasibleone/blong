import {test} from 'tap';

test('the browser loader module loads with a window present', async t => {
    const globals = globalThis as {window?: {location: {host: string}}};
    const previous = globals.window;
    globals.window = {location: {host: 'portal.test:8080'}};
    try {
        const module = await import('./loadBrowser.ts');
        t.equal(typeof module.default, 'function', 'the browser entry exports the loader');
    } finally {
        globals.window = previous;
    }
});
