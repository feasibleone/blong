import {startFakeGithub, stopFakeGithub} from './github/fakeServer.ts';
import test from './test.ts';

process.env.GITHUB_FAKE_URL = await startFakeGithub();
try {
    await test(['adapter.github']);
} finally {
    await stopFakeGithub();
}
