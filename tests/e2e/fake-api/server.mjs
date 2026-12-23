// Fake VideoOptimizer API for the end-to-end tests: OpenAPI-shaped fixtures for the endpoints the plugin
// uses, a storage stub for the presigned part uploads and a tiny HLS + MP4 for playback. No dependencies.
// The plugin only talks to it in the e2e/test environment (see src/Service/E2eApi.php).
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const media = (name) => readFileSync(join(here, 'media', name));
const PORT = Number(process.env.FAKE_API_PORT || 4110);
const HOST = process.env.FAKE_API_HOST || '0.0.0.0';
// The URL browsers (and the shop) use to reach this server; used for the CDN URLs in responses.
const PUBLIC = process.env.FAKE_API_PUBLIC || `http://127.0.0.1:${PORT}`;
export const TOKEN = 'e2e-token';

export const LIBRARY = '11111111-1111-4111-8111-111111111111';
export const V_ALPHA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const V_BRAVO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const V_BUSY = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function fresh() {
    const now = '2026-11-29T10:00:00Z';
    const video = (uuid, title, extra = {}) => ({
        uuid, title, metadata: {}, status: 'ready', ready: true, error: null, duration: 30, resolution: '320x180', views: 3,
        poster_url: `${PUBLIC}/cdn/${uuid}/poster.jpg`, thumbnail_url: `${PUBLIC}/cdn/${uuid}/poster.jpg`,
        poster: { source: 'thumbnail', custom_status: 'none' }, hls_url: `${PUBLIC}/cdn/${uuid}/master.m3u8`,
        embed_url: `${PUBLIC}/api/v1/embed/${uuid}`, library_id: LIBRARY, options: null, tags: [], renditions: [], created_at: now, ...extra,
    });
    return {
        rejectToken: false,
        down: false,
        library: {
            id: LIBRARY, name: 'E2E Library', description: '', codec: 'h264', resolutions: '720p', encoding_quality: 'performance',
            available_codecs: ['h264'], available_resolutions: ['720p'], video_count: 3, storage_usage: 1048576, media_managed: true,
            created_at: now, updated_at: null,
        },
        videos: [
            video(V_ALPHA, 'Alpha video', { tags: ['launch'], metadata: { cms_id: 'a1' } }),
            video(V_BRAVO, 'Bravo video', { tags: ['launch', 'demo'] }),
            video(V_BUSY, 'Busy video', { status: 'processing', ready: false, duration: null, resolution: null }),
        ],
        uploads: {},
        uploadTypes: {},
        requests: [],
    };
}

let state = fresh();

function embed(uuid) {
    const v = state.videos.find((item) => item.uuid === uuid);
    if (!v || v.status !== 'ready') return null;
    return {
        theme: { accentColor: '#8347EA', controls: true, bigPlayButton: true, playButtonShape: 'round', playButtonSize: 'medium' },
        sources: [
            { src: `${PUBLIC}/cdn/${uuid}/master.m3u8`, type: 'application/vnd.apple.mpegurl', label: 'auto', codec: 'hls', size: null, bitrate: null },
            { src: `${PUBLIC}/cdn/${uuid}/video.mp4`, type: 'video/mp4', label: '720p', codec: 'h264', size: 0, bitrate: 80000 },
        ],
        poster: `${PUBLIC}/cdn/${uuid}/poster.jpg`,
        posterSrcset: [],
        tracks: [],
        title: v.title,
        duration: v.duration,
        resolution: v.resolution,
        uploadDate: v.created_at,
    };
}

const json = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', ...headers });
    res.end(JSON.stringify(body));
};
const error = (res, status, code, detail) => json(res, status, { errors: [{ status: String(status), code, detail }] });
const readBody = (req) => new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
});

const CORS = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': '*',
    'access-control-expose-headers': 'ETag',
};

const server = createServer(async (req, res) => {
    const url = new URL(req.url, PUBLIC);
    const path = url.pathname;
    for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

    // Test control: reset, reject the token, simulate an outage, inspect the recorded requests.
    if (path === '/__control') {
        const body = JSON.parse((await readBody(req)).toString() || '{}');
        if (body.reset) state = fresh();
        if ('rejectToken' in body) state.rejectToken = !!body.rejectToken;
        if ('down' in body) state.down = !!body.down;
        if (body.library) Object.assign(state.library, body.library);
        return json(res, 200, { ok: true });
    }
    if (path === '/__state') return json(res, 200, state);

    // CDN: media for playback, posters
    let m = path.match(/^\/cdn\/([0-9a-f-]+)\/(.+)$/);
    if (m) {
        const file = m[2];
        const types = { 'poster.jpg': 'image/jpeg', 'video.mp4': 'video/mp4', 'master.m3u8': 'application/vnd.apple.mpegurl', 'init.mp4': 'video/mp4', 'seg0.m4s': 'video/iso.segment' };
        if (!types[file]) return error(res, 404, 'not_found', 'Not found');
        const data = media(file);
        const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
        if (range && file === 'video.mp4') {
            const start = Number(range[1]);
            const end = range[2] ? Number(range[2]) : data.length - 1;
            res.writeHead(206, { 'content-type': types[file], 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${data.length}`, 'content-length': end - start + 1 });
            return res.end(data.subarray(start, end + 1));
        }
        res.writeHead(200, { 'content-type': types[file], 'content-length': data.length, 'accept-ranges': 'bytes' });
        return res.end(data);
    }

    // Storage stub of the presigned multipart upload: answers the part PUT with an ETag.
    m = path.match(/^\/storage\/([^/]+)\/part\/(\d+)$/);
    if (m && req.method === 'PUT') {
        const body = await readBody(req);
        state.uploads[m[1]] = (state.uploads[m[1]] || 0) + body.length;
        state.uploadTypes[m[1]] = req.headers['content-type'] || null;
        res.writeHead(200, { etag: `"etag-${m[2]}"` });
        return res.end();
    }

    if (!path.startsWith('/api/v1/')) return error(res, 404, 'not_found', 'Not found');
    const api = path.slice('/api/v1'.length);
    state.requests.push(`${req.method} ${api}`);

    // The hosted player page of the iframe embed (HTML) shares the path of the JSON embed.
    m = api.match(/^\/embed\/([0-9a-f-]+)$/);
    if (m && (req.headers.accept || '').includes('text/html')) {
        res.writeHead(200, { 'content-type': 'text/html' });
        return res.end(`<!doctype html><title>Hosted player</title><video controls src="${PUBLIC}/cdn/${m[1]}/video.mp4"></video>`);
    }

    if (state.down) return error(res, 503, 'unavailable', 'Service unavailable');
    // The embed lookup is public (the storefront sends no token).
    if (m && req.method === 'GET') {
        const data = embed(m[1]);
        return data ? json(res, 200, { data }) : error(res, 404, 'not_found', 'Video not found');
    }
    if (state.rejectToken || req.headers.authorization !== `Bearer ${TOKEN}`) return error(res, 401, 'unauthorized', 'Invalid token');

    const page = (data) => json(res, 200, { data, pagination: { next_cursor: null, has_more: false } });
    const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? JSON.parse((await readBody(req)).toString() || '{}') : {};

    if (api === '/libraries' && req.method === 'GET') return page([state.library]);
    if (api === '/libraries' && req.method === 'POST') return json(res, 201, { data: { ...state.library, ...body, id: '22222222-2222-4222-8222-222222222222' } });
    if ((m = api.match(/^\/libraries\/([0-9a-f-]+)$/))) {
        if (req.method === 'PATCH') { Object.assign(state.library, body); return json(res, 200, { data: state.library }); }
        if (req.method === 'DELETE') { res.writeHead(204); return res.end(); }
        return json(res, 200, { data: state.library });
    }
    if (api === '/encodings') return json(res, 200, {
        codecs: [{ key: 'h264', label: 'H.264', access: 'included', available: true }],
        resolutions: [{ key: '720p', label: '720p', access: 'included', available: true }, { key: '1080p', label: '1080p', access: 'included', available: true }],
    });
    if (api === '/tags') return json(res, 200, { data: [{ name: 'launch', video_count: 2 }, { name: 'demo', video_count: 1 }] });
    if (api === '/subtitle-languages') return json(res, 200, { data: [] });
    if (api === '/savings') return json(res, 200, { data: { traffic_available: false, compression: { videos: 2, original_bytes: 1000000, encoded_bytes: 400000, reduced_percent: 60 }, range: null, all_time: null } });
    if ((m = api.match(/^\/libraries\/([0-9a-f-]+)\/videos$/))) {
        let list = state.videos;
        const tags = url.searchParams.getAll('tags[]').concat(url.searchParams.get('tags')?.split(',') ?? []).filter(Boolean);
        if (tags.length) list = list.filter((v) => tags.every((t) => v.tags.includes(t)));
        return page(list);
    }
    if (api === '/videos' && req.method === 'GET') return page(state.videos);
    if (api === '/videos/upload/initiate') {
        const uuid = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
        return json(res, 200, { data: { uuid, key: `k/${uuid}`, uploadId: 'up-1', partSize: 5242880, partCount: 1, parts: [{ partNumber: 1, url: `${PUBLIC}/storage/${uuid}/part/1` }] } });
    }
    if (api === '/videos/upload/complete') {
        state.videos.unshift({ ...state.videos[0], uuid: body.uuid, title: body.title || 'Uploaded video', status: 'processing', ready: false, tags: [] });
        return json(res, 200, { data: { uuid: body.uuid, success: true } });
    }
    // Custom poster: initiate hands out a storage URL (the part stub above), complete activates it at once.
    if ((m = api.match(/^\/videos\/([0-9a-f-]+)\/poster\/initiate$/)) && req.method === 'POST') {
        return json(res, 200, { data: { uploadUrl: `${PUBLIC}/storage/poster-${m[1]}/part/1`, key: `posters/${m[1]}` } });
    }
    if ((m = api.match(/^\/videos\/([0-9a-f-]+)\/poster\/complete$/)) && req.method === 'POST') {
        const video = state.videos.find((v) => v.uuid === m[1]);
        if (!video) return error(res, 404, 'not_found', 'Video not found');
        video.poster = { source: 'custom', custom_status: 'ready' };
        return json(res, 200, { data: { success: true } });
    }
    if ((m = api.match(/^\/videos\/([0-9a-f-]+)$/))) {
        const video = state.videos.find((v) => v.uuid === m[1]);
        if (!video) return error(res, 404, 'not_found', 'Video not found');
        if (req.method === 'PATCH') { Object.assign(video, body); return json(res, 200, { data: video }); }
        if (req.method === 'DELETE') { state.videos = state.videos.filter((v) => v !== video); res.writeHead(204); return res.end(); }
        return json(res, 200, { data: video });
    }
    if ((m = api.match(/^\/embed\/([0-9a-f-]+)$/))) {
        const data = embed(m[1]);
        return data ? json(res, 200, { data }) : error(res, 404, 'not_found', 'Video not found');
    }
    if ((m = api.match(/^\/videos\/([0-9a-f-]+)\/thumbnails$/))) return json(res, 200, { data: { thumbnails: [{ index: 0 }, { index: 1 }, { index: 2 }] } });
    if ((m = api.match(/^\/videos\/([0-9a-f-]+)\/(thumbnails\/\d+|poster\.jpg|thumbnail\.jpg)$/))) {
        const data = media('poster.jpg');
        res.writeHead(200, { 'content-type': 'image/jpeg' });
        return res.end(data);
    }
    if ((m = api.match(/^\/videos\/([0-9a-f-]+)\/subtitles$/))) return json(res, 200, { data: [] });
    return error(res, 404, 'not_found', `No fake for ${req.method} ${api}`);
});

server.listen(PORT, HOST, () => console.log(`Fake VideoOptimizer API on ${HOST}:${PORT} (public ${PUBLIC})`));
