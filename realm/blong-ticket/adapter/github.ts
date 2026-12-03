import {adapter} from '@feasibleone/blong';

/**
 * `adapter/github.ts` — the mirror's github driver instance (`@@T-871`).
 *
 * The operations are the framework's `adapter.github` (`github.issue.add`, `github.issueComment.add`,
 * …); what this file adds is the instance a ticket reaches: the namespace `github` and the
 * conversions beside it (`adapter/github/`). The token is the deployment's and lives in the adapter's
 * own `github.auth`, never in a mirror row; an instance with no token still starts, and a mirror that
 * needs one records the refusal on the ticket rather than taking the process down.
 */
export default adapter(() => ({
    extends: 'adapter.github',
    activation: {
        default: {
            namespace: 'github',
            imports: [/\.github$/],
            github: {},
        },
    },
}));
