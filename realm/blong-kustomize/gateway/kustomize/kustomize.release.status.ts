import {validation} from '@feasibleone/blong';

/**
 * gateway/kustomize/kustomize.release.status.ts — the release outcome, read without a credential.
 *
 * The counterpart of `kustomize.release.approve`: a caller that announced a release can ask what
 * became of it. `auth: false` for the same reason the announcement uses it — a CI runner has no
 * bearer or MLE handshake, and the gate is the shared token in the params, checked before any
 * cluster call.
 */
export default validation(
    async ({lib: {type}}) =>
        function kustomizeReleaseStatus() {
            return {
                auth: false,
                params: type.Object({
                    /** The shared secret the operator was started with; never logged. */
                    token: type.String(),
                    /** The `BlongDeployment` whose convergence is being read. */
                    suite: type.String(),
                    /** The tenant namespace; the operator's own config answers when it is omitted. */
                    namespace: type.Optional(type.String()),
                }),
                // Left open for the same reason the approval's answer is: the report is the notify
                // handler's own shape, and a caller reads `phase`, `message` and `lastResult` from it
                // rather than from a second contract.
                result: type.Object({}, {additionalProperties: true}),
            };
        },
);
