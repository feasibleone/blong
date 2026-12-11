// cspell:ignore FBCA04
/**
 * The draft a plan is reviewed in, before it is approved (`@@D-1163`).
 *
 * A plan is written on the host the agent runs on, and the person who has to read it is usually not
 * sitting at that machine. So the plan file is published as a GitHub **draft** — the whole document,
 * including the detail that `plan init` later moves into memory entries — and the review happens in
 * the issue, where anybody with access to the repository can read it and answer in the comments.
 *
 * A draft is an issue rather than a ticket because it is never work: it carries `status:backlog` and
 * the `draft` label, and it is claimed with the plan's own labels so a host reading the pool sees
 * exactly whose it is. Approving a plan releases the draft instead of closing it, and the next plan
 * takes the released one over — one draft can serve every plan after the first, which is what stops
 * the issue list filling with drafts nobody reads again.
 */

import {
    claimLabelsApply,
    claimLabelsPresent,
    claimLabelsRelease,
    issueCreate,
    issueEdit,
    issueListByLabel,
    issueTrack,
    labelEnsure,
    type IIssueWithLabels,
} from './planGithub.ts';
import {CLAIM_LABEL, claimMarker, isHostLabel, type IPlanClaim} from './planOwnership.ts';

/** The label every draft carries, and the one the pool of reusable drafts is listed by. */
export const DRAFT_LABEL = 'draft';

/** A draft's status: backlog, because a draft is a document to read, never work the pool may take. */
export const DRAFT_STATUS_LABEL = 'status:backlog';

/** A draft's title, so the issue list says what it is without opening it. */
export const DRAFT_TITLE_PREFIX = 'Draft: ';

/** The issue a plan was last drafted into. */
export interface IDraftRef {
    number: number;
    url: string;
}

/** The title a draft carries for a plan title. */
export const draftTitle = (title: string): string => `${DRAFT_TITLE_PREFIX}${title}`;

/**
 * The body a draft carries: what the reader is looking at, then the plan as it was written.
 *
 * The plan is published whole — sections, work breakdown, the detail under each task — because the
 * draft is the review artefact: `plan init` is what later moves that detail into memory entries and
 * leaves titles behind, and a reviewer who saw only the trimmed form would be approving a list of
 * headings.
 */
export function draftBody(input: {
    slug: string;
    planBody: string;
    claim?: IPlanClaim;
    channelId?: string;
}): string {
    const who = input.claim
        ? input.claim.by
            ? `\`${input.claim.host}\` (${input.claim.by})`
            : `\`${input.claim.host}\``
        : 'nobody';
    const where = input.channelId ? ` Its channel is \`${input.channelId}\`.` : '';
    const header =
        `> **Draft of \`plans/${input.slug}/plan.md\`** — not approved yet. Read it here and answer ` +
        'in the comments: the plan is rewritten from each round of feedback, and approving it ' +
        'publishes the plan and releases this draft for the next one. ' +
        `Claimed by ${who} on ${input.claim?.at ?? 'an unrecorded day'}.${where}\n\n` +
        (input.claim ? `${claimMarker(input.claim)}\n\n` : '');
    return header + input.planBody;
}

/** Whether nobody holds a draft: no claim label and no host label. */
export const isReleased = (issue: IIssueWithLabels): boolean =>
    !issue.labels.includes(CLAIM_LABEL) && !issue.labels.some(isHostLabel);

/**
 * The released draft the next plan takes over, when the repository has one.
 *
 * Newest first, because that is the order `gh issue list` answers in and the newest freed draft is the
 * one whose content is least stale. `undefined` means the list has none and a plan drafts into a new
 * issue.
 */
export function releasedDraft(repo: string): IDraftRef | undefined {
    const free = issueListByLabel(repo, DRAFT_LABEL).filter(issue => isReleased(issue));
    const found = free[0];
    return found ? {number: found.number, url: found.url} : undefined;
}

/**
 * Publish the draft: rewrite the issue this plan already has, take over the released one, or create.
 *
 * Reuse before create is the whole point of releasing rather than closing: a plan approved last week
 * has left exactly one free draft, and the plan being written now should be the content of that issue
 * rather than the next entry in a growing list.
 */
export function publishDraft(input: {
    repo: string;
    title: string;
    body: string;
    claim: IPlanClaim;
    existing?: IDraftRef;
}): {draft: IDraftRef; reused: boolean} {
    if (input.existing) {
        issueEdit({
            repo: input.repo,
            issue: input.existing.number,
            body: input.body,
            title: input.title,
        });
        // A draft that came back from a release has neither the pool's labels nor a claim.
        issueTrack(input.repo, input.existing.number, {
            addLabels: [DRAFT_LABEL, DRAFT_STATUS_LABEL],
        });
        claimLabelsApply(
            input.repo,
            input.existing.number,
            input.claim,
            claimLabelsPresent(input.repo, input.existing.number),
        );
        return {draft: input.existing, reused: true};
    }
    labelEnsure(input.repo, DRAFT_LABEL, 'A plan under review before it is approved', 'FBCA04');
    labelEnsure(input.repo, DRAFT_STATUS_LABEL, 'Written up, not planned for work', 'C5DEF5');
    const created = issueCreate({
        repo: input.repo,
        title: input.title,
        body: input.body,
        labels: [DRAFT_LABEL, DRAFT_STATUS_LABEL],
    });
    if (created.number > 0) claimLabelsApply(input.repo, created.number, input.claim, []);
    return {draft: {number: created.number, url: created.url}, reused: false};
}

/** Let the draft go, so the next plan takes it over rather than the list growing. */
export function releaseDraft(repo: string, draft: IDraftRef, claim?: IPlanClaim): void {
    claimLabelsRelease(repo, draft.number, claim);
}
