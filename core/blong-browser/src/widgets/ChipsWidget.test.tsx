import {fireEvent, render, screen} from '@testing-library/react';
import {describe, expect, it, vi} from 'vitest';

import {ChipsWidget} from './ChipsWidget.js';

/**
 * The chips widget (`@@T-892`).
 *
 * The field stores one string, because that is what a table column can hold and
 * what a text field can round-trip: the widget splits it for PrimeReact and
 * joins it back on every change, so a caller never sees an array. The separator
 * is a space unless the field names another one — a tag with a space in it needs
 * one no tag can contain (`autorelease: pending`). What the tests pin is that
 * round trip — including the empty case, which must be `null` rather than `''`
 * so a nullable column stays null.
 */
const renderWidget = (value: unknown, onChange = vi.fn(), separator?: string): HTMLInputElement => {
    render(
        <ChipsWidget
            id="ticket-tagText"
            name="ticket.tagText"
            schema={separator === undefined ? {} : {widget: {type: 'chips', separator}}}
            value={value as string}
            onChange={onChange}
            onBlur={() => undefined}
        />,
    );
    return screen.getByRole('listbox').querySelector('input') as HTMLInputElement;
};

describe('ChipsWidget', () => {
    it('splits the stored string into chips and keeps the field name', () => {
        const input = renderWidget('board lane');
        expect(input.name).toBe('ticket.tagText');
        expect(document.querySelectorAll('.p-chips-token')).toHaveLength(2);
    });

    it('joins what the reader types back into one string', () => {
        const onChange = vi.fn();
        const input = renderWidget('board', onChange);
        fireEvent.input(input, {target: {value: 'lane'}});
        fireEvent.keyDown(input, {key: 'Enter'});
        expect(onChange).toHaveBeenLastCalledWith('board lane');
    });

    it('answers null rather than an empty string when the last chip goes', () => {
        const onChange = vi.fn();
        render(
            <ChipsWidget
                id="ticket-tagText"
                name="ticket.tagText"
                schema={{}}
                value="board"
                onChange={onChange}
                onBlur={() => undefined}
            />,
        );
        fireEvent.click(document.querySelector('.p-chips-token-icon') as Element);
        expect(onChange).toHaveBeenLastCalledWith(null);
    });

    it('reads an empty or missing value as no chips', () => {
        const input = renderWidget(undefined);
        expect(input.value).toBe('');
        expect(document.querySelectorAll('.p-chips-token')).toHaveLength(0);
    });

    it('keeps a tag that contains a space as one chip', () => {
        const input = renderWidget('autorelease: pending\nboard lane', vi.fn(), '\n');
        expect(input.name).toBe('ticket.tagText');
        expect(document.querySelectorAll('.p-chips-token')).toHaveLength(2);
        expect(document.querySelector('.p-chips-token')?.textContent).toContain(
            'autorelease: pending',
        );
    });

    it("joins the chips with the field's separator", () => {
        const onChange = vi.fn();
        const input = renderWidget('board', onChange, '\n');
        fireEvent.input(input, {target: {value: 'lane'}});
        fireEvent.keyDown(input, {key: 'Enter'});
        expect(onChange).toHaveBeenLastCalledWith('board\nlane');
    });
});
