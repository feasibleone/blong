import {handler} from '@feasibleone/blong';

/**
 * `ticket.board.page` — a sprint's board (`@@T-886`).
 *
 * A page beside the model's generated ones rather than a model itself: a board is not a table of
 * one entity, it is a sprint's tickets crossed with a workflow's states, and no browse page draws
 * that. The menu links it (the default block of `index.browser.ts`), and the model pages stay the
 * place a single ticket is read and edited.
 *
 * `component` is a dynamic import so the board's stylesheet and its drag handling stay out of the
 * realm's entry chunk.
 */
export default handler(() => ({
    async 'ticket.board.page'() {
        return {
            title: 'Board',
            icon: 'pi pi-table',
            component: async () => {
                const {TicketBoardPage} = await import('../../../src/pages/ticketBoardPage.js');
                return TicketBoardPage;
            },
        };
    },
}));
