import {handler, type IAssert, type IMeta} from '@feasibleone/blong';

import {errorOf} from '../../../testHelpers.ts';

type StepMeta = {$meta: IMeta};

export default handler(
    ({
        lib: {group},
        handler: {
            kafkaTopicOffsets,
            kafkaTopicCreate,
            kafkaMessageSend,
            kafkaBogusOp,
        },
    }) => ({
        testKafkaEdge: ({name = 'kafka edge paths'}: {name?: string}) =>
            group(name)([
                async function offsetsAndIdempotentCreate(assert: IAssert, {$meta}: StepMeta) {
                    const offsets = (await kafkaTopicOffsets(
                        {topic: 'blong-int-adapter', timeoutMs: 5000},
                        $meta,
                    )) as {topic?: string; partitions?: Array<{low?: number; high?: number}>};
                    assert.equal(offsets.topic, 'blong-int-adapter');
                    assert.ok(
                        (offsets.partitions?.length ?? 0) >= 1,
                        'offsets lists partitions',
                    );
                    assert.ok(
                        offsets.partitions?.every(
                            part => typeof part.low === 'number' && typeof part.high === 'number',
                        ),
                        'every partition has watermarks',
                    );
                    const topic = `blong-int-adapter.edge-${Date.now()}`;
                    const created = (await kafkaTopicCreate(
                        {
                            topic,
                            partitions: 1,
                            config: {'retention.ms': 60000, 'cleanup.policy': ['delete']},
                        },
                        $meta,
                    )) as {created?: boolean; partitions?: number; matches?: boolean};
                    assert.equal(created.created, true, 'first create makes the topic');
                    assert.equal(created.partitions, 1);
                    const again = (await kafkaTopicCreate(
                        {topic, partitions: 1},
                        $meta,
                    )) as {created?: boolean; matches?: boolean};
                    assert.equal(again.created, false, 'second create is idempotent');
                    assert.equal(again.matches, true, 'same shape matches');
                    const mismatch = (await kafkaTopicCreate(
                        {topic, partitions: 3},
                        $meta,
                    )) as {created?: boolean; matches?: boolean; partitions?: number};
                    assert.equal(mismatch.created, false);
                    assert.equal(mismatch.matches, false, 'a different shape is reported');
                    assert.equal(mismatch.partitions, 1, 'the broker keeps the original shape');
                    const badConfigName = await errorOf(
                        kafkaTopicCreate(
                            {topic: `${topic}-bad`, config: {'not.a.setting': 1}},
                            $meta,
                        ),
                    );
                    assert.match(String(badConfigName.message), /not a Kafka topic config/);
                    const badConfigValue = await errorOf(
                        kafkaTopicCreate(
                            {topic: `${topic}-bad`, config: {'retention.ms': 'forever'}},
                            $meta,
                        ),
                    );
                    assert.match(String(badConfigValue.message), /whole number/);
                    return {offsets, created};
                },

                async function sendHeadersAndErrors(
                    assert: IAssert,
                    {
                        $meta,
                        offsetsAndIdempotentCreate,
                    }: StepMeta & {offsetsAndIdempotentCreate: Promise<unknown>},
                ) {
                    await offsetsAndIdempotentCreate;
                    const sent = (await kafkaMessageSend(
                        {
                            topic: 'blong-int-adapter',
                            value: {edge: true},
                            key: 'edge-key',
                            headers: [
                                {name: 'x-edge', value: 'one'},
                                {name: 'x-empty'},
                            ],
                            timeoutMs: 5000,
                        },
                        $meta,
                    )) as {topic?: string; partition?: number; offset?: number};
                    assert.equal(sent.topic, 'blong-int-adapter');
                    assert.equal(typeof sent.partition, 'number', 'message.send reports its partition');
                    assert.equal(typeof sent.offset, 'number', 'message.send reports its offset');
                    const badHeaders = await errorOf(
                        kafkaMessageSend(
                            {topic: 'blong-int-adapter', value: 'x', headers: 'not-a-list'},
                            $meta,
                        ),
                    );
                    assert.match(String(badHeaders.message), /Missing headers param/);
                    const missingName = await errorOf(
                        kafkaMessageSend(
                            {topic: 'blong-int-adapter', value: 'x', headers: [{}]},
                            $meta,
                        ),
                    );
                    assert.match(String(missingName.message), /Invalid header 1/);
                    const unknownOp = await errorOf(kafkaBogusOp({}, $meta));
                    assert.match(String(unknownOp.message), /Unknown kafka operation/);
                    return {sent};
                },
            ]),
    }),
);
