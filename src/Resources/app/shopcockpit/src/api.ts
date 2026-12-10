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

export interface VoVideo {
    uuid: string;
    title?: string | null;
    /** `ready`, `processing`, `pending`, `queued`, `uploading` or `failed`. */
    status: string;
    /** `1920x1080` */
    resolution?: string | null;
    /** Seconds. */
    duration?: number | null;
    poster_url?: string | null;
    thumbnail_url?: string | null;
    tags?: string[] | null;
    metadata?: Record<string, string> | null;
    error?: string | null;
}

/** One page of a library's videos (`?limit`, `?cursor`). */
export interface VoVideoPage {
    data: VoVideo[];
    meta?: { has_more?: boolean; next_cursor?: string | null };
}

/** The query parameters of a video page, see `videoQuery` in `gallery.ts`. */
export type VoVideoQuery = Record<string, string | number>;

export interface VoTag {
    name: string;
    video_count?: number;
}

export interface VoVideoPatch {
    title?: string;
    tags?: string[];
    metadata?: Record<string, string | null>;
}

/** `POST videos/upload/initiate`: the file as the proxy forwards it. */
export interface VoUploadRequest {
    libraryId: string;
    filename: string;
    contentType: string;
    fileSize: number;
}

/** One part of a multipart upload, with its presigned storage URL. */
export interface VoUploadPart {
    partNumber: number;
    url: string;
}

export interface VoUploadInit {
    uuid: string;
    key: string;
    uploadId: string;
    /** Bytes per part; the last one may be shorter. */
    partSize: number;
    parts: VoUploadPart[];
}

export interface VoUploadedPart {
    partNumber: number;
    etag: string;
}

export interface VoUploadComplete {
    libraryId: string;
    uuid: string;
    key: string;
    uploadId: string;
    parts: VoUploadedPart[];
    title?: string;
}

export interface VoIngestRequest {
    library_id: string;
    source_url: string;
    title?: string;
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
    getVideosPage(libraryId: string, query: VoVideoQuery): Promise<VoVideoPage>;
    getVideo(uuid: string): Promise<VoVideo>;
    getTags(): Promise<VoTag[]>;
    updateVideo(uuid: string, payload: VoVideoPatch): Promise<VoVideo>;
    deleteVideo(uuid: string): Promise<unknown>;
    initiateUpload(payload: VoUploadRequest): Promise<VoUploadInit>;
    completeUpload(payload: VoUploadComplete): Promise<Partial<VoVideo>>;
    ingestVideo(payload: VoIngestRequest): Promise<VoVideo>;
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
    const video = (uuid: string) => `videos/${encodeURIComponent(uuid)}`;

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
        // The page answers `{ data, meta }`; the meta carries the cursor, so the whole body is kept.
        getVideosPage: async (libraryId, query) =>
            (await shopware.action<VoVideoPage>(
                `${BASE_PATH}/${library(libraryId)}/videos`,
                undefined,
                { method: 'GET', query }
            )) ?? { data: [] },
        getVideo: (uuid) =>
            request<VoVideo>(video(uuid), undefined, { method: 'GET' }),
        getTags: () => request<VoTag[]>('tags', undefined, { method: 'GET' }),
        updateVideo: (uuid, payload) =>
            request<VoVideo>(video(uuid), payload, { method: 'PATCH' }),
        deleteVideo: (uuid) =>
            request<unknown>(video(uuid), undefined, { method: 'DELETE' }),
        // Only the two bookends of an upload go through the proxy; the parts go to storage.
        initiateUpload: (payload) =>
            request<VoUploadInit>('videos/upload/initiate', payload, {
                method: 'POST',
            }),
        completeUpload: (payload) =>
            request<Partial<VoVideo>>('videos/upload/complete', payload, {
                method: 'POST',
            }),
        ingestVideo: (payload) =>
            request<VoVideo>('videos/ingest', payload, { method: 'POST' }),
    };
}
