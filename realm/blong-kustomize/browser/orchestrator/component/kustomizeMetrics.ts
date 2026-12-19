import {handler} from '@feasibleone/blong';

/**
 * `kustomize.metrics` — the page the Deployments toolbar's Metrics button opens.
 *
 * The descriptor is what the portal tab renders: `useAction` resolves `component/kustomize.metrics`
 * and reads the title, permission and lazy component from here. The page itself reads
 * `kustomize.metrics.find`, with the deployment row's params arriving as its props.
 */
export default handler(() => ({
    async 'kustomize.metrics'() {
        return {
            title: 'Metrics',
            permission: 'kustomize.deployment.find',
            icon: 'pi pi-chart-line',
            component: async () => {
                const {KustomizeMetricsPage} =
                    await import('../../../src/pages/kustomizeMetricsPage.js');
                return KustomizeMetricsPage;
            },
        };
    },
}));
