/**
 * `LinkWidget` — a field that holds a URL and is read as a link.
 *
 * A details panel showing an issue's address as text makes the reader select
 * and paste it. The widget draws it as an anchor that opens in a new tab, with
 * `noopener noreferrer` because the target is another site.
 *
 * A value that is not a URL (`http`, `https`, `mailto`) is still shown, as plain
 * text: a field may hold a path or a name, and a link that does not go anywhere
 * would be a promise the browser does not keep.
 *
 * The anchor's text is the widget's `label` when it declares one — a GitHub URL
 * is long, and "Open the issue" says what a click does — and the URL otherwise;
 * the URL stays in `title`, and in the address bar after the click (`@@D-1103`).
 */
import type {IWidgetProps} from '@feasibleone/blong';

import './LinkWidget.css';

/** Whether a stored value is something a browser can navigate to. */
const hrefOf = (text: string): string | undefined =>
    /^(?:https?:|mailto:)/i.test(text) ? text : undefined;

export function LinkWidget({id, name, schema, value}: IWidgetProps) {
    const text = value == null ? '' : String(value).trim();
    if (!text) return null;
    const label = schema.widget?.label ? String(schema.widget.label) : text;
    const href = hrefOf(text);
    if (!href)
        return (
            <span
                id={id ?? name}
                className="blong-link-text"
                data-testid={id ?? name}
            >
                {label}
            </span>
        );
    return (
        <a
            id={id ?? name}
            className="blong-link"
            data-testid={id ?? name}
            href={href}
            title={text}
            target="_blank"
            rel="noopener noreferrer"
        >
            {label}
        </a>
    );
}
