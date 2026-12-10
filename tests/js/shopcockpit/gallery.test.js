import { describe, expect, it } from 'vitest';
import {
    applyEdits,
    galleryErrorText,
    isFilterActive,
    isSelectable,
    mergePage,
    metadataFilter,
    nextCursor,
    PAGE_SIZE,
    posterUrl,
    statusLabelKey,
    statusVariant,
    videoLabel,
    videoQuery,
} from '../../../src/Resources/app/shopcockpit/src/gallery.ts';

const video = (uuid, extra = {}) => ({ uuid, status: 'ready', ...extra });

describe('videoQuery', () => {
    it('asks for a page of 60 without a filter', () => {
        expect(PAGE_SIZE).toBe(60);
        expect(videoQuery({ tags: [], metadata: {} }, null)).toEqual({ limit: 60 });
    });

    it('sends the tags comma-separated, the metadata as metadata[key] and the cursor', () => {
        expect(videoQuery({ tags: ['summer', 'sale'], metadata: { sku: 'A-1' } }, 'c2')).toEqual({
            limit: 60,
            tags: 'summer,sale',
            'metadata[sku]': 'A-1',
            cursor: 'c2',
        });
    });
});

describe('metadataFilter', () => {
    it('applies a valid key with its trimmed exact value', () => {
        expect(metadataFilter(' sku ', ' A-1 ')).toEqual({ sku: 'A-1' });
    });

    it('applies nothing for an invalid key or an empty value', () => {
        expect(metadataFilter('SKU', 'A-1')).toEqual({});
        expect(metadataFilter('-sku', 'A-1')).toEqual({});
        expect(metadataFilter('sku', '  ')).toEqual({});
    });
});

describe('isFilterActive', () => {
    it('is active with a tag or a metadata pair', () => {
        expect(isFilterActive({ tags: [], metadata: {} })).toBe(false);
        expect(isFilterActive({ tags: ['a'], metadata: {} })).toBe(true);
        expect(isFilterActive({ tags: [], metadata: { sku: '1' } })).toBe(true);
    });
});

describe('mergePage', () => {
    it('replaces the list with a first page', () => {
        expect(mergePage([video('a')], [video('b')], false)).toEqual([video('b')]);
    });

    it('appends a further page without the videos already listed', () => {
        expect(mergePage([video('a'), video('b')], [video('b'), video('c')], true).map((v) => v.uuid)).toEqual([
            'a',
            'b',
            'c',
        ]);
    });
});

describe('applyEdits', () => {
    it('keeps a page as it is without edits', () => {
        const items = [video('a')];
        expect(applyEdits(items, [])).toBe(items);
    });

    it('drops deleted videos and keeps the newest title of a renamed one', () => {
        const items = [video('a', { title: 'Old' }), video('b'), video('c')];
        const edits = [
            { uuid: 'a', title: 'First' },
            { uuid: 'b', deleted: true },
            { uuid: 'a', title: 'Second' },
        ];
        expect(applyEdits(items, edits)).toEqual([
            video('a', { title: 'Second' }),
            video('c'),
        ]);
    });
});

describe('nextCursor', () => {
    it('offers the next page while there is more', () => {
        expect(nextCursor({ data: [], meta: { has_more: true, next_cursor: 'c2' } }, 'c1')).toBe('c2');
    });

    it('ends paging without more, without a cursor, or with a cursor that does not move', () => {
        expect(nextCursor({ data: [], meta: { has_more: false, next_cursor: 'c2' } }, null)).toBeNull();
        expect(nextCursor({ data: [], meta: { has_more: true, next_cursor: null } }, null)).toBeNull();
        expect(nextCursor({ data: [], meta: { has_more: true, next_cursor: 'c1' } }, 'c1')).toBeNull();
        expect(nextCursor({ data: [] }, null)).toBeNull();
    });
});

describe('posterUrl', () => {
    it('takes the poster, else the thumbnail, of a ready video', () => {
        expect(posterUrl(video('a', { poster_url: 'p.jpg', thumbnail_url: 't.jpg' }), { broken: false })).toBe('p.jpg');
        expect(posterUrl(video('a', { thumbnail_url: 't.jpg' }), { broken: false })).toBe('t.jpg');
    });

    it('shows no image for a video that is not ready or whose image failed', () => {
        expect(posterUrl(video('a', { status: 'failed', poster_url: 'p.jpg' }), { broken: false })).toBeNull();
        expect(posterUrl(video('a', { poster_url: 'p.jpg' }), { broken: true })).toBeNull();
    });

    it('adds the cache bust after a poster change', () => {
        expect(posterUrl(video('a', { poster_url: 'p.jpg' }), { broken: false, bust: 2 })).toBe('p.jpg?_=2');
        expect(posterUrl(video('a', { poster_url: 'p.jpg?w=1' }), { broken: false, bust: 2 })).toBe('p.jpg?w=1&_=2');
    });
});

describe('status', () => {
    it('translates the known statuses and shows an unknown one as it is', () => {
        expect(statusLabelKey('queued')).toBe('scalecommerce-vo.gallery.status.queued');
        expect(statusLabelKey('archived')).toBeNull();
    });

    it('colours ready green, failed red and everything else as in progress', () => {
        expect(statusVariant('ready')).toBe('success');
        expect(statusVariant('failed')).toBe('danger');
        expect(statusVariant('processing')).toBe('warning');
        expect(statusVariant('archived')).toBe('warning');
    });
});

describe('videoLabel', () => {
    it('names a video by its title, without one by its UUID', () => {
        expect(videoLabel(video('u-1', { title: 'Teaser' }))).toBe('Teaser');
        expect(videoLabel(video('u-1', { title: '' }))).toBe('u-1');
    });
});

describe('isSelectable', () => {
    it('lets only a ready video be chosen, and nothing while read-only', () => {
        expect(isSelectable(video('a'), false)).toBe(true);
        expect(isSelectable(video('a', { status: 'processing' }), false)).toBe(false);
        expect(isSelectable(video('a'), true)).toBe(false);
    });
});

describe('galleryErrorText', () => {
    const texts = { network: 'Network', generic: 'Failed' };
    const shopcockpitError = (statusCode, body) => Object.assign(new Error('HTTP error'), { statusCode, body });

    it('reads a failure without a response as a network error, never its raw message', () => {
        expect(galleryErrorText(new TypeError('Failed to fetch'), texts)).toBe('Network');
    });

    it('shows the reason the API gave, else the generic text', () => {
        expect(galleryErrorText(shopcockpitError(404, { errors: [{ detail: 'Video not found' }] }), texts)).toBe(
            'Video not found'
        );
        expect(galleryErrorText(shopcockpitError(500, { message: 'x' }), texts)).toBe('Failed');
    });
});
