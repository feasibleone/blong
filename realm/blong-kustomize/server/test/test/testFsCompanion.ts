import {type IAssert, handler} from '@feasibleone/blong';
import {parse} from 'yaml';

import {
    buildKustomizeTree,
    type KustomizeResource,
    SUITE_JOBS_ROLE_RULES,
} from '../../../generator.ts';
import {
    FRAMEWORK_BIN,
    FRAMEWORK_PACKAGE,
    type IDeploymentPlan,
    type IPlanOptions,
    type IRegistryView,
    planFromRegistry,
} from '../../../plan.ts';
import {grantResources} from '../../../bin/provision.ts';

const kindOf = (value: unknown): string | undefined =>
    typeof value === 'object' && value !== null ? (value as {kind?: string}).kind : undefined;

const nameOf = (value: unknown): string | undefined =>
    typeof value === 'object' && value !== null
        ? (value as {metadata?: {name?: string}}).metadata?.name
        : undefined;

const suiteDeployments = (
    tree: Map<string, KustomizeResource>,
    plan: IDeploymentPlan,
): KustomizeResource[] =>
    [...tree.entries()]
        .filter(
            ([path, value]) =>
                path.startsWith('deployments/') &&
                kindOf(value) === 'Deployment' &&
                plan.deployments.some(deployment => deployment.name === nameOf(value)),
        )
        .map(([, value]) => value);

const viewWithFs = (withFs: boolean): IRegistryView =>
    ({
        realms: withFs ? ['shop', 'marine', 'fs'] : ['shop', 'marine'],
        groups: [
            {name: 'shop.orchestrator', handlerCount: 1, layer: 'orchestrator'},
            {name: 'marine.orchestrator', handlerCount: 1, layer: 'orchestrator'},
            ...(withFs ? [{name: 'fs.orchestrator', handlerCount: 1, layer: 'orchestrator'}] : []),
        ],
        ports: [
            {id: 'shop.api', type: 'dispatch', namespace: 'shop'},
            {id: 'marine.api', type: 'dispatch', namespace: 'marine'},
            ...(withFs ? [{id: 'fs.fs', type: 'dispatch', namespace: 'fs'}] : []),
        ],
        roles: withFs
            ? {shop: 'service', marine: 'service', fs: 'companion'}
            : {shop: 'service', marine: 'service'},
    }) as IRegistryView;

const build = (withFs: boolean, watch = false): IDeploymentPlan =>
    planFromRegistry(viewWithFs(withFs), {
        suiteName: 'shop',
        frameworkImage: 'blong',
        profile: 'realm',
        portal: {ui: {realm: 'shop', host: 'ui.shop.example'}},
        nodes: ['node-a', 'node-b'],
        ...(watch ? {node: {watch: true}} : {}),
    } as IPlanOptions);

export default handler(({lib: {group}}) => ({
    testFsCompanion: () =>
        group('fs companion')([
            async function companionNamespaceReachesServicesAndIngress(assert: IAssert) {
                const plan = build(true);
                assert.equal(plan.deployments.length, 2, 'the two service realms own processes');
                for (const deployment of plan.deployments) {
                    assert.ok(
                        deployment.namespaces.includes('fs'),
                        `deployment ${deployment.name} carries the fs companion namespace`,
                    );
                }
                const tree = buildKustomizeTree(plan);
                const service = tree.get('services/fs.yaml') as KustomizeResource | undefined;
                assert.ok(service, 'the companion namespace has its own Service');
                const selector = (service as {spec?: {selector?: Record<string, string>}}).spec
                    ?.selector;
                assert.equal(
                    selector?.['blong.feasible.one/namespace-fs'],
                    'true',
                    'the fs Service selects the pods carrying the namespace label',
                );
                assert.equal(
                    selector?.['app.kubernetes.io/part-of'],
                    'shop',
                    'and only this suite',
                );
                const deployments = suiteDeployments(tree, plan);
                assert.equal(deployments.length, 2, 'both suite processes are emitted');
                for (const deployment of deployments) {
                    const pod = parse(JSON.stringify(deployment)) as {
                        spec?: {template?: {metadata?: {labels?: Record<string, string>}}};
                    };
                    assert.equal(
                        pod.spec?.template?.metadata?.labels?.['blong.feasible.one/namespace-fs'],
                        'true',
                        'each process pod carries the fs namespace label',
                    );
                }
                const ingress = [...tree.entries()]
                    .filter(
                        ([path]) =>
                            path.startsWith('ingresses/') && !path.endsWith('kustomization.yaml'),
                    )
                    .map(([, value]) => value as KustomizeResource);
                const paths = ingress.flatMap(
                    entry =>
                        (
                            entry as {
                                spec?: {
                                    rules?: Array<{
                                        http?: {
                                            paths?: Array<{
                                                path?: string;
                                                backend?: {
                                                    service?: {
                                                        name?: string;
                                                        port?: {number?: number};
                                                    };
                                                };
                                            }>;
                                        };
                                    }>;
                                };
                            }
                        ).spec?.rules?.flatMap(rule => rule.http?.paths ?? []) ?? [],
                );
                const fsPath = paths.find(entry => entry.path === '/rpc/fs');
                assert.ok(fsPath, 'the public /rpc/fs prefix is routed');
                assert.equal(fsPath.backend?.service?.name, 'fs', 'to the fs Service');
                assert.equal(fsPath.backend?.service?.port?.number, 8080, 'on port 8080');
            },

            async function realmAbsentEmitsNoFsRoute(assert: IAssert) {
                const plan = build(false);
                assert.ok(
                    plan.deployments.every(deployment => !deployment.namespaces.includes('fs')),
                    'a suite without the realm carries no fs namespace',
                );
                const tree = buildKustomizeTree(plan);
                assert.ok(!tree.has('services/fs.yaml'), 'and no fs Service');
                const ingressPaths = [...tree.entries()]
                    .filter(
                        ([path]) =>
                            path.startsWith('ingresses/') && !path.endsWith('kustomization.yaml'),
                    )
                    .flatMap(
                        ([, value]) =>
                            (
                                value as {
                                    spec?: {
                                        rules?: Array<{
                                            http?: {paths?: Array<{path?: string}>};
                                        }>;
                                    };
                                }
                            ).spec?.rules?.flatMap(rule => rule.http?.paths ?? []) ?? [],
                    );
                assert.ok(
                    !ingressPaths.some(entry => entry.path === '/rpc/fs'),
                    'and no /rpc/fs ingress rule',
                );
            },

            async function suiteContainersKeepAWritableLayer(assert: IAssert) {
                const plan = build(true);
                const tree = buildKustomizeTree(plan);
                const deployment = suiteDeployments(tree, plan)[0] as
                    | {
                          spec?: {
                              template?: {
                                  spec?: {
                                      containers?: Array<{
                                          name?: string;
                                          securityContext?: {readOnlyRootFilesystem?: boolean};
                                      }>;
                                  };
                              };
                          };
                      }
                    | undefined;
                const container = deployment?.spec?.template?.spec?.containers?.[0];
                assert.equal(
                    container?.securityContext?.readOnlyRootFilesystem,
                    undefined,
                    'the suite container keeps a writable image layer for gogo edits',
                );
            },

            async function watchedSuiteContainerMountsTheSuiteVolumeWritable(assert: IAssert) {
                const mountOf = (watch: boolean): boolean | undefined => {
                    const plan = build(true, watch);
                    const tree = buildKustomizeTree(plan);
                    const deployment = suiteDeployments(tree, plan)[0] as
                        | {
                              spec?: {
                                  template?: {
                                      spec?: {
                                          containers?: Array<{
                                              volumeMounts?: Array<{
                                                  name?: string;
                                                  readOnly?: boolean;
                                              }>;
                                          }>;
                                      };
                                  };
                              };
                          }
                        | undefined;
                    return deployment?.spec?.template?.spec?.containers?.[0]?.volumeMounts?.find(
                        mount => mount.name === 'suite',
                    )?.readOnly;
                };
                assert.equal(
                    mountOf(true),
                    false,
                    'watch mode mounts the suite artifact volume writable for fs edits',
                );
                assert.equal(
                    mountOf(false),
                    true,
                    'a deployment without watch keeps the artifact read-only',
                );
            },

            async function prometheusGrantIsWrittenOnlyWhenTheServiceIsOptedIn(
                assert: IAssert,
            ) {
                const without = grantResources('tenant', ['shop'], 'suite');
                assert.equal(
                    'grants/prometheus-pod-discovery.yaml' in without,
                    false,
                    'a declaration without the service gets no cluster pod-read grant',
                );
                const withPrometheus = grantResources('tenant', ['shop'], 'suite', {
                    namespace: 'shop-services',
                });
                const role = withPrometheus['grants/prometheus-pod-discovery.yaml'] ?? '';
                const binding =
                    withPrometheus['grants/prometheus-pod-discovery-binding.yaml'] ?? '';
                assert.match(role, /kind: ClusterRole/, 'the grant is a cluster-scoped role');
                assert.match(role, /resources: \[pods\]/, 'reading pods across namespaces');
                assert.match(role, /verbs: \[get, list, watch\]/, 'for Kubernetes SD');
                assert.match(
                    binding,
                    /namespace: shop-services/,
                    'bound to the suite identity in the services namespace',
                );
            },

            async function suiteRoleGrantsPodProxyAndProvisionWritesIt(assert: IAssert) {
                const rule = SUITE_JOBS_ROLE_RULES.find(entry =>
                    entry.resources.includes('pods/proxy'),
                );
                assert.ok(rule, 'the suite role rules include pods/proxy');
                assert.deepEqual(rule?.apiGroups, [''], 'in the core API group');
                for (const verb of ['get', 'create', 'delete']) {
                    assert.ok(rule?.verbs.includes(verb), `the rule carries the ${verb} verb`);
                }
                const rendered = grantResources('tenant', ['shop'], 'suite');
                const role = rendered['grants/jobs-role.yaml'] ?? '';
                assert.match(
                    role,
                    /resources: \[pods\/proxy\]/,
                    'the provisioned Role writes the rule',
                );
                assert.match(role, /verbs: \[get, create, delete\]/, 'with its verbs');
                assert.ok(
                    FRAMEWORK_BIN.startsWith(FRAMEWORK_PACKAGE),
                    'the framework package path is the documented default root',
                );
                assert.equal(
                    FRAMEWORK_PACKAGE,
                    '/opt/blong/common/deploy/core/blong-gogo',
                    'and matches fs.roots.gogo',
                );
            },
        ]),
}));
