// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = '../../../src/Resources/app/administration/src/component/scalecommerce-vo-video-gallery/scalecommerce-vo-video-gallery.html.twig';
const twig = readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

describe('gallery management mode (#63)', () => {
    const manageMode = twig.slice(twig.indexOf('scalecommerce_vo_video_gallery_manage'), twig.indexOf('scalecommerce_vo_video_gallery_select'));

    it('shows the full title (or the uuid) as a tooltip of the truncated title button', () => {
        const button = manageMode.match(/<button[^>]*scalecommerce-vo-gallery__title[\s\S]*?>/)[0];

        expect(button).toContain(':title="video.title || video.uuid"');
    });
});

describe('gallery selection mode (#52)', () => {
    const selectMode = twig.slice(twig.indexOf('scalecommerce_vo_video_gallery_select'));

    it('uses the core file input with drag and drop instead of a native input (#77)', () => {
        expect(selectMode).toContain('<sw-file-input');
        expect(selectMode).not.toContain('type="file"');
        expect(selectMode).toContain('@update:value="onFileSelected"');
    });

    it('lists upload and import with a heading and the same field order', () => {
        expect(selectMode.indexOf('uploadHeading')).toBeLessThan(selectMode.indexOf('ingestHeading'));
        expect(selectMode).toContain('scalecommerce-vo-gallery__add-heading');
    });

    it('exposes the full title and status text', () => {
        expect(selectMode).toContain(':title="video.title || video.uuid"');
        expect(selectMode).toContain(':title="statusLabel(video.status)"');
    });
});

describe('gallery status badge (#85)', () => {
    // sw-label's own CSS (position: relative) loads after ours and would pull the badge out of the poster's corner,
    // so it sits in a wrapper of our own that is positioned absolutely.
    it('wraps the badge in its own positioned element in both modes', () => {
        const wrapped = twig.match(/<span class="scalecommerce-vo-gallery__status">\s*<sw-label class="scalecommerce-vo-gallery__status-label"/g) || [];
        expect(wrapped).toHaveLength(2);
        expect(twig).not.toMatch(/<sw-label[^>]*class="scalecommerce-vo-gallery__status"/);
    });

    it('positions the wrapper, and styles the label with two classes so sw-label cannot win', () => {
        const scss = readFileSync(fileURLToPath(new URL('../../../src/Resources/app/administration/src/component/scalecommerce-vo-video-gallery/scalecommerce-vo-video-gallery.scss', import.meta.url)), 'utf8');
        expect(scss).toMatch(/&__status \{\s*position: absolute;/);
        expect(scss).toMatch(/&__status \{[^}]*\.scalecommerce-vo-gallery__status-label \{\s*margin: 0;/);
    });
});

describe('YouTube link hint in the URL import forms', () => {
    it('uses the info variant, not the warning one, in both forms', () => {
        expect(twig.match(/<mt-banner v-if="ingestUrlIsPlatform" variant="info"/g)).toHaveLength(2);
        expect(twig).not.toContain('variant="attention"');
    });
});
