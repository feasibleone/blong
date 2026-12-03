import {adapter} from '@feasibleone/blong';
import type {IComponentK8sContribution} from '@feasibleone/blong/types';

/**
 * `adapter/githubWebhook.ts` — the hook GitHub calls when an issue changes (`@@T-875`).
 *
 * The receiving half of `adapter.webhook`: one path, `/ticket/github`, a signature checked before
 * anything is read, and the pull as the destination. `mode: 'server'` acknowledges as soon as the
 * payload is understood, because GitHub wants an answer inside ten seconds and the pull may read an
 * issue over the network; a test configures `reply` to observe the chain's answer.
 *
 * The secret and the account the token belongs to are the deployment's, from configuration — never
 * the source and never a mirror row.
 *
 * `k8sPorts` and `k8sIngresses` are both halves of a webhook and neither exists without the other:
 * the port the process opens, and the path that reaches it from outside. They sit in `default`
 * because the operator regenerates the tree from its release run, and a contribution it could not
 * see is one it would prune (`@@D-680`).
 */
export default adapter<IComponentK8sContribution>(() => ({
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
            destination: 'ticket.sync.pull',
            imports: [/\.githubWebhook$/],
            secret: '',
            /** The login the token belongs to: its own deliveries must change nothing. */
            selfLogin: '',
            k8sPorts: {ticketGithub: {port: 8097}},
            k8sIngresses: {ticketGithub: {path: '/ticket/github', servicePort: 8097}},
        },
    },
}));
