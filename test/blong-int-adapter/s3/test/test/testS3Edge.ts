import {handler, type IAssert} from '@feasibleone/blong';

import {errorOf} from '../../../testHelpers.ts';

type StepMeta = {$meta: Record<string, unknown>};

const readBody = async (body: unknown): Promise<string> => {
    let text = '';
    for await (const chunk of body as AsyncIterable<Uint8Array | string>) {
        text += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
    }
    return text;
};

export default handler(
    ({
        lib: {group},
        handler: {
            storageObjectAdd,
            storageObjectGet,
            storageObjectRemove,
            storageObjectFind,
            storageObjectStream,
            storageObjectHead,
            storageObjectCopy,
            storageObjectBogus,
        },
    }) => ({
        testS3Edge: ({name = 's3 edge paths'}: {name?: string}) =>
            group(name)([
                async function streamRangeAndBucket(
                    assert: IAssert,
                    {$meta}: StepMeta,
                ) {
                    const key = `blong-edge-${Date.now()}.txt`;
                    try {
                        await storageObjectAdd(
                            {key, body: 'abcdefghij', contentType: 'text/plain'},
                            $meta,
                        );
                        const full = (await storageObjectStream(
                            {key},
                            $meta,
                        )) as {body?: unknown; contentType?: string};
                        assert.equal(full.contentType, 'text/plain');
                        assert.equal(await readBody(full.body), 'abcdefghij', 'stream reads all bytes');
                        const ranged = (await storageObjectStream(
                            {key, range: 'bytes=0-3'},
                            $meta,
                        )) as {body?: unknown; contentRange?: string; acceptRanges?: string};
                        assert.equal(await readBody(ranged.body), 'abcd', 'range slices the body');
                        assert.match(String(ranged.contentRange), /bytes 0-3\/10/);
                        const viaBucket = (await storageObjectGet(
                            {bucket: 'blong-integration', key},
                            $meta,
                        )) as {body?: Uint8Array; contentLength?: number};
                        assert.equal(viaBucket.contentLength, 10, 'explicit bucket is honoured');
                        assert.equal(Buffer.from(viaBucket.body ?? []).toString('utf8'), 'abcdefghij');
                        const listed = (await storageObjectFind(
                            {prefix: key},
                            $meta,
                        )) as {Contents?: Array<{Key?: string}>};
                        assert.ok(
                            listed.Contents?.some(item => item.Key === key),
                            'prefix lists the streamed object',
                        );
                        const head = (await storageObjectHead({key}, $meta)) as {
                            ContentLength?: number;
                            ContentType?: string;
                        };
                        assert.equal(head.ContentLength, 10);
                        assert.equal(head.ContentType, 'text/plain');
                        const copyKey = `${key}.copy`;
                        try {
                            await storageObjectCopy(
                                {
                                    key: copyKey,
                                    sourceBucket: 'blong-integration',
                                    sourceKey: key,
                                },
                                $meta,
                            );
                            const copied = (await storageObjectHead({key: copyKey}, $meta)) as {
                                ContentLength?: number;
                            };
                            assert.equal(copied.ContentLength, 10, 'copy creates the destination');
                        } finally {
                            await errorOf(storageObjectRemove({key: copyKey}, $meta));
                        }
                        return {key};
                    } finally {
                        await errorOf(storageObjectRemove({key}, $meta));
                    }
                },

                async function missingParametersAndErrors(assert: IAssert, {$meta}: StepMeta) {
                    const missingKey = await errorOf(storageObjectGet({}, $meta));
                    assert.equal(missingKey.type, 's3.missingKey');
                    const missingStreamKey = await errorOf(storageObjectStream({}, $meta));
                    assert.equal(missingStreamKey.type, 's3.missingKey');
                    const missingBody = await errorOf(
                        storageObjectAdd({key: `blong-edge-empty-${Date.now()}`}, $meta),
                    );
                    assert.equal(missingBody.type, 's3.missingKey');
                    const missingSourceBucket = await errorOf(
                        storageObjectCopy({key: 'dest'}, $meta),
                    );
                    assert.equal(missingSourceBucket.type, 's3.missingKey');
                    const missingSourceKey = await errorOf(
                        storageObjectCopy({key: 'dest', sourceBucket: 'blong-integration'}, $meta),
                    );
                    assert.equal(missingSourceKey.type, 's3.missingKey');
                    const invalidArray = await errorOf(storageObjectGet([] as never, $meta));
                    assert.equal(invalidArray.type, 's3.invalid');
                    const unknownOp = await errorOf(storageObjectBogus({}, $meta));
                    assert.equal(unknownOp.type, 's3.generic');
                    return {missingKey, unknownOp};
                },
            ]),
    }),
);
