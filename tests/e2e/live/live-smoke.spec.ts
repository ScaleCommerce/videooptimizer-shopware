import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ADMIN_PASSWORD, ADMIN_USER } from '../helpers/shop';

const here = dirname(fileURLToPath(import.meta.url));
const SHOP = process.env.E2E_SHOP_URL ?? 'http://127.0.0.1:8110';
const PROXY = `${SHOP}/api/_action/scalecommerce-vo`;

test.skip(!process.env.VO_E2E_TOKEN, 'VO_E2E_TOKEN is not set');

// Creates a temporary library, uploads a tiny video through the plugin's admin proxy, waits until it is
// ready and deletes the library in `finally`.
test('library, upload to ready, delete', async () => {
    const login = await fetch(`${SHOP}/api/oauth/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ grant_type: 'password', client_id: 'administration', scopes: 'write', username: ADMIN_USER, password: ADMIN_PASSWORD }),
    });
    const token = (await login.json()).access_token;
    const call = async (method: string, path: string, body?: unknown) => {
        const response = await fetch(`${PROXY}${path}`, {
            method,
            headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Bearer ${token}` },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        const text = await response.text();
        if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text.slice(0, 300)}`);
        return text ? JSON.parse(text) : null;
    };

    // Leftovers of earlier runs that died before their cleanup: older than an hour.
    const stale = Date.now() - 3600_000;
    for (const old of (await call('GET', '/libraries')).data ?? []) {
        if (/^Plugin QA .* shopware e2e$/.test(old.name) && new Date(old.created_at).getTime() < stale) {
            await call('DELETE', `/libraries/${old.id}`);
        }
    }

    // The clip is 360p and nothing is upscaled: the library encodes only the lowest available resolution,
    // otherwise a default ladder with larger renditions would never become ready.
    const resolutions = (await call('GET', '/encodings')).resolutions ?? [];
    const lowest = resolutions.filter((r: any) => r.available !== false && r.access !== 'addon').map((r: any) => r.key)[0];
    const day = new Date().toISOString().slice(0, 10);
    const library = (await call('POST', '/libraries', { name: `Plugin QA ${day} shopware e2e`, ...(lowest ? { resolutions: lowest } : {}) })).data ?? null;
    const libraryId: string = library?.id;
    expect(libraryId).toBeTruthy();
    try {
        const file = readFileSync(join(here, 'live-360p.mp4'));
        const init = (await call('POST', '/videos/upload/initiate', { libraryId, filename: 'e2e.mp4', contentType: 'video/mp4', fileSize: file.length })).data;
        const parts = [];
        for (const part of init.parts) {
            const put = await fetch(part.url, { method: 'PUT', body: file });
            expect(put.ok).toBeTruthy();
            parts.push({ partNumber: part.partNumber, etag: put.headers.get('etag') ?? '' });
        }
        await call('POST', '/videos/upload/complete', { libraryId, uuid: init.uuid, key: init.key, uploadId: init.uploadId, title: 'e2e', parts });
        await expect.poll(async () => (await call('GET', `/videos/${init.uuid}`)).data?.status, { timeout: 480_000, intervals: [5_000] }).toBe('ready');
    } finally {
        await call('DELETE', `/libraries/${libraryId}`);
    }
});
