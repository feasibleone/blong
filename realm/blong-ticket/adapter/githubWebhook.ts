import {adapter} from '@feasibleone/blong';
import type {IComponentK8sContribution} from '@feasibleone/blong/types';

/**
 * `adapter/githubWebhook.ts` — the hook GitHub calls when an issue changes (`@@T-875`).
 *
 * The receiving half of `adapter.webhook`: one path, `/ticket/github`, a signature checked before
 * anything is read, and `ticket.sync.receive` as the destination — it decides whether the delivery
 * pulls a ticket, imports an issue or follows a deletion (`@@D-1102`). `mode: 'server'` acknowledges
 * as soon as the payload is understood, because GitHub wants an answer inside ten seconds and the
 * work may read an issue over the network; a test configures `reply` to observe the chain's answer.
 *
 * The secret and the account the token belongs to are the deployment's, from configuration — never
 * the source and never a mirror row.
 *
 * `k8sPorts` and `k8sIngresses` are both halves of a webhook and neither exists without the other:
 * the port the process opens, and the path that reaches it from outside. They sit in `default`
 * because the operator regenerates the tree from its release run, and a contribution it could not
 * see is one it would prune (`@@D-680`).
 */
export default adapter<
    {
        /**
         * The receiving half, declared here because the adapter that reads it lives in the runtime,
         * which a realm may not import — and an activation block is checked against this type, so an
         * undeclared key is `TS2353` the moment a second intent block sets one (`@@F-915`).
         */
        listen?: boolean;
        server?: {host?: string; port?: number};
        path?: string;
        hook?: string;
        mode?: 'server' | 'reply';
        response?: {code?: number; body?: unknown};
        destination?: string;
        /** The value GitHub signs a delivery with, and the login its token belongs to. */
        secret?: string;
        selfLogin?: string;
    } & IComponentK8sContribution
>(() => ({
    extends: 'adapter.webhook',
    activation: {
        default: {
            type: 'githubWebhook',
            listen: true,
            path: '/ticket/github',
            // `<hook>.identity` and `<hook>.message`: the prefix carries the namespace, so the
            // remote resolver finds this port and the port's own registry finds the handler.
            hook: 'githubWebhook.in',
            namespace: 'githubWebhook',
            mode: 'server',
            // 8097, not the 8096 a single-realm deployment could afford: the agent deployment serves
            // the chat realm's viber hook on 8096 in the same process, and two listeners on one port
            // is one process that does not start (`@@D-1087`).
            server: {port: 8097},
            response: {code: 200, body: 'OK'},
            // A delivery is a pull, an import or a removal; the destination decides which.
            destination: 'ticket.sync.receive',
            imports: [/\.githubWebhook$/],
            secret: '',
            /** The login the token belongs to: its own deliveries must change nothing. */
            selfLogin: '',
            k8sPorts: {ticketGithub: {port: 8097}},
            k8sIngresses: {ticketGithub: {path: '/ticket/github', servicePort: 8097}},
        },
        integration: {
            // A test run boots the suite more than once — tap runs its files concurrently — and two
            // boots on one fixed port is one of them dying on `EADDRINUSE`, which is how the agent
            // suite went red while every test in it passed alone. So a test names no port and takes
            // the one the kernel picks; a deployment keeps 8097 because its Ingress names it, and a
            // dev run that wants a known port names one in its rc file (`@@F-913`).
            server: {port: 0},
        },
    },
}));
