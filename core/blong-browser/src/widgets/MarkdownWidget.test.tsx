import {fireEvent, render, screen} from '@testing-library/react';
import {describe, expect, it, vi} from 'vitest';

import {MarkdownWidget} from './MarkdownWidget.js';

/**
 * The markdown widget (`@@T-887`).
 *
 * The field's value is the markdown source and never changes shape; what the
 * tests pin is the two views — rendered prose while it is not being edited, the
 * raw markup in a textarea once the reader activates it, and prose again when
 * the textarea loses the focus. A read-only field has no editor at all.
 */
const renderWidget = (
    value: unknown,
    options: {readOnly?: boolean; onChange?: (value: unknown) => void} = {},
): void => {
    render(
        <MarkdownWidget
            id="ticket-ticketDescription"
            name="ticket.ticketDescription"
            schema={{title: 'Description'}}
            value={value}
            onChange={options.onChange ?? (() => undefined)}
            onBlur={() => undefined}
            readOnly={options.readOnly}
        />,
    );
};

describe('MarkdownWidget', () => {
    it('draws the value as markdown, not as its source', () => {
        const {container} = render(
            <MarkdownWidget
                id="ticket-ticketDescription"
                name="ticket.ticketDescription"
                schema={{title: 'Description'}}
                value={'A **bold** note'}
                onChange={() => undefined}
                onBlur={() => undefined}
            />,
        );
        expect(screen.getByText('bold')).toBeTruthy();
        expect(container.querySelector('strong')).not.toBeNull();
        expect(screen.queryByRole('textbox')).toBeNull();
    });

    it('shows the markup in a textarea when the reader activates it', () => {
        const onChange = vi.fn();
        renderWidget('A **bold** note', {onChange});
        fireEvent.click(screen.getByRole('button', {name: 'Edit Description'}));
        const editor = screen.getByRole('textbox') as HTMLTextAreaElement;
        expect(editor.value).toBe('A **bold** note');
        fireEvent.change(editor, {target: {value: 'A *new* note'}});
        expect(onChange).toHaveBeenLastCalledWith('A *new* note');
    });

    it('renders the text again when the editor loses the focus', () => {
        renderWidget('A **bold** note');
        fireEvent.click(screen.getByRole('button', {name: 'Edit Description'}));
        fireEvent.blur(screen.getByRole('textbox'));
        expect(screen.queryByRole('textbox')).toBeNull();
        expect(screen.getByText('bold')).toBeTruthy();
    });

    it('offers no editor when the field is read-only', () => {
        renderWidget('A **bold** note', {readOnly: true});
        expect(screen.queryByRole('button')).toBeNull();
        expect(screen.getByText('bold')).toBeTruthy();
    });

    it('says so when there is nothing written', () => {
        renderWidget('');
        expect(screen.getByText('Nothing written yet.')).toBeTruthy();
    });
});
