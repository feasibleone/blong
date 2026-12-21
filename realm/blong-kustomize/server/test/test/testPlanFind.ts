import {type IAssert, type IMeta, handler} from '@feasibleone/blong';
import type {
    IDeploymentPlan,
    IPlanOptions,
    IRegistryView,
    IResolvedPortalMap,
} from '../../../plan.ts';
import {
    ASSET_DEPLOYMENT,
    planFromRegistry,
    planOptionsFromSpec,
    planOptionsOf,
    registryView,
    resolveNodes,
} from '../../../plan.ts';
import {buildKustomizeTree} from '../../../generator.ts';

/**
 * The nodes the plan is derived for.
 *
 * A `nodeLocal` volume is one directory per node, so a plan without nodes is a plan whose tree cannot
 * be written — and a unit test has no cluster to ask (@@D-470).
 */
const NODES = ['node-a', 'node-b'];

/**
 * server/test/test/testPlanFind.ts — the plan derived from the loaded registry.
 *
 * This is the half of the realm that needs no cluster: `kustomize.plan.find` reads the
 * registry the process already loaded and says what the suite looks like as Kubernetes
 * objects. The assertions are the realm's contract with a deployment — a namespace, at
 * least one process, a Service for every orchestrator namespace, and the operator's
 * identity present but its Deployment off until asked for.
 *
 * Registered as the `test.plan.find` group (`integration.watch.test` in `index.ts`).
 */
export default handler(({lib: {group}, handler: {kustomizePlanFind}}) => ({
    testPlanFind: ({name = 'plan find'}: {name?: string} = {}) =>
        group(name)([
            async function planDescribesTheSuite(assert: IAssert, {$meta}: {$meta: IMeta}) {
                const plan = (await kustomizePlanFind({nodes: NODES}, $meta)) as IDeploymentPlan;

                assert.ok(plan.suite?.name, 'the plan names the suite');
                assert.ok(plan.suite?.namespace, 'the plan names a namespace to deploy into');
                assert.ok(
                    plan.deployments.length > 0,
                    'the plan places the loaded realms in at least one process',
                );
                assert.ok(
                    plan.deployments.every(deployment => deployment.replicas > 0),
                    'every process asks for at least one replica',
                );
                assert.ok(
                    plan.deployments.every(
                        deployment =>
                            deployment.resources?.requests?.cpu &&
                            deployment.resources?.limits?.cpu &&
                            deployment.resources?.limits?.memory,
                    ),
                    'and every process is sized in both directions, so neither a BestEffort ' +
                        'container nor an unlimited CPU limit reaches the cluster',
                );
                assert.ok(
                    plan.services.some(service => service.name === 'kustomize'),
                    'the realm own orchestrator namespace gets a Service',
                );
                assert.ok(
                    !plan.services.some(service => service.name === 'srv'),
                    'while a companion realm owns no Service of its own — a role no suite states, ' +
                        'because the realm that is repeated by every process declares it (D-433)',
                );
                return plan;
            },

            async function aRealmDeclaresItsOwnRole(assert: IAssert) {
                // What each realm *is* in a deployment used to be the suite's answer, which meant the
                // suite had to know about realms it does not own and had to spell one realm twice when
                // it was loaded under two names. The realm answers now, in its own `server.ts` config:
                // the loader records it per realm and `describe` publishes it (@@D-437).
                const view = registryView({
                    describe: () => ({
                        realms: ['srv', 'core', 'blong'],
                        ports: ['marine.payment'],
                        groups: [],
                        folders: [],
                        files: [],
                        layerFiles: [],
                        realmConfig: {
                            srv: {k8s: {k8sRealmRole: 'companion'}},
                            core: {
                                // A host beside a role that is not attached: the field is there, and
                                // nothing may read it — an attachment is what makes a host mean
                                // something (@@D-833).
                                k8s: {k8sRealmRole: 'both', k8sRealmAttachedTo: 'srv'},
                            },
                            blong: {
                                k8s: {
                                    k8sRealmRole: 'attached',
                                    k8sRealmAttachedTo: 'core',
                                    k8sNeeds: ['srv'],
                                },
                            },
                        },
                    }),
                });

                assert.deepEqual(
                    view.roles,
                    {srv: 'companion', core: 'both', blong: 'attached'},
                    'each realm is what its own config says it is',
                );
                assert.deepEqual(
                    view.attachedTo,
                    {blong: 'core'},
                    'and an attached realm carries the realm it rides with, while a host declared ' +
                        'beside any other role is not read',
                );
                assert.deepEqual(
                    view.needs,
                    {blong: ['srv']},
                    'while a realm that named what it needs is read beside its role',
                );
                assert.equal(
                    view.roles.marine,
                    undefined,
                    'a realm that says nothing keeps the default of a service of its own,',
                );
                assert.equal(
                    view.roles.payment,
                    undefined,
                    'and a realm name that only appears as a port namespace is not a declaration',
                );
            },

            async function theOperatorIsAnotherTree(
                assert: IAssert,
                {planDescribesTheSuite}: {planDescribesTheSuite: Promise<IDeploymentPlan>},
            ) {
                // A suite tree carries the operator's *bindings* and its own CR; the operator itself,
                // and the CRD, come from that one tree a cluster is given once (Phase 15 A). So what a
                // plan says about the operator is its replicas and interval — never "is it emitted".
                const resolved = await planDescribesTheSuite;
                assert.equal(
                    resolved.operator?.replicas,
                    1,
                    'the operator asks for a single replica by default',
                );
                assert.equal(resolved.install, false, 'and a suite plan is not an install tree');
            },

            async function planIsDeterministic(assert: IAssert, {$meta}: {$meta: IMeta}) {
                const first = (await kustomizePlanFind({nodes: NODES}, $meta)) as IDeploymentPlan;
                const second = (await kustomizePlanFind({nodes: NODES}, $meta)) as IDeploymentPlan;
                assert.equal(
                    JSON.stringify(first),
                    JSON.stringify(second),
                    'two reads of the same registry produce the same plan',
                );
                // Pinned, not just compared with itself: the shape of a plan is what a
                // deployment is built from, so a field that appears, disappears or changes
                // meaning should fail here rather than in a cluster. Guarded, because the dev
                // server's watch runner executes these same groups without a snapshot context
                // .
                //
                // The suite's own version is the one field that is *not* pinned by value: it is the
                // manifest of the suite the registry answers for, and that suite releases — a bump
                // of `suite/blong-suite` would move this snapshot for a reason that has nothing to
                // do with the plan's shape. The shape is pinned with the field held to a token, and
                // the version is asserted as the fact it is, below.
                //
                // The same holds for each serving realm's package version: `realmPkg` and each
                // `apiDocs[].docVersion` come from independently released realm manifests, so the
                // snapshot pins their presence and keys with the version values held to a token;
                // `theApiDocsInventoryNamesServingRealmVersions` asserts the real values.
                assert.equal(
                    typeof first.suite.version,
                    'string',
                    "the plan carries the suite's own version",
                );
                const realmVersion = '<realm version>';
                const masked: IDeploymentPlan = {
                    ...first,
                    suite: {...first.suite, version: '<suite version>'},
                    ...(first.realmPkg && {
                        realmPkg: Object.fromEntries(
                            Object.entries(first.realmPkg).map(([name, pkg]) => [
                                name,
                                pkg.version === undefined ? pkg : {...pkg, version: realmVersion},
                            ]),
                        ),
                    }),
                    ...(first.apiDocs && {
                        apiDocs: first.apiDocs.map(entry =>
                            entry.docVersion === undefined
                                ? entry
                                : {...entry, docVersion: realmVersion},
                        ),
                    }),
                };
                if (typeof assert.snapshot === 'function') assert.snapshot(masked, 'plan');
            },

            async function prometheusScrapeDefaultsOnAndCanBeOptedOut(assert: IAssert) {
                // Prometheus discovers pods by annotation, so every process Deployment carries the
                // scrape contract by default and a declaration can opt out through the CR
                // (`@@D-1459` @@D-1461). The CRD has to declare the field, because the API server
                // prunes a spec field the schema does not know.
                assert.deepEqual(
                    planOptionsFromSpec({prometheus: {scrape: false}}).prometheus,
                    {scrape: false},
                    'the CR carries the opt-out into the plan options',
                );
                assert.deepEqual(
                    planOptionsOf({suite: {name: 'x'}, prometheus: {scrape: false}}).prometheus,
                    {scrape: false},
                    'and so does the realm configuration',
                );
                const view = {
                    realms: ['srv'],
                    groups: [{name: 'srv.orchestrator', handlerCount: 1, layer: 'orchestrator'}],
                    ports: [{id: 'srv.subject', type: 'dispatch', namespace: 'srv'}],
                    roles: {},
                } as IRegistryView;
                const base = {suiteName: 'demo', frameworkImage: 'image', nodes: ['node-a', 'node-b']};
                const byDefault = planFromRegistry(view, base);
                assert.deepEqual(
                    byDefault.prometheus,
                    {scrape: true},
                    'scraping is on by default',
                );
                assert.equal(
                    byDefault.prometheusRequest,
                    undefined,
                    'and a plan that named no field carries no request to the CR',
                );
                const optedOut = planFromRegistry(view, {...base, prometheus: {scrape: false}});
                assert.deepEqual(optedOut.prometheus, {scrape: false}, 'false turns scraping off');
                assert.deepEqual(
                    optedOut.prometheusRequest,
                    {scrape: false},
                    'with the request kept for the generated CR',
                );
                const install = buildKustomizeTree(
                    planFromRegistry(view, {...base, install: true, crd: true}),
                );
                const crd = install.get('crd/blongdeployment-crd.yaml') as {
                    spec?: {versions?: Array<{schema?: {openAPIV3Schema?: unknown}}>};
                };
                const schema = crd.spec?.versions?.[0]?.schema?.openAPIV3Schema as {
                    properties?: {
                        spec?: {
                            properties?: {
                                prometheus?: {
                                    properties?: {scrape?: {type?: string; default?: boolean}};
                                };
                            };
                        };
                    };
                };
                const scrape = schema.properties?.spec?.properties?.prometheus?.properties?.scrape;
                assert.equal(scrape?.type, 'boolean', 'the CRD declares spec.prometheus.scrape');
                assert.equal(scrape?.default, true, 'as a boolean defaulting to true');
            },

            async function aCrOverridesOnlyWhatItNames(assert: IAssert) {
                // The CR-driven plan : a `BlongDeployment` carries inputs, and the fields
                // it leaves out have to stay with the config rather than falling to a default,
                // or a CR that mentions its volume would quietly undo a suite's choice. The suite's
                // *name* is the exception, and not through this mapping: it is the CR's own
                // `metadata.name`, which the operator reads off the object (Q4).
                const options = planOptionsFromSpec({profile: 'group'});
                assert.equal(options.profile, 'group', 'a granularity in the CR reaches the plan');
                assert.equal(
                    Object.prototype.hasOwnProperty.call(options, 'suiteName'),
                    false,
                    'while the name is never asked of the spec',
                );
                assert.equal(
                    Object.prototype.hasOwnProperty.call(options, 'frameworkImage'),
                    false,
                    'a field the CR does not name is left to the config',
                );
                assert.deepEqual(planOptionsFromSpec(), {}, 'an empty spec asks for nothing');
            },

            async function aRealmSizesItsOwnProcess(assert: IAssert) {
                // A realm that knows what its process needs says so in the port it contributes, and
                // the contribution is merged over the default rather than replacing it: a realm that
                // raises the memory limit has no opinion about the CPU request, and losing the default
                // because one field was named is the mistake this asserts against.
                const view = {
                    realms: ['srv', 'marine'],
                    groups: [
                        {name: 'srv.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                        {name: 'marine.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                    ],
                    ports: [
                        {id: 'srv.subject', type: 'dispatch', namespace: 'srv'},
                        {
                            id: 'marine.payment',
                            type: 'dispatch',
                            namespace: 'marine',
                            k8s: {
                                k8sResources: {
                                    requests: {memory: '256Mi'},
                                    limits: {memory: '2Gi'},
                                },
                            },
                        },
                    ],
                    roles: {},
                } as IRegistryView;
                const plan = planFromRegistry(view, {suiteName: 'demo', frameworkImage: 'image'});
                const of = (name: string) =>
                    plan.deployments.find(deployment => deployment.name === name);
                assert.deepEqual(
                    of('marine')?.resources,
                    {requests: {cpu: '50m', memory: '256Mi'}, limits: {cpu: '1', memory: '2Gi'}},
                    'the realm that named its needs keeps the default it did not name',
                );
                assert.deepEqual(
                    of('srv')?.resources,
                    {requests: {cpu: '50m', memory: '128Mi'}, limits: {cpu: '1', memory: '512Mi'}},
                    'and a realm that named nothing is sized by the default alone',
                );
            },

            async function aRealmContributesItsOwnAddress(assert: IAssert) {
                // A port a realm contributes is a contract with the other processes of the
                // deployment: something dials it. The name it is dialled at is the realm's, in every
                // profile — a namespace publishes a Service only when a *dispatch* port owns it, and
                // a monolith names its one Deployment after the suite, so without this the only
                // name for the port would be a suite's (@@D-951).
                const view = {
                    realms: ['srv', 'recorder'],
                    groups: [
                        {name: 'srv.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                        {name: 'recorder.adapter', handlerCount: 1, layer: 'adapter'},
                    ],
                    ports: [
                        {id: 'srv.subject', type: 'dispatch', namespace: 'srv'},
                        {
                            id: 'recorder.log',
                            type: 'adapter',
                            namespace: 'recorder',
                            k8s: {k8sPorts: {recorderUdp: {port: 9999, protocol: 'UDP'}}},
                        },
                    ],
                    roles: {},
                } as IRegistryView;
                const plan = planFromRegistry(view, {
                    suiteName: 'demo',
                    frameworkImage: 'image',
                    profile: 'monolith',
                });
                assert.deepEqual(
                    plan.deployments[0].ports,
                    [{name: 'recorder-udp', port: 9999, protocol: 'UDP'}],
                    'the process opens the port the realm contributed',
                );
                assert.deepEqual(
                    plan.services.find(service => service.name === 'recorder'),
                    {
                        name: 'recorder',
                        namespace: 'demo',
                        deployment: 'demo',
                        ports: [{name: 'recorder-udp', port: 9999, protocol: 'UDP'}],
                    },
                    'and the realm is reached at its own name, not the monolith Deployment',
                );
                assert.deepEqual(
                    plan.services.find(service => service.name === 'srv')?.ports,
                    [],
                    'while a Service publishes only the ports its own realm contributed',
                );
                assert.equal(
                    plan.services.some(service => service.name === 'demo'),
                    false,
                    'and the process is not a second name for a port a realm already publishes',
                );
            },

            async function aDeploymentDecidesAboutARealm(assert: IAssert) {
                // A realm declares what it *can* be; whether this deployment runs it is the
                // deployment's decision, and one switch has to reach every answer that follows from
                // a realm being there — the process, the layer flags it would carry, and the Service
                // its namespace or its ports would publish. A name nothing loads is refused, because
                // a switch that silently switches nothing is a deployment that believes it left a
                // realm out (@@D-951).
                const view = {
                    realms: ['srv', 'recorder'],
                    groups: [
                        {name: 'srv.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                        {name: 'recorder.adapter', handlerCount: 1, layer: 'adapter'},
                    ],
                    ports: [
                        {id: 'srv.subject', type: 'dispatch', namespace: 'srv'},
                        {
                            id: 'recorder.log',
                            type: 'adapter',
                            namespace: 'recorder',
                            k8s: {k8sPorts: {recorderUdp: {port: 9999, protocol: 'UDP'}}},
                        },
                    ],
                    roles: {},
                } as IRegistryView;
                const off = planFromRegistry(view, {
                    suiteName: 'demo',
                    frameworkImage: 'image',
                    realms: {recorder: {enabled: false}},
                });
                assert.deepEqual(
                    off.deployments.map(deployment => deployment.name),
                    ['srv'],
                    'a realm the deployment leaves out reaches no process',
                );
                assert.ok(
                    off.deployments.every(
                        deployment => !deployment.layers.includes('recorder.adapter'),
                    ),
                    'and no process is started with its layer flags',
                );
                assert.ok(
                    !off.services.some(service => service.name === 'recorder'),
                    'nor does it publish the address its port would have made',
                );

                // On, a realm its own declaration keeps out of every tree is given a process: a
                // deployment that asks for a realm is asking for the process that serves it.
                const on = planFromRegistry({...view, roles: {recorder: 'none'}} as IRegistryView, {
                    suiteName: 'demo',
                    frameworkImage: 'image',
                    realms: {recorder: {enabled: true}},
                });
                assert.ok(
                    on.deployments.some(deployment => deployment.name === 'recorder'),
                    'a realm asked for becomes a process the realm profile names after it',
                );

                assert.throws(
                    () =>
                        planFromRegistry(view, {
                            suiteName: 'demo',
                            frameworkImage: 'image',
                            realms: {payment: {enabled: false}},
                        }),
                    /does not load/,
                    'a switch naming a realm the suite does not load is a typo, and is refused',
                );
            },

            async function theSuiteVersionIsItsOwnManifest(assert: IAssert) {
                // A suite's version is a fact about the package it lives in, so the loader reads it
                // from the manifest beside the entry and the planner takes it from the registry: a
                // release bumps `package.json`, and no deployment block repeats the number. The
                // fallback the generator keeps is no substitute — it asks the *generator's* package,
                // which belongs to the kustomize realm and answers for every tree it writes.
                const view = {
                    realms: ['srv'],
                    groups: [{name: 'srv.orchestrator', handlerCount: 1, layer: 'orchestrator'}],
                    ports: [{id: 'srv.subject', type: 'dispatch', namespace: 'srv'}],
                    roles: {},
                    pkg: {name: '@feasibleone/demo', version: '9.9.9'},
                } as IRegistryView;
                assert.equal(
                    planFromRegistry(view, {suiteName: 'demo', frameworkImage: 'image'}).suite
                        .version,
                    '9.9.9',
                    'the loaded package answers when the config names no version',
                );
                assert.equal(
                    planFromRegistry(view, {
                        suiteName: 'demo',
                        frameworkImage: 'image',
                        suiteVersion: '1.2.3',
                    }).suite.version,
                    '1.2.3',
                    'while a version the config does name wins',
                );
            },

            async function anInstallIgnoresASuiteAddress(assert: IAssert) {
                // The configuration that names the operator's address is one file, and the same file
                // names the addresses of the suites it serves. The install tree is the operator's own,
                // so a portal request beside its own address must not render a second one for the
                // operator's process @@D-645.
                const view = {
                    realms: ['srv'],
                    groups: [{name: 'srv.orchestrator', handlerCount: 1, layer: 'orchestrator'}],
                    ports: [{id: 'srv.subject', type: 'dispatch', namespace: 'srv'}],
                    roles: {},
                } as IRegistryView;
                const portal = {web: {host: 'page.example.test'}};
                assert.deepEqual(
                    planFromRegistry(view, {
                        suiteName: 'demo',
                        frameworkImage: 'image',
                        install: true,
                        portal,
                    }).portal,
                    {},
                    'an install publishes no portal a shared configuration names',
                );
                assert.equal(
                    planFromRegistry(view, {
                        suiteName: 'demo',
                        frameworkImage: 'image',
                        portal,
                    }).portal.web?.host,
                    'page.example.test',
                    'while a suite keeps the address its own plan was given',
                );
            },

            async function theProfileDecidesTheSplit(assert: IAssert) {
                // The profile _is_ the split, and the names it produces are the contract a
                // kustomize overlay targets (Phase 15 C), so each one is spelled out here rather
                // than inferred from a count. The view is synthetic on purpose: the question is
                // what the planner does with a shape, not what this suite happens to load.
                const view = {
                    realms: ['srv', 'marine'],
                    groups: [
                        {name: 'srv.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                        {name: 'marine.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                    ],
                    ports: [
                        {id: 'srv.subject', type: 'dispatch', namespace: ['srv', 'srv-admin']},
                        {id: 'marine.payment', type: 'dispatch', namespace: 'marine'},
                    ],
                    roles: {},
                } as IRegistryView;
                const names = (options: Partial<IPlanOptions>): string[] =>
                    planFromRegistry(view, {
                        suiteName: 'demo',
                        frameworkImage: 'image',
                        ...options,
                    }).deployments.map(deployment => deployment.name);

                assert.deepEqual(
                    names({}),
                    ['srv', 'marine'],
                    'realm, the default, names each process after its realm',
                );
                assert.deepEqual(
                    names({profile: 'monolith'}),
                    ['demo'],
                    'monolith puts every realm in the one suite process',
                );
                assert.deepEqual(
                    names({profile: 'namespace'}),
                    ['srv', 'srv-admin', 'marine'],
                    'namespace splits by the namespace a realm answers in, finest first',
                );
                assert.deepEqual(
                    names({profile: 'group', groups: {platform: ['srv.orchestrator']}}),
                    ['platform'],
                    'group takes the map it is given, and only that',
                );
                assert.throws(
                    () => names({profile: 'layer' as never}),
                    /unknown deployment profile/,
                    'a profile the realm does not know is refused, not deployed as monolith',
                );
            },

            async function theRoleDecidesParticipation(assert: IAssert) {
                // A realm's role decides what it *is* in a deployment , and the namespace rule
                // is what follows from it: a companion is carried by every process and owns no
                // Service, a `both` realm is carried everywhere and owns one, and `none` is dropped
                // before any profile groups anything.
                //
                // The shared subject port is the case that shows why a companion contributes no
                // namespace: it names none of its own, because the realm that carries it declares
                // which namespace its models answer in (`orchestrator/subject/init.ts`) — while a
                // port that *did* name `subject` had `unservedNamespaces` publish a Service under
                // that name in every suite, pointing at every process (@@F-413's neighbourhood).
                const view = {
                    realms: ['srv', 'core', 'marine'],
                    groups: [
                        {name: 'srv.adapter', handlerCount: 1, layer: 'adapter'},
                        {name: 'core.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                        {name: 'marine.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                    ],
                    ports: [
                        {id: 'srv.subject', type: 'dispatch'},
                        {id: 'core.subject', type: 'dispatch', namespace: 'core'},
                        {id: 'marine.payment', type: 'dispatch', namespace: 'marine'},
                    ],
                    roles: {srv: 'companion', core: 'both'},
                } as IRegistryView;
                const plan = planFromRegistry(view, {suiteName: 'demo', frameworkImage: 'image'});

                assert.deepEqual(
                    plan.deployments.map(deployment => deployment.name).sort(),
                    ['core', 'marine'],
                    'only a deployable realm gets a process of its own',
                );
                const marine = plan.deployments.find(deployment => deployment.name === 'marine');
                assert.ok(marine, 'the service realm has a process');
                assert.deepEqual(
                    marine?.layers,
                    ['marine.orchestrator', 'srv.adapter', 'core.orchestrator'],
                    'a service realm carries the companions beside its own layers, realm included',
                );
                assert.deepEqual(
                    marine?.namespaces,
                    ['marine', 'core'],
                    'and its active namespaces are the ones its ports name for it',
                );
                assert.deepEqual(
                    plan.services.map(service => `${service.name}:${service.deployment}`).sort(),
                    ['core:core', 'marine:marine'],
                    'a companion owns no Service, and both owns its own',
                );
            },

            async function anAttachedRealmRidesAnotherRealmsProcess(assert: IAssert) {
                // A namespace can be answered without a process of its own: `blong`'s six reads are
                // what the Observe pages draw on, and a fifth pod for them is a process to pay for
                // and a Service to keep in step. `attached` says whose process it borrows (@@D-833),
                // and the host is found by the selectors rather than by the deployment's name — which
                // is why the monolith needs no case of its own, and why the realm's namespace reaches
                // a Service without one being named after a deployment.
                const view = {
                    realms: ['srv', 'core', 'blong'],
                    groups: [
                        {name: 'srv.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                        {name: 'core.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                        {name: 'blong.adapter', handlerCount: 1, layer: 'adapter'},
                        {name: 'blong.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                    ],
                    ports: [
                        {id: 'srv.subject', type: 'dispatch'},
                        {id: 'core.subject', type: 'dispatch', namespace: 'core'},
                        {id: 'blong.blong', type: 'dispatch', namespace: 'blong'},
                    ],
                    roles: {srv: 'companion', core: 'both', blong: 'attached'},
                    attachedTo: {blong: 'core'},
                } as IRegistryView;
                const build = (options: Partial<IPlanOptions> = {}): IDeploymentPlan =>
                    planFromRegistry(view, {
                        suiteName: 'demo',
                        frameworkImage: 'image',
                        ...options,
                    });

                const plan = build();
                const [core] = plan.deployments;
                assert.deepEqual(
                    plan.deployments.map(deployment => deployment.name),
                    ['core'],
                    'the attached realm has no process of its own',
                );
                assert.ok(
                    core?.layers.includes('blong.orchestrator'),
                    'the process that carries core activates its layers, so its methods are served',
                );
                assert.deepEqual(
                    core?.namespaces,
                    ['core', 'blong'],
                    'and that process answers its namespace, which is what a Service selects',
                );
                assert.deepEqual(
                    plan.services.map(service => `${service.name}:${service.deployment}`),
                    ['core:core'],
                    'while the namespace itself publishes no realm Service: nobody is named after it',
                );

                const monolith = build({profile: 'monolith'});
                assert.ok(
                    monolith.deployments[0]?.layers.includes('blong.orchestrator'),
                    'the monolith carries it too, without a case of its own: its one process ' +
                        'carries core',
                );

                const grouped = build({
                    profile: 'group',
                    groups: {platform: ['srv.orchestrator']},
                });
                assert.ok(
                    grouped.deployments.every(deployment =>
                        deployment.layers.includes('blong.orchestrator'),
                    ),
                    'a profile that gives the host no process carries it everywhere rather than ' +
                        'dropping a namespace the browser draws pages for',
                );

                const none = planFromRegistry(
                    {...view, roles: {...view.roles, blong: 'none'}, attachedTo: {}},
                    {suiteName: 'demo', frameworkImage: 'image'},
                );
                assert.deepEqual(
                    none.deployments.map(deployment => deployment.name),
                    ['core'],
                    'configuration still decides, and a realm that is not attached adds no layer',
                );
                assert.equal(
                    none.deployments[0]?.layers.some(layer => layer.startsWith('blong.')),
                    false,
                    'so nothing of it reaches a process',
                );

                const own = planFromRegistry(
                    {...view, roles: {...view.roles, blong: 'service'}},
                    {suiteName: 'demo', frameworkImage: 'image'},
                );
                assert.deepEqual(
                    own.deployments.map(deployment => deployment.name).sort(),
                    ['blong', 'core'],
                    'a realm that asks for a process of its own gets one, which is the other ' +
                        'configuration that says something else',
                );
            },

            async function aSharedOrchestratorDoesNotOwnItsNamespaces(assert: IAssert) {
                // The shape blong-suite actually produces : the framework realm's subject
                // orchestrator is the *only* dispatch port, and it declares the namespaces of the
                // realms it carries — `server.subject` declares `subject` and `access`. Reading the
                // owner off that port pointed the `access` Service at the `server` deployment, so the
                // namespace decides instead: a namespace named after a deployable realm belongs to
                // it, and one that only companions declare publishes nothing.
                const view = {
                    realms: ['server', 'core', 'access'],
                    groups: [
                        {name: 'server.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                        {name: 'core.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                        {name: 'access.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                    ],
                    ports: [
                        {id: 'server.subject', type: 'dispatch', namespace: ['subject', 'access']},
                    ],
                    roles: {server: 'companion', core: 'both', access: 'both'},
                } as IRegistryView;
                const plan = planFromRegistry(view, {suiteName: 'demo', frameworkImage: 'image'});

                assert.deepEqual(
                    plan.services.map(service => `${service.name}:${service.deployment}`),
                    ['access:access'],
                    'the realm that owns the namespace owns the Service, and a shared one owns none',
                );
                assert.deepEqual(
                    plan.deployments.map(deployment => deployment.name).sort(),
                    ['access', 'core'],
                    'the companion that declares the namespaces gets no process of its own',
                );
                assert.deepEqual(
                    plan.deployments.find(deployment => deployment.name === 'access')?.layers,
                    ['access.orchestrator', 'server.orchestrator', 'core.orchestrator'],
                    'and every process lists the selectors it activates, realm prefix included',
                );
            },
            async function anExternalServiceIsKeyedByItsName(assert: IAssert) {
                // The declaration is a map and the plan is a list, and this is where the two meet. A
                // collection in configuration is a map because two sources — a suite's own config and
                // the tenant's CR — each add an entry without knowing about the other, and the merge
                // combines two arrays by position, which pairs one entry's name with another's ports.
                // The alias *is* the name the suite resolves, so the resolved entry has one spelling
                // of it rather than two that can disagree .
                const view = {
                    realms: ['marine'],
                    groups: [{name: 'marine.orchestrator', handlerCount: 1, layer: 'orchestrator'}],
                    ports: [{id: 'marine.payment', type: 'dispatch', namespace: 'marine'}],
                    roles: {},
                } as IRegistryView;
                const plan = planFromRegistry(view, {
                    suiteName: 'demo',
                    frameworkImage: 'image',
                    externalServices: {
                        db: {
                            externalName: 'mysql.backends.svc.cluster.local',
                            ports: [{name: 'mysql', port: 3306}],
                        },
                        cache: {externalName: 'redis.backends.svc.cluster.local'},
                    },
                });

                assert.deepEqual(
                    plan.externalServices.map(service => service.name),
                    ['db', 'cache'],
                    'each entry reaches the plan under the name it was declared by',
                );
                assert.deepEqual(
                    plan.externalServices.find(service => service.name === 'db'),
                    {
                        name: 'db',
                        externalName: 'mysql.backends.svc.cluster.local',
                        ports: [{name: 'mysql', port: 3306}],
                    },
                    'with its own fields, and no second copy of the name inside it',
                );
                assert.deepEqual(
                    planFromRegistry(view, {suiteName: 'demo', frameworkImage: 'image'})
                        .externalServices,
                    [],
                    'and a suite that declares none has none, which is ordinary',
                );
            },

            async function anExternalServiceItCannotMeanIsRefused(assert: IAssert) {
                // A CR is data from outside this process, and a shape the plan cannot read used to be
                // carried all the way into the tree: a stale CR that still held the list form resolved
                // to an entry called `0` with no `externalName`, and the apply failed with
                // `Missing key value for ?key?` — a message that named neither the field nor the CR
                // (@@F-403). The declaration is checked where it is read, so the failure says which
                // field, and what it should be.
                const view = {
                    realms: ['marine'],
                    groups: [{name: 'marine.orchestrator', handlerCount: 1, layer: 'orchestrator'}],
                    ports: [{id: 'marine.payment', type: 'dispatch', namespace: 'marine'}],
                    roles: {},
                } as IRegistryView;
                const refuse = (externalServices: unknown): string => {
                    try {
                        planFromRegistry(view, {
                            suiteName: 'demo',
                            frameworkImage: 'image',
                            externalServices,
                        } as never);
                    } catch (error) {
                        return (error as Error).message;
                    }
                    return '';
                };

                assert.match(
                    refuse([{name: 'db', externalName: 'mysql.backends.svc.cluster.local'}]),
                    /externalServices is a list, but it is a map keyed by the name/,
                    'the list form an older CR carried is refused, naming the field',
                );
                assert.match(
                    refuse({db: {ports: [{port: 3306}]}}),
                    /the external service "db" declares no externalName/,
                    'an entry with nothing to point at is refused, naming the service',
                );
                assert.match(
                    refuse({'': {externalName: 'mysql.backends.svc.cluster.local'}}),
                    /an external service declares no name/,
                    'and so is one whose key names nothing, because the key is the name',
                );
                assert.match(
                    refuse('db'),
                    /externalServices is a string/,
                    'while anything that is not a map says what it found instead',
                );
                assert.deepEqual(
                    planFromRegistry(view, {
                        suiteName: 'demo',
                        frameworkImage: 'image',
                        externalServices: {db: {externalName: 'mysql.backends.svc.cluster.local'}},
                    }).externalServices,
                    [{name: 'db', externalName: 'mysql.backends.svc.cluster.local'}],
                    'and the map is the one shape that is read',
                );
            },

            async function aCollectionIsMergedByName(assert: IAssert) {
                // The other half: `externalServices` was the collection a tenant's CR and a
                // suite's config both declare, and these are the ones a *realm* declares beside the
                // suite's. Keyed by the name each entry carries, so the two sources combine — a realm
                // adds an entry the suite never named, and one that names an entry the suite declared
                // adds its own fields to it instead of writing a second object of the same name. A list
                // could only concatenate, which is two Secrets called `shop-db` by the time the tree is
                // built .
                const view = {
                    realms: ['shop'],
                    groups: [{name: 'shop.orchestrator', handlerCount: 1, layer: 'orchestrator'}],
                    ports: [
                        {
                            id: 'shop.api',
                            type: 'dispatch',
                            namespace: 'shop',
                            k8s: {
                                k8sSecrets: {'shop-db': {literals: [{key: 'mode', value: 'live'}]}},
                                k8sAssets: {'shop-ui': {files: ['ui/index.html']}},
                                k8sPorts: {http: {port: 8080}},
                            },
                        },
                        {
                            id: 'shop.session',
                            type: 'dispatch',
                            namespace: 'shop',
                            k8s: {
                                k8sSecrets: {'shop-session': {envs: ['session.env']}},
                                k8sPorts: {http: {containerPort: 8081}, metrics: {port: 9090}},
                            },
                        },
                    ],
                    roles: {},
                } as IRegistryView;
                const plan = planFromRegistry(view, {
                    suiteName: 'demo',
                    frameworkImage: 'image',
                    secrets: {'shop-db': {envs: ['shop-db.env']}},
                });

                assert.deepEqual(
                    plan.secrets,
                    [
                        {
                            name: 'shop-db',
                            envs: ['shop-db.env'],
                            literals: [{key: 'mode', value: 'live'}],
                        },
                        {name: 'shop-session', envs: ['session.env']},
                    ],
                    'the suite entry and the realm entry merge under one name, beside the realm-only one',
                );
                assert.deepEqual(
                    plan.assets,
                    [{name: 'shop-ui', files: ['ui/index.html']}],
                    'and a collection only a realm declares arrives the same way',
                );
                assert.deepEqual(
                    plan.deployments[0]?.ports,
                    [
                        {name: 'http', port: 8080, containerPort: 8081},
                        {name: 'metrics', port: 9090},
                    ],
                    'while two realms of one process naming one port is one port, not two',
                );
                assert.deepEqual(
                    planFromRegistry(
                        {...view, ports: [{id: 'shop.api', type: 'dispatch', namespace: 'shop'}]},
                        {suiteName: 'demo', frameworkImage: 'image'},
                    ).secrets,
                    [],
                    'and a suite that declares none, whose realms contribute none, has none',
                );
            },

            async function aCompanionsCredentialsReachTheProcess(assert: IAssert) {
                // The blob store is a companion (`@@D-845`): it owns no process, so what its port
                // contributes is the *reference* a deployment's Secret fills — the Secret itself is the
                // suite's, because the file the credential lives in is the deployment's (`@@D-839`).
                // The pair has to hold together: an env pointing at a name nobody declared is a
                // process that boots without a key, and a Secret nobody reads is a file nothing uses.
                const view = {
                    realms: ['shop', 'blob'],
                    groups: [
                        {name: 'shop.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                        // The companion's own layer, which is what makes it carried by every process.
                        {name: 'blob.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                    ],
                    ports: [
                        {id: 'shop.api', type: 'dispatch', namespace: 'shop'},
                        {
                            id: 'blob.blobDispatch',
                            type: 'dispatch',
                            namespace: 'blob',
                            k8s: {
                                k8sEnv: [
                                    {
                                        name: 'BLOB_CBC_KEY',
                                        valueFrom: {
                                            secretKeyRef: {
                                                name: 'blobSecrets',
                                                key: 'BLOB_CBC_KEY',
                                            },
                                        },
                                    },
                                    {
                                        name: 'BLOB_COOKIE_SECRET',
                                        valueFrom: {
                                            secretKeyRef: {
                                                name: 'blobSecrets',
                                                key: 'BLOB_COOKIE_SECRET',
                                            },
                                        },
                                    },
                                ],
                            },
                        },
                    ],
                    roles: {blob: 'companion' as const},
                } as unknown as IRegistryView;
                const plan = planFromRegistry(view, {
                    suiteName: 'demo',
                    frameworkImage: 'image',
                    secrets: {blobSecrets: {envs: ['blob.env']}},
                });

                assert.deepEqual(
                    plan.secrets,
                    [{name: 'blobSecrets', envs: ['blob.env']}],
                    'the suite owns the generator entry the companion reads',
                );
                assert.deepEqual(
                    plan.deployments[0]?.env,
                    [
                        {
                            name: 'BLOB_CBC_KEY',
                            valueFrom: {secretKeyRef: {name: 'blobSecrets', key: 'BLOB_CBC_KEY'}},
                        },
                        {
                            name: 'BLOB_COOKIE_SECRET',
                            valueFrom: {
                                secretKeyRef: {name: 'blobSecrets', key: 'BLOB_COOKIE_SECRET'},
                            },
                        },
                    ],
                    'and the process that carries it is given both variables from that Secret',
                );
            },

            async function aDeclaredVolumeReachesTheProcess(assert: IAssert) {
                // A volume is the one contribution with a lifetime: the generator mounted whatever the
                // plan carried, and the plan carried nothing, so a realm that declared a workspace got
                // no claim and its edits died with the container's filesystem (`@@T-317`). The key is
                // the claim's name and is written the way a cluster accepts it, not the camelCase a
                // port key may use (`@@D-868`).
                const view = {
                    realms: ['shop'],
                    groups: [{name: 'shop.orchestrator', handlerCount: 1, layer: 'orchestrator'}],
                    ports: [
                        {
                            id: 'shop.api',
                            type: 'dispatch',
                            namespace: 'shop',
                            k8s: {
                                k8sVolumes: {
                                    'shop-workspace': {size: '5Gi', mountPath: '/srv/shop'},
                                },
                            },
                        },
                        {
                            // The same volume from a second port of the same realm: one claim, because
                            // two objects of one name is a tree kustomize refuses to build.
                            id: 'shop.worker',
                            type: 'dispatch',
                            namespace: 'shopWork',
                            k8s: {
                                k8sVolumes: {
                                    'shop-workspace': {size: '5Gi', mountPath: '/srv/shop'},
                                },
                            },
                        },
                    ],
                    roles: {},
                } as IRegistryView;
                const plan = planFromRegistry(view, {suiteName: 'demo', frameworkImage: 'image'});

                assert.deepEqual(
                    plan.deployments[0]?.volumes,
                    [{name: 'shop-workspace', size: '5Gi', mountPath: '/srv/shop'}],
                    'the process carrying the realm mounts the volume it asked for, once',
                );
                assert.deepEqual(
                    planFromRegistry(
                        {...view, ports: [{id: 'shop.api', type: 'dispatch', namespace: 'shop'}]},
                        {suiteName: 'demo', frameworkImage: 'image'},
                    ).deployments[0]?.volumes,
                    undefined,
                    'and a realm that declares none carries the field not at all',
                );

                // The key *is* the claim's name, and a claim is a cluster object: a camelCase key
                // reaches the API server as `PersistentVolumeClaim "blobStorage" is invalid`, and the
                // install stops in its first Job, after the tree was built and the artifact published
                // (`@@D-868`).
                for (const name of ['shopWorkspace', 'Shop', 'shop_workspace', '-shop', 'shop-']) {
                    assert.throws(
                        () =>
                            planFromRegistry(
                                {
                                    ...view,
                                    ports: [
                                        {
                                            id: 'shop.api',
                                            type: 'dispatch',
                                            namespace: 'shop',
                                            k8s: {
                                                k8sVolumes: {
                                                    [name]: {size: '5Gi', mountPath: '/srv/shop'},
                                                },
                                            },
                                        },
                                    ],
                                },
                                {suiteName: 'demo', frameworkImage: 'image'},
                            ),
                        new RegExp(`k8sVolumes entry "${name}" is not a name a cluster accepts`),
                        `a claim named ${name} is refused where the plan is built, naming the entry`,
                    );
                }
            },

            async function aWebhookIsReachableFromOutside(assert: IAssert) {
                // An adapter is not a dispatch port, so the ingress it contributes was filtered out of
                // the plan — and even once read, its backend was a Service a monolith never had, since
                // no namespace is named after the suite (`@@D-680`).
                const view = {
                    realms: ['chat'],
                    groups: [{name: 'chat.chatDispatch', handlerCount: 1, layer: 'orchestrator'}],
                    ports: [
                        {id: 'chat.chatDispatch', type: 'dispatch', namespace: 'chat'},
                        {
                            id: 'chat.slack',
                            type: 'slack',
                            namespace: 'slack',
                            k8s: {
                                k8sPorts: {chatSlack: {port: 8095}},
                                k8sIngresses: {
                                    chatSlack: {path: '/chat/slack', servicePort: 8095},
                                },
                            },
                        },
                    ],
                    roles: {},
                } as IRegistryView;
                const plan = planFromRegistry(view, {
                    suiteName: 'demo',
                    frameworkImage: 'image',
                    profile: 'monolith',
                    nodes: NODES,
                });

                assert.deepEqual(
                    plan.ingresses.map(ingress => ({
                        path: ingress.path,
                        serviceName: ingress.serviceName,
                        servicePort: ingress.servicePort,
                    })),
                    [{path: '/chat/slack', serviceName: 'demo', servicePort: 8095}],
                    'the path an adapter contributes reaches the plan, on the port it named',
                );
                assert.ok(
                    plan.services.some(service => service.name === 'demo'),
                    'and the process it belongs to has a Service for the Ingress to point at',
                );
                assert.deepEqual(
                    plan.deployments[0]?.ports,
                    [{name: 'chat-slack', port: 8095}],
                    'while the port itself is opened in that process, under the DNS label Kubernetes accepts',
                );
            },

            async function theAddressOfAWebhookIsTheDeploymentsToName(assert: IAssert) {
                // A realm owns the path and the process; the address is a DNS record and a
                // certificate somebody owns, so it arrives from the declaration — a CR for a
                // deployment, the rc file of a local run — and never from the source tree (`@@D-800`).
                const view = {
                    realms: ['chat'],
                    groups: [{name: 'chat.chatDispatch', handlerCount: 1, layer: 'orchestrator'}],
                    ports: [
                        {id: 'chat.chatDispatch', type: 'dispatch', namespace: 'chat'},
                        {
                            id: 'chat.slack',
                            type: 'slack',
                            namespace: 'slack',
                            k8s: {
                                k8sPorts: {chatSlack: {port: 8095}},
                                k8sIngresses: {
                                    chatSlack: {
                                        path: '/chat/slack',
                                        servicePort: 8095,
                                        annotations: {'blong.example/policy': 'shared'},
                                    },
                                },
                            },
                        },
                    ],
                    roles: {},
                } as IRegistryView;
                const plan = planFromRegistry(view, {
                    suiteName: 'demo',
                    frameworkImage: 'image',
                    profile: 'monolith',
                    nodes: NODES,
                    ingresses: {
                        chatSlack: {
                            host: 'hooks.demo.example',
                            tls: {secretName: 'hook-tls'},
                            annotations: {'cert-manager.io/cluster-issuer': 'letsencrypt-prod'},
                        },
                    },
                });

                const [ingress] = plan.ingresses;
                assert.equal(
                    ingress?.host,
                    'hooks.demo.example',
                    'the host the declaration names is the one the plan carries',
                );
                assert.deepEqual(
                    ingress?.tls,
                    {secretName: 'hook-tls'},
                    'as is the certificate beside it',
                );
                assert.deepEqual(
                    ingress?.annotations,
                    {
                        // Merged by key, because a host's annotations are the controller's and the two
                        // sides each name what they own.
                        'blong.example/policy': 'shared',
                        'cert-manager.io/cluster-issuer': 'letsencrypt-prod',
                    },
                    'and the issuer joins what the contribution already said about the host',
                );
                assert.equal(
                    ingress?.path,
                    '/chat/slack',
                    'while the path stays the realm’s, which is the half it owns',
                );

                // The same declaration, with nothing said about the address: a plan still describes
                // the ingresses with no host on them — which is why a deployment has to name one.
                const bare = planFromRegistry(view, {
                    suiteName: 'demo',
                    frameworkImage: 'image',
                    profile: 'monolith',
                    nodes: NODES,
                });
                assert.equal(
                    bare.ingresses[0]?.host,
                    undefined,
                    'an undeclared address stays undeclared rather than being invented',
                );
                assert.deepEqual(
                    bare.ingresses[0]?.annotations,
                    {'blong.example/policy': 'shared'},
                    'and the contribution’s own annotations survive it',
                );

                // Both ways in reach the same field: a tenant's CR, and a local run's rc file.
                assert.deepEqual(
                    planOptionsFromSpec({ingresses: {chatSlack: {host: 'a.example'}}}).ingresses,
                    {chatSlack: {host: 'a.example'}},
                    'the CR is one way in',
                );
                assert.deepEqual(
                    planOptionsOf({
                        suite: {name: 'x'},
                        ingresses: {chatSlack: {host: 'b.example'}},
                    }).ingresses,
                    {chatSlack: {host: 'b.example'}},
                    'and the realm’s own config is the other',
                );
            },

            async function aServedPathRidesThePortalsHost(assert: IAssert) {
                // The bytes a page fetches have to come from the page's own origin: `blobScopeIssue`
                // sets the scope cookie for the portal's host, and a browser sends it nowhere else —
                // so a path on a host of its own delivered every image without its cookie (`@@D-870`).
                // The component cannot name that host (it is the tenant's), and the tenant should not
                // have to name it twice, so the plan resolves it from the portal that fronts the
                // namespace the path is served by.
                const view = {
                    realms: ['sport', 'blob'],
                    groups: [
                        {name: 'sport.sportDispatch', handlerCount: 1, layer: 'orchestrator'},
                        {name: 'blob.blobDispatch', handlerCount: 1, layer: 'orchestrator'},
                    ],
                    ports: [
                        {
                            id: 'sport.sportDispatch',
                            type: 'dispatch',
                            namespace: 'sport',
                            k8s: {
                                k8sIngresses: {sportHook: {path: '/hook', servicePort: 8095}},
                            },
                        },
                        {
                            id: 'blob.blobDispatch',
                            type: 'dispatch',
                            namespace: 'blob',
                            k8s: {
                                k8sIngresses: {
                                    blobServed: {
                                        path: '/a',
                                        pathType: 'Prefix',
                                        sameOrigin: true,
                                    },
                                },
                            },
                        },
                    ],
                    roles: {},
                } as unknown as IRegistryView;
                const options = {
                    suiteName: 'sport',
                    frameworkImage: 'image',
                    profile: 'monolith' as const,
                    nodes: NODES,
                    portal: {
                        web: {
                            host: 'sport.feasible.one',
                            path: '/',
                            tls: {secretName: 'sport-tls'},
                        },
                    },
                };

                const {ingresses} = planFromRegistry(view, options);
                // By name rather than by position: the plan reads the ports in the order the registry
                // lists them, which is the suite's business rather than this assertion's.
                const served = ingresses.find(ingress => ingress.name === 'blobServed');
                const hook = ingresses.find(ingress => ingress.name === 'sportHook');
                assert.deepEqual(
                    {
                        name: served?.name,
                        host: served?.host,
                        path: served?.path,
                        serviceName: served?.serviceName,
                        sameOrigin: served?.sameOrigin,
                    },
                    {
                        name: 'blobServed',
                        host: 'sport.feasible.one',
                        path: '/a',
                        // The Service that answers `blob`, not the deployment the process is called:
                        // an Ingress backend is a Service, and the monolith's is named `sport` (`@@F-750`).
                        serviceName: 'blob',
                        sameOrigin: true,
                    },
                    'the path lands on the portal’s host, behind the Service that serves its namespace',
                );
                // The rule is the opposite of the default on purpose: a webhook on the portal's host
                // would inherit the host's annotations, which is a browser login a machine cannot
                // give — so a contribution that did not ask for the page's origin keeps waiting for the
                // host its own tenant names (`@@D-870`).
                assert.equal(
                    hook?.host,
                    undefined,
                    'while a webhook beside it is left to the host its tenant names',
                );

                // An install tree has no portals — it publishes the operator's own declaration — so
                // the path is left to the operator's pass over the CR rather than written with no host.
                assert.deepEqual(
                    planFromRegistry(view, {...options, install: true})
                        .ingresses.map(ingress => ingress.name)
                        .sort(),
                    ['sportHook'],
                    'an install tree carries no same-origin path, because it knows no portal',
                );

                // And a path that asked for the page's host with no portal to give it one is refused
                // where the plan is built: written hostless it would answer at every host, with no
                // cookie, which is the defect it exists to prevent.
                assert.throws(
                    () => planFromRegistry(view, {...options, portal: undefined}),
                    /is sameOrigin, but no portal fronts the namespace "blob"/,
                    'a same-origin path with no portal is refused, naming the namespace',
                );
            },

            async function aCarriedRealmRidesTheProcessesThatCallIt(assert: IAssert) {
                // A companion rides every process, and that is wrong for a store only one part of a
                // suite uses: the blob realm loaded by a suite of marine pages put its handler group,
                // its adapters and its filesystem claim in every pod, none of which would ever call it
                // (`@@D-871`). The declaration is the caller's — a realm names what it needs, because it
                // knows what it calls and the store does not see who will use it — and the realm it
                // names is then carried by the processes that carry the caller, and reached elsewhere
                // through the Service of its namespace.
                const view = {
                    realms: ['sport', 'marine', 'blob'],
                    groups: [
                        {name: 'sport.sportDispatch', handlerCount: 1, layer: 'orchestrator'},
                        {name: 'marine.marineDispatch', handlerCount: 1, layer: 'orchestrator'},
                        {name: 'blob.blobDispatch', handlerCount: 1, layer: 'orchestrator'},
                    ],
                    ports: [
                        {id: 'sport.sportDispatch', type: 'dispatch', namespace: 'sport'},
                        {id: 'marine.marineDispatch', type: 'dispatch', namespace: 'marine'},
                        {id: 'blob.blobDispatch', type: 'dispatch', namespace: 'blob'},
                    ],
                    roles: {blob: 'companion' as const},
                    needs: {sport: ['blob']},
                } as unknown as IRegistryView;
                const options = {
                    suiteName: 'demo',
                    frameworkImage: 'image',
                    profile: 'realm' as const,
                    nodes: NODES,
                };
                const plan = planFromRegistry(view, options);
                const carriers = Object.fromEntries(
                    plan.deployments.map(deployment => [
                        deployment.name,
                        deployment.realms.includes('blob'),
                    ]),
                );
                assert.deepEqual(
                    carriers,
                    {sport: true, marine: false},
                    'the realm that asked for it carries it, and the process that never calls it does not',
                );
                assert.deepEqual(
                    plan.deployments.find(deployment => deployment.name === 'blob'),
                    undefined,
                    'while a companion still owns no process of its own',
                );
                assert.deepEqual(
                    plan.deployments.find(deployment => deployment.name === 'marine')?.namespaces,
                    ['marine'],
                    'and the namespace it answers is not claimed by a process that does not carry it',
                );

                // A companion nobody names keeps the answer it always had: every process, which is what a
                // library realm every caller reaches in-process needs — and what `core` and `srv` are.
                assert.deepEqual(
                    Object.fromEntries(
                        planFromRegistry(
                            {...view, needs: undefined} as unknown as IRegistryView,
                            options,
                        ).deployments.map(deployment => [
                            deployment.name,
                            deployment.realms.includes('blob'),
                        ]),
                    ),
                    {sport: true, marine: true},
                    'a companion nobody needs rides every process, as before',
                );

                // A `both` realm is scoped the same way — the library realms are `both`, and a process
                // that calls one only through a `super.` helper has to carry it — while the realm's own
                // process carries it whatever anyone names (`@@D-872`).
                const scoped = planFromRegistry(
                    {
                        ...view,
                        roles: {blob: 'companion', sport: 'both'},
                        needs: {sport: ['blob']},
                    } as unknown as IRegistryView,
                    options,
                );
                assert.deepEqual(
                    scoped.deployments
                        .find(deployment => deployment.name === 'sport')
                        ?.realms.includes('sport'),
                    true,
                    'a both realm is carried by its own process',
                );
                assert.deepEqual(
                    planFromRegistry(
                        {
                            ...view,
                            roles: {blob: 'companion', marine: 'both'},
                            needs: {sport: ['marine']},
                        } as unknown as IRegistryView,
                        options,
                    ).deployments.map(deployment => [
                        deployment.name,
                        deployment.realms.includes('marine'),
                    ]),
                    [
                        ['sport', true],
                        ['marine', true],
                    ],
                    'and by the processes of the realms that name it, and no other',
                );
            },

            async function aNeedTheSuiteCannotAnswerIsRefused(assert: IAssert) {
                // A need is a statement about a suite the realm does not see, so a name that suite does
                // not load is a compile-time typo rather than a runtime surprise — and a suite that
                // loads a store nothing there calls is the mistake that shipped a claim and an Ingress
                // path into `blong-suite`, which has no `party` record to store (`@@D-871`). Refused
                // where the plan is built, because the tree would otherwise say it by leaving the realm
                // out and nothing more.
                const view = {
                    realms: ['sport', 'marine', 'blob'],
                    groups: [
                        {name: 'sport.sportDispatch', handlerCount: 1, layer: 'orchestrator'},
                        {name: 'marine.marineDispatch', handlerCount: 1, layer: 'orchestrator'},
                    ],
                    ports: [
                        {id: 'sport.sportDispatch', type: 'dispatch', namespace: 'sport'},
                        {id: 'marine.marineDispatch', type: 'dispatch', namespace: 'marine'},
                    ],
                    roles: {blob: 'companion' as const},
                    needs: {sport: ['party']},
                } as unknown as IRegistryView;
                const options = {suiteName: 'demo', frameworkImage: 'image', nodes: NODES};

                assert.throws(
                    () => planFromRegistry(view, options),
                    /realm "sport" declares a need for "party", which this suite does not load/,
                    'a need the suite cannot answer is refused, naming both sides',
                );

                // And a need names a realm that rides a process: a service realm has one of its own and
                // is reached by its Service, so naming one is refused rather than ignored.
                assert.throws(
                    () => planFromRegistry({...view, needs: {sport: ['marine']}}, options),
                    /declares a need for "marine", which is a "service" realm/,
                    'while a need naming a service realm is refused too',
                );
            },

            async function aCollectionItCannotMeanIsRefused(assert: IAssert) {
                // The shape is checked where it is read, because both sources are data rather than code:
                // a config file someone edited, and a CR a tenant wrote. A list is the shape the older
                // declarations carried, and a half-written entry is what a hand-edited map produces —
                // neither says anything useful once the composer has it.
                const view = {
                    realms: ['shop'],
                    groups: [{name: 'shop.orchestrator', handlerCount: 1, layer: 'orchestrator'}],
                    ports: [{id: 'shop.api', type: 'dispatch', namespace: 'shop'}],
                    roles: {},
                } as IRegistryView;
                const refuse = (secrets: unknown): string => {
                    try {
                        planFromRegistry(view, {
                            suiteName: 'demo',
                            frameworkImage: 'image',
                            secrets,
                        } as never);
                    } catch (error) {
                        return (error as Error).message;
                    }
                    return '';
                };

                assert.match(
                    refuse([{name: 'shop-db', envs: ['shop-db.env']}]),
                    /secrets is a list, but it is a map keyed by the name/,
                    'the list form is refused, naming the field',
                );
                assert.match(
                    refuse({'': {envs: ['shop-db.env']}}),
                    /secrets declares an entry whose key is empty/,
                    'and so is an entry whose key names nothing, because the key is the name',
                );
                assert.match(
                    refuse({'shop-db': 'shop-db.env'}),
                    /secrets declares "shop-db" as a string/,
                    'as is one that carries a value rather than the fields of the object',
                );
                assert.match(
                    refuse('shop-db'),
                    /secrets is a string/,
                    'while anything that is not a map says what it found instead',
                );
                assert.deepEqual(
                    planFromRegistry(view, {
                        suiteName: 'demo',
                        frameworkImage: 'image',
                        assets: {'shop-ui': {files: ['ui/index.html']}},
                    }).assets,
                    [{name: 'shop-ui', files: ['ui/index.html']}],
                    'and the map is the one shape that is read',
                );
            },

            async function aPortalNamesTheProcessBehindIt(assert: IAssert) {
                // A portal is an address *and* the process behind it, and the planner is where the two
                // are joined. The realm is what a suite names, because a deployment name follows the
                // profile and would stop meaning the same thing the moment the split changed. What is
                // *not* needed for the page is a realm at all: the bundle is served by the asset
                // server, so a several-process suite that names no realm lands there — and the
                // refusal it used to be is still the answer when the asset server is switched off.
                // A companion is refused either way, because it owns no process to answer the rest.
                const view = {
                    realms: ['srv', 'marine', 'admin'],
                    groups: [
                        {name: 'srv.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                        {name: 'marine.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                        {name: 'admin.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                    ],
                    ports: [
                        {id: 'srv.subject', type: 'dispatch', namespace: 'subject'},
                        {id: 'marine.payment', type: 'dispatch', namespace: 'marine'},
                        {id: 'admin.panel', type: 'dispatch', namespace: 'admin'},
                    ],
                    roles: {srv: 'companion'},
                } as IRegistryView;
                const portal = (options: Partial<IPlanOptions>): IResolvedPortalMap =>
                    planFromRegistry(view, {
                        suiteName: 'demo',
                        frameworkImage: 'image',
                        ...options,
                    }).portal;

                assert.deepEqual(
                    portal({
                        portal: {marine: {realm: 'marine', host: 'marine.example'}},
                    }),
                    {marine: {realm: 'marine', host: 'marine.example', deployment: 'marine'}},
                    'a portal lands on the process of the realm it names, under the alias it was given',
                );
                assert.deepEqual(
                    portal({profile: 'monolith', portal: {web: {host: 'demo.example'}}}),
                    {web: {host: 'demo.example', deployment: 'demo'}},
                    'and a suite with one process may leave the realm out',
                );
                assert.deepEqual(
                    portal({portal: {web: {host: 'demo.example'}}}),
                    {web: {host: 'demo.example', deployment: ASSET_DEPLOYMENT}},
                    'several processes and no realm lands on the asset server, because the page ' +
                        'is a bundle and no realm is needed to serve it',
                );
                assert.throws(
                    () =>
                        portal({
                            portal: {web: {host: 'demo.example'}},
                            assetServer: {enabled: false},
                        }),
                    /names no realm/,
                    'and with no asset server it is refused, because the first process is arbitrary',
                );
                assert.throws(
                    () => portal({portal: {web: {realm: 'srv', host: 'demo.example'}}}),
                    /no process of its own/,
                    'and a companion is refused, because it owns no process to serve one',
                );
            },

            async function resolvesTheNodesADeploymentNames(assert: IAssert) {
                const asked: string[] = [];
                const find = async (selector: string): Promise<string[]> => {
                    asked.push(selector);
                    return ['node-b'];
                };
                assert.deepEqual(
                    await resolveNodes({list: ['node-a']}, find),
                    ['node-a'],
                    'a list is the answer',
                );
                assert.deepEqual(asked, [], 'and the cluster is not asked for it');
                assert.deepEqual(
                    await resolveNodes({selector: 'kubernetes.io/os=linux'}, find),
                    ['node-b'],
                    'a selector is answered by the cluster',
                );
                assert.deepEqual(
                    asked,
                    ['kubernetes.io/os=linux'],
                    'with the selector it was given',
                );
                assert.equal(
                    await resolveNodes(undefined, find),
                    undefined,
                    // Not an empty list: a plan with no nodes is what @@D-470 refuses later, and saying
                    // so by leaving the field unset is what lets the caller keep its own fallback.
                    'and a deployment that names neither leaves the question open',
                );
                assert.deepEqual(
                    planOptionsFromSpec({nodeSource: {list: ['node-a']}}).nodeSource,
                    {list: ['node-a']},
                    'the CR is one way in',
                );
                assert.deepEqual(
                    planOptionsOf({suite: {name: 'x'}, nodes: {selector: 'a=b'}}).nodeSource,
                    {selector: 'a=b'},
                    'and the realm own config is the other',
                );
                return {};
            },

            async function theApiDocsInventoryNamesServingRealmVersions(assert: IAssert) {
                // The inventory flattened to one row per namespace carries the realm the namespace
                // is served from and that realm's package version — never the suite's, and never
                // stamped where the realm has no readable manifest (`@@D-1313`).
                const view = {
                    realms: ['srv', 'core', 'blong', 'marine'],
                    groups: [
                        {name: 'core.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                        {name: 'marine.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                        {name: 'blong.orchestrator', handlerCount: 1, layer: 'orchestrator'},
                    ],
                    ports: [
                        {id: 'srv.subject', type: 'dispatch'},
                        {id: 'core.subject', type: 'dispatch', namespace: 'core'},
                        {id: 'marine.payment', type: 'dispatch', namespace: 'marine'},
                        {id: 'blong.blong', type: 'dispatch', namespace: 'blong'},
                    ],
                    roles: {srv: 'companion', core: 'both', blong: 'attached', marine: 'service'},
                    attachedTo: {blong: 'core'},
                    realmPkg: {
                        core: {name: '@feasibleone/blong-core', version: '1.1.1'},
                        blong: {name: '@feasibleone/blong-realm', version: '2.2.2'},
                        marine: {name: '@feasibleone/blong-marine', version: '3.3.3'},
                    },
                } as IRegistryView;
                const plan = planFromRegistry(view, {
                    suiteName: 'demo',
                    suiteVersion: '9.9.9',
                    frameworkImage: 'image',
                });
                assert.deepEqual(plan.apiDocs, [
                    {
                        docId: 'blong',
                        docName: 'blong',
                        docRealm: 'blong',
                        docDeployment: 'core',
                        docVersion: '2.2.2',
                        docUrl: '/documentation/blong',
                    },
                    {
                        docId: 'core',
                        docName: 'core',
                        docRealm: 'core',
                        docDeployment: 'core',
                        docVersion: '1.1.1',
                        docUrl: '/documentation/core',
                    },
                    {
                        docId: 'marine',
                        docName: 'marine',
                        docRealm: 'marine',
                        docDeployment: 'marine',
                        docVersion: '3.3.3',
                        docUrl: '/documentation/marine',
                    },
                ]);

                const withoutManifest = planFromRegistry(
                    {...view, realmPkg: {core: view.realmPkg!.core!}},
                    {suiteName: 'demo', suiteVersion: '9.9.9', frameworkImage: 'image'},
                );
                assert.equal(
                    withoutManifest.apiDocs?.find(entry => entry.docName === 'marine')?.docVersion,
                    undefined,
                    'a realm with no readable manifest omits its version instead of using the suite version',
                );
                assert.equal(
                    withoutManifest.apiDocs?.find(entry => entry.docName === 'marine')?.docRealm,
                    'marine',
                    'while its serving realm is still named',
                );
            },
        ]),
}));
