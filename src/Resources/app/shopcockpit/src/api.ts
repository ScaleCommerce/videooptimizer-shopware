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
    poster?: VoPoster | null;
}

/** Where the video's poster comes from, and the state of an uploaded own one. */
export interface VoPoster {
    /** `thumbnail`, `custom`, … */
    source?: string | null;
    /** `processing`, `ready` or `failed` while or after an own poster is processed. */
    custom_status?: string | null;
}

/** The CDN sources of the preview player; either may be missing. */
export interface VoPlayback {
    hls?: string | null;
    mp4?: string | null;
}

export interface VoThumbnail {
    /** Zero-based frame number. */
    index: number;
}

/** `POST videos/{uuid}/poster/initiate`: a single presigned PUT for the image. */
export interface VoPosterUploadInit {
    uploadUrl: string;
    key: string;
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

/** A language the organization's videos can have subtitles in; the list order is the player's. */
export interface VoSubtitleLanguage {
    /** BCP 47, e.g. `de`, `en-US`; cannot be changed. */
    code: string;
    label?: string | null;
    video_count?: number;
}

/** One subtitle of a video, one per language. */
export interface VoSubtitle {
    language: string;
    /** `subtitles` or `captions`. */
    kind: string;
    cue_count?: number;
    is_default?: boolean;
    /** `embedded` when taken from the video file. */
    origin?: string | null;
}

/** A subtitle upload, sent as multipart. */
export interface VoSubtitleUpload {
    file: File;
    language: string;
    /** Empty keeps the kind the subtitle already has. */
    kind: string | null;
    /** Sent only when true: the API keeps the existing flag otherwise. */
    isDefault: boolean;
}

/** The state of the ownership index of the video detail pages. */
export interface VoOwnershipIndex {
    /** Unix seconds. */
    built_at: number;
    complete: boolean;
    count: number;
    fresh: boolean;
}

/** `GET webhook`: the receiver of the plugin as VideoOptimizer must be told about it. */
export interface VoWebhookInfo {
    url: string;
    /** Whether the webhook secret is set in the plugin configuration. */
    configured: boolean;
    /** `time` in Unix seconds. */
    lastDelivery: { event: string; time: number } | null;
    index: VoOwnershipIndex | null;
}

/** Bandwidth of one period, or of everything since tracking began. */
export interface VoTrafficSavings {
    /** UTC days `YYYY-MM-DD`; missing for `all_time`. */
    from?: string | null;
    to?: string | null;
    delivered_bytes?: number | null;
    estimated_original_bytes?: number | null;
    saved_bytes?: number | null;
    saved_percent?: number | null;
}

/** `GET savings`: file-size reduction and, where the CDN reports it, bandwidth saved. */
export interface VoSavings {
    compression?: {
        videos?: number;
        original_bytes?: number | null;
        encoded_bytes?: number | null;
        reduced_percent?: number | null;
    } | null;
    traffic_available?: boolean;
    range?: VoTrafficSavings | null;
    all_time?: VoTrafficSavings | null;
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
    getPlayback(uuid: string, options: { fresh: boolean }): Promise<VoPlayback>;
    getThumbnails(uuid: string): Promise<{ thumbnails?: VoThumbnail[] }>;
    getThumbnailImage(uuid: string, index: number): Promise<Blob>;
    selectThumbnail(uuid: string, index: number): Promise<unknown>;
    initiatePosterUpload(
        uuid: string,
        payload: { contentType: string; fileSize: number }
    ): Promise<VoPosterUploadInit>;
    completePosterUpload(uuid: string, key: string): Promise<unknown>;
    selectPoster(uuid: string, payload: { source: string }): Promise<unknown>;
    deletePoster(uuid: string): Promise<unknown>;
    getSubtitleLanguages(): Promise<VoSubtitleLanguage[]>;
    createSubtitleLanguage(payload: {
        code: string;
        label?: string;
    }): Promise<VoSubtitleLanguage>;
    deleteSubtitleLanguage(code: string): Promise<unknown>;
    getSubtitles(uuid: string): Promise<VoSubtitle[]>;
    uploadSubtitle(
        uuid: string,
        upload: VoSubtitleUpload
    ): Promise<{ skipped_cues?: number }>;
    downloadSubtitle(uuid: string, language: string): Promise<Blob>;
    deleteSubtitle(uuid: string, language: string): Promise<unknown>;
    getWebhookInfo(): Promise<VoWebhookInfo>;
    rebuildIndex(): Promise<{ busy: boolean; index: VoOwnershipIndex | null }>;
    getSavings(scope: {
        from?: string;
        to?: string;
        libraryId?: string | null;
    }): Promise<VoSavings>;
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
        // fresh: past the server-side cache, for a video that has just become ready.
        getPlayback: (uuid, { fresh }) =>
            request<VoPlayback>(`${video(uuid)}/playback`, undefined, {
                method: 'GET',
                query: fresh ? { fresh: 1 } : undefined,
            }),
        getThumbnails: async (uuid) =>
            (await request<{ thumbnails?: VoThumbnail[] }>(
                `${video(uuid)}/thumbnails`,
                undefined,
                { method: 'GET' }
            )) ?? {},
        // The frame image itself, through the proxy: no CORS question for the browser.
        getThumbnailImage: (uuid, index) =>
            shopware.action<Blob>(
                `${BASE_PATH}/${video(uuid)}/thumbnails/${index}`,
                undefined,
                { method: 'GET', responseType: 'blob' }
            ),
        selectThumbnail: (uuid, index) =>
            request<unknown>(
                `${video(uuid)}/thumbnail`,
                { thumbnailIndex: index },
                { method: 'POST' }
            ),
        initiatePosterUpload: (uuid, payload) =>
            request<VoPosterUploadInit>(
                `${video(uuid)}/poster/initiate`,
                payload,
                { method: 'POST' }
            ),
        completePosterUpload: (uuid, key) =>
            request<unknown>(
                `${video(uuid)}/poster/complete`,
                { key },
                { method: 'POST' }
            ),
        selectPoster: (uuid, payload) =>
            request<unknown>(`${video(uuid)}/poster/select`, payload, {
                method: 'POST',
            }),
        deletePoster: (uuid) =>
            request<unknown>(`${video(uuid)}/poster`, undefined, {
                method: 'DELETE',
            }),
        getSubtitleLanguages: async () =>
            (await request<VoSubtitleLanguage[]>(
                'subtitle-languages',
                undefined,
                { method: 'GET' }
            )) ?? [],
        createSubtitleLanguage: (payload) =>
            request<VoSubtitleLanguage>('subtitle-languages', payload, {
                method: 'POST',
            }),
        deleteSubtitleLanguage: (code) =>
            request<unknown>(
                `subtitle-languages/${encodeURIComponent(code)}`,
                undefined,
                { method: 'DELETE' }
            ),
        getSubtitles: async (uuid) =>
            (await request<VoSubtitle[]>(
                `${video(uuid)}/subtitles`,
                undefined,
                { method: 'GET' }
            )) ?? [],
        uploadSubtitle: async (uuid, { file, language, kind, isDefault }) => {
            const form = new FormData();
            form.append('file', file);
            form.append('language', language);
            if (kind) {
                form.append('kind', kind);
            }
            if (isDefault) {
                form.append('is_default', 'true');
            }
            return (
                (await request<{ skipped_cues?: number }>(
                    `${video(uuid)}/subtitles`,
                    form,
                    { method: 'POST' }
                )) ?? {}
            );
        },
        downloadSubtitle: (uuid, language) =>
            shopware.action<Blob>(
                `${BASE_PATH}/${video(uuid)}/subtitles/${encodeURIComponent(language)}`,
                undefined,
                { method: 'GET', responseType: 'blob' }
            ),
        deleteSubtitle: (uuid, language) =>
            request<unknown>(
                `${video(uuid)}/subtitles/${encodeURIComponent(language)}`,
                undefined,
                { method: 'DELETE' }
            ),
        getWebhookInfo: () =>
            request<VoWebhookInfo>('webhook', undefined, { method: 'GET' }),
        // Up to 90 s on the server; ShopCockpit's proxy answers 504 after 30 s (useWebhook).
        rebuildIndex: () =>
            request<{ busy: boolean; index: VoOwnershipIndex | null }>(
                'index/rebuild',
                undefined,
                { method: 'POST' }
            ),
        // A period only when both ends are set, as the administration sends it.
        getSavings: async ({ from, to, libraryId }) =>
            (await request<VoSavings>('savings', undefined, {
                method: 'GET',
                query: {
                    from: from && to ? from : undefined,
                    to: from && to ? to : undefined,
                    libraryId: libraryId || undefined,
                },
            })) ?? {},
    };
}
