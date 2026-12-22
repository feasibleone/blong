import {handler, type IAssert} from '@feasibleone/blong';

import {errorOf} from '../../../testHelpers.ts';

type StepMeta = {$meta: Record<string, unknown>};

export default handler(
    ({
        lib: {group},
        handler: {
            redisKeySet,
            redisKeyDel,
            redisHashDel,
            redisPubPublish,
            redisSubWatch,
            redisBogusOp,
        },
    }) => ({
        testRedisEdge: ({name = 'redis edge paths'}: {name?: string}) =>
            group(name)([
                async function multiKeyAndErrors(assert: IAssert, {$meta}: StepMeta) {
                    const first = `blong-edge-key-a-${Date.now()}`;
                    const second = `blong-edge-key-b-${Date.now()}`;
                    await redisKeySet({keyName: first, keyValue: 'a'}, $meta);
                    await redisKeySet({keyName: second, keyValue: 'b'}, $meta);
                    const deleted = (await redisKeyDel(
                        {keyNames: [first, second]},
                        $meta,
                    )) as {deleted?: number};
                    assert.equal(deleted.deleted, 2, 'key.del accepts a batch of key names');
                    const hashKey = `blong-edge-hash-${Date.now()}`;
                    const fields = await redisHashDel(
                        {keyName: hashKey, fieldNames: ['one', 'two']},
                        $meta,
                    );
                    assert.equal((fields as {deleted?: number}).deleted, 0);
                    const noChannel = await errorOf(redisPubPublish({}, $meta));
                    assert.equal(noChannel.type, 'redis.unavailable');
                    const unknown = await errorOf(redisBogusOp({}, $meta));
                    assert.equal(unknown.type, 'redis.unavailable');
                    return {deleted};
                },

                async function publishAndWatch(assert: IAssert, {$meta}: StepMeta) {
                    const channel = `blong-edge-channel-${Date.now()}`;
                    const published = (await redisPubPublish(
                        {channel, message: {edge: true}},
                        $meta,
                    )) as {subscribers?: number};
                    assert.equal(published.subscribers, 0, 'publishing to no subscribers works');
                    const controller = new AbortController();
                    const stream = (await redisSubWatch(
                        {channel},
                        {...$meta, abort: controller.signal},
                    )) as AsyncIterable<{channel?: string; message?: string}>;
                    const iterator = stream[Symbol.asyncIterator]();
                    const pending = iterator.next();
                    await new Promise(resolve => setTimeout(resolve, 150));
                    const delivered = (await redisPubPublish(
                        {channel, message: 'edge-message'},
                        $meta,
                    )) as {subscribers?: number};
                    assert.ok((delivered.subscribers ?? 0) >= 1, 'the watch subscriber is counted');
                    const next = await Promise.race([
                        pending,
                        new Promise<never>((_, reject) =>
                            setTimeout(() => reject(new Error('redis watch timeout')), 2000),
                        ),
                    ]);
                    assert.equal(next.value.channel, channel);
                    assert.equal(next.value.message, 'edge-message');
                    await iterator.return?.();
                    controller.abort();
                    const empty = (await redisSubWatch({channel: ''}, $meta)) as AsyncIterable<{
                        channel?: string;
                    }>;
                    const failed = await errorOf(empty[Symbol.asyncIterator]().next());
                    assert.match(String(failed.message), /needs a channel/);
                    return {published, delivered};
                },
            ]),
    }),
);
