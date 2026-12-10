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

/** One rung of the encoding catalogue (`GET encodings`). */
export interface VoEncodingOption {
    key: string;
    label: string;
    /** `addon` for an option the organisation books separately. */
    access?: string;
    /** False when the organisation cannot use the option. */
    available?: boolean;
}

export interface VoEncodings {
    codecs: VoEncodingOption[];
    resolutions: VoEncodingOption[];
}

/** The fields the proxy forwards for a library (`LIBRARY_PAYLOAD_KEYS`). */
export interface VoLibraryPayload {
    name: string;
    description?: string;
    codec?: string;
    resolutions?: string;
    encoding_quality?: string;
}

export interface VoReprocessResult {
    queued?: number;
}

export interface VoApi {
    getLibraries(): Promise<VoLibrary[]>;
    getEncodings(): Promise<Partial<VoEncodings>>;
    createLibrary(payload: VoLibraryPayload): Promise<VoLibrary>;
    updateLibrary(id: string, payload: VoLibraryPayload): Promise<VoLibrary>;
    deleteLibrary(id: string): Promise<unknown>;
    reprocessLibrary(
        id: string,
        options: { force: boolean }
    ): Promise<VoReprocessResult>;
}

export function createVoApi(shopware: ExtensionShopware): VoApi {
    async function request<T>(
        path: string,
        body?: unknown,
        options?: ExtensionActionOptions
    ): Promise<T> {
        // A 204 (e.g. a deleted library) arrives as `undefined`.
        const response = await shopware.action<{ data: T } | undefined>(
            `${BASE_PATH}/${path}`,
            body,
            options
        );
        return response?.data as T;
    }

    const library = (id: string) => `libraries/${encodeURIComponent(id)}`;

    return {
        getLibraries: () =>
            request<VoLibrary[]>('libraries', undefined, { method: 'GET' }),
        getEncodings: () =>
            request<Partial<VoEncodings>>('encodings', undefined, {
                method: 'GET',
            }),
        createLibrary: (payload) =>
            request<VoLibrary>('libraries', payload, { method: 'POST' }),
        updateLibrary: (id, payload) =>
            request<VoLibrary>(library(id), payload, { method: 'PATCH' }),
        deleteLibrary: (id) =>
            request<unknown>(library(id), undefined, { method: 'DELETE' }),
        // force: re-encode finished renditions too (needed after changing encoding_quality).
        reprocessLibrary: (id, { force }) =>
            request<VoReprocessResult>(
                `${library(id)}/reprocess`,
                force ? { force: true } : {},
                { method: 'POST' }
            ),
    };
}
