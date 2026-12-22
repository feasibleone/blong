import {startFakeViberReceiver, stopFakeViberReceiver} from './webhook/fakeReceiver.ts';
import test from './test.ts';

process.env.VIBER_FAKE_URL = await startFakeViberReceiver();
try {
    await test(['adapter.webhook']);
} finally {
    await stopFakeViberReceiver();
}
