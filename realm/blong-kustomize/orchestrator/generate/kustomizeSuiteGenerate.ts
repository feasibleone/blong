import {handler, type IMeta} from '@feasibleone/blong';
import {execFile} from 'node:child_process';
import {
    cpSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    renameSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import {homedir} from 'node:os';
import {dirname, join} from 'node:path';
import {promisify} from 'node:util';
import {artifactEntry, artifactEntryPath, type KustomizeTree} from '../../generator.ts';
import {materializeGeneratedTree} from '../../materialize.ts';
import {OPERATOR_ENV} from '../../operator.ts';
import {DEFAULT_RETENTION, type IBlongDeploymentSpec, type IPlanConfig} from '../../plan.ts';
const run = promisify(execFile);

/** How long a generation may take before the pass reports it rather than waiting on it. */
const GENERATE_TIMEOUT_MILLIS = 180_000;

/** Where generated trees live: a directory per suite (the realm config's `generationRoot` wins). */
const generationRoot = (configured?: string): string =>
    configured ?? join(homedir(), '.blong', 'generations');

/**
 * Move a finished generation over the tree's target directory.
 *
 * Replaced rather than merged: the output directory is per *suite* while a base belongs to one
 * *artifact*, so a base left by an earlier version must not survive into this pass. Two passes can
 * finish at once, and the loser's `rename` answers `ENOTEMPTY` against the winner's directory, so
 * the clear-and-rename is retried rather than reported: the winner's tree is as good as this one.
 */
const swapTree = (from: string, to: string): void => {
    for (let attempt = 0; ; attempt++) {
        rmSync(to, {recursive: true, force: true});
        try {
            renameSync(from, to);
            return;
        } catch (error) {
            const code = (error as NodeJS.ErrnoException).code;
            if ((code !== 'ENOTEMPTY' && code !== 'EEXIST') || attempt >= 4) throw error;
        }
    }
};
/**
 * The base a deploy shipped, when its artifact carries one: the tree's repository half, generated in dev or
 * CI and packaged with the suite it belongs to.
 *
 * Beside the suite's entry point is where the deploy layout puts a package's own files, so that is asked
 * first; the suite's name is what a CR calls it, so that is asked second; and one bounded walk answers for
 * a layout neither guess knows. Absent is a real answer: an artifact packaged before anything generated a
 * tree has none, and the pass then writes the tree whole as it always did .
 */
const shippedBase = (artifact: string, entry: string, suite: string): string | undefined => {
    const beside = join(dirname(entry), 'system', 'kustomize', 'base');
    if (existsSync(join(beside, 'kustomization.yaml'))) return beside;
    const named = join(artifact, 'suite', suite, 'system', 'kustomize', 'base');
    if (existsSync(join(named, 'kustomization.yaml'))) return named;
    const marker = readdirSync(artifact, {recursive: true})
        .map(path => String(path))
        .find(path => path.endsWith('system/kustomize/base/kustomization.yaml'));
    return marker ? join(artifact, dirname(marker)) : undefined;
};

/**
 * kustomize.suite.generate — write the tree for a CR by loading that suite's artifact in a child
 * (@@D-395 @@D-398 @@D-488 @@D-490).
 */
export const CHILD_ENTRY_ENV = 'KUSTOMIZE_CHILD_ENTRY';

/**
 * The command line the child is run with.
 *
 * Exported because the one argument that differs between the two paths decides whether a pass applies a tree
 * or a design half: an artifact that ships the base gets the overlay written beside it, one that does not
 * gets the tree whole, and neither path leaves that to a default — the layout a repository wants is the
 * half a pass cannot apply (@@D-490).
 */
export const suiteGenerateArgs = ({
    entry,
    specFile,
    outputDir,
    base,
    namespace,
    name,
}: {
    entry: string;
    /** The CR the child plans from, written beside the tree. */
    specFile: string;
    outputDir: string;
    /** Whether the artifact shipped the base this deploy's overlay is written beside. */
    base: boolean;
    namespace?: string;
    name?: string;
}): string[] => [
    // The artifact's own entry point, the intent that writes a tree and exits, and the two settings
    // that reach `IPlanConfig`: the spec to plan from and where to put the result.
    entry,
    'k8s',
    `--kustomize.deploy.specFile=${specFile}`,
    `--kustomize.deploy.outputDir=${outputDir}`,
    `--kustomize.deploy.layout=${base ? 'local' : 'flat'}`,
    ...(namespace ? [`--kustomize.deploy.suite.namespace=${namespace}`] : []),
    ...(name ? [`--kustomize.deploy.suite.name=${name}`] : []),
];

export default handler(({handler}) => ({
    async kustomizeSuiteGenerate(
        params: {
            spec: IBlongDeploymentSpec;
            /** Where the tree is written; under the realm's `generationRoot` when it is omitted. */
            outputDir?: string;
            /**
             * The tenant: the namespace the CR was declared in. A CR carries it in `metadata`, not in
             * `spec`, so the caller passes it beside the spec — and it is what the tree deploys into,
             * rather than the namespace the operator happens to be configured for.
             */
            namespace?: string;
            /**
             * The suite, which is the CR's own `metadata.name`. Passed beside the spec for the same
             * reason as the namespace, and handed to the child as an argument so a spec file carries
             * no identity at all (Q4).
             */
            name?: string;
            cacheDir?: string;
        },
        $meta: IMeta,
    ): Promise<{outputDir: string; tree: KustomizeTree; artifact: string; files: string[]}> {
        const self = this as unknown as {config?: IPlanConfig};
        const {spec, cacheDir} = params;
        // The suite is the CR's own name, passed beside the namespace it was declared in: neither is
        // in `spec`, because both belong to the object the operator is holding (Q4).
        const suite = params.name ?? '';
        const version = spec.version ?? 'latest';
        const outputDir =
            params.outputDir ?? join(generationRoot(self.config?.generationRoot), suite || 'suite');
        const fetched = (await handler.kustomizeArtifactFetch(
            {
                suite,
                version,
                artifact: spec.suiteVolume?.artifact,
                cacheDir,
                // The same number the volumes are kept by, because the two caches hold the same thing and
                // an operator's cache is per suite (@@D-471).
                retention: spec.suiteVolume?.retention ?? DEFAULT_RETENTION,
                entry: artifactEntryPath(spec.entry),
            },
            $meta,
        )) as {dir: string};

        const entry = artifactEntry(fetched.dir, spec.entry);
        // The half the artifact ships, and the half only this deploy knows. A base present means the child
        // writes the overlay alone; a base absent means the artifact predates the split and the child writes
        // the tree whole .
        const base = shippedBase(fetched.dir, entry, suite);
        // Written into a directory of this pass's own and swapped over the target once complete, because
        // two passes overlap: the operator's rollout restart leaves the old and the new pod reconciling
        // at the same time, against one directory per suite. Written in place, one pass's `rmSync`
        // deleted the other's overlay between its base copy and its materialise, so the compose saw a
        // base with no overlay — objects naming no namespace anywhere — and applied them into the
        // client's own namespace (Kustomize E2E: 16 failed steps, 23 objects deleted). The artifact
        // cache paid the same price and was fixed the same way (`@@F-407`).
        mkdirSync(dirname(outputDir), {recursive: true});
        const staging = mkdtempSync(join(dirname(outputDir), '.generate-'));
        const specFile = `${staging}-spec.json`;
        let swapped = false;
        try {
            if (base) {
                // The base is this artifact's, not a leftover: the staging directory starts empty.
                cpSync(base, join(staging, 'base'), {recursive: true});
                // The service folders travel beside it, because the base names no service at all: what a
                // deployment brings is written by the overlay, and the overlay reaches a service by the
                // path its folder has (`../services/<name>`), so a folder the artifact ships has to be
                // beside the base for that reference to resolve. A folder the artifact does not ship
                // is generated by the child instead, which is what keeps an older artifact deployable
                // (@@D-504).
                const shippedServices = join(dirname(base), 'services');
                if (existsSync(shippedServices)) {
                    // A service the declaration switched off is left behind, folder and all. The
                    // overlay never references one, so kustomize would ignore it — but the
                    // materializer composes every folder under `services/` whether the overlay names
                    // it or not, and an object nothing stamps a namespace for lands in the client's
                    // own namespace, where the operator's account is refused: the pass fails instead
                    // of retiring the service (@@F-480 @@D-514).
                    const switchedOff = new Set(
                        Object.entries(spec.services ?? {})
                            .filter(([, value]) => value === false)
                            .map(([name]) => name),
                    );
                    for (const folder of readdirSync(shippedServices)) {
                        if (switchedOff.has(folder)) continue;
                        cpSync(join(shippedServices, folder), join(staging, 'services', folder), {
                            recursive: true,
                        });
                    }
                }
            }
            // Beside the tree, not inside it: the child replaces its output directory when it writes,
            // and a spec living there would be deleted by the very run that is reading it.
            writeFileSync(specFile, JSON.stringify(spec, null, 4));

            const args = suiteGenerateArgs({
                entry,
                specFile,
                outputDir: staging,
                base: Boolean(base),
                namespace: params.namespace,
                name: params.name,
            });
            try {
                // The child is a *generation* run, so it must not inherit the loop. This process is
                // the operator, and the environment that switched its loop on would switch one on
                // in the child as well: a `k8s` run with an interval starts reconciling — it opened
                // a cluster-wide watch of every `BlongDeployment`, failed on it
                // (`listClusterCustomObject` of an undefined client, because a generation run
                // builds no cluster client) and threw, which took the pass down and the operator
                // process with it (a rejected dispatch ends the process rather than failing the
                // call). Strip the keys rather than pass a curated environment: the child needs the
                // pod's environment for everything else — the namespace it resolves names in, the
                // release files it reads.
                const env = {...process.env};
                for (const name of Object.values(OPERATOR_ENV)) delete env[name];
                const child = env[CHILD_ENTRY_ENV]?.trim() || process.argv[1] || '';
                await run(process.execPath, [child, ...args], {
                    cwd: fetched.dir,
                    env,
                    maxBuffer: 32 * 1024 * 1024,
                    timeout: GENERATE_TIMEOUT_MILLIS,
                });
            } catch (error) {
                const failure = error as {stdout?: string; stderr?: string; message?: string};
                throw new Error(
                    `generating the tree for ${suite}@${version} failed: ${failure.message ?? ''}` +
                        `\n${(failure.stderr ?? '').split('\n').slice(-12).join('\n')}` +
                        `\n${(failure.stdout ?? '').split('\n').slice(-5).join('\n')}`,
                );
            }
            // What a pass applies, composed from everything the child wrote: the two halves without
            // kustomize (`materializeSplitTree`), and the service folders beside them — which are
            // what a deployment opts in, and which no pass would apply if this read the halves alone
            // (@@D-504). Composed from the staging directory, so another pass swapping the target
            // cannot change the halves between the reads.
            const tree = materializeGeneratedTree(staging);
            swapTree(staging, outputDir);
            swapped = true;
            return {outputDir, tree, artifact: fetched.dir, files: [...tree.keys()]};
        } finally {
            if (!swapped) rmSync(staging, {recursive: true, force: true});
            rmSync(specFile, {force: true});
        }
    },
}));
