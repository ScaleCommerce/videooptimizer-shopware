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
