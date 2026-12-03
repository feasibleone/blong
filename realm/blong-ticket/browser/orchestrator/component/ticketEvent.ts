import {handler} from '@feasibleone/blong';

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
}));
