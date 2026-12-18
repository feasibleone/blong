import {orchestrator} from '@feasibleone/blong';

/**
 * `blong.*` — the namespace this realm publishes, and where its calls go.
 *
 * A dispatch orchestrator is what owns a namespace: it names it, says which
 * handler groups answer to it, and names the port that carries the calls. The
 * port here is the `observer` HTTP adapter, because every method under `blong` is
 * a read of the cluster service — there is no business logic to coordinate and
 * no data of this realm's own to keep.
 *
 * This is deliberately *not* the shared subject orchestrator: that one serves
 * `<subject>.<object>.<predicate>` by generating the query for it, so declaring
 * `blong` as a subject turns `blong.flow.find` into `select * from blong_flow` —
 * a table that does not exist, for an entity that does not exist. The namespace
 * belongs to this orchestrator instead, and `destination` is what carries every
 * call under it to the port that does the reading.
 *
 * Its only local handler group is `blong.doc`, which reads the deployment's API docs inventory
 * from the mounted filesystem rather than from the observer service; the rest of `blong.*`
 * continues to forward to the `observer` port through `destination`. A handler group attached to
 * two ports would have a `this` that depends on which attachment the framework reached, so the
 * local group answers only `blong.doc.*`.
 */
export default orchestrator(() => ({
    extends: 'orchestrator.dispatch',
    activation: {
        default: {
            namespace: 'blong',
            destination: 'observer',
            imports: ['blong.doc'],
        },
    },
}));
