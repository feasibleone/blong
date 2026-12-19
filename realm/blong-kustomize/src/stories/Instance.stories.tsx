import {page} from '@feasibleone/blong-browser/storyHelper';
import type {Meta} from '@storybook/react-vite';

const meta: Meta = {
    title: 'Kustomize/Instance',
    parameters: {layout: 'fullscreen'},
};
export default meta;

/** Browse — the BlongDeployment list with the Reconcile toolbar over the fixture rows. */
export const Browse = page('kustomize.instance.browse');
/** Open — record 201, the first row `meta/fixture/kustomizeFixture.ts` provides. */
export const Open = page('kustomize.instance.open', 201);

// There is deliberately no New story: an instance is a BlongDeployment declaration applied to the
// cluster, not a row this realm creates through a form.
