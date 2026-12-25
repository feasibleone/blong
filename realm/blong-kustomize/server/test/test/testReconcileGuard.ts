import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {type IAssert, type IMeta, handler} from '@feasibleone/blong';
import {Type} from 'typebox';

import {collectManifests, diffResources, sweptResourceTypes} from '../../../apply.ts';
import {resolveHelp} from '../../../bin/help.ts';
import {detectSuite, init} from '../../../bin/provision.ts';
import {type KustomizeTree, buildKustomizeTree} from '../../../generator.ts';
import {OPERATOR_GRANT_PROBES, OPERATOR_NAMESPACED_RULES} from '../../../operator.ts';
import {
    STEP_TIMEOUT_SECONDS,
    crListingScope,
    draftHold,
    stepDeadline,
} from '../../../orchestrator/controller/kustomizeReconcileRun.ts';
import type {IDeploymentPlan} from '../../../plan.ts';
import kustomizeServer from '../../../server.ts';

/** One manifest as the tree holds it, with the two keys a tree needs to be recognised. */
const object = (kind: string, name: string, namespace?: string): Record<string, unknown> => ({
    apiVersion: kind === 'Deployment' || kind === 'DaemonSet' ? 'apps/v1' : 'v1',
    kind,
    metadata: {name, ...(namespace ? {namespace} : {})},
});

/**
 * server/test/test/testReconcileGuard.ts — what a reconcile pass refuses; a registry pass with no
 * suite entry would deploy the realm's own bare ports (@@F-406).
 */
export default handler(
    ({lib: {group, suitePlan, pinnedSuite, artifactVolume}, handler: {kustomizeReconcileRun}}) => ({
        testReconcileGuard: ({name = 'reconcile guard'}: {name?: string} = {}) =>
            group(name)([
                async function theCheckAsksAboutEveryVerbTheGrantCarries(assert: IAssert) {
                    // `provision verify` asks the cluster about these with the operator's identity, so a
                    // namespace carrying an older grant answers `no` instead of failing every pass later
                    // (`@@F-872`). A check with a list of its own drifts — the one that did asked only
                    // about `create serviceaccounts` and said `ok` while the grant could not write a
                    // workload.
                    const probed = new Map<string, string[]>();
                    for (const {verb, resource} of OPERATOR_GRANT_PROBES) {
                        probed.set(resource, [...(probed.get(resource) ?? []), verb]);
                    }
                    const granted = OPERATOR_NAMESPACED_RULES.flatMap(rule => rule.resources);
                    assert.deepEqual(
                        [...probed.keys()].sort(),
                        [...new Set(granted)].sort(),
                        'every resource the grant carries is asked about, and nothing else',
                    );
                    assert.deepEqual(
                        [...new Set(OPERATOR_GRANT_PROBES.map(probe => probe.verb))].sort(),
                        ['create', 'list'],
                        'a rule that writes is asked about with `create`, one that only reads with `list`',
                    );
                    assert.deepEqual(
                        OPERATOR_GRANT_PROBES.filter(probe => probe.verb === 'list').map(
                            probe => probe.resource,
                        ),
                        ['pods'],
                        'and the pods are the one kind the operator reads and never writes',
                    );
                    assert.deepEqual(
                        granted.filter(resource =>
                            ['serviceaccounts', 'roles', 'rolebindings'].includes(resource),
                        ),
                        [],
                        'and no identity kind is in the grant: the draft writes identity, so a pass can neither grant nor escalate',
                    );
                },

                async function aRegistryPassNeedsASuiteEntry(
                    assert: IAssert,
                    {$meta}: {$meta: IMeta},
                ) {
                    const answer = (await kustomizeReconcileRun(
                        // Everything the run that deployed the realm's own ports gave the pass: a
                        // namespace to write into and permission to write. The refusal has to come from
                        // the missing suite rather than from a missing instruction.
                        {namespace: 'someone-else-suite', apply: true},
                        $meta,
                    )) as {reconciled: number; applied: boolean; reason?: string};

                    assert.equal(
                        answer.applied,
                        false,
                        'a process with no suite entry applies nothing',
                    );
                    assert.equal(answer.reconciled, 0, 'and reconciles no object');
                    assert.match(
                        String(answer.reason),
                        /declares no suite entry/,
                        'while saying which declaration is missing, rather than deploying quietly (T-260)',
                    );
                },
                async function aStepTimedOutFromItsOwnStart(assert: IAssert) {
                    // A step is 300s from when its Job started, not 300s from every pass that looks at it:
                    // a stuck Job used to buy another full wait on every reconcile, saturating the
                    // serialised pass queue and leaving release requests unanswered behind it.
                    // The operator's own release pass skips this wait entirely (@@D-1490).
                    const now = Date.parse('2026-12-22T12:00:00Z');
                    const stale = stepDeadline('2026-12-20T14:31:59Z', now);
                    assert.ok(
                        stale < now,
                        'a Job whose own start is past the timeout is already overdue',
                    );
                    assert.equal(
                        stepDeadline('2026-12-22T11:59:00Z', now),
                        Date.parse('2026-12-22T11:59:00Z') + STEP_TIMEOUT_SECONDS * 1000,
                        'a fresh Job gets its full window measured from its start',
                    );
                    assert.equal(
                        stepDeadline(new Date('2026-12-22T11:59:00Z'), now),
                        Date.parse('2026-12-22T11:59:00Z') + STEP_TIMEOUT_SECONDS * 1000,
                        'and the Date the Kubernetes client returns parses the same as the API string',
                    );
                    assert.equal(
                        stepDeadline(undefined, now),
                        now + STEP_TIMEOUT_SECONDS * 1000,
                        'and a Job the lookup has not seen yet gets the window measured from the pass',
                    );
                },
                async function readsTheCrsItCanSeeWhenNobodyNamesOne(assert: IAssert) {
                    // The page's Reconcile button is this caller: it sends `from: 'cr'` and no namespace,
                    // because a deployment page lists a suite it did not have to name. An operator is
                    // configured with one namespace and installed for suites in others, so the pass has
                    // to read the CRs it can see rather than the namespace it happens to know .
                    assert.deepEqual(
                        crListingScope({configured: 'blong-system', held: 0}),
                        {scope: 'any namespace', namespaced: false},
                        'a caller that named no namespace and found nothing reads the whole cluster',
                    );
                    assert.deepEqual(
                        crListingScope({named: 'blong-suite', configured: 'blong-system', held: 0}),
                        {scope: 'blong-suite', namespaced: true},
                        'a namespace that was named is answered about that namespace, never widened',
                    );
                    assert.deepEqual(
                        crListingScope({configured: 'blong-system', held: 1}),
                        {scope: 'blong-system', namespaced: true},
                        'and the CR the configured namespace holds is found without asking the cluster',
                    );
                },
                async function aDraftDeclarationIsHeldUntilItsRelease(assert: IAssert) {
                    // The order a tenant moves a deployment over in: the CR has to exist before the
                    // release that patches it can, and a pass over a CR whose artifact is not published
                    // yet writes a tree, an Ingress and a fill Job for a suite that cannot start — the
                    // first attempt fetched its artifact from a release that did not exist and answered
                    // 404 on every pass @@D-1019. `draft: true` is the declaration saying so, and the
                    // hold is the whole answer: nothing is planned, so nothing can be half-applied.
                    assert.match(
                        String(draftHold({draft: true})),
                        /waiting for the first release/,
                        'a draft is held, and the reason names what it waits for',
                    );
                    assert.equal(draftHold({}), undefined, 'a CR that says nothing converges');
                    assert.equal(
                        draftHold({draft: false}),
                        undefined,
                        'and so does one that was promoted by its release',
                    );
                    assert.equal(
                        draftHold(undefined),
                        undefined,
                        'a registry pass has no declaration to hold',
                    );
                },
                async function identityIsLeftToTheDraftThatProvisionsIt(assert: IAssert) {
                    // The ordering a deployment lost — the fill and migration Jobs created before the
                    // ServiceAccount their pods name — is the draft’s to get right now: a pass writes
                    // workloads only, so it can neither grant a right nor escalate one `@@D-1045`.
                    const tree: KustomizeTree = new Map([
                        ['deployments/marine.yaml', object('Deployment', 'marine', 'shop')],
                        ['deployer/migrate.yaml', object('Job', 'migrate', 'shop')],
                        ['rbac/jobs-rolebinding.yaml', object('RoleBinding', 'blong', 'shop')],
                        ['rbac/jobs-role.yaml', object('Role', 'blong', 'shop')],
                        ['rbac/service-account.yaml', object('ServiceAccount', 'blong', 'shop')],
                    ]);
                    const {managed, skipped} = collectManifests(tree);
                    assert.deepEqual(
                        managed.map(entry => entry.kind),
                        ['Job', 'Deployment'],
                        'a pass applies the steps and the processes, and nothing that grants',
                    );
                    assert.deepEqual(
                        skipped.map(entry => entry.kind).sort(),
                        ['Role', 'RoleBinding', 'ServiceAccount'],
                        'while every identity object is left to the draft',
                    );
                },
                async function aPassNeverWritesItsOwnGrants(assert: IAssert) {
                    // The grant that a pass writes is the grant it could widen: the operator holds no verb
                    // for an identity kind at all, so there is nothing to escalate and no object for a
                    // guard to refuse by name `@@D-1045`.
                    const tree: KustomizeTree = new Map([
                        [
                            'grants/blong-operator-role.yaml',
                            object('Role', 'blong-operator', 'shop'),
                        ],
                        [
                            'grants/blong-operator-rolebinding.yaml',
                            object('RoleBinding', 'blong-operator', 'shop'),
                        ],
                        ['grants/auth-review.yaml', object('ClusterRole', 'auth-review')],
                        ['deployments/marine.yaml', object('Deployment', 'marine', 'shop')],
                    ]);
                    const {managed, skipped} = collectManifests(tree);
                    assert.deepEqual(
                        managed.map(entry => entry.path),
                        ['deployments/marine.yaml'],
                        'only the workload is a pass’s to apply',
                    );
                    assert.match(
                        String(
                            skipped.find(entry => entry.path.includes('blong-operator-role'))
                                ?.reason,
                        ),
                        /draft provisions/,
                        'and the skip says who owns the identity instead',
                    );
                    // Pruning is where this matters most: the identity wears the suite’s labels, so a
                    // sweep that listed it would find it obsolete and delete what the pods run under.
                    assert.equal(
                        sweptResourceTypes().includes('serviceaccounts'),
                        false,
                        'the sweep covers no identity kind',
                    );
                },
                async function theCliAnswersHelpOneLevelAtATime(assert: IAssert) {
                    // A coding agent explores a CLI the way a person does, one level at a time, and it has
                    // no checkout to read a README from when it runs the package with `npx`. The three
                    // levels are therefore part of the contract: the commands, one command's verbs, and
                    // one verb's parameters (D-1022).
                    const index = resolveHelp([]);
                    for (const command of ['init', 'provision', 'secret', 'release-notify']) {
                        assert.match(
                            index,
                            new RegExp(`blong-kustomize ${command}`),
                            `${command} is listed`,
                        );
                    }
                    const provision = resolveHelp(['provision']);
                    // The three steps are `init`, edit the rc, `provision`; the verbs are what a reader
                    // wants on their own (D-1027).
                    for (const verb of ['seal', 'apply', 'restore', 'verify']) {
                        assert.match(provision, new RegExp(verb), `provision lists ${verb}`);
                    }
                    // The old pairing is gone, and the verb list is what says so: a line that begins with
                    // one of them would be a verb, and neither is one any more.
                    for (const gone of ['tenant', 'declare']) {
                        assert.equal(
                            new RegExp(`^\\s+${gone}\\s`, 'm').test(provision),
                            false,
                            `provision no longer has a '${gone}' verb: one call does it all`,
                        );
                    }
                    assert.equal(
                        provision === index,
                        false,
                        'a command answers more than the index does',
                    );
                    const verb = resolveHelp(['provision', 'restore']);
                    assert.match(verb, /--dump=FILE/, 'a verb names its own parameters');
                    assert.match(verb, /optional, once/, 'and says why it is optional');
                    assert.equal(
                        verb === provision,
                        false,
                        'and a verb answers more than its command does',
                    );
                    // A word nobody knows falls back to the nearest level that exists, so a typo in a verb
                    // still teaches what the command holds rather than printing nothing.
                    assert.match(
                        resolveHelp(['provision', 'nope']),
                        /blong-kustomize provision/,
                        'unknown verb',
                    );
                    assert.equal(
                        resolveHelp(['nope']),
                        index,
                        'and an unknown command is the index',
                    );
                },
                async function anEmptyFolderIsStillProvisionable(assert: IAssert) {
                    // What `npx` sees: a working directory that is nobody's package. The answer is a
                    // generic context named after the folder, because a tenant that installed the CLI
                    // that way has no tree to be found in, and refusing would make the CLI useless where
                    // it is most needed (D-1022).
                    const empty = detectSuite('/tmp/not-a-suite-anywhere');
                    assert.equal(empty.package, false, 'no package is claimed');
                    assert.equal(
                        empty.namespace,
                        'not-a-suite-anywhere',
                        'the folder names the tenant',
                    );
                    assert.equal(empty.tree, undefined, 'and no tree is invented');
                    // A suite is found by the package it sits in, and its namespace comes from the manifest
                    // that creates it rather than from the package name.
                    const suite = detectSuite(process.cwd());
                    assert.equal(suite.package, true, 'the realm knows its own package');
                    assert.equal(
                        suite.name,
                        'blong-kustomize',
                        'from the package name, scope dropped',
                    );
                    // This realm keeps an *install* tree, not a suite's, so it offers none: what a
                    // provision pass needs is `system/kustomize/base`, and a package without one is a
                    // package with no tenant to provision.
                    assert.equal(
                        suite.tree,
                        undefined,
                        'and names no tree this realm does not keep',
                    );
                    assert.equal(
                        suite.namespace,
                        'blong-kustomize',
                        'the namespace falls back to the name',
                    );
                    // A directory is not a tree. A generation run that stopped halfway leaves
                    // `system/kustomize/base` behind with nothing in it, and a detection that only asked
                    // whether the folder existed sent the pass at a tree `kubectl kustomize` cannot
                    // build — which is how this realm's own package stopped being "a package with no
                    // tenant to provision". What says a tree is a tree is the kustomization in it.
                    const halfway = mkdtempSync(join(tmpdir(), 'provision-half-'));
                    try {
                        mkdirSync(join(halfway, 'system', 'kustomize', 'base'), {recursive: true});
                        assert.equal(
                            detectSuite(halfway).tree,
                            undefined,
                            'an empty base folder is not a tree',
                        );
                        writeFileSync(
                            join(halfway, 'system', 'kustomize', 'base', 'kustomization.yaml'),
                            'resources: []\n',
                        );
                        assert.match(
                            detectSuite(halfway).tree ?? '',
                            /system\/kustomize\/base$/,
                            'while one holding a kustomization is',
                        );
                    } finally {
                        rmSync(halfway, {recursive: true, force: true});
                    }
                },
                async function initWritesTheTenantsFileAndNoSampleOfIt(assert: IAssert) {
                    // A file to copy is a step, and the copy is where a value gets forgotten: what a
                    // deployment mounts is the file the command writes (D-1024). Everything the command
                    // cannot know is empty rather than guessed.
                    const dir = mkdtempSync(join(tmpdir(), 'provision-init-'));
                    try {
                        init(
                            {root: dir, name: 'shop', namespace: 'shop', package: false},
                            {
                                suite: 'shop',
                                namespace: 'shop',
                                set: [
                                    'srv.db.knex.connection.user=blong-shop',
                                    'srv.db.knex.connection.password=hunter2',
                                ],
                            },
                        );
                        const rc = readFileSync(
                            join(dir, 'system', 'provision', 'rc', 'blong_releaserc'),
                            'utf8',
                        );
                        // The database is *not* written: a value in this file replaces what the suite
                        // declared, and a folder named after the suite dialled `shop` as a user that
                        // may only reach the database its installation granted — five pods looping
                        // pods and a failed migration in CI (@@F-861).
                        assert.match(
                            rc,
                            /#\s+database: shop/,
                            'the database is offered as a comment, not answered',
                        );
                        assert.doesNotMatch(
                            rc,
                            /^\s+database:/m,
                            'so the suite\u2019s own answer survives the merge',
                        );
                        // The value is added to a document that holds comments, so the writer picks its
                        // own quoting; what matters is the parsed value, and that both `--set`s landed.
                        assert.match(
                            rc,
                            /^\s+user:\s*"?blong-shop"?$/m,
                            'a value the caller knows',
                        );
                        assert.match(
                            rc,
                            /^\s+password:\s*"?hunter2"?$/m,
                            'both, not just the last --set',
                        );
                        assert.equal(
                            existsSync(
                                join(dir, 'system', 'provision', 'rc', 'blong_releaserc.example'),
                            ),
                            false,
                            'and no sample beside it',
                        );
                        // The folder is the tenant's: derived from a deployment, so a clone carries a
                        // stale copy of answers it does not hold (D-1025).
                        assert.equal(
                            readFileSync(
                                join(dir, 'system', 'provision', '.gitignore'),
                                'utf8',
                            ).trim(),
                            '*',
                            'the whole folder is ignored, not one file in it',
                        );
                        // The folder is the whole of a tenant's half, the key included: both Secrets are
                        // generators, so one apply is the answer and nothing is written out of band
                        // (D-1029).
                        const kustomization = readFileSync(
                            join(dir, 'system', 'provision', 'kustomization.yaml'),
                            'utf8',
                        );
                        assert.match(
                            kustomization,
                            /name: blong-releaserc-etc/,
                            'the rc Secret is applied',
                        );
                        assert.match(
                            kustomization,
                            /name: blong-master-key/,
                            'and the master key with it',
                        );
                        assert.match(
                            kustomization,
                            /BLONG_MASTER_KEY=\.master_key/,
                            'from the file init wrote, by name',
                        );
                        assert.equal(
                            kustomization.match(/disableNameSuffixHash: true/g)?.length,
                            2,
                            'both names fixed: the workloads read them',
                        );
                        // The file is the value verbatim — a trailing newline would be part of the key.
                        assert.equal(
                            readFileSync(join(dir, 'system', 'provision', '.master_key'), 'utf8')
                                .length,
                            64,
                            'the key file is 64 bytes and nothing else',
                        );
                        // A folder with no tree gets a skeleton declaration, and a skeleton has to carry
                        // the volume a release patches into: a JSON-patch `add` needs its parent (D-1028).
                        const declaration = readFileSync(
                            join(dir, 'system', 'provision', 'blongdeployment.yaml'),
                            'utf8',
                        );
                        assert.match(declaration, /draft: true/, 'the declaration is a draft');
                        assert.match(
                            declaration,
                            /suiteVolume:/,
                            'and holds the volume a release writes',
                        );
                        assert.match(
                            readFileSync(
                                join(
                                    dir,
                                    'system',
                                    'provision',
                                    'grants',
                                    'blong-operator-role.yaml',
                                ),
                                'utf8',
                            ),
                            /resources: \[services, configmaps, secrets, persistentvolumeclaims\]/,
                            "the grants are the operator's own rules, not a copy of them",
                        );
                        // The suite's identity is in the folder too, and beside the operator's rights for
                        // the same reason: a pass that may write a `Role` is a pass that can widen its
                        // own, so neither side of that transaction is the pass's to apply (`@@D-1045`).
                        for (const [file, pattern] of [
                            ['service-account.yaml', /kind: ServiceAccount/],
                            ['jobs-role.yaml', /kind: Role/],
                            ['jobs-rolebinding.yaml', /kind: RoleBinding/],
                        ] as const) {
                            assert.match(
                                readFileSync(
                                    join(dir, 'system', 'provision', 'grants', file),
                                    'utf8',
                                ),
                                pattern,
                                `the draft writes ${file}`,
                            );
                        }
                        // A tenant whose declaration is made elsewhere asks for the folder without one:
                        // a skeleton beside the real declaration is two of them, and the one that
                        // converged first names an artifact nobody published (D-1030).
                        const bare = mkdtempSync(join(tmpdir(), 'provision-bare-'));
                        try {
                            init(
                                {root: bare, name: 'shop', namespace: 'shop', package: false},
                                {noDeclaration: true},
                            );
                            assert.equal(
                                existsSync(
                                    join(bare, 'system', 'provision', 'blongdeployment.yaml'),
                                ),
                                false,
                                'no declaration is written',
                            );
                            const listed = readFileSync(
                                join(bare, 'system', 'provision', 'kustomization.yaml'),
                                'utf8',
                            );
                            assert.equal(
                                listed.includes('blongdeployment'),
                                false,
                                'and none is listed',
                            );
                            // A pass reads more than the namespace the declaration lives in, so the
                            // folder grants more than one: the namespaces its services run in are named
                            // here, because a declaration that would say so is the caller's (T-837).
                            init(
                                {root: bare, name: 'shop', namespace: 'shop', package: false},
                                {
                                    noDeclaration: true,
                                    servicesNamespace: ['shop-services'],
                                    force: true,
                                },
                            );
                            const services = join(
                                bare,
                                'system',
                                'provision',
                                'namespaces',
                                'shop-services',
                            );
                            assert.equal(
                                existsSync(join(services, 'namespace.yaml')),
                                true,
                                'the namespace a pass reads is created by the tenant',
                            );
                            assert.match(
                                readFileSync(join(services, 'blong-operator-role.yaml'), 'utf8'),
                                /namespace: shop-services/,
                                'with the operator granted in it, named for itself',
                            );
                            // Outside the kustomization, because its root `namespace:` renames every
                            // namespaced object it composes into the tenant's own (F-440) — the pair
                            // would collide with the tenant's.
                            assert.equal(
                                readFileSync(
                                    join(bare, 'system', 'provision', 'kustomization.yaml'),
                                    'utf8',
                                ).includes('shop-services'),
                                false,
                                'and none of it is listed by the tenant’s half',
                            );
                        } finally {
                            rmSync(bare, {recursive: true, force: true});
                        }
                        // `--force` rewrites the manifests and leaves the tenant's answers alone: the rc
                        // file is the only copy of what this deployment dials, and taking it back costs
                        // a credential. `--force-rc` is the deliberate form (D-1024).
                        const rcPath = join(dir, 'system', 'provision', 'rc', 'blong_releaserc');
                        writeFileSync(rcPath, 'srv: {}\n');
                        init(
                            {root: dir, name: 'shop', namespace: 'shop', package: false},
                            {force: true},
                        );
                        assert.equal(
                            readFileSync(rcPath, 'utf8'),
                            'srv: {}\n',
                            '--force keeps the rc file',
                        );
                        init(
                            {root: dir, name: 'shop', namespace: 'shop', package: false},
                            {force: true, forceRc: true},
                        );
                        assert.match(
                            readFileSync(rcPath, 'utf8'),
                            /database: shop/,
                            '--force-rc rewrites it',
                        );
                    } finally {
                        rmSync(dir, {recursive: true, force: true});
                    }
                },
                async function aFrameworkOnlyReleaseUpdatesTheDeploymentAndFillJob(
                    assert: IAssert,
                ) {
                    // A framework-only batch keeps the operator's artifact version unchanged while the
                    // digest and framework image move. The registry pass must see those as an update:
                    // comparing versions alone would leave the operator on the old framework (@@D-1287).
                    const plan = (digest: string, framework: string) =>
                        suitePlan({
                            suite: {
                                ...pinnedSuite,
                                version: '0.14.7',
                                frameworkImage: 'ghcr.io/feasibleone/blong-gogo',
                                minFrameworkVersion: framework,
                            },
                            deployments: [
                                {
                                    name: 'shop',
                                    realms: ['core'],
                                    layers: ['core.orchestrator'],
                                    namespaces: ['core'],
                                    replicas: 1,
                                },
                            ],
                            suiteVolume: {
                                ...artifactVolume,
                                artifact: {
                                    source: 'url',
                                    url: 'https://example.test/blong-kustomize.zip',
                                    digest,
                                },
                            },
                        }) as IDeploymentPlan;
                    const before = buildKustomizeTree(plan('a'.repeat(64), 'v1.67.0'));
                    const after = buildKustomizeTree(plan('b'.repeat(64), 'v1.68.0'));
                    const beforeManaged = collectManifests(before).managed;
                    const afterManaged = collectManifests(after).managed;
                    const liveOf = (kind: string) =>
                        beforeManaged
                            .filter(entry => entry.kind === kind)
                            .map(entry => entry.object);
                    const desiredOf = (kind: string) =>
                        afterManaged.filter(entry => entry.kind === kind);

                    const deployments = diffResources(
                        desiredOf('Deployment'),
                        liveOf('Deployment'),
                    );
                    assert.equal(
                        deployments.create.length + deployments.obsolete.length,
                        0,
                        'the Deployment keeps its name under one version',
                    );
                    assert.ok(
                        deployments.update.length > 0,
                        'the changed framework image updates the Deployment',
                    );
                    const shop = deployments.update.find(
                        entry => entry.object.metadata?.name === 'shop',
                    );
                    const image = (
                        shop?.object.spec as
                            | {template?: {spec?: {containers?: Array<{image?: string}>}}}
                            | undefined
                    )?.template?.spec?.containers?.[0]?.image;
                    assert.equal(
                        image,
                        'ghcr.io/feasibleone/blong-gogo:v1.68.0',
                        'and the new framework image is what it runs',
                    );

                    const jobs = diffResources(desiredOf('Job'), liveOf('Job'));
                    assert.ok(
                        jobs.create.some(entry =>
                            String(entry.object.metadata?.name).includes('bbbbbbbb'),
                        ),
                        'a changed digest fills a new volume identity',
                    );
                    assert.ok(
                        jobs.obsolete.some(object =>
                            String(object.metadata?.name).includes('aaaaaaaa'),
                        ),
                        'and the old fill Job is retired',
                    );

                    const identical = diffResources(
                        collectManifests(before).managed.filter(
                            entry => entry.kind === 'Deployment',
                        ),
                        liveOf('Deployment'),
                    );
                    assert.deepEqual(
                        {
                            create: identical.create.length,
                            update: identical.update.length,
                            obsolete: identical.obsolete.length,
                        },
                        {create: 0, update: 0, obsolete: 0},
                        'nothing differing produces no update',
                    );
                    const identicalJobs = diffResources(
                        collectManifests(before).managed.filter(entry => entry.kind === 'Job'),
                        liveOf('Job'),
                    );
                    assert.deepEqual(
                        {
                            create: identicalJobs.create.length,
                            update: identicalJobs.update.length,
                            obsolete: identicalJobs.obsolete.length,
                        },
                        {create: 0, update: 0, obsolete: 0},
                        'and the fill Job is left alone when nothing moved',
                    );
                },

                async function theSweepLeavesEveryIdentityObjectToTheDraft(assert: IAssert) {
                    // A kind a tree stops naming has to be looked for, or the object it left behind is
                    // orphaned by the pass that was supposed to remove it @@T-282. The three identity
                    // kinds are the exception, and they are the ones where the rule matters most: they
                    // wear the suite's labels, the tree cannot hold them, and a sweep that compared them
                    // against it would delete the identity the pods are running under (`@@D-1045`).
                    const swept = sweptResourceTypes();
                    for (const resourceType of ['service_account', 'role', 'role_binding']) {
                        assert.equal(
                            swept.includes(resourceType),
                            false,
                            `${resourceType} is the draft’s, so no listing reaches it`,
                        );
                    }
                    for (const resourceType of ['cluster_role', 'cluster_role_binding']) {
                        assert.equal(
                            swept.includes(resourceType),
                            false,
                            `${resourceType} stays the install’s`,
                        );
                    }
                },

                async function theOperatorProcessActivatesEveryLayerItNeeds(assert: IAssert) {
                    // The operator runs this realm with the `release` intent alone, and no plan
                    // hands it `--kustomize.<layer>` flags: its install tree is generated from
                    // `operator-entry.ts`, which names no layers. A folder whose activation names
                    // no active intent is skipped before it is imported (`@@D-1168`), and a skipped
                    // `error` layer made the release handlers throw `Error
                    // 'errorKustomizeReleaseTokenMissing' not found` at startup — the operator
                    // pod went into CrashLoopBackOff and every Kustomize E2E run failed there.
                    const definition = await kustomizeServer({type: Type});
                    const release = (
                        definition.config as {release?: Record<string, unknown>} | undefined
                    )?.release;
                    assert.deepEqual(
                        Object.keys(release ?? {}).sort(),
                        ['adapter', 'error', 'gateway', 'lukaot'],
                        'the release block names the layers the operator process runs with',
                    );
                },
            ]),
    }),
);
