import type {VocabularyProxy} from '@feasibleone/blong';
import {OPERATOR_ENV} from '../operator.ts';
import type {IPlanConfig} from '../plan.ts';

/**
 * How long to wait before looking at a suite that is still rolling out, given the wait before the
 * last look.
 *
 * Starts short, because a release is waiting on the answer and a rollout that has just finished is
 * the one case this exists for, then doubles up to the interval: a suite that cannot converge costs
 * one pass a minute, which is what the timer costs anyway (`@@F-1055`).
 */
export const followUpDelay = (previous: number, intervalMs: number, firstMs = 10_000): number =>
    previous ? Math.min(previous * 2, intervalMs) : Math.min(firstMs, intervalMs / 2);

/**
 * operatorLoop.ts — the operator's loop: started by config or by the generated Deployment, resyncing
 * on an interval and a watch.
 */
export const startController = (self: {
    config?: IPlanConfig;
    request?: (...params: unknown[]) => Promise<unknown>;
    log?: {info?: (entry: object) => void; error?: (entry: object) => void};
    signal?: VocabularyProxy;
}): {stop: () => void} => {
    const configured = self.config?.controller;
    const fromEnv = process.env[OPERATOR_ENV.intervalSeconds];
    const interval = configured?.intervalSeconds ?? Number(fromEnv ?? 0);
    if (!Number.isFinite(interval) || interval <= 0 || typeof self.request !== 'function')
        return {stop: () => undefined};

    const from =
        configured?.from ??
        (process.env[OPERATOR_ENV.from] as 'registry' | 'cr' | undefined) ??
        'cr';
    const apply = configured?.apply ?? process.env[OPERATOR_ENV.apply] === 'true';
    // Deleting is a word of its own (@@D-461): a deployment that wants its processes updated without
    // anything ever being removed keeps this off, and what a pass may remove is scoped to the
    // suite's namespace either way.
    const prune = configured?.prune ?? process.env[OPERATOR_ENV.prune] === 'true';

    /**
     * The loop's own call path.
     *
     * One operator serves every suite the cluster declares, so a pass names the CR it was
     * triggered by and the loop reads them all: `watch` long-polls the CRD, and each event asks for
     * the reconcile of that one object.
     *
     * A request answers `[answer, $meta]` — the answers it produced followed by the meta the loop
     * appended — and an error is thrown rather than returned. Reading the second element as the
     * result is what made a pass report the request's own meta, and it hid the watch's generator in
     * the element that looked like a failure (@@T-225).
     */
    const call = async (method: string, params: unknown): Promise<unknown[]> => {
        const packet = (await self.request!(params, {
            mtid: 'request',
            method,
        })) as unknown[];
        return Array.isArray(packet) ? packet.slice(0, -1) : [packet];
    };

    /** Pending looks at suites left mid-rollout, by the CR each one is about. */
    const followUps = new Map<string, {timer: NodeJS.Timeout; wait: number}>();

    /**
     * Look again at a suite this loop's pass left mid-rollout.
     *
     * Nothing else would: the watch triggers on a change to the spec, and the timer's pass reads one
     * CR. A pass that applied a release sees `Progressing` — the new pods are still starting — and
     * without this the CR said so for ever after the rollout finished, so a release waiting on the
     * status timed out on a suite that had converged (`@@F-1055`). One pending look per CR, and its
     * wait doubles up to the interval, so a suite that cannot converge costs no more than the timer
     * does while a second suite's rollout does not cancel its own.
     */
    function armFollowUp(key: string, target: {name: string; namespace: string}): void {
        const pending = followUps.get(key);
        const wait = followUpDelay(pending?.wait ?? 0, interval * 1000);
        if (pending) clearTimeout(pending.timer);
        const timer = setTimeout(() => {
            followUps.delete(key);
            void pass(target);
        }, wait);
        timer.unref?.();
        followUps.set(key, {timer, wait});
    }

    const pass = async (target: {name?: string; namespace?: string} = {}): Promise<void> => {
        try {
            const [result] = await call('kustomize.reconcile.run', {
                apply,
                prune,
                from,
                ...target,
            });
            self.signal?.kustomizeControllerPass?.({
                origin: from,
                apply,
                prune,
                target: target.name ? ` on ${target.namespace ?? ''}/${target.name}` : '',
                result: JSON.stringify(result),
            });
            const answer = result as
                | {waiting?: string[]; suite?: {name?: string; namespace?: string}}
                | undefined;
            const name = target.name ?? answer?.suite?.name;
            const namespace = target.namespace ?? answer?.suite?.namespace;
            const key = name && namespace ? `${namespace}/${name}` : '';
            if (from === 'cr' && name && namespace && answer?.waiting?.length) {
                armFollowUp(`${namespace}/${name}`, {name, namespace});
            } else if (key && followUps.has(key)) {
                // The CR this look was about has settled, so its next rollout starts its wait afresh.
                const pending = followUps.get(key);
                if (pending) clearTimeout(pending.timer);
                followUps.delete(key);
            }
        } catch (error) {
            self.signal?.kustomizeControllerPassFailed?.({error: String(error)});
        }
    };

    // The watch trigger lives in the `kustomize.watch.run` handler, because a stream cannot cross
    // this loop's request path (@@T-227): on when the loop reads its plan from a CR, since waiting out
    // the interval for a change someone just applied is the wrong default. Off leaves the interval
    // below as the only trigger.
    const watching = from === 'cr' && configured?.watch !== false;
    self.signal?.kustomizeControllerStarting?.({
        origin: from,
        apply,
        prune,
        interval,
        watching: watching ? 'on' : 'off',
    });
    if (watching) {
        // The trigger is a handler, not this loop, and that is the whole point of
        // `kustomize.watch.run`: a handler reaches the adapter through the local proxy, while this
        // loop's `call` crosses a transport whose reply a stream cannot survive (@@T-227). The handler
        // renews its watch every thirty seconds and re-lists on each renewal, so it is also the
        // resync for every CR it sees. It reconciles with the settings this loop runs under —
        // `watch: true` changes when a pass happens, never what a pass is allowed to do.
        void call('kustomize.watch.run', {apply, prune, from, intervalSeconds: interval})
            .then(([status]) =>
                self.signal?.kustomizeControllerWatch?.({status: JSON.stringify(status)}),
            )
            // Not awaited, so the rejection is reported here: an uncaught one would end the process
            //  instead of leaving a line saying which call failed.
            .catch(error => self.signal?.kustomizeControllerWatchFailed?.({error: String(error)}));
    }

    // Both triggers run in every mode, and that is deliberate rather than a leftover: the watch
    // answers a change as it happens, and this timer is the safety net for the change the watch
    // could not see — one applied while the operator was down or while a renewal was failing.
    //
    // A pass from this timer is a *partial* resync where a cluster declares several CRs: with
    // `from: 'cr'` and no name, the reconcile reads the first CR in the tenant namespace and stops,
    // so the other CRs are covered by the watch and by nothing else. Naming them here would need a
    // list the loop cannot take — it has `request` and no adapter — which is why the gap is written
    // down instead of closed (see the `from: 'cr'` block in `kustomizeReconcileRun`). What the gap
    // does not leave behind is a rollout nobody looks at again: the pass that finds one arms a
    // follow-up for the CR it read (`@@F-1055`).
    let running = false;
    const timer = setInterval(() => {
        // One interval pass at a time: serialisePass queues every call, so a pass waiting on a step
        // used to let the timer pile more onto the queue every 60s. The watch still queues its own
        // passes; the timer's job is the safety net, and one pass is enough for that.
        if (running) return;
        running = true;
        void pass().finally(() => {
            running = false;
        });
    }, interval * 1000);
    // The loop must not keep the process alive on its own: a short-lived intent that happens to be
    // configured with an interval should still exit.
    timer.unref?.();
    return {
        stop: () => {
            clearInterval(timer);
            for (const pending of followUps.values()) clearTimeout(pending.timer);
            followUps.clear();
        },
    };
};

export default startController;
