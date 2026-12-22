import type loadFn from '@feasibleone/blong-gogo';
import server from './server.ts';

export default async (load: typeof loadFn): Promise<void> => {
    const platform = await load(server, 'int-runtime', 'int-runtime', [
        'microservice',
        'integration',
        'dev',
    ]);
    await platform.start({});
    await platform.test();
    if (process.env.CI) await platform.stop();
};
