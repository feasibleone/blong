import {handler} from '@feasibleone/blong';
import type {IWidgetProps} from '@feasibleone/blong/types';
import type {ComponentType} from 'react';

/**
 * The sessions card, one component per ticket it is bound to.
 *
 * `ComponentWidget` keeps the component a factory answered in state and renders it, so a factory
 * that returned a fresh closure on every call would be a new component type on every render — React
 * would unmount and remount the card, and the mount would restart its read before the rows it
 * loaded could be drawn. The transcript widget avoids this by returning the module's own export;
 * this one has to bind an id, so the bound component is cached under that id instead (`@@T-919`).
 */
const boundSessions = new Map<string, ComponentType<IWidgetProps>>();

/**
 * `ticket.event.timeline` — the history widget on a ticket's Open page (`@@T-885`).
 *
 * The model's edit card carries this as a `component` widget bound to `ticket.ticketId`, so the
 * widget is mounted with the id the form loaded and reads `ticket.event.find` itself. It returns a
 * **component**, not a page descriptor: that is what `ComponentWidget` resolves and mounts.
 *
 * `component` is a dynamic import so the stylesheet and the composer stay out of the realm's entry
 * chunk — the same shape `agent.session.chat` uses (`@@D-1054`).
 */
export default handler(() => ({
    async 'ticket.event.timeline'() {
        const {TicketTimeline} = await import('../../../src/pages/ticketTimelinePage.js');
        return TicketTimeline;
    },

    /**
     * `ticket.session.list` — the agent sessions the ticket was worked in (`@@T-919`).
     *
     * A read of the agent realm's own route, mounted the same way the timeline is: the model's card
     * carries it as a `component` widget whose `params` resolve the ticket id from the form, and the
     * component factory is where that id arrives. A realm that runs no agent answers the call with
     * an error, and the widget draws nothing rather than failing the page.
     */
    async 'ticket.session.list'(params: {ticketId?: string}) {
        const {TicketSessions} = await import('../../../src/pages/ticketSessionsPage.js');
        const ticketId = params?.ticketId ?? '';
        const known = boundSessions.get(ticketId);
        if (known) return known;
        const bound = (props: IWidgetProps) => TicketSessions({...props, ticketId});
        boundSessions.set(ticketId, bound);
        return bound;
    },
}));
