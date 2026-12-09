/**
 * ActionButton inside a form.
 *
 * A model page draws its widgets inside the `<form>` whose submit is the record's save, and an HTML
 * `<button>` with no `type` is a **submit** button there. The session page's "Ticket" button was one:
 * it opened the ticket and, in the same click, saved the session form — `/rpc/agent/session/edit`
 * with a payload nobody meant to send. These cases pin the `type` so a toolbar button inside a form
 * stays a button.
 */

import type {SyntheticEvent} from 'react';

import {describe, expect, it, vi} from 'vitest';
import {fireEvent, render, waitFor} from '../../test/render.js';
import {ActionButton} from './ActionButton.js';

describe('ActionButton', () => {
    it('does not submit the form it sits in when it opens a page', async () => {
        const dispatch = vi.fn(async () => ({
            title: 'Ticket',
            component: () => () => null,
        }));
        const onSubmit = vi.fn((event: SyntheticEvent) => event.preventDefault());
        const {container} = render(
            <form onSubmit={onSubmit}>
                <ActionButton
                    label="Ticket"
                    openPage="ticket.ticket.open"
                    params={{ticketId: 'T-1'}}
                />
            </form>,
            {dispatch},
        );
        const button = container.querySelector('button');
        expect(button).toBeTruthy();
        expect(button?.getAttribute('type')).toBe('button');
        fireEvent.click(button as HTMLButtonElement);
        expect(onSubmit).not.toHaveBeenCalled();
    });

    it('does not submit the form when it calls a method', async () => {
        const dispatch = vi.fn(async (method: string) => ({method}));
        const onSubmit = vi.fn((event: SyntheticEvent) => event.preventDefault());
        const {container} = render(
            <form onSubmit={onSubmit}>
                <ActionButton
                    label="Refresh"
                    method="agent.session.find"
                />
            </form>,
            {dispatch},
        );
        fireEvent.click(container.querySelector('button') as HTMLButtonElement);
        expect(onSubmit).not.toHaveBeenCalled();
        // The call is a mutation, so it lands a microtask after the click.
        await waitFor(() => expect(dispatch).toHaveBeenCalled());
        expect(dispatch.mock.calls[0]?.[0]).toBe('agent.session.find');
    });
});
