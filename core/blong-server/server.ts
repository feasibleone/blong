import {realm} from '@feasibleone/blong';

export default realm(() => ({
    url: import.meta.url,
    /**
     * `release` names the deployment's database and `ci` the runner's, and the loader appends `ci`
     * to every process on CI — so a deployment process started on a runner would merge both, the
     * later one winning with nothing said. Refused where the activation that makes the pair unsafe
     * lives (`@@F-973`).
     */
    intentsExclusionGroups: [['ci', 'release']],
    config: {
        default: {
            // What this realm *is* in a deployment: every microservice repeats the DB adapter and
            // subject orchestrator pair, so a deployment carries it rather than publishing it as a
            // service of its own. Declared on the realm rather than in the suite that deploys it,
            // because the realm knows its role and the name it was loaded under may vary (D-433).
            k8s: {k8sRealmRole: 'companion'},
        },
        dev: {
            adapter: {},
        },
    },
}));
