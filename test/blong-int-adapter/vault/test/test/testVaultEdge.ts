import {handler, type IAssert, type IMeta} from '@feasibleone/blong';

import {errorOf} from '../../../testHelpers.ts';

type StepMeta = {$meta: IMeta};

export default handler(
    ({
        lib: {group},
        handler: {
            secretsSecretGet,
            secretsSecretPut,
            secretsSecretList,
            secretsSecretRemove,
            secretsSecretBogus,
            secretsMountMount,
            secretsMountUnmount,
            brokenSecretGet,
        },
    }) => ({
        testVaultEdge: ({name = 'vault edge paths'}: {name?: string}) =>
            group(name)([
                async function missingSecretsAndErrors(assert: IAssert, {$meta}: StepMeta) {
                    const missingPath = `secret/blong-missing-${Date.now()}`;
                    const readMissing = await errorOf(secretsSecretGet({path: missingPath}, $meta));
                    assert.equal(readMissing.type, 'vault.notFound', 'missing secret maps 404');
                    const listMissing = (await secretsSecretList(
                        {path: missingPath},
                        $meta,
                    )) as {keys?: string[]; items?: unknown[]};
                    assert.deepEqual(listMissing.keys, []);
                    assert.deepEqual(listMissing.items, []);
                    const noData = await errorOf(
                        secretsSecretPut({path: 'secret/blong-no-data'}, $meta),
                    );
                    assert.equal(noData.type, 'vault.missingKey');
                    const mountMissing = await errorOf(secretsMountMount({}, $meta));
                    assert.equal(mountMissing.type, 'vault.missingKey');
                    const unmountMissing = await errorOf(secretsMountUnmount({}, $meta));
                    assert.equal(unmountMissing.type, 'vault.missingKey');
                    const unknownOp = await errorOf(secretsSecretBogus({}, $meta));
                    assert.equal(unknownOp.type, 'vault.generic');
                    const invalidArray = await errorOf(secretsSecretGet([] as never, $meta));
                    assert.equal(invalidArray.type, 'vault.invalid');
                    const denied = await errorOf(
                        brokenSecretGet({path: 'secret/blong-denied'}, $meta),
                    );
                    assert.equal(denied.type, 'vault.generic', 'wrong token maps generic error');
                    return {readMissing, listMissing};
                },

                async function mountWriteReadListUnmount(
                    assert: IAssert,
                    {
                        $meta,
                        missingSecretsAndErrors,
                    }: StepMeta & {missingSecretsAndErrors: Promise<unknown>},
                ) {
                    await missingSecretsAndErrors;
                    const engine = `blong-edge-kv-${Date.now()}`;
                    const key = `${engine}/edge-secret`;
                    await secretsMountMount(
                        {mount_point: engine, type: 'kv', description: 'Blong edge engine'},
                        $meta,
                    );
                    assert.ok(true, 'temporary kv engine mounted');
                    try {
                        await secretsSecretPut(
                            {path: key, data: {edgeKey: 'edge-value'}},
                            $meta,
                        );
                        const read = (await secretsSecretGet({path: key}, $meta)) as {
                            edgeKey?: string;
                        };
                        assert.equal(read.edgeKey, 'edge-value', 'secret reads from mounted engine');
                        const listed = (await secretsSecretList({path: engine}, $meta)) as {
                            keys?: string[];
                            items?: Array<{key?: string; path?: string}>;
                        };
                        assert.ok(
                            listed.keys?.includes('edge-secret'),
                            'mounted engine lists secrets',
                        );
                        assert.ok(
                            listed.items?.some(item => item.key === 'edge-secret'),
                            'items carry the key',
                        );
                    } finally {
                        await errorOf(secretsSecretRemove({path: key}, $meta));
                        await errorOf(secretsMountUnmount({mount_point: engine}, $meta));
                    }
                    return {engine};
                },
            ]),
    }),
);
