import type {Page} from '@playwright/test';

/**
 * Redacting volatile *text*, instead of the elements that carry it.
 *
 * `mask` — Playwright's, and this package's captures (`pages.ts`, `docs.ts`) — paints an
 * element's box. That is the right answer when the whole cell is noise, and the wrong one
 * as soon as part of it is the point: a pod is `coredns-5d78c9869d-4tm59`, where only the
 * ReplicaSet hash and the pod suffix vary, so painting the Name column hides the workload
 * the table is about. The same for the navigator tree that lists those names, and for an
 * identity column whose value is a random `resourceVersion`: the column, its header and
 * the table's shape are all worth seeing, and only the value is not.
 *
 * So this replaces the *substring*: every match becomes a placeholder (`###`), and the
 * surrounding text, the layout and the columns stay as they are.
 *
 * Two consequences worth knowing before reaching for it:
 *
 * 1. The page is rewritten for the rest of the test. Playwright gives each test its own
 *    page, so a redaction cannot leak into another test, and a navigation resets the DOM
 *    — read any text a later step depends on (a row to click, an id to follow) *before*
 *    redacting it.
 * 2. The match is per text node, so a value split across elements (`<span>a</span>b`) is
 *    two texts and neither matches a pattern written for the whole. Elements that are
 *    not rendered (`script`, `style`) are skipped, and shadow roots are not crossed.
 */

/** What to hide: a literal substring (matched as text), or a pattern. */
export type IRedactPattern = string | RegExp;

/** Where to redact, and what to put in place of a match. */
export interface IRedactPageTextOptions {
    /** Selector of the subtrees to rewrite (default: the whole body). */
    within?: string;
    /** What a match becomes (default `###`). */
    placeholder?: string;
    /**
     * Form controls whose `value` is redacted as well.
     *
     * A field's text is its `value`, not a text node, so a search box holding a run's marker — the
     * same marker the patterns already name — stayed in every capture while the rows it filtered
     * were masked. The values are put back by the restore `redactPageText` answers with, because a
     * field rewritten for a picture would otherwise be what a later save submits (`@@D-1088`).
     */
    values?: string;
}

/** Undo the part of a redaction a later step could depend on: form-control values. */
export type IRedactRestore = () => Promise<void>;

/** A pattern on its way into the page, where a `RegExp` cannot go as an object. */
type SerializedPattern = {literal: string} | {source: string; flags: string};

/** The default placeholder — enough to say "a value was here", no more. */
export const REDACTED = '###';

/**
 * Replace every match in `text` with the placeholder.
 *
 * A string is matched literally and a pattern as a regex. "Generic" means the caller
 * names the volatile substring rather than this guessing at one: a rule that hid every
 * long word would redact prose, and a golden that has lost a sentence it never meant to
 * hide is worse than one with a random id in it.
 */
export function redactText(
    text: string,
    patterns: readonly IRedactPattern[],
    placeholder: string = REDACTED,
): string {
    return patterns.reduce<string>((current, pattern) => {
        if (typeof pattern === 'string') return current.replaceAll(pattern, placeholder);
        const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
        return current.replace(new RegExp(pattern.source, flags), placeholder);
    }, text);
}

/**
 * Redact `patterns` in the text of everything `within` matches.
 *
 * The rule for a pattern is `redactText`'s, restated in the page because a `RegExp`
 * cannot cross into one: both halves are three lines, and neither should grow logic the
 * other does not have.
 */
export async function redactPageText(
    page: Page,
    patterns: readonly IRedactPattern[],
    {within = 'body', placeholder = REDACTED, values}: IRedactPageTextOptions = {},
): Promise<IRedactRestore> {
    const rules: SerializedPattern[] = patterns.map(pattern =>
        typeof pattern === 'string'
            ? {literal: pattern}
            : {
                  source: pattern.source,
                  flags: pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`,
              },
    );
    await page.$$eval(
        within,
        (roots, [serialized, mark, controlSelector]) => {
            // Text an element does not render is not worth rewriting, and a `script`
            // rewrite would edit the page's behaviour rather than its picture.
            const SKIP = new Set(['SCRIPT', 'STYLE']);
            const rewrite = (text: string): string => {
                let next = text;
                for (const rule of serialized) {
                    next =
                        'literal' in rule
                            ? next.replaceAll(rule.literal, mark)
                            : next.replace(new RegExp(rule.source, rule.flags), mark);
                }
                return next;
            };
            const rewriteNode = (node: Node): void => {
                if (node.nodeType === 3) {
                    const text = node.nodeValue ?? '';
                    const next = rewrite(text);
                    if (next !== text) node.nodeValue = next;
                    return;
                }
                if (node.nodeType !== 1) return;
                const element = node as Element;
                if (SKIP.has(element.tagName)) return;
                for (const child of Array.from(node.childNodes)) rewriteNode(child);
            };
            const saved: Array<{control: HTMLInputElement | HTMLTextAreaElement; value: string}> =
                [];
            for (const root of roots) {
                rewriteNode(root);
                if (!controlSelector) continue;
                for (const element of Array.from(root.querySelectorAll(controlSelector))) {
                    const control = element as HTMLInputElement | HTMLTextAreaElement;
                    const next = rewrite(control.value ?? '');
                    if (next === control.value) continue;
                    saved.push({control, value: control.value});
                    control.value = next;
                }
            }
            // The originals stay in the page with the elements they belong to: a DOM node cannot
            // cross back out of an evaluation, a closure can.
            const scope = globalThis as {__blongRedactRestore?: () => void};
            scope.__blongRedactRestore = () => {
                for (const item of saved) item.control.value = item.value;
                saved.length = 0;
            };
        },
        [rules, placeholder, values] as [SerializedPattern[], string, string | undefined],
    );
    return async () => {
        await page.evaluate(() => {
            const scope = globalThis as {__blongRedactRestore?: () => void};
            scope.__blongRedactRestore?.();
        });
    };
}
