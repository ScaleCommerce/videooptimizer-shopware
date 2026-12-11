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

describe('gallery tile menu: change preview image', () => {
    const manageMode = twig.slice(twig.indexOf('scalecommerce_vo_video_gallery_manage'), twig.indexOf('scalecommerce_vo_video_gallery_select'));
    const actions = manageMode.slice(manageMode.indexOf('scalecommerce-vo-gallery__tile-actions'));
    const menu = actions.slice(0, actions.indexOf('</sw-context-button>'));

    it('sits in the tile menu, inside the wrapper that stops clicks from selecting the tile', () => {
        expect(actions).toMatch(/^scalecommerce-vo-gallery__tile-actions" @click\.stop @keydown\.stop>/);
        expect(menu).toContain('@click="onChangePoster(video)"');
    });

    it('is offered only with the update permission and only for ready videos', () => {
        const item = menu.match(/<sw-context-menu-item[^>]*onChangePoster[^>]*>/)[0];

        expect(item).toContain(`v-if="canUpdate && video.status === 'ready'"`);
    });

    it('is not part of the selection mode', () => {
        expect(twig.slice(twig.indexOf('scalecommerce_vo_video_gallery_select'))).not.toContain('onChangePoster');
    });

    it('keeps the menu button for a user who may only update', () => {
        expect(menu).toContain('<sw-context-button v-if="(canUpdate || canDelete) && video.uuid !== deletingUuid">');
    });
});

describe('detail overlay: frame loading state', () => {
    const detail = readFileSync(fileURLToPath(new URL('../../../src/Resources/app/administration/src/component/scalecommerce-vo-video-detail/scalecommerce-vo-video-detail.html.twig', import.meta.url)), 'utf8');
    const button = detail.slice(detail.indexOf('class="scalecommerce-vo-detail__frame"'), detail.indexOf('</button>'));

    it('keeps the selectors and marks a frame that is still loading as busy', () => {
        expect(button).toContain('class="scalecommerce-vo-detail__frame"');
        expect(button).toContain(':aria-busy="String(isFrameLoading(thumb.index))"');
        expect(button).toContain('scalecommerce-vo-detail__frame-loading');
    });

    it('names the state in the button label; the visual states inside the button stay silent', () => {
        expect(button).toContain(':aria-label="frameLabel(thumb.index)"');
        expect(button).not.toContain('role="status"');
        expect(button).not.toContain('<sw-loader');
        expect(button.match(/aria-hidden="true"/g)).toHaveLength(2);
    });

    it('shows a failed frame with its own state', () => {
        expect(button).toContain('v-else-if="frameFailedById[thumb.index]"');
        expect(button).toContain('scalecommerce-vo.detail.frameFailed');
    });
});
