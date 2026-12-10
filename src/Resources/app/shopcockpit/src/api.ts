/**
 * The plugin's admin proxy (`/api/_action/scalecommerce-vo/*`), reached through ShopCockpit with
 * the logged-in user's token, so Shopware checks the same ACL as for the administration.
 *
 * Each method mirrors one of the administration's `videooptimizer-api.service.js`. The proxy
 * answers `{ data }`; the methods return `data`.
 */

import type {
    ExtensionActionOptions,
    ExtensionShopware,
} from '@scalecommerce/shopcockpit-extension-sdk';

const BASE_PATH = '_action/scalecommerce-vo';

export interface VoLibrary {
    id: string;
    name: string;
    description?: string | null;
    video_count: number;
    storage_usage: number;
    created_at?: string | null;
    codec?: string | null;
    resolutions?: string | null;
    available_codecs?: string[] | null;
    available_resolutions?: string[] | null;
    encoding_quality?: string | null;
    media_managed?: boolean;
}

export interface VoApi {
    getLibraries(): Promise<VoLibrary[]>;
}

export function createVoApi(shopware: ExtensionShopware): VoApi {
    async function request<T>(
        path: string,
        body?: unknown,
        options?: ExtensionActionOptions
    ): Promise<T> {
        const response = await shopware.action<{ data: T }>(
            `${BASE_PATH}/${path}`,
            body,
            options
        );
        return response.data;
    }

    return {
        getLibraries: () =>
            request<VoLibrary[]>('libraries', undefined, { method: 'GET' }),
    };
}
