/**
 * The Storybook-only mock adapter used by `adapter/backend.ts` (`@@D-1442`).
 *
 * `blong-mock` is a browser/build input, so its dynamic import lives behind a Storybook entry
 * rather than in deployed source.
 */
import type {IAdapter, IHandlerProxy} from '@feasibleone/blong';

export async function storybookMock(
    adapter: IAdapter<{mock?: boolean}, object>,
    handlers: object,
    layerApi: IHandlerProxy<unknown>,
) {
    const {mock} = await import('@feasibleone/blong-mock');
    const models = await Promise.all(Object.values(handlers).map(model => model()));
    const generated = await mock.apply(adapter as never, [models, layerApi]);
    const {blobMockHandlers} = await import('./mock/blobMock.js');
    return {...generated, ...blobMockHandlers()};
}
