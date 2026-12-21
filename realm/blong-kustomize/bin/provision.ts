/**
 * provision.ts — the commands that answer without the realm.
 *
 * `init`, `provision` and `secret` write files and shell out to `kubectl`; none of them reads a
 * registry, and all of them have to work from an empty folder, because the tenant that runs them
 * installed this CLI with `npx` and has no checkout @@D-1022. They are `local` commands for that
 * reason — see `CliLocalCommand` in the framework's `cli.ts`.
 *
 * What is provisioned here is only what a reconcile pass cannot: the namespace a declaration lives in,
 * the rights the pass runs under (a pass refuses to write identity at all, @@D-1045), the master key its
 * configuration decrypts with, and — once, at a cut-over — the data the first converge must find. The
 * suite's ServiceAccount, its Jobs, its processes and its Ingresses are the operator's, and a tenant
 * that created them by hand would have a deployment nothing reconciles @@D-1021.
 */
import {spawnSync} from 'node:child_process';
import {
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {parseAllDocuments, parseDocument} from 'yaml';

import {
    masterKeyFrom,
    masterKeyGenerate,
    secretFingerprint,
    secretRandom,
    secretSeal,
} from '@feasibleone/blong-fn/secret';
import {
    AUTH_REVIEW_ROLE,
    SUITE_JOBS_ROLE,
    SUITE_JOBS_ROLE_RULES,
    SUITE_SERVICE_ACCOUNT,
} from '../generator.ts';
import {
    AUTH_REVIEW_RULES,
    OPERATOR_GRANT_PROBES,
    OPERATOR_GROUP,
    OPERATOR_NAME,
    OPERATOR_NAMESPACE,
    OPERATOR_NAMESPACED_RULES,
} from '../operator.ts';
import {MASTER_KEY_ENV, MASTER_KEY_SECRET} from '../plan.ts';
import {DEFAULT_SERVICES_NAMESPACE} from '../services.ts';
import {openYaml, sealedPaths, sealMarked, sealYaml} from './secretYaml.ts';

/**
 * Where a tenant keeps what it provisions: ignored whole, and written by `init` (@@D-1025).
 *
 * The operator's grants used to live in the suite's generated tree, in `…/kustomize/base/grants/`,
 * where every pass skipped them with a message — the one object a pass may not write was kept beside
 * the ones it must (@@D-1027).
 */
const PROVISION_DIR = join('system', 'provision');

/** The tenant's own copy of the master key, beside its rc file: 0600, and ignored with the folder. */
export const MASTER_KEY_FILE = '.master_key';

/** What a master key is: 32 bytes, spelled as 64 hex characters. */
const KEY = /^[0-9a-fA-F]{64}$/;

export interface ISuiteContext {
    /** The folder the commands work from. */
    root: string;
    /** The suite, realm or folder name — the default for `--suite`. */
    name: string;
    /** The namespace the declaration lives in. */
    namespace: string;
    /** `system/kustomize/base`, when the folder holds a tree. */
    tree?: string;
    /** `system/provision`, when the folder holds the tenant's manifests. */
    provision?: string;
    /** Whether a package was found, rather than an empty folder. */
    package: boolean;
}

const readJson = (file: string): Record<string, unknown> | undefined => {
    try {
        return JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    } catch {
        return undefined;
    }
};

/** Whether a folder is a tree a pass can apply: one `kubectl kustomize` can build. */
const isTree = (folder: string): boolean => existsSync(join(folder, 'kustomization.yaml'));

/**
 * Walk up from a folder for the package that owns it, and read what it says about its deployment.
 *
 * An empty folder is not an error: a tenant with `npx` has nothing but a working directory, so the
 * answer is a generic context named after the folder. What the walk looks for is a `package.json`,
 * because that is what names a package — a folder with no package is nobody's suite, whatever else it
 * holds.
 */
export const detectSuite = (
    from: string = process.cwd(),
    flags: {suite?: string; namespace?: string} = {},
): ISuiteContext => {
    let folder = resolve(from);
    for (;;) {
        const pkg = readJson(join(folder, 'package.json'));
        if (pkg) {
            const packageName = String(pkg.name ?? '');
            const name = flags.suite ?? (packageName.replace(/^@[^/]+\//, '') || 'blong');
            const provision = join(folder, PROVISION_DIR);
            const tree = join(folder, 'system', 'kustomize', 'base');
            const namespaceFile = join(provision, 'namespace.yaml');
            // The namespace is read from the manifest that creates it rather than guessed from the
            // name: a package name and a namespace disagree often enough that guessing rewrites the
            // wrong one.
            const declared = existsSync(namespaceFile)
                ? /^\s{2}name:\s*(\S+)\s*$/m.exec(readFileSync(namespaceFile, 'utf8'))?.[1]
                : undefined;
            return {
                root: folder,
                name,
                namespace: flags.namespace ?? declared ?? name,
                // A directory is not a tree: a generation run that stopped halfway leaves empty
                // folders behind, and taking one for a tree sends the pass at a folder `kubectl
                // kustomize` cannot build. The kustomization is what says it is one.
                ...(isTree(tree) ? {tree} : {}),
                ...(existsSync(provision) ? {provision} : {}),
                package: true,
            };
        }
        const parent = dirname(folder);
        if (parent === folder) break;
        folder = parent;
    }
    const name = flags.suite ?? resolve(from).split('/').pop() ?? 'blong';
    // The folder may be nobody's package and still hold what a previous `init` wrote: a tenant that
    // installed the CLI with npx provisions from the directory it stands in, and `provision` has to
    // find the same manifests `init` put there.
    const root = resolve(from);
    const provision = join(root, PROVISION_DIR);
    const tree = join(root, 'system', 'kustomize', 'base');
    const declared = existsSync(join(provision, 'kustomization.yaml'))
        ? /^namespace:\s*(\S+)\s*$/m.exec(
              readFileSync(join(provision, 'kustomization.yaml'), 'utf8'),
          )?.[1]
        : undefined;
    return {
        root,
        name,
        namespace: flags.namespace ?? declared ?? name,
        ...(isTree(tree) ? {tree} : {}),
        ...(existsSync(provision) ? {provision} : {}),
        package: false,
    };
};

/** A `kubectl` call: printed before it runs, so a failing step is reproducible by hand. */
const kubectl = (
    args: readonly string[],
    options: {input?: string; dryRun?: boolean} = {},
): number => {
    process.stderr.write(`+ kubectl ${args.join(' ')}\n`);
    if (options.dryRun) return 0;
    const result = spawnSync('kubectl', [...args], {
        input: options.input,
        stdio: [options.input === undefined ? 'inherit' : 'pipe', 'inherit', 'inherit'],
    });
    if (result.error) throw new Error(`kubectl: ${result.error.message}`);
    return result.status ?? 1;
};

const say = (message: string): void => {
    process.stderr.write(`${message}\n`);
};

/** Whether the cluster knows the secret, without printing it. */
const secretExists = (namespace: string, name: string): boolean =>
    spawnSync('kubectl', ['-n', namespace, 'get', 'secret', name], {
        stdio: ['ignore', 'ignore', 'ignore'],
    }).status === 0;

/**
 * Whether the cluster's key is the one this folder seals with, or the two fingerprints when it is
 * not.
 *
 * The key is applied by the folder's own `secretGenerator`, which is what makes one command the whole
 * of a tenant's half — and what makes this check necessary: an apply would happily replace a key the
 * namespace already uses, and every value in the rc file would then decrypt to nothing. So a
 * mismatch is a refusal, with the three ways out named, rather than an apply nobody asked for
 * (D-1029). The fingerprints go in the message because two keys on one machine are otherwise
 * indistinguishable, and a message that names neither sends a reader looking for the wrong one
 * (`@@F-907`).
 */
const keyConflict = (
    namespace: string,
    key: string,
): {held: string; folder: string} | undefined => {
    const read = spawnSync(
        'kubectl',
        [
            '-n',
            namespace,
            'get',
            'secret',
            MASTER_KEY_SECRET,
            '-o',
            `jsonpath={.data.${MASTER_KEY_ENV}}`,
        ],
        {encoding: 'utf8'},
    );
    if (read.status !== 0) return;
    const held = Buffer.from(read.stdout.trim(), 'base64').toString('utf8').trim();
    if (held.length === 0 || held === key) return;
    return {
        held: KEY.test(held) ? secretFingerprint(held) : 'a value that is not a key',
        folder: secretFingerprint(key),
    };
};

const ensureMasterKey = (
    namespace: string,
    dryRun: boolean,
    context?: ISuiteContext,
    force = false,
): void => {
    if (secretExists(namespace, MASTER_KEY_SECRET) === false) return;
    const key = masterKey(context?.root ?? process.cwd());
    const conflict = keyConflict(namespace, key);
    if (!conflict) {
        say(`  ${MASTER_KEY_SECRET} in ${namespace} matches this folder's key`);
        return;
    }
    if (force) {
        // Said out loud rather than reported as a match: the apply is about to replace a key the
        // namespace uses, and the values sealed with the old one stop decrypting.
        say(
            `  ${MASTER_KEY_SECRET} in ${namespace} will be replaced by --force (${conflict.held} ` +
                `→ ${conflict.folder}) — re-seal the rc file with this folder’s key, and restart ` +
                'the workloads that read it',
        );
        return;
    }
    throw new Error(
        `${namespace} already holds a ${MASTER_KEY_SECRET} sealed with key ${conflict.held}, and ` +
            `this folder's ${join(PROVISION_DIR, MASTER_KEY_FILE)} holds ${conflict.folder} — ` +
            'applying this folder would replace it, and every value the rc file sealed with the ' +
            'old key would decrypt to nothing. An exported BLONG_MASTER_KEY is not consulted: the ' +
            'file beside the rc is the key. Three ways out: seal again with the cluster’s key ' +
            '(write it into that file, then `blong-kustomize provision seal`), mint a new key for ' +
            'both sides, or pass `--new-key --force` to rotate deliberately and re-seal the rc ' +
            'file with the new one.' +
            (dryRun ? ' (dry run: nothing was applied)' : ''),
    );
};

/** The namespace a provision folder declares, so `-n` and the manifests cannot disagree. */
/** Build a kustomization and apply it, in one pipe: what the folder says is what the cluster gets. */
const kustomizeApply = (path: string, namespace: string | undefined, dryRun: boolean): number => {
    const build = spawnSync('kubectl', ['kustomize', path], {encoding: 'utf8'});
    if (build.error) throw new Error(`kubectl kustomize: ${build.error.message}`);
    if (build.status !== 0) {
        throw new Error(`kubectl kustomize ${path} failed: ${build.stderr.trim()}`);
    }
    const args = ['apply', '-f', '-', ...(namespace ? ['-n', namespace] : [])];
    return kubectl(args, {input: build.stdout, dryRun});
};

/**
 * The namespace this tenant provisions into: the flag, else the folder's own declaration, else what
 * the working directory suggests.
 *
 * The folder is authoritative because it is the tenant's answer: `init --namespace=shop` writes it, and
 * a `provision` run from anywhere else must not silently provision a namespace named after the current
 * directory.
 */
const tenantNamespace = (context: ISuiteContext, flags: IProvisionFlags): string => {
    const folder = context.provision;
    return (
        flags.namespace ?? (folder ? provisionNamespace(folder) : undefined) ?? context.namespace
    );
};

const provisionNamespace = (provision: string): string | undefined => {
    const file = join(provision, 'kustomization.yaml');
    if (!existsSync(file)) return undefined;
    return /^namespace:\s*(\S+)\s*$/m.exec(readFileSync(file, 'utf8'))?.[1];
};

export interface IProvisionFlags {
    suite?: string;
    namespace?: string;
    tree?: string;
    cr?: string;
    dump?: string;
    database?: string;
    mysqlNamespace?: string;
    mysqlDeploy?: string;
    dir?: string;
    paths?: string[];
    set?: string[];
    file?: string;
    value?: string;
    random?: number | true;
    force?: boolean;
    allowSample?: boolean;
    newKey?: boolean;
    forceRc?: boolean;
    /** Rewrite the tenant's declaration — its hosts and what a release named — with a fresh draft. */
    forceDeclaration?: boolean;
    noDeclaration?: boolean;
    /** The namespaces a pass's services run in, when the folder cannot say — repeatable. */
    servicesNamespace?: string[];
    operator?: string;
    operatorNamespace?: string;
    dryRun?: boolean;
    json?: boolean;
}

/** A flag that repeats (`--set a=b --set c=d`) or lists with commas; either spelling is one list. */
const listOf = (value: unknown): string[] | undefined =>
    Array.isArray(value) ? value.map(String) : pathList(value);

const pathList = (value: unknown): string[] | undefined =>
    typeof value === 'string' && value.trim()
        ? value
              .split(',')
              .map(entry => entry.trim())
              .filter(Boolean)
        : undefined;

/** Read the flags both command families accept, dropping what was not given. */
export const flagsOf = (argv: Record<string, unknown>): IProvisionFlags => ({
    ...(typeof argv.suite === 'string' ? {suite: argv.suite} : {}),
    ...(typeof argv.namespace === 'string' ? {namespace: argv.namespace} : {}),
    ...(typeof argv.tree === 'string' ? {tree: argv.tree} : {}),
    ...(typeof argv.cr === 'string' ? {cr: argv.cr} : {}),
    ...(typeof argv.dump === 'string' ? {dump: argv.dump} : {}),
    ...(typeof argv.database === 'string' ? {database: argv.database} : {}),
    ...(typeof argv['mysql-namespace'] === 'string'
        ? {mysqlNamespace: argv['mysql-namespace']}
        : {}),
    ...(typeof argv['mysql-deploy'] === 'string' ? {mysqlDeploy: argv['mysql-deploy']} : {}),
    ...(typeof argv.dir === 'string' ? {dir: argv.dir} : {}),
    ...(listOf(argv.set) ? {set: listOf(argv.set)} : {}),
    ...(pathList(argv.paths) ? {paths: pathList(argv.paths)} : {}),
    ...(typeof argv.file === 'string' ? {file: argv.file} : {}),
    ...(typeof argv.value === 'string' ? {value: argv.value} : {}),
    ...(argv.random === undefined
        ? {}
        : {random: typeof argv.random === 'string' ? Number(argv.random) : true}),
    ...(argv.force === true ? {force: true} : {}),
    ...(argv.new === true ? {newKey: true} : {}),
    ...(argv['force-rc'] === true ? {forceRc: true} : {}),
    ...(argv['force-declaration'] === true ? {forceDeclaration: true} : {}),
    // `--no-…` is not available: minimist reads it as the negation of `…` (`{declaration: false}`),
    // which is a different flag from the one a caller thinks they wrote.
    ...(argv['without-declaration'] === true ? {noDeclaration: true} : {}),
    ...(listOf(argv['services-namespace'])
        ? {servicesNamespace: listOf(argv['services-namespace'])}
        : {}),
    ...(typeof argv.operator === 'string' ? {operator: argv.operator} : {}),
    ...(typeof argv['operator-namespace'] === 'string'
        ? {operatorNamespace: argv['operator-namespace']}
        : {}),
    ...(argv['allow-sample'] === true ? {allowSample: true} : {}),
    ...(argv['dry-run'] === true ? {dryRun: true} : {}),
    ...(argv.json === true ? {json: true} : {}),
});

/**
 * Write one value into a YAML file at a dotted path, leaving comments and the rest of the document
 * as they are.
 *
 * A pipeline knows the credentials it provisions with, and a command that made it paste them into a
 * file would be a command that needs a heredoc beside it. `--secret` is deliberately not a flag: a
 * value is sealed afterwards (`secret seal`), so the file never holds the plaintext for longer than
 * the edit.
 */
const setIn = (file: string, path: string, value: string): void => {
    const document = parseDocument(readFileSync(file, 'utf8'));
    if (document.errors.length) throw new Error(`${file}: ${document.errors[0].message}`);
    document.setIn(path.split('.'), value);
    writeFileSync(file, document.toString());
};

const write = (file: string, content: string, force: boolean): boolean => {
    if (existsSync(file) && !force) {
        say(`  ${file} exists; left as it is (--force rewrites it)`);
        return false;
    }
    mkdirSync(dirname(file), {recursive: true});
    writeFileSync(file, content);
    say(`  wrote ${file}`);
    return true;
};

/**
 * `init` — the two files a tenant edits, in a suite or in an empty folder.
 *
 * It writes the manifests that create the namespace and the rc Secret, the rc file itself, and the
 * master key the rc is sealed with — minted here, so the folder is the tenant's from the first run
 * and no exported key can be mistaken for its own (`@@F-907`). Nothing is invented that a tenant has
 * to discover later: every value it cannot know is a placeholder with the sentence that explains it.
 */
/**
 * The master key this tenant holds, and the only one it seals with: the file `init` writes.
 *
 * `BLONG_MASTER_KEY` is deliberately not read (`@@F-907`). A shell that exports a key — a
 * developer's own, the one that opens another tenant's rc — is a shell whose `provision` would seal
 * this tenant's values with it and then compare them with the cluster's, and nothing in the message
 * said which key came from where. The file is the tenant's answer and the same bytes the
 * `blong-master-key` Secret is applied from, so it is the only source; a folder without one is told
 * so rather than quietly sealed with a key from somewhere else. It is written 0600 inside a folder
 * that is ignored whole, and never printed.
 */
export const masterKey = (root: string = process.cwd()): string => {
    const file = join(root, PROVISION_DIR, MASTER_KEY_FILE);
    if (!existsSync(file)) {
        throw new Error(
            `no master key at ${file}. The key this tenant seals with is the file ` +
                '`blong-kustomize init` writes beside the rc, and it is the same bytes as the ' +
                `${MASTER_KEY_SECRET} Secret in the namespace. An exported ${MASTER_KEY_ENV} is ` +
                'deliberately not read here: a shell that exports another tenant’s key would seal ' +
                'this file with it. Write the key the namespace holds into that file, or run ' +
                '`blong-kustomize init` for a new tenant.',
        );
    }
    const key = readFileSync(file, 'utf8').trim();
    if (!KEY.test(key)) throw new Error(`${file} does not hold a 64-character hex key`);
    return key;
};

/**
 * The key a `secret` verb reads with, and where it came from.
 *
 * `secret` works on any file, including one that lives in no tenant folder — the repository's own
 * rc, a config a colleague exported — so it falls back to the environment when the folder holds no
 * file. What it never does is fall back silently: the caller prints the source, because a value read
 * with the wrong key is exactly the failure these verbs make visible (`@@F-907`).
 */
export const secretKey = (root: string = process.cwd()): {key: string; source: string} => {
    const file = join(root, PROVISION_DIR, MASTER_KEY_FILE);
    if (existsSync(file)) {
        const key = readFileSync(file, 'utf8').trim();
        if (!KEY.test(key)) throw new Error(`${file} does not hold a 64-character hex key`);
        return {key, source: file};
    }
    return {
        key: masterKeyFrom(),
        source: `${MASTER_KEY_ENV} (no ${join(PROVISION_DIR, MASTER_KEY_FILE)} under ${resolve(root)})`,
    };
};

/** The cluster-scoped pod-read role a generated Prometheus service needs for Kubernetes SD. */
export const PROMETHEUS_POD_DISCOVERY_ROLE = 'blong-prometheus-pod-discovery';

/**
 * Whether the declaration opts a Prometheus service in, and the namespace its workload runs in.
 *
 * The Prometheus workload runs as the suite's ServiceAccount in the services namespace, so the
 * cluster-wide pod read that Kubernetes SD needs is granted to that identity there. The role and
 * its binding are cluster-scoped, which is why they belong in the tenant's grants folder rather
 * than in the generated tree: a reconcile pass may not write a cluster-scoped grant (@@D-1045).
 */
const declaredPrometheusGrant = (text: string): {namespace: string} | undefined => {
    const document = parseDocument(text);
    if (document.errors.length) {
        throw new Error(`the declaration is not valid YAML: ${document.errors[0].message}`);
    }
    const parsed = document.toJS() as {
        spec?: {services?: Record<string, unknown>; servicesNamespace?: string};
    };
    const value = parsed.spec?.services?.prometheus;
    if (value === undefined || value === false) return undefined;
    return {
        namespace:
            typeof parsed.spec?.servicesNamespace === 'string'
                ? parsed.spec.servicesNamespace
                : DEFAULT_SERVICES_NAMESPACE,
    };
};

/**
 * The services namespace a declaration names, when it names one.
 *
 * Read back from the declaration rather than asked for, because the declaration is where the
 * tenant says which services it brings and where they run: a folder made from a suite's example
 * already carries `services` and `servicesNamespace`, and a caller who brings its own declaration
 * passes `--services-namespace` (@@T-837). A service a declaration switched *off* still counts:
 * its workload may be gone, and the objects it left behind are the pass's to find and remove.
 */
const declaredServicesNamespace = (text: string): string[] => {
    const document = parseDocument(text);
    if (document.errors.length) {
        throw new Error(`the declaration is not valid YAML: ${document.errors[0].message}`);
    }
    // `getIn` rather than `get`: a node's properties are not a plain object's, so `spec.services`
    // reads as undefined on the map itself and the derivation would silently find nothing.
    const named = document.getIn(['spec', 'servicesNamespace']);
    const services = document.getIn(['spec', 'services']) as {items?: unknown[]} | undefined;
    if (typeof named !== 'string' && (services?.items?.length ?? 0) === 0) return [];
    return [typeof named === 'string' ? named : DEFAULT_SERVICES_NAMESPACE];
};

/**
 * The namespaces a reconcile pass reads, and therefore the ones that need a grant.
 *
 * The suite's own is one of them; the rest are the namespace its services run in. A pass discovers
 * what a suite owns by its labels, so it *reads* the services namespace whether or not the active
 * profile still generates a workload there. Rights limited to the suite's namespace fail on that
 * read rather than on an apply, which is how a pass reports five errors and never converges.
 */
const grantNamespaces = (
    folder: string,
    flags: IProvisionFlags,
    tenant: string,
): {namespaces: string[]; extras: string[]} => {
    const file = join(folder, 'blongdeployment.yaml');
    const declared = existsSync(file) ? declaredServicesNamespace(readFileSync(file, 'utf8')) : [];
    // A folder the tenant already has is part of the answer: `--without-declaration` leaves nothing
    // in the folder to read, and a namespace granted once should not need the flag that named it a
    // second time. Removing one is deleting its folder, which is an act rather than an omission.
    const existing = join(folder, 'namespaces');
    const folders = existsSync(existing)
        ? readdirSync(existing)
              .filter(name => statSync(join(existing, name)).isDirectory())
              .sort()
        : [];
    const namespaces = [
        ...new Set(
            [tenant, ...folders, ...(flags.servicesNamespace ?? []), ...declared].filter(Boolean),
        ),
    ];
    return {namespaces, extras: namespaces.filter(namespace => namespace !== tenant)};
};

/**
 * The Namespace objects the folder creates: the tenant's own, and one per namespace a pass reads.
 *
 * A pass never applies a `Namespace` — the install creates them and owns their lifecycle
 * (`INSTALL_OWNED_KINDS`) — so a services namespace nobody creates is a namespace the operator's
 * grant cannot land in: a Role for a namespace that is not there is refused by the API server.
 * These travel as their own files and are applied *ahead of* the kustomization, because the root
 * `namespace:` field renames every `Namespace` object the composer meets, and an extra one would
 * collide with the tenant's own (@@F-440).
 */
const namespaceResources = (
    tenant: string,
    extras: string[],
    suite: string,
): Record<string, string> => {
    const labels = [
        `    app.kubernetes.io/managed-by: blong-kustomize`,
        `    app.kubernetes.io/part-of: ${suite}`,
    ];
    const files: Record<string, string> = {
        'namespace.yaml': [
            "# The namespace the declaration lives in. A namespace is the tenant's, not the",
            "# operator's: a reconcile pass is started by a declaration, and a declaration is a",
            '# namespaced object.',
            'apiVersion: v1',
            'kind: Namespace',
            'metadata:',
            `  name: ${tenant}`,
            '  labels:',
            ...labels,
            '',
        ].join('\n'),
    };
    for (const namespace of extras) {
        files[`namespaces/${namespace}/namespace.yaml`] = [
            '# Where this deployment’s services run. A pass reads it — the objects a service left',
            '# behind are found by label whether or not the service still runs — so the tenant',
            '# creates it before granting the operator anything in it.',
            'apiVersion: v1',
            'kind: Namespace',
            'metadata:',
            `  name: ${namespace}`,
            '  labels:',
            ...labels,
            '',
        ].join('\n');
    }
    return files;
};

/**
 * The grants in this tenant's namespaces: the operator's own rights, and the identity its pods run
 * under. The one part a pass never writes — a pass that may write a `Role` is a pass that can widen
 * its own rights, so both sides of that transaction belong to the draft (`@@D-1045`).
 */
export const grantResources = (
    tenant: string,
    extras: string[],
    suite: string,
    prometheus?: {namespace: string},
): Record<string, string> => {
    const labels = [
        `    app.kubernetes.io/managed-by: blong-kustomize`,
        `    app.kubernetes.io/part-of: ${suite}`,
    ];
    const files: Record<string, string> = {};
    for (const namespace of [tenant, ...extras]) {
        // The tenant's own objects keep the plain names — they are the ones a reader looks for, and a
        // suffix would make every folder's first file a special case. The objects keep their names in
        // every namespace, which is what lets a workload name one without knowing where it is.
        const folder = namespace === tenant ? 'grants' : join('namespaces', namespace);
        // The suite's identity, first in the folder: a pod whose ServiceAccount does not exist is
        // refused before it starts, and a pass writes the Jobs that name it.
        files[join(folder, 'service-account.yaml')] = [
            "# The identity the suite's pods run under. Applied here rather than by a pass, which",
            '# holds no identity verbs at all (`@@D-1045`).',
            'apiVersion: v1',
            'kind: ServiceAccount',
            'metadata:',
            `  name: ${SUITE_SERVICE_ACCOUNT}`,
            `  namespace: ${namespace}`,
            '  labels:',
            ...labels,
            '',
        ].join('\n');
        files[join(folder, `${SUITE_JOBS_ROLE}-role.yaml`)] = [
            "# What the suite's pods may do: read the batch objects it owns and the kinds its UI",
            '# reports on. The rules are the generator\u2019s, so the workload that names the identity and',
            '# the identity itself cannot disagree.',
            'apiVersion: rbac.authorization.k8s.io/v1',
            'kind: Role',
            'metadata:',
            `  name: ${SUITE_JOBS_ROLE}`,
            `  namespace: ${namespace}`,
            '  labels:',
            ...labels,
            'rules:',
            ...SUITE_JOBS_ROLE_RULES.flatMap(rule => [
                `  - apiGroups: [${rule.apiGroups.map(group => `'${group}'`).join(', ')}]`,
                `    resources: [${rule.resources.join(', ')}]`,
                `    verbs: [${rule.verbs.join(', ')}]`,
            ]),
            '',
        ].join('\n');
        files[join(folder, `${SUITE_JOBS_ROLE}-rolebinding.yaml`)] = [
            '# The binding between them. It names a role in its own namespace, so it travels beside',
            '# it rather than with the cluster-scoped grants.',
            'apiVersion: rbac.authorization.k8s.io/v1',
            'kind: RoleBinding',
            'metadata:',
            `  name: ${SUITE_JOBS_ROLE}`,
            `  namespace: ${namespace}`,
            '  labels:',
            ...labels,
            'roleRef:',
            '  apiGroup: rbac.authorization.k8s.io',
            '  kind: Role',
            `  name: ${SUITE_JOBS_ROLE}`,
            'subjects:',
            '  - kind: ServiceAccount',
            `    name: ${SUITE_SERVICE_ACCOUNT}`,
            `    namespace: ${namespace}`,
            '',
        ].join('\n');
        files[join(folder, 'blong-operator-role.yaml')] = [
            "# The operator's rights in this namespace — workloads only: identity is the draft's,",
            '# so a pass can neither grant a right nor escalate one (`@@D-1045`). The rules are the',
            "# operator's own, `OPERATOR_NAMESPACED_RULES`, so the file and the verbs cannot disagree.",
            'apiVersion: rbac.authorization.k8s.io/v1',
            'kind: Role',
            'metadata:',
            `  name: ${OPERATOR_NAME}`,
            `  namespace: ${namespace}`,
            '  labels:',
            ...labels,
            'rules:',
            ...OPERATOR_NAMESPACED_RULES.flatMap(rule => [
                `  - apiGroups: [${rule.apiGroups.map(group => `'${group}'`).join(', ')}]`,
                `    resources: [${rule.resources.join(', ')}]`,
                `    verbs: [${rule.verbs.join(', ')}]`,
            ]),
            '',
        ].join('\n');
        files[join(folder, 'blong-operator-rolebinding.yaml')] = [
            'apiVersion: rbac.authorization.k8s.io/v1',
            'kind: RoleBinding',
            'metadata:',
            `  name: ${OPERATOR_NAME}`,
            `  namespace: ${namespace}`,
            '  labels:',
            ...labels,
            'roleRef:',
            '  apiGroup: rbac.authorization.k8s.io',
            '  kind: Role',
            `  name: ${OPERATOR_NAME}`,
            'subjects:',
            '  - kind: ServiceAccount',
            `    name: ${OPERATOR_NAME}`,
            `    namespace: ${OPERATOR_NAMESPACE}`,
            '',
        ].join('\n');
    }
    // One role for the whole cluster, because its rules are the same for every suite; the binding
    // is not, because its subject is this suite's identity.
    files['grants/auth-review.yaml'] = [
        "# The UI's right to ask the cluster about a caller: a `TokenReview` and a",
        '# `SubjectAccessReview`, both cluster-scoped. Cluster-scoped, so a pass may not write it.',
        'apiVersion: rbac.authorization.k8s.io/v1',
        'kind: ClusterRole',
        'metadata:',
        `  name: ${AUTH_REVIEW_ROLE}`,
        '  labels:',
        ...labels,
        'rules:',
        ...AUTH_REVIEW_RULES.flatMap(rule => [
            `  - apiGroups: [${rule.apiGroups.map(group => `'${group}'`).join(', ')}]`,
            `    resources: [${rule.resources.join(', ')}]`,
            `    verbs: [${rule.verbs.join(', ')}]`,
        ]),
        '',
    ].join('\n');
    files['grants/auth-review-binding.yaml'] = [
        'apiVersion: rbac.authorization.k8s.io/v1',
        'kind: ClusterRoleBinding',
        'metadata:',
        `  name: ${suite === tenant ? tenant : `${tenant}-${suite}`}-${AUTH_REVIEW_ROLE}`,
        '  labels:',
        ...labels,
        'roleRef:',
        '  apiGroup: rbac.authorization.k8s.io',
        '  kind: ClusterRole',
        `  name: ${AUTH_REVIEW_ROLE}`,
        'subjects:',
        '  - kind: ServiceAccount',
        `    name: ${SUITE_SERVICE_ACCOUNT}`,
        `    namespace: ${tenant}`,
        '',
    ].join('\n');
    if (prometheus) {
        files['grants/prometheus-pod-discovery.yaml'] = [
            "# The pod read a generated Prometheus needs for Kubernetes SD: cluster-scoped, so a pass",
            '# may not write it and `provision` owns it instead (`@@D-1486`).',
            'apiVersion: rbac.authorization.k8s.io/v1',
            'kind: ClusterRole',
            'metadata:',
            `  name: ${PROMETHEUS_POD_DISCOVERY_ROLE}`,
            '  labels:',
            ...labels,
            'rules:',
            '  - apiGroups: [\'\']',
            '    resources: [pods]',
            '    verbs: [get, list, watch]',
            '',
        ].join('\n');
        files['grants/prometheus-pod-discovery-binding.yaml'] = [
            'apiVersion: rbac.authorization.k8s.io/v1',
            'kind: ClusterRoleBinding',
            'metadata:',
            `  name: ${suite === tenant ? tenant : `${tenant}-${suite}`}-prometheus-pod-discovery`,
            '  labels:',
            ...labels,
            'roleRef:',
            '  apiGroup: rbac.authorization.k8s.io',
            '  kind: ClusterRole',
            `  name: ${PROMETHEUS_POD_DISCOVERY_ROLE}`,
            'subjects:',
            '  - kind: ServiceAccount',
            `    name: ${SUITE_SERVICE_ACCOUNT}`,
            `    namespace: ${prometheus.namespace}`,
            '',
        ].join('\n');
    }
    return files;
};

/**
 * The folder's kustomization, generated: the namespace, the grants in the order a pass needs them,
 * the tenant's rc Secret and the declaration.
 *
 * Rewritten by `provision` as well as written by `init`, because the grants follow what the
 * declaration names: a tenant that adds a service to its declaration and re-runs `provision` gets
 * the grant that service's namespace needs, without editing a generated file by hand (@@T-837).
 *
 * The extra namespaces are deliberately *not* in `resources`: the `namespace:` field below renames
 * every `Namespace` object the composer meets, so a second one would be renamed into the first and
 * the two would collide. `provision` applies `namespaces/` ahead of this folder instead (@@F-440).
 */
const kustomizationText = (namespace: string, grants: string[], hasDeclaration: boolean): string =>
    [
        '# What a tenant has before its declaration converges, applied together:',
        '#',
        '#     kubectl kustomize system/provision | kubectl apply -f -',
        '#',
        '# The namespace, the identity its pods run under and the rights the operator runs under here,',
        "# the tenant's rc Secret and the declaration — in that order, which is the order `kubectl",
        '# apply` uses. Everything else a deployment needs is the operator\u2019s.',
        '#',
        '# Generated: `provision` rewrites this file when the grants change, so a tenant edits the rc',
        '# file rather than this one.',
        'apiVersion: kustomize.config.k8s.io/v1beta1',
        'kind: Kustomization',
        `namespace: ${namespace}`,
        'resources:',
        '  - namespace.yaml',
        ...grants.map(path => `  - ${path}`),
        ...(hasDeclaration ? ['  - blongdeployment.yaml'] : []),
        'secretGenerator:',
        '  - name: blong-releaserc-etc',
        '    files:',
        '      - blong_releaserc=rc/blong_releaserc',
        '    options:',
        '      # The name is fixed: the workloads read it, and a hash suffix would rename it',
        '      # under them on every value change.',
        '      disableNameSuffixHash: true',
        '  # The key the rc file is sealed with, written by `init` beside it. Listed here rather',
        '  # than applied by the command, so the folder is the whole of what a tenant provisions —',
        '  # and `provision` refuses to apply it when the cluster already holds a different key,',
        '  # because swapping one under a sealed file makes every value unreadable (D-1029).',
        '  - name: blong-master-key',
        '    files:',
        '      - BLONG_MASTER_KEY=.master_key',
        '    options:',
        '      disableNameSuffixHash: true',
        '',
    ].join('\n');

/**
 * Bring the folder's grants up to what the declaration names, before it is applied.
 *
 * Two things a tenant would otherwise do by hand and forget: add the pair for a namespace a pass
 * reads, and add the namespace itself — a pass may not write a `Namespace`, so a grant for one
 * nobody created is refused by the API server. A file this derives and no longer derives is
 * removed, so the folder stays the whole of what the tenant provisions (@@T-837).
 */
const syncGrants = (
    folder: string,
    tenant: string,
    suite: string,
    flags: IProvisionFlags,
): void => {
    const {extras} = grantNamespaces(folder, flags, tenant);
    const declarationFile = join(folder, 'blongdeployment.yaml');
    const prometheus = existsSync(declarationFile)
        ? declaredPrometheusGrant(readFileSync(declarationFile, 'utf8'))
        : undefined;
    const files = {
        ...namespaceResources(tenant, extras, suite),
        ...grantResources(tenant, extras, suite, prometheus),
    };
    for (const [path, text] of Object.entries(files)) {
        const file = join(folder, path);
        const current = existsSync(file) ? readFileSync(file, 'utf8') : undefined;
        if (current === text) continue;
        mkdirSync(dirname(file), {recursive: true});
        writeFileSync(file, text);
        say(`  ${current === undefined ? 'wrote' : 'updated'} ${file}`);
    }
    // A namespace this tenant stopped naming is a file to remove: the grant for it would otherwise
    // be re-applied by the next folder run, to a namespace nothing needs.
    const keep = new Set(Object.keys(files));
    for (const stale of staleGrantFiles(folder)) {
        if (keep.has(stale)) continue;
        rmSync(join(folder, stale));
        say(`  removed ${join(folder, stale)}`);
    }
    const kustomization = join(folder, 'kustomization.yaml');
    const hasDeclaration =
        existsSync(join(folder, 'blongdeployment.yaml')) &&
        existsSync(kustomization) &&
        /^\s*-\s*blongdeployment\.yaml\s*$/m.test(readFileSync(kustomization, 'utf8'));
    const text = kustomizationText(
        tenant,
        tenantGrants(grantResources(tenant, extras, suite, prometheus)),
        hasDeclaration,
    );
    if (readFileSync(kustomization, 'utf8') !== text) {
        writeFileSync(kustomization, text);
        say(`  updated ${kustomization}`);
    }
};

/** The grant files `syncGrants` owns in the tenant's own half — the suffix-free pair, and nothing else. */
const staleGrantFiles = (folder: string): string[] => {
    const grants = join(folder, 'grants');
    return (existsSync(grants) ? readdirSync(grants) : [])
        .filter(name =>
            /^(blong-operator-(role|rolebinding)(-[^.]*)?|prometheus-pod-discovery(-binding)?)\.yaml$/.test(
                name,
            ),
        )
        .map(name => join('grants', name));
};

/** The files the folder's kustomization lists: the tenant's own half, and nothing an extra carries. */
const tenantGrants = (grants: Record<string, string>): string[] =>
    Object.keys(grants).filter(path => path.startsWith('grants/'));

/** The declaration a tenant keeps: the tree's example when there is one, promoted to a draft. */
const declaration = (
    root: string,
    context: ISuiteContext,
    namespace: string,
    suite: string,
): string => {
    const example = resolve(root, 'system', 'kustomize', 'example', 'blongdeployment.yaml');
    if (existsSync(example)) {
        const document = parseDocument(readFileSync(example, 'utf8'));
        // A sample names every deployment value PLACEHOLDER; `draft: true` is what lets the tenant
        // create the declaration before a release names an artifact, and converge nothing until then.
        document.setIn(['spec', 'draft'], true);
        const text = document.toString();
        return text.includes('draft: true') ? text : `${text}\n`;
    }
    return [
        '# The declaration. A blanket sample for a folder that has no tree to copy one from:',
        '# `spec.draft` keeps a pass from converging until a release names an artifact, and every',
        '# value a deployment owns — the hosts, the artifact — is filled in before that release.',
        'apiVersion: blong.feasible.one/v1alpha1',
        'kind: BlongDeployment',
        'metadata:',
        `  name: ${suite}`,
        `  namespace: ${namespace}`,
        'spec:',
        '  draft: true',
        '  entry: /opt/deploy/suite/index.ts',
        '  # The volume, empty, because a release patches `spec.suiteVolume.artifact` and a',
        '  # JSON-patch `add` needs its parent to exist: a declaration without one makes the',
        '  # first release fail on a path rather than on anything it was asked to do.',
        '  suiteVolume:',
        '    artifact:',
        '      source: url',
        '      url: ""',
        '',
    ].join('\n');
};

/**
 * `init` — every file a tenant needs, in one run.
 *
 * What it writes is one folder: the namespace, the declaration as a draft, the grants a pass refuses,
 * the kustomization that applies them together, the rc file the tenant edits, and the master key the
 * rc is sealed with. The three things a tenant then does are the three the command prints — edit the
 * rc, seal it, provision (@@D-1027).
 */
const init = (context: ISuiteContext, flags: IProvisionFlags): number => {
    const root = flags.dir ? resolve(flags.dir) : context.root;
    const provision = join(root, PROVISION_DIR);
    const suite = flags.suite ?? context.name;
    const namespace = flags.namespace ?? context.namespace;
    say(`init: ${suite} in ${namespace}`);
    // What was found and where the files go, as two facts: a `--dir` target is not the package that
    // named the tenant, and one line for both read as though it were.
    say(
        context.package
            ? `  suite ${context.root}`
            : '  generic configuration: no package above this folder',
    );
    say(`  writing to ${root}`);
    const force = flags.force === true;
    write(join(provision, '.gitignore'), ['*', ''].join('\n'), force);
    // The declaration comes first because it is what the grants are derived from: a tenant that
    // brings services needs the operator granted in the namespace those run in, and the folder is
    // the only thing that grants anything (@@T-837).
    //
    // A tenant whose declaration is produced somewhere else — a pipeline that applies the tree it
    // generated, or a GitOps seam — asks for the folder without one: applying a skeleton beside the
    // real declaration would put two of them in the namespace, and the one that converged first
    // names an artifact nobody published @@D-1030.
    if (flags.noDeclaration !== true) {
        // The declaration is the tenant's answer in a way the other manifests are not: it carries
        // the hosts a deployment serves on and whatever a release last named, and a fresh draft
        // replaces both with `PLACEHOLDER` and `draft: true`. `--force` is about the derived files
        // (namespace, grants, kustomization); this one is kept the way the rc file is, because a
        // regenerate-and-apply that took it back leaves a cluster that cannot generate a tree until
        // the hosts are typed in again (`@@D-1095`).
        const declarationFile = join(provision, 'blongdeployment.yaml');
        if (flags.forceDeclaration === true || !existsSync(declarationFile)) {
            write(
                declarationFile,
                declaration(root, context, namespace, suite),
                flags.forceDeclaration === true,
            );
        } else {
            say(
                `  ${declarationFile} exists; left as it is (--force-declaration rewrites the ` +
                    'hosts and the release it names)',
            );
        }
    }
    const {extras} = grantNamespaces(provision, flags, namespace);
    for (const [path, text] of Object.entries(namespaceResources(namespace, extras, suite))) {
        write(join(provision, path), text, force);
    }
    const declarationFile = join(provision, 'blongdeployment.yaml');
    const prometheus = existsSync(declarationFile)
        ? declaredPrometheusGrant(readFileSync(declarationFile, 'utf8'))
        : undefined;
    const grants = grantResources(namespace, extras, suite, prometheus);
    for (const [path, text] of Object.entries(grants)) {
        write(join(provision, path), text, force);
    }
    write(
        join(provision, 'kustomization.yaml'),
        kustomizationText(
            namespace,
            tenantGrants(grants),
            flags.noDeclaration !== true && existsSync(join(provision, 'blongdeployment.yaml')),
        ),
        force,
    );
    // The rc file itself, not a sample of it. A value this command cannot know is a *comment*, not an
    // empty string: the rc merges over the source configuration, so `user: ""` would override whatever
    // default the suite declared (@@D-1026). A secret is marked `# seal` — the well-known names are
    // sealed without the marker — and `provision` does the sealing (@@D-1027).
    const rcFile = join(provision, 'rc', 'blong_releaserc');
    write(
        rcFile,
        [
            "# This tenant's answers. Nothing in this folder is committed: it is derived from a",
            '# deployment, and what it holds is what that deployment dials.',
            '#',
            '# A secret is sealed before it is applied: `blong-kustomize provision` seals every value',
            '# under a name that is a secret by convention (`password`, `token`, `secret`, `key`…) and',
            '# every value marked with `# seal` after it. Sealing replaces the plaintext with',
            "# ${open('v1.…')}, an authenticated envelope the renderer opens at load with",
            '# BLONG_MASTER_KEY. A value that does not open with the key in the namespace throws',
            '# instead of arriving as rubbish, and a value already sealed is left alone.',
            'srv:',
            '  db:',
            '    knex:',
            '      connection:',
            '        host: db',
            '        port: 3306',
            '# The database, the user and the password are this tenant\u2019s answer, and the commented',
            '# lines below are the three it usually owns. A value here replaces what the suite',
            '# declared - the rc file merges *over* it - so writing `database:` because the',
            '# suite is called that dials a database its user may not reach. The installation grants',
            '# a user one database, and a suite already names it (found in CI, @@F-861).',
            '# `--set srv.db.knex.connection.user=<user>` fills one in without an editor.',
            `        #   database: ${namespace}`,
            '        #   user:',
            "        #   password: <the tenant's>   # seal",
            '',
        ].join('\n'),
        // The rc file is the tenant's answers, and the only copy of them: a rewrite that takes it
        // back costs a credential, so `--force` leaves it alone and `--force-rc` says so out loud.
        flags.forceRc === true,
    );
    const keyFile = join(provision, MASTER_KEY_FILE);
    // `--force` rewrites files; it does not rotate the key. Rotating makes every value the file
    // sealed unreadable and leaves the namespace's Secret holding another key, which is a decision
    // with a migration in it, so it has a flag of its own.
    if (
        flags.newKey === true &&
        flags.force !== true &&
        secretExists(namespace, MASTER_KEY_SECRET)
    ) {
        // A key the namespace already holds is the one its pods decrypt with: minting another makes
        // every sealed value in the rc file unreadable and leaves the Secret holding the old one.
        // That is a rotation with a migration in it, so it is asked for twice.
        throw new Error(
            `${MASTER_KEY_SECRET} already exists in ${namespace}: minting another key would make ` +
                'every sealed value in the rc file unreadable while the Secret kept the old one. ' +
                'Re-seal with the current key, or pass --new-key --force and update the Secret and ' +
                'the rc file together.',
        );
    }
    if (!existsSync(keyFile) || flags.newKey === true) {
        mkdirSync(dirname(keyFile), {recursive: true});
        // Minted here and nowhere else: an exported BLONG_MASTER_KEY is not copied into the folder,
        // because the file is what `provision` seals with and the two would disagree silently
        // (`@@F-907`). A tenant that holds a key already writes it into this file.
        // No trailing newline: `secretGenerator` copies the file's bytes into the Secret's value, so a
        // newline would be part of the key and every sealed value would fail to open with it.
        writeFileSync(keyFile, masterKeyGenerate(), {mode: 0o600});
        say(`  wrote ${keyFile} (0600, ignored with the folder)`);
    } else {
        say(`  ${keyFile} exists; left as it is (--new-key mints another)`);
    }
    // `--set a.b=value` writes what the caller already knows — the credentials a pipeline holds —
    // so the file needs no hand edit and the command needs no heredoc beside it.
    for (const entry of flags.set ?? []) {
        const at = entry.indexOf('=');
        if (at < 1) throw new Error(`--set expects path=value, not '${entry}'`);
        setIn(rcFile, entry.slice(0, at), entry.slice(at + 1));
        say(`  set ${entry.slice(0, at)}`);
    }
    say('');
    say('next:');
    say(`  1. edit ${join(PROVISION_DIR, 'rc', 'blong_releaserc')} — the values this tenant dials`);
    say(
        '  2. blong-kustomize provision           # seals the rc, applies the folder, creates the key',
    );
    say('  3. release the suite — the first release names the artifact and clears `spec.draft`');
    return 0;
};

/**
 * Seal the values in this tenant's rc file: the ones marked `# seal`, and the ones under a name that is
 * a secret by convention.
 *
 * A file with nothing to seal is not rewritten, so the call is safe on every provision and a tenant can
 * edit the file by hand between runs. A path left empty is reported rather than sealed: an empty value
 * overrides a default, which is the one thing a tenant file must not do (@@D-1026).
 */
const seal = (context: ISuiteContext, flags: IProvisionFlags): number => {
    const rcFile = join(
        context.provision ?? join(context.root, PROVISION_DIR),
        'rc',
        'blong_releaserc',
    );
    if (!existsSync(rcFile)) {
        throw new Error(
            `no rc file at ${rcFile}: \`blong-kustomize init\` writes it, with what it can know and ` +
                'commented places for the rest. It is not committed — it holds what this deployment ' +
                'dials and, sealed, its credentials.',
        );
    }
    const text = readFileSync(rcFile, 'utf8');
    // The folder's own key, never the environment's: this is the file the cluster's pods open, and
    // it is sealed with the bytes the `blong-master-key` Secret is applied from (`@@F-907`).
    const key = masterKey(context.root);
    say(
        `  key ${secretFingerprint(key)} from ${join(context.root, PROVISION_DIR, MASTER_KEY_FILE)}`,
    );
    const result = sealMarked(text, key);
    // A dry run reports what it would seal and writes nothing: the file is the tenant's, and a
    // command that edits it while claiming to change nothing is the kind of surprise that costs a
    // credential.
    if (result.text !== text && flags.dryRun !== true) writeFileSync(rcFile, result.text);
    const would = flags.dryRun === true ? 'would seal' : 'sealed';
    for (const path of result.marked) say(`  ${would} ${path} (marked)`);
    for (const path of result.known) say(`  ${would} ${path} (a secret by name)`);
    for (const path of result.missing) say(`  empty, left as it is: ${path}`);
    for (const path of result.templated) say(`  a template, left as it is: ${path}`);
    if (!result.marked.length && !result.known.length) say('  nothing to seal in the rc file');
    return 0;
};

/** Apply the provision folder: namespace, grants, declaration and rc Secret, in that order. */
/**
 * Whether the cluster's CRD declares `spec.draft`.
 *
 * The CRD is install-owned: a release skips it, so an operator released without it keeps a schema
 * that has no such field — and a structural schema **prunes** what it does not declare, without an
 * error. The declaration would apply, lose `draft`, and converge a suite that names no artifact,
 * which is the failure `draft` exists to prevent. So the check is here, before the apply, where a
 * tenant can see why.
 */
const draftSupported = (): boolean => {
    const read = spawnSync(
        'kubectl',
        [
            'get',
            'crd',
            `blongdeployments.${OPERATOR_GROUP}`,
            '-o',
            'jsonpath={.spec.versions[0].schema.openAPIV3Schema.properties.spec.properties.draft}',
        ],
        {encoding: 'utf8'},
    );
    return read.status === 0 && read.stdout.trim().length > 0;
};

const apply = (context: ISuiteContext, flags: IProvisionFlags): number => {
    const folder = context.provision ?? join(context.root, PROVISION_DIR);
    if (!existsSync(join(folder, 'kustomization.yaml'))) {
        throw new Error(
            `no provision folder at ${folder}: \`blong-kustomize init\` writes one — the namespace, ` +
                'the grants, the declaration and the rc Secret, which are the parts of a deployment a ' +
                'reconcile pass cannot write itself. Pass `--dir=<the suite>` when this is not the ' +
                'folder you are standing in.',
        );
    }
    const namespace = tenantNamespace(context, flags);
    say(`provision: ${namespace}`);
    // The grants follow the declaration, so they are brought up to date before anything is applied:
    // a tenant that added a service since `init` gets the grant its namespace needs without
    // re-creating the folder (@@T-837).
    if (flags.dryRun !== true) syncGrants(folder, namespace, flags.suite ?? context.name, flags);
    // Whether the folder *applies* the declaration, not merely whether the file is there: a tenant
    // whose cluster cannot honour `draft` comments the line out and keeps the file for later.
    const declares =
        existsSync(join(folder, 'blongdeployment.yaml')) &&
        /^\s*-\s*blongdeployment\.yaml\s*$/m.test(
            readFileSync(join(folder, 'kustomization.yaml'), 'utf8'),
        );
    if (declares && flags.dryRun !== true && !draftSupported()) {
        throw new Error(
            `the cluster's CRD (blongdeployments.${OPERATOR_GROUP}) declares no \`spec.draft\`, so a ` +
                'draft declaration would be pruned and the suite would converge without an artifact. ' +
                'Apply the install tree first — `npm run deploy` in realm/blong-kustomize, or ' +
                '`kubectl apply -f realm/blong-kustomize/system/operator/base/crd/` — and run this ' +
                'again.',
        );
    }
    // The namespaces a pass reads come before the folder, because a namespaced object cannot be
    // created in a namespace that is not there — and because the folder's root `namespace:` field
    // would rename a `Namespace` it met, so these cannot travel inside it (@@F-440).
    const namespaces = join(folder, 'namespaces');
    for (const name of existsSync(namespaces) ? readdirSync(namespaces).sort() : []) {
        const at = join(namespaces, name);
        if (!statSync(at).isDirectory()) continue;
        // The namespace first and on its own: one `apply -f` of the folder could hand the API
        // server the Role before the namespace it belongs to.
        const created = kubectl(['apply', '-f', join(at, 'namespace.yaml')], {
            dryRun: flags.dryRun === true,
        });
        if (created !== 0) return created;
        const granted = kubectl(['apply', '-f', at], {dryRun: flags.dryRun === true});
        if (granted !== 0) return granted;
    }
    const code = kustomizeApply(folder, undefined, flags.dryRun === true);
    if (code !== 0) return code;
    say('  applied — the declaration is a draft until a release names an artifact');
    return 0;
};

/**
 * The names the folder's `secretGenerator` gives the rc Secret.
 *
 * Read from the kustomization rather than assumed, because the generator is where the name lives
 * and a tenant who renamed it would otherwise be told about a Secret that does not exist.
 */
const rcSecretNames = (kustomization: string): string[] => {
    const document = parseDocument(kustomization);
    if (document.errors.length) {
        throw new Error(`${kustomization}: ${document.errors[0].message}`);
    }
    const parsed = document.toJS() as {
        secretGenerator?: Array<{name?: string; files?: string[]}>;
    };
    return (parsed.secretGenerator ?? [])
        .filter(generator =>
            (generator.files ?? []).some(entry => entry.endsWith('blong_releaserc')),
        )
        .map(generator => String(generator.name ?? ''))
        .filter(Boolean);
};

/**
 * `provision rc` — publish the rc file as the Secret the workloads mount, and nothing else.
 *
 * The rc is the one file a tenant keeps editing after the deployment exists: a new config entry, a
 * rotated token. Applying the whole folder with it re-applies the declaration, which returns
 * `spec.version` and the artifact to a draft until the next release — so a config change used to need
 * a release to undo the apply it just did (`@@D-1095`). This builds the folder's own
 * `secretGenerator` output and applies only the rc Secret, which leaves the declaration, the grants
 * and everything a pass owns alone.
 */
const rcApply = (context: ISuiteContext, flags: IProvisionFlags): number => {
    const folder = context.provision ?? join(context.root, PROVISION_DIR);
    const kustomization = join(folder, 'kustomization.yaml');
    const rcFile = join(folder, 'rc', 'blong_releaserc');
    if (!existsSync(kustomization) || !existsSync(rcFile)) {
        throw new Error(
            `no rc file at ${rcFile}: \`blong-kustomize init\` writes one beside the folder's ` +
                'kustomization, and this verb publishes that file.',
        );
    }
    const names = rcSecretNames(readFileSync(kustomization, 'utf8'));
    if (!names.length) {
        throw new Error(
            `${kustomization} declares no \`secretGenerator\` for \`blong_releaserc\`: one writes the ` +
                'Secret these workloads mount, and without it there is nothing to publish.',
        );
    }
    const build = spawnSync('kubectl', ['kustomize', folder], {encoding: 'utf8'});
    if (build.error) throw new Error(`kubectl kustomize: ${build.error.message}`);
    if (build.status !== 0) {
        throw new Error(`kubectl kustomize ${folder} failed: ${build.stderr.trim()}`);
    }
    const selected = parseAllDocuments(build.stdout)
        .map(document => document.toJS() as {kind?: string; metadata?: {name?: string}})
        .filter(
            object =>
                object?.kind === 'Secret' && names.includes(String(object.metadata?.name ?? '')),
        );
    if (!selected.length) {
        throw new Error(
            `the folder builds no Secret named ${names.join(', ')} — it is what the workloads mount ` +
                'and the names came from its own `secretGenerator`.',
        );
    }
    const code = kubectl(['apply', '-f', '-'], {
        input: selected.map(object => JSON.stringify(object)).join('\n'),
        dryRun: flags.dryRun === true,
    });
    if (code !== 0) return code;
    const namespace = tenantNamespace(context, flags);
    const suite = flags.suite ?? context.name;
    // Both labels, because the jobs carry the suite's name too and a restart is not theirs to take:
    // a migration or fill Job's pod is named by the attempt, so it keeps `instance` for itself.
    say(
        '  applied — the rc is read at load, so restart the processes for it to be read: ' +
            `kubectl -n ${namespace} delete pod -l ` +
            `app.kubernetes.io/name=${suite},app.kubernetes.io/instance=${suite}`,
    );
    return 0;
};

const restore = (context: ISuiteContext, flags: IProvisionFlags): number => {
    if (!flags.dump) {
        throw new Error(
            'no dump named: pass --dump=FILE with a .sql file to restore. Nothing is restored by ' +
                'default — a deployment with no previous data has nothing to copy.',
        );
    }
    const dump = resolve(flags.dump);
    if (!existsSync(dump)) throw new Error(`no dump at ${dump}`);
    const mysqlNamespace = flags.mysqlNamespace ?? 'blong-integration';
    const mysqlDeploy = flags.mysqlDeploy ?? 'mysql';
    const database = flags.database ?? tenantNamespace(context, flags);
    const sql = (statement: string): string[] => [
        '-n',
        mysqlNamespace,
        'exec',
        `deploy/${mysqlDeploy}`,
        '--',
        'sh',
        '-c',
        `mysql -uroot -p"$MYSQL_ROOT_PASSWORD" ${statement}`,
    ];
    const tables = spawnSync(
        'kubectl',
        sql(
            `-N -B -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='${database}'"`,
        ),
        {encoding: 'utf8'},
    );
    const count = Number((tables.stdout ?? '').trim() || 0);
    if (count > 0 && flags.force !== true) {
        throw new Error(
            `${database} already holds ${count} table(s). The restore is for a database with no schema ` +
                'yet: the migration adds tables beside what is there, so a second restore duplicates ' +
                'every row. --force restores anyway, into data this command cannot merge.',
        );
    }
    if (flags.dryRun) {
        say(`+ would create ${database} and restore ${dump} into it (dry run)`);
        return 0;
    }
    kubectl(sql(`-e "CREATE DATABASE IF NOT EXISTS ${database} CHARACTER SET utf8mb4"`));
    // The dump travels on stdin: a file path in `kubectl exec` would need a copy into the pod, and the
    // redirect belongs to this process, not to the shell that runs it.
    process.stderr.write(`+ kubectl exec ... mysql ${database} < ${dump}\n`);
    const loaded = spawnSync(
        'kubectl',
        [
            '-n',
            mysqlNamespace,
            'exec',
            '-i',
            `deploy/${mysqlDeploy}`,
            '--',
            'sh',
            '-c',
            `mysql -uroot -p"$MYSQL_ROOT_PASSWORD" ${database}`,
        ],
        {input: readFileSync(dump), stdio: ['pipe', 'inherit', 'inherit']},
    );
    if (loaded.status !== 0) throw new Error(`restoring ${dump} into ${database} failed`);
    say(`restored ${dump} into ${database}`);
    return 0;
};

const verify = (context: ISuiteContext, flags: IProvisionFlags): number => {
    const operator = flags.operator ?? 'blong-operator';
    const operatorNamespace = flags.operatorNamespace ?? 'blong-system';
    const namespace = tenantNamespace(context, flags);
    const folder = context.provision ?? join(context.root, PROVISION_DIR);
    const {namespaces} = grantNamespaces(folder, flags, namespace);
    const codes: number[] = [];
    codes.push(
        kubectl(['-n', namespace, 'get', 'secret', MASTER_KEY_SECRET], {dryRun: flags.dryRun}),
    );
    // The check worth having: the operator's own identity asking for every verb its code uses — not
    // one sentinel — because a grant is a set, and a rule a release added is what a namespace fails
    // on. A `no` here is the first pass failing with `Kubernetes Access Forbidden`, and the probes
    // are the same list the grant is written from, so the two cannot disagree (`@@F-872`).
    //
    // One verb per kind is enough: a rule grants a kind a set of verbs or none of them, and every rule
    // the operator holds writes, so `create` answers for all of them. No escalation verb is asked
    // about, because none is granted: identity is written here rather than by a pass (`@@D-1045`).
    //
    // Every namespace the pass reads is asked about, because a grant in one of them says nothing
    // about the others, and the namespace a service runs in is the one that gets forgotten. A check
    // that cannot fail is a message, not a check: each answer is kept and the command exits with the
    // first one that is not what a pass needs, so a pipeline can rely on it (`@@F-868`).
    const probes = OPERATOR_GRANT_PROBES;
    for (const granted of namespaces) {
        say(`  ${operator} and the suite identity in ${granted}:`);
        // The identity the pass will *name* rather than write: a namespace whose draft was applied
        // before the identity files existed has a grant that answers yes and workloads that never
        // start (`serviceaccount "blong" not found`).
        codes.push(
            kubectl(['-n', granted, 'get', 'serviceaccount', SUITE_SERVICE_ACCOUNT], {
                dryRun: flags.dryRun,
            }),
        );
        for (const {verb, resource} of probes) {
            codes.push(
                kubectl(
                    [
                        'auth',
                        'can-i',
                        `--as=system:serviceaccount:${operatorNamespace}:${operator}`,
                        verb,
                        resource,
                        '-n',
                        granted,
                    ],
                    {dryRun: flags.dryRun},
                ),
            );
        }
    }
    codes.push(kubectl(['-n', namespace, 'get', 'blongdeployment'], {dryRun: flags.dryRun}));
    const failed = codes.find(code => code !== 0);
    if (failed !== undefined) {
        say('  a check above answered no: the operator would be refused on that namespace');
        return failed || 1;
    }
    return 0;
};

/** `provision <verb>` */
/**
 * `provision [verb]` — the tenant's half of a deployment, applied as one folder.
 *
 * With no verb it is the whole of it: seal the rc file, create the master key's Secret, and apply the
 * provision folder — the namespace, the grants, the declaration and the rc Secret, in the order the
 * kustomization lists them. The verbs exist for the parts a reader wants on their own: `seal` while
 * editing, `apply` after changing the declaration, `verify` to see what a pass will see, and `restore`
 * for the one dump a cut-over copies (@@D-1027).
 */
export const provision = (
    verb: string | undefined,
    context: ISuiteContext,
    flags: IProvisionFlags,
): number => {
    // `--dir` names the suite, and every verb has to honour it: a caller standing at a repository
    // root finds *its* package first, so the folder it was pointed at is the only thing that says
    // where the tenant's manifests are. `init` already resolved it this way; `provision` looked at
    // the package it stood in and reported a folder that `init` had written somewhere else
    // (@@F-869).
    const scope = flags.dir ? detectSuite(resolve(flags.dir), flags) : context;
    switch (verb) {
        case undefined:
        case '':
            seal(scope, flags);
            // Before the apply: the folder writes the key, so a mismatch has to stop it rather than be
            // reported after it has already replaced what the cluster held.
            ensureMasterKey(
                tenantNamespace(scope, flags),
                flags.dryRun === true,
                scope,
                flags.force === true,
            );
            return apply(scope, flags);
        case 'seal':
            return seal(scope, flags);
        case 'rc':
            // Sealed first, always: the folder's rc is what the workloads mount, and a plaintext
            // value under a name that is a secret by convention — or marked `# seal` because it is
            // one (`ticket.github.auth` is not a name this tool knows) — would be published as it
            // is. Sealing is idempotent, so the verb is safe to run on a file that is already done.
            seal(scope, flags);
            return rcApply(scope, flags);
        case 'apply':
            ensureMasterKey(
                tenantNamespace(scope, flags),
                flags.dryRun === true,
                scope,
                flags.force === true,
            );
            return apply(scope, flags);
        case 'restore':
            return restore(scope, flags);
        case 'verify':
            return verify(scope, flags);
        default:
            throw new Error(
                `provision: unknown verb '${verb ?? ''}'. Run \`blong-kustomize provision --help\`.`,
            );
    }
};

/** `secret <verb>` */
export const secret = (
    verb: string | undefined,
    flags: IProvisionFlags,
    root: string = process.cwd(),
): number => {
    const out = (value: string): void => {
        process.stdout.write(`${value}\n`);
    };
    switch (verb) {
        case 'key': {
            if (flags.newKey === true) {
                out(masterKeyGenerate());
                return 0;
            }
            // Not printed: a key on stdout is a key in a log. What it answers is whether it is
            // usable, and which of the two sources it came from.
            const {key, source} = secretKey(root);
            say(
                `${source} holds a 64-character hex key (${secretFingerprint(key)}); --new mints ` +
                    'another',
            );
            return 0;
        }
        case 'value': {
            const {key, source} = secretKey(root);
            say(`  key ${secretFingerprint(key)} from ${source}`);
            if (flags.random !== undefined) {
                const bytes = typeof flags.random === 'number' ? flags.random : 32;
                out(secretSeal(key, secretRandom(bytes)));
                return 0;
            }
            if (flags.value === undefined)
                throw new Error('pass --value=STRING or --random[=BYTES]');
            out(secretSeal(key, flags.value));
            return 0;
        }
        case 'seal': {
            if (!flags.file) throw new Error('pass --file=FILE');
            const {key, source} = secretKey(root);
            say(`  key ${secretFingerprint(key)} from ${source}`);
            const file = resolve(flags.file);
            const text = readFileSync(file, 'utf8');
            const paths = flags.paths ?? [];
            const result = sealYaml(text, paths, key);
            if (result.text !== text) writeFileSync(file, result.text);
            for (const path of result.sealed) say(`sealed ${path}`);
            for (const path of result.already) say(`already sealed ${path}`);
            for (const path of result.templated) say(`a template, left as it is: ${path}`);
            for (const path of result.missing) say(`not a string, or not there: ${path}`);
            if (!paths.length) say('nothing named: pass --paths=a.b,c.d');
            return 0;
        }
        case 'open': {
            if (!flags.file) throw new Error('pass --file=FILE');
            const {key, source} = secretKey(root);
            say(`  key ${secretFingerprint(key)} from ${source}`);
            const text = readFileSync(resolve(flags.file), 'utf8');
            const paths = flags.paths ?? sealedPaths(text);
            const result = openYaml(text, paths, key);
            for (const entry of result.opened) out(`${entry.path}=${entry.value}`);
            for (const path of result.missing) say(`not a string, or not there: ${path}`);
            for (const path of result.plain) say(`not sealed: ${path}`);
            return 0;
        }
        case 'list': {
            if (!flags.file) throw new Error('pass --file=FILE');
            for (const path of sealedPaths(readFileSync(resolve(flags.file), 'utf8'))) out(path);
            return 0;
        }
        default:
            throw new Error(
                `secret: unknown verb '${verb ?? ''}'. Run \`blong-kustomize secret --help\`.`,
            );
    }
};

export {init};
