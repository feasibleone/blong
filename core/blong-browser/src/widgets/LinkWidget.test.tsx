import {render, screen} from '@testing-library/react';
import {describe, expect, it} from 'vitest';

import {LinkWidget} from './LinkWidget.js';

/**
 * The link widget.
 *
 * What a test can hold is the anchor: a URL becomes a link that opens in a new
 * tab with the opener cut, and its text is the label the model declared rather
 * than the address itself. A value that is not a URL stays text — a link that
 * goes nowhere is worse than a string.
 */
const renderWidget = (value: unknown, label?: string): void => {
    render(
        <LinkWidget
            id="ticket-externalUrl"
            name="ticket.externalUrl"
            schema={{widget: {type: 'link', ...(label === undefined ? {} : {label})}}}
            value={value}
            onChange={() => undefined}
            onBlur={() => undefined}
        />,
    );
};

describe('LinkWidget', () => {
    it('renders a URL as an anchor that opens in a new tab', () => {
        renderWidget('https://github.com/feasibleone/blong/issues/42', 'Open the issue');
        const link = screen.getByRole('link', {name: 'Open the issue'}) as HTMLAnchorElement;
        expect(link.getAttribute('href')).toBe('https://github.com/feasibleone/blong/issues/42');
        expect(link.getAttribute('target')).toBe('_blank');
        expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    });

    it('uses the address as the text when the model names no label', () => {
        renderWidget('https://example.com/tickets');
        expect(screen.getByRole('link').textContent).toBe('https://example.com/tickets');
    });

    it('renders a root-relative path as a same-origin link', () => {
        renderWidget('/documentation/core', 'Open API docs');
        const link = screen.getByRole('link', {name: 'Open API docs'}) as HTMLAnchorElement;
        expect(link.getAttribute('href')).toBe('/documentation/core');
        expect(link.getAttribute('target')).toBe('_blank');
    });

    it('keeps a value that is not a URL as text', () => {
        renderWidget('tickets/42');
        expect(screen.queryByRole('link')).toBeNull();
        expect(screen.getByText('tickets/42')).toBeTruthy();
    });

    it('rejects a protocol-relative value as plain text', () => {
        renderWidget('//example.test/evil');
        expect(screen.queryByRole('link')).toBeNull();
        expect(screen.getByText('//example.test/evil')).toBeTruthy();
    });

    it('renders nothing for an empty value', () => {
        const {container} = render(
            <LinkWidget
                id="ticket-externalUrl"
                name="ticket.externalUrl"
                schema={{widget: {type: 'link'}}}
                value={null}
                onChange={() => undefined}
                onBlur={() => undefined}
            />,
        );
        expect(container.textContent).toBe('');
    });
});
