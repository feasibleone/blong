/**
 * Whether a stored value is something a browser can navigate to.
 *
 * A link may be an absolute URL (`http`, `https`, `mailto`) or a root-relative path on the same
 * origin (`/documentation/core`). Protocol-relative `//host` and ordinary text are not links and
 * are rendered as plain text (`@@D-1315`).
 */
export function linkHref(value: unknown): string | undefined {
    if (value == null) return undefined;
    const text = String(value).trim();
    if (!text) return undefined;
    if (/^(?:https?:|mailto:)/i.test(text)) return text;
    if (text.startsWith('/') && !text.startsWith('//')) return text;
    return undefined;
}
