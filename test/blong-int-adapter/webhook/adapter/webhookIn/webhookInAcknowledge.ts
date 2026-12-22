import {handler} from '@feasibleone/blong';

export default handler(() => {
    return function webhookInAcknowledge(request: {headers: Record<string, unknown>}) {
        if (request.headers['x-ack-mode'] === 'configured') {
            return {
                code: 200,
                body: {ack: 'configured'},
                headers: {'x-webhook-ack': 'yes'},
            };
        }
        return undefined;
    };
});
