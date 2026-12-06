/**
 * `mirrorTag.ts` — the label a mirror marks its issues with.
 *
 * A repository holds more issues than one realm mirrors, and the mirror needs a
 * way to say which ones are its own: a ticket pushed to GitHub carries a label,
 * and an issue created on GitHub with that label is imported back. The label is
 * per mirror, because two mirrors (or a mirror pointing at another repository)
 * must not claim each other's issues, and the default is `blong:sync`.
 *
 * The row's `mirrorConfigJSON` carries it as non-secret configuration:
 *
 * ```json
 * {"syncTag": "blong:sync"}
 * ```
 *
 * A row with no config, or one whose JSON is unreadable, gets the default rather
 * than failing a push: a mirror that cannot say what its label is can still be a
 * mirror.
 *
 * This is a realm-level module rather than a group library because three layers
 * read it — the github adapter (which sees a delivery), the sync orchestrators
 * and the webhook's message adapter — and a library belongs to one handler
 * group. Nothing here calls a handler, so the layering is a plain import
 * (`@@D-1101`).
 */

/** The label a mirror marks its issues with unless its row says otherwise. */
export const DEFAULT_SYNC_TAG = 'blong:sync';

/** Where a mirror's tag is configured — the non-secret half of a mirror row. */
export interface IMirrorTagSource {
    mirrorConfigJSON?: unknown;
}

/** The sync tag a mirror row declares, else the default. */
export const mirrorTagOf = (mirror: IMirrorTagSource | null | undefined): string => {
    const raw = mirror?.mirrorConfigJSON;
    let config: unknown = raw;
    if (typeof raw === 'string') {
        if (raw.trim() === '') return DEFAULT_SYNC_TAG;
        try {
            config = JSON.parse(raw) as unknown;
        } catch {
            return DEFAULT_SYNC_TAG;
        }
    }
    if (config === null || typeof config !== 'object') return DEFAULT_SYNC_TAG;
    const declared = (config as {syncTag?: unknown}).syncTag;
    return typeof declared === 'string' && declared.trim() !== ''
        ? declared.trim()
        : DEFAULT_SYNC_TAG;
};

/**
 * The labels that are a ticket's tags: everything but the sync tag and any legacy `status:` label.
 *
 * The sync tag is the mirror's marker rather than a tag a person chose, so it is not shown as one;
 * keeping it out of the local tags also keeps the pull's three-way comparison from treating the
 * marker as a local change. A `status:` label is what a push wrote before the issue had a status
 * field of its own: it is still ignored here so an old issue does not grow a phantom tag, and the
 * pull reads it only when the issue answers no status (`@@D-1109`).
 */
export const mirrorTags = (labels: string[], syncTag: string): string[] =>
    labels.filter(label => label !== syncTag && !label.startsWith('status:'));

/** The labels a push asks for: the ticket's tags and the marker. The state is the issue's status. */
export const mirrorLabels = (tags: string[], syncTag: string): string[] => {
    const wanted = [...tags, syncTag];
    return wanted.filter((label, index) => wanted.indexOf(label) === index);
};
