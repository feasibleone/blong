import load from '@feasibleone/blong-gogo';
import tap from 'tap';

import server from './server.ts';

const platform = await load(server, 'int-runtime', 'int-runtime', [
    'microservice',
    'integration',
    'dev',
]);
await platform.start({});
await tap.test('blong int-runtime', async test => {
    await platform.test(test);
});
await platform.stop();
