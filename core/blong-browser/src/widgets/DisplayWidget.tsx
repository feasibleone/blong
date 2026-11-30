import './DisplayWidget.css';

import type {IWidgetProps} from '@feasibleone/blong';
/**
 * `DisplayWidget` — a field a reader reads and never edits.
 *
 * A value the page derives and the server owns — a person's full name, composed from the parts — is not
 * an empty input waiting for something: it is a fact. Rendering it as text keeps the form honest, and a
 * form that has nothing to show yet (a record not saved) shows nothing at all rather than a box that
 * looks like it wants typing.
 *
 * The field stays in the form value, so the payload is unchanged; only its appearance is.
 */
export function DisplayWidget({id, name, value, schema}: IWidgetProps) {
    const text = value == null ? '' : String(value);
    if (!text.trim()) return null;
    const centred = schema.widget?.align === 'center';
    return (
        <span
            id={id ?? name}
            className={`blong-display${centred ? ' blong-display--center' : ''}`}
            data-testid={id ?? name}
        >
            {text}
        </span>
    );
}
