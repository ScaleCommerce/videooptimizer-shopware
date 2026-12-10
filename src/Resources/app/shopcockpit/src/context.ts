/**
 * Hands the host's context and the API client to the pages.
 *
 * `setup(ctx)` is the only place an extension is given the context, and the page is loaded as
 * its own chunk long afterwards. Providing it on the application keeps the dependency visible in
 * each component that takes it.
 */

import type { ExtensionContext } from '@scalecommerce/shopcockpit-extension-sdk';
import { inject, type InjectionKey } from 'vue';

import type { VoApi } from './api';
import { EXTENSION_ID } from './routes';

export interface VideoOptimizer {
    ctx: ExtensionContext;
    api: VoApi;
}

export const videoOptimizerKey: InjectionKey<VideoOptimizer> = Symbol(
    `${EXTENSION_ID}.context`
);

export function useVideoOptimizer(): VideoOptimizer {
    const provided = inject(videoOptimizerKey);
    if (!provided) {
        throw new Error(
            `${EXTENSION_ID}: no extension context provided. Is this component outside the extension?`
        );
    }

    return provided;
}
