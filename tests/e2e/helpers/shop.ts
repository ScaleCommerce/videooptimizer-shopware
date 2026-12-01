import { createHash } from 'node:crypto';
import { SHOP } from '../playwright.config';
import { LIBRARY, V_ALPHA } from './fake';

export const ADMIN_USER = 'admin';
export const ADMIN_PASSWORD = 'shopware';

// Shopware's Uuid::fromStringToHex(): md5 of the string, as 32 hex characters.
const id = (name: string) => createHash('md5').update(name).digest('hex');

export const PAGE_ID = id('scvo-e2e-page');
export const CATEGORY_ID = id('scvo-e2e-category');
export const DETAIL_PAGE_ID = id('scvo-e2e-detail-page');
export const DETAIL_CATEGORY_ID = id('scvo-e2e-detail-category');
export const CATEGORY_URL = `/navigation/${CATEGORY_ID}`;
export const DETAIL_URL = `/navigation/${DETAIL_CATEGORY_ID}`;
// The media split button links to the e2e category through the core link field (SEO placeholder).
export const CTA_LINK = `124c71d524604ccbad6042edce3ac799/navigation/${CATEGORY_ID}#`;

async function token(): Promise<string> {
    const response = await fetch(`${SHOP}/api/oauth/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ grant_type: 'password', client_id: 'administration', scopes: 'write', username: ADMIN_USER, password: ADMIN_PASSWORD }),
    });
    if (!response.ok) throw new Error(`admin login failed: ${response.status} ${await response.text()}`);
    return (await response.json()).access_token;
}

async function api(path: string, method: string, body?: unknown, accessToken?: string): Promise<any> {
    const response = await fetch(`${SHOP}/api${path}`, {
        method,
        headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Bearer ${accessToken ?? (await token())}` },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok && response.status !== 404) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
    return response.status === 204 ? null : response.json().catch(() => null);
}

/** Sets global plugin settings (system config, all sales channels); null removes a value (back to the default). */
export async function setSystemConfig(values: Record<string, unknown>): Promise<void> {
    await api('/_action/system-config', 'POST', values);
}

const player = { showControls: true, autoplay: false, muted: false, loop: false };

function block(position: number, type: string, slot: string, values: Record<string, unknown>, prefix = '') {
    const config: Record<string, unknown> = { libraryId: { source: 'static', value: null } };
    for (const [key, value] of Object.entries(values)) config[key] = { source: 'static', value };
    return {
        id: id(`scvo-e2e-${prefix}block-${position}`),
        position,
        type,
        sectionPosition: 'main',
        marginTop: '20px',
        marginBottom: '20px',
        sizingMode: 'boxed',
        slots: [{ id: id(`scvo-e2e-${prefix}slot-${position}`), type, slot, config }],
    };
}

/** The e2e content: a page with every element, a detail page and their categories (idempotent). */
export async function createContent(): Promise<void> {
    const accessToken = await token();
    const sc = await api('/search/sales-channel', 'POST', { filter: [{ type: 'equals', field: 'typeId', value: '8a243080f92e4c719546314b577cf82b' }], limit: 1 }, accessToken);
    const navigationCategoryId: string = sc.data[0].attributes?.navigationCategoryId ?? sc.data[0].navigationCategoryId;

    for (const name of ['category', 'detail-category']) {
        await api(`/category/${id('scvo-e2e-' + name)}`, 'DELETE', undefined, accessToken);
    }
    for (const [pageId, sectionName] of [[PAGE_ID, 'section'], [DETAIL_PAGE_ID, 'detail-section']]) {
        await api(`/cms-page/${pageId}`, 'DELETE', undefined, accessToken);
    }

    const text = '<p>Adaptive streaming from the VideoOptimizer CDN.</p>';
    await api('/cms-page', 'POST', {
        id: PAGE_ID, name: 'VideoOptimizer E2E', type: 'landingpage',
        sections: [{ id: id('scvo-e2e-section'), position: 0, type: 'default', sizingMode: 'boxed', blocks: [
            block(0, 'scalecommerce-vo-video', 'video', { videoUuid: V_ALPHA, playerMode: 'native', miniPlayer: true, ...player }),
            block(1, 'scalecommerce-vo-media-split', 'mediaSplit', { video: V_ALPHA, side: 'left', eyebrow: 'Facade', headline: 'Facade split', text, ctaLabel: 'Discover', ctaUrl: CTA_LINK, presentation: 'facade', playerMode: 'native', ...player }),
            block(2, 'scalecommerce-vo-spotlight', 'spotlight', { video: V_ALPHA, eyebrow: 'Spotlight', headline: 'Lightbox spotlight', caption: 'Caption', presentation: 'lightbox', playerMode: 'native', ...player }),
            block(3, 'scalecommerce-vo-chapters', 'chapters', { videoUuid: V_ALPHA, headline: 'Chapters', sceneCount: 3, sceneTitles: 'One\nTwo\nThree', playerMode: 'native', ...player }),
            block(4, 'scalecommerce-vo-video', 'video', { videoUuid: V_ALPHA, playerMode: 'native', ...player }, 'plain-'),
            block(5, 'scalecommerce-vo-video-list', 'videoList', { libraryId: LIBRARY, headline: 'Video list', intro: '', pageSize: 3, tags: [], detailCategoryId: DETAIL_CATEGORY_ID }),
            block(6, 'scalecommerce-vo-background-hero', 'backgroundHero', { video: V_ALPHA, headline: 'Background hero', overlay: 'dark', height: 'medium', priority: false }),
        ] }],
    }, accessToken);
    await api('/cms-page', 'POST', {
        id: DETAIL_PAGE_ID, name: 'VideoOptimizer E2E detail', type: 'landingpage',
        sections: [{ id: id('scvo-e2e-detail-section'), position: 0, type: 'default', sizingMode: 'boxed', blocks: [
            block(0, 'scalecommerce-vo-video-detail', 'videoDetail', { libraryId: LIBRARY, videoUuid: null, playerMode: 'native', ...player }, 'detail-'),
        ] }],
    }, accessToken);
    await api('/category', 'POST', { id: CATEGORY_ID, parentId: navigationCategoryId, name: 'scvo-e2e', type: 'page', active: true, visible: true, cmsPageId: PAGE_ID }, accessToken);
    await api('/category', 'POST', { id: DETAIL_CATEGORY_ID, parentId: CATEGORY_ID, name: 'video', type: 'page', active: true, visible: false, cmsPageId: DETAIL_PAGE_ID }, accessToken);
}
