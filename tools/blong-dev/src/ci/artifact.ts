/**
 * Downloading a run's artifact, and remembering what was already unpacked.
 *
 * Both `ci failures --full` and `ci e2e` read a run's artifact, and both share the same rules:
 * `gh run download` refuses to write over an existing file, so an artifact unpacked once is reused
 * as it stands — the cache is the reason a second look is offline. A failed download is a note
 * naming why, never an exception: an expired artifact has to leave the answer resting on whatever
 * evidence is left.
 */

import {existsSync, readdirSync, rmSync} from 'node:fs';
import {join, relative} from 'node:path';

import {ghRun} from './gh.ts';

export interface IDownloadArtifact {
    repo: string;
    runId: number;
    /** The artifact's name, e.g. `reports` or `kustomize-diagnostics`. */
    name: string;
    /** Directory to unpack into, and the cache that is reused when it already holds the artifact. */
    dir: string;
    notes: string[];
    /**
     * Relative path inside `dir` whose presence proves the artifact is already there.
     *
     * When omitted, a non-empty directory counts as already unpacked.
     */
    marker?: string;
    /** What a failed download means for the answer, appended to the note. */
    consequence?: string;
}

/** True when the artifact an earlier run unpacked is still in `dir`. */
function alreadyUnpacked(dir: string, marker?: string): boolean {
    if (marker !== undefined) return existsSync(join(dir, marker));
    return existsSync(dir) && readdirSync(dir).length > 0;
}

/**
 * Download one artifact of a run into `dir`, reusing an unpacked copy when it is there.
 *
 * Resolves `true` when the artifact is available in `dir`, `false` when `gh` could not download
 * it. A failure is described in `notes`, with `consequence` saying which half of the answer is
 * now missing.
 */
export async function downloadArtifact(options: IDownloadArtifact): Promise<boolean> {
    const {repo, runId, name, dir, notes, marker, consequence} = options;
    if (alreadyUnpacked(dir, marker)) {
        notes.push(
            `reusing the \`${name}\` artifact already unpacked in ${relative(process.cwd(), dir)}`,
        );
        return true;
    }
    // `gh run download` refuses to write over an existing file, so clear a partial directory
    // before asking it to unpack the artifact again.
    rmSync(dir, {recursive: true, force: true});
    const result = await ghRun([
        'run',
        'download',
        String(runId),
        '-R',
        repo,
        '-n',
        name,
        '-D',
        dir,
    ]);
    if (result.code === 0) return true;
    const reason =
        result.stderr
            .trim()
            .split('\n')
            .find(line => line.trim() !== '') ?? `gh exited ${result.code}`;
    notes.push(
        `the \`${name}\` artifact of run ${runId} could not be downloaded (${reason})` +
            (consequence ?? ''),
    );
    return false;
}
