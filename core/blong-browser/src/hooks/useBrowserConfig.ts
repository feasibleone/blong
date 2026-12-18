import type {IBrowserConfig} from '../browserConfig.js';
import {useAppStore} from '../state/appStore.js';

/** The merged browser configuration: build-time, served and (eventually) database. */
export function useBrowserConfig(): IBrowserConfig {
    return useAppStore(s => s.browserConfig);
}
