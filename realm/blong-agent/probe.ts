import load from '@feasibleone/blong-gogo';

import serverSuite from './index.ts';

const intents = ['microservice', 'integration', 'dev'];
const platform = await load(serverSuite, 'blong-agent', 'blong-agent', intents, {});
await platform.start({});

type Remote = (name: string) => (params: unknown, $meta: unknown) => Promise<unknown>;
const remote = (platform as unknown as {registry: {remote: {remote: Remote}}}).registry.remote
    .remote;
const $meta = {} as Record<string, unknown>;

const ticket = (await remote('ticket.ticket.add')(
    {
        ticket: {
            ticketTitle: `PROBE-${Date.now()}`,
            ticketTypeId: 'plan',
            externalJSON: JSON.stringify({workspaceSource: '/srv/elsewhere'}),
        },
        tag: [{tagName: 'agent-test'}],
    },
    $meta,
)) as {ticket?: {ticketId?: string}};
console.log('ADD', JSON.stringify(ticket?.ticket));
const id = String(ticket?.ticket?.ticketId);
try {
    const claimed = await remote('agent.ticket.claim')(
        {ticketId: id, workerId: 'probe-w', engineAccount: 'local'},
        $meta,
    );
    console.log('AGENT', JSON.stringify(claimed));
} catch (error) {
    console.log('REFUSED', JSON.stringify(error));
}

await platform.stop();
