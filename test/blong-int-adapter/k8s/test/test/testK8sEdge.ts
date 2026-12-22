import {handler, type IAssert, type IMeta} from '@feasibleone/blong';

import {errorOf} from '../../../testHelpers.ts';

const namespace = 'default';

export default handler(
    ({
        lib: {group},
        handler: {
            clusterCategoryList,
            clusterResourceList,
            clusterNamespaceBogus,
            clusterWidgetFind,
            clusterCustomFind,
            clusterToken_ReviewCreate,
            clusterConfig_MapApply,
            clusterConfig_MapGet,
            clusterConfig_MapAdd,
            clusterConfig_MapRemove,
            clusterConfig_MapWatch,
            clusterConfig_MapLog,
            clusterPodLog,
        },
    }) => ({
        testK8sEdge: ({name = 'k8s edge paths'}: {name?: string}) =>
            group(name)([
                async function syntheticExplorer(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    const categories = (await clusterCategoryList({}, $meta)) as {
                        items?: Array<{category?: string}>;
                    };
                    assert.ok(
                        categories.items?.some(item => item.category === 'workloads'),
                        'categories are synthetic and include workloads',
                    );
                    const resources = (await clusterResourceList(
                        {category: 'workloads'},
                        $meta,
                    )) as {items?: Array<{resourceType?: string}>};
                    assert.ok(
                        resources.items?.some(item => item.resourceType === 'deployment'),
                        'resources for a known category include deployments',
                    );
                    const unknown = (await clusterResourceList(
                        {category: 'nope'},
                        $meta,
                    )) as {items?: unknown[]};
                    assert.deepEqual(unknown.items, [], 'unknown category yields no resources');
                    const tokenReview = (await clusterToken_ReviewCreate(
                        {
                            manifest: {
                                apiVersion: 'authentication.k8s.io/v1',
                                kind: 'TokenReview',
                                spec: {token: 'not-a-real-token'},
                            },
                        },
                        $meta,
                    )) as {status?: {authenticated?: boolean}};
                    assert.ok(
                        tokenReview && typeof tokenReview === 'object',
                        'TokenReview reaches the authentication API',
                    );
                    return {categories, resources};
                },

                async function configMapApplyGetAddRemove(
                    assert: IAssert,
                    {$meta, syntheticExplorer}: {$meta: IMeta; syntheticExplorer: Promise<unknown>},
                ) {
                    await syntheticExplorer;
                    const mapName = `blong-k8s-edge-${Date.now()}`;
                    const manifest = (data: string) => ({
                        apiVersion: 'v1',
                        kind: 'ConfigMap',
                        metadata: {name: mapName},
                        data: {value: data},
                    });
                    const created = (await clusterConfig_MapApply(
                        {namespace, manifest: manifest('first')},
                        $meta,
                    )) as {data?: {value?: string}};
                    assert.equal(created.data?.value, 'first', 'apply created the ConfigMap');
                    await clusterConfig_MapApply(
                        {namespace, manifest: manifest('second')},
                        $meta,
                    );
                    const fetched = (await clusterConfig_MapGet(
                        {namespace, name: mapName},
                        $meta,
                    )) as {data?: {value?: string}};
                    assert.equal(fetched.data?.value, 'second', 'second apply replaced it');
                    const duplicate = await errorOf(
                        clusterConfig_MapAdd(
                            {namespace, manifest: manifest('third')},
                            $meta,
                        ),
                    );
                    assert.equal(duplicate.type, 'k8s.exists', 'duplicate add maps 409');
                    const missing = await errorOf(
                        clusterConfig_MapGet({namespace, name: `${mapName}-missing`}, $meta),
                    );
                    assert.equal(missing.type, 'k8s.notFound', 'missing config map maps 404');
                    return {mapName};
                },

                async function configMapWatch(
                    assert: IAssert,
                    {
                        $meta,
                        configMapApplyGetAddRemove,
                    }: {$meta: IMeta; configMapApplyGetAddRemove: Promise<{mapName: string}>},
                ) {
                    const {mapName} = await configMapApplyGetAddRemove;
                    const manifest = (data: string) => ({
                        apiVersion: 'v1',
                        kind: 'ConfigMap',
                        metadata: {name: mapName},
                        data: {value: data},
                    });
                    try {
                    const watch = (await clusterConfig_MapWatch(
                        {
                            namespace,
                            fieldSelector: `metadata.name=${mapName}`,
                            timeout: 4000,
                        },
                        $meta,
                    )) as {
                        existing?: {items?: unknown[]};
                        events: AsyncIterable<{type?: string}>;
                    };
                    assert.ok(
                        (watch.existing?.items?.length ?? 0) >= 1,
                        'watch lists existing resources first',
                    );
                    const seen: string[] = [];
                    const consuming = (async () => {
                        for await (const event of watch.events) {
                            if (event.type) seen.push(event.type);
                            break;
                        }
                    })();
                    await new Promise(resolve => setTimeout(resolve, 200));
                    await clusterConfig_MapApply(
                        {namespace, manifest: manifest('watched-update')},
                        $meta,
                    );
                    await Promise.race([
                        consuming,
                        new Promise((_, reject) =>
                            setTimeout(() => reject(new Error('watch did not receive event')), 4000),
                        ),
                    ]);
                    assert.ok(seen.length >= 1, 'watch delivered an event');
                    return {seen};
                    } finally {
                        await errorOf(
                            clusterConfig_MapRemove({namespace, name: mapName}, $meta),
                        );
                    }
                },

                async function errorMappings(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    const missingManifest = await errorOf(
                        clusterConfig_MapApply({namespace}, $meta),
                    );
                    assert.equal(
                        missingManifest.type,
                        'k8s.missingKey',
                        'apply without a manifest names the missing key',
                    );
                    const missingName = await errorOf(
                        clusterConfig_MapGet({namespace}, $meta),
                        );
                    assert.equal(missingName.type, 'k8s.missingKey');
                    const invalidArray = await errorOf(
                        clusterConfig_MapGet([] as never, $meta),
                    );
                    assert.equal(invalidArray.type, 'k8s.invalid');
                    const wrongLog = await errorOf(
                        clusterConfig_MapLog({namespace, name: 'any'}, $meta),
                    );
                    assert.equal(wrongLog.type, 'k8s.invalid', 'log is only valid for pods');
                    const missingPodName = await errorOf(clusterPodLog({namespace}, $meta));
                    assert.equal(missingPodName.type, 'k8s.missingKey');
                    const customMissing = await errorOf(clusterCustomFind({}, $meta));
                    assert.equal(
                        customMissing.type,
                        'k8s.missingKey',
                        'custom resources require group/version/plural',
                    );
                    const noMethod = await errorOf(clusterWidgetFind({namespace}, $meta));
                    assert.equal(noMethod.type, 'k8s.noMethod');
                    const noVerb = await errorOf(clusterNamespaceBogus({name: 'default'}, $meta));
                    assert.equal(noVerb.type, 'k8s.failed');
                    assert.match(String(noVerb.message), /no verb matched/);
                    return {missingManifest, noVerb};
                },
            ]),
    }),
);
