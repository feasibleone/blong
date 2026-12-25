import {type IMeta, handler} from '@feasibleone/blong';

type Auth = {
    actorId?: string | number;
    sessionId?: string;
    auditId?: string;
    actions?: string[];
};

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- the handler accepts no parameters
type Handler = (params: {}) => Promise<{
    hello: Auth;
}>;

export default handler(
    () =>
        async function subjectHello(
            _params: Parameters<Handler>[0],
            $meta: IMeta,
        ): ReturnType<Handler> {
            return {hello: $meta.auth ?? {}};
        },
);
