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

    it('downloads the handler result when download is set', async () => {
        const blobs: Blob[] = [];
        const createObjectURL = vi.fn((blob: Blob) => {
            blobs.push(blob);
            return 'blob:transcript';
        });
        const revokeObjectURL = vi.fn();
        Object.defineProperty(URL, 'createObjectURL', {
            value: createObjectURL,
            configurable: true,
        });
        Object.defineProperty(URL, 'revokeObjectURL', {
            value: revokeObjectURL,
            configurable: true,
        });
        let clicked: {download?: string; href?: string} | undefined;
        const clickSpy = vi
            .spyOn(HTMLAnchorElement.prototype, 'click')
            .mockImplementation(function (this: HTMLAnchorElement) {
                clicked = {download: this.download, href: this.getAttribute('href') ?? ''};
            });
        try {
            const dispatch = vi.fn(
                async (_method: string, _params?: Record<string, unknown>) => ({
                    filename: 'copilot-session-0339fd3b.md',
                    content: '# Session\n',
                    contentType: 'text/markdown; charset=utf-8',
                }),
            );
            const {container} = render(
                <ActionButton
                    label="Download markdown"
                    method="agent.session.export"
                    params={{sessionId: '0339fd3b-4cc6-4d46-8b91-02254cd4496a'}}
                    download
                />,
                {dispatch},
            );
            fireEvent.click(container.querySelector('button') as HTMLButtonElement);
            await waitFor(() => expect(createObjectURL).toHaveBeenCalledTimes(1));
            expect(dispatch.mock.calls[0]?.[0]).toBe('agent.session.export');
            expect(dispatch.mock.calls[0]?.[1]).toEqual({
                sessionId: '0339fd3b-4cc6-4d46-8b91-02254cd4496a',
            });
            expect(blobs[0]?.type).toBe('text/markdown; charset=utf-8');
            const text = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result));
                reader.onerror = () => reject(reader.error);
                reader.readAsText(blobs[0] as Blob);
            });
            expect(text).toBe('# Session\n');
            expect(clicked?.download).toBe('copilot-session-0339fd3b.md');
            expect(clicked?.href).toBe('blob:transcript');
            expect(revokeObjectURL).toHaveBeenCalledWith('blob:transcript');
        } finally {
            clickSpy.mockRestore();
            delete (URL as unknown as {createObjectURL?: unknown}).createObjectURL;
            delete (URL as unknown as {revokeObjectURL?: unknown}).revokeObjectURL;
        }
    });

    it('fails visibly without a download when the result has no content', async () => {
        const createObjectURL = vi.fn(() => 'blob:empty');
        Object.defineProperty(URL, 'createObjectURL', {
            value: createObjectURL,
            configurable: true,
        });
        try {
            const dispatch = vi.fn(async () => ({filename: 'empty.md'}));
            const {container} = render(
                <ActionButton
                    label="Download markdown"
                    method="agent.session.export"
                    download
                />,
                {dispatch},
            );
            fireEvent.click(container.querySelector('button') as HTMLButtonElement);
            await waitFor(() =>
                expect(container.querySelector('button')?.className).toContain(
                    'blong-action-error',
                ),
            );
            expect(createObjectURL).not.toHaveBeenCalled();
        } finally {
            delete (URL as unknown as {createObjectURL?: unknown}).createObjectURL;
        }
    });
});
