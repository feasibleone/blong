/**
 * `MarkdownWidget` — a column of markdown a reader reads as prose and edits as
 * markup.
 *
 * A description, a comment and a report note are markdown in a column of text,
 * and every form that showed one as a textarea made the reader parse the
 * asterisks themselves. The widget draws the rendered text while it is not
 * being edited; a click (or Enter, or Space) swaps it for the textarea holding
 * the markup, and leaving the textarea renders the text again. The form value
 * stays the markdown source, so nothing about saving changes.
 *
 * `readOnly` and `disabled` keep the rendered view and offer no editor: a
 * detail panel shows the text, it does not ask the reader to change it.
 *
 * The renderer is the portal's own `Markdown` (`@@T-887`): the same reader that
 * draws a ticket comment and an agent's answer, so a fence or a table looks the
 * same wherever it appears.
 */
import type {IWidgetProps} from '@feasibleone/blong';
import {useCallback, useState} from 'react';

import {Markdown} from '../components/Markdown/Markdown.js';
import {InputTextarea} from '../primereact/index.js';
import './MarkdownWidget.css';

export function MarkdownWidget({
    id,
    name,
    schema,
    value,
    onChange,
    onBlur,
    error,
    readOnly,
    disabled,
}: IWidgetProps) {
    const [editing, setEditing] = useState(false);
    const text = value == null ? '' : String(value);
    const locked = readOnly === true || disabled === true;
    const fieldId = id ?? name;
    const title = schema.title ? String(schema.title) : 'markdown';

    const openEditor = useCallback(() => {
        if (!locked) setEditing(true);
    }, [locked]);

    const closeEditor = useCallback(() => {
        setEditing(false);
        onBlur();
    }, [onBlur]);

    if (editing && !locked) {
        return (
            <div className="blong-markdown blong-markdown--editing">
                <InputTextarea
                    id={fieldId}
                    name={name}
                    value={text}
                    autoFocus
                    autoResize
                    rows={3}
                    maxLength={schema.maxLength}
                    onChange={event => onChange(event.target.value || null)}
                    onBlur={closeEditor}
                    className={`blong-markdown-input w-full ${error ? 'p-invalid' : ''}`}
                />
            </div>
        );
    }

    const empty = text.trim() === '';
    return (
        <div
            id={fieldId}
            className={`blong-markdown${locked ? ' blong-markdown--readonly' : ''}${
                error ? ' p-invalid' : ''
            }`}
            data-testid={fieldId}
            role={locked ? undefined : 'button'}
            tabIndex={locked ? undefined : 0}
            aria-label={locked ? undefined : `Edit ${title}`}
            onClick={openEditor}
            onKeyDown={event => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    openEditor();
                }
            }}
        >
            {empty ? (
                <span className="blong-markdown-empty">Nothing written yet.</span>
            ) : (
                <Markdown text={text} />
            )}
        </div>
    );
}
