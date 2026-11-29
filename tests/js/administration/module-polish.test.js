// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (path) => readFileSync(fileURLToPath(new URL(`../../../src/Resources/app/administration/src/${path}`, import.meta.url)), 'utf8');

const listTwig = read('module/scalecommerce-vo/page/scalecommerce-vo-list/scalecommerce-vo-list.html.twig');
const listJs = read('module/scalecommerce-vo/page/scalecommerce-vo-list/index.js');
const galleryTwig = read('component/scalecommerce-vo-video-gallery/scalecommerce-vo-video-gallery.html.twig');
const galleryJs = read('component/scalecommerce-vo-video-gallery/index.js');
const detailTwig = read('component/scalecommerce-vo-video-detail/scalecommerce-vo-video-detail.html.twig');
const detailJs = read('component/scalecommerce-vo-video-detail/index.js');

describe('library form without the permission (#75)', () => {
    it('disables every field of the form, not only Save', () => {
        expect(listJs).toContain('canEditForm()');
        const form = listTwig.slice(listTwig.indexOf('scalecommerce_vo_list_basic_data_card'), listTwig.indexOf('scalecommerce_vo_list_savings'));
        expect(form.match(/canEditForm/g).length).toBeGreaterThanOrEqual(5);
    });

    it('sets the browser tab title and shows a loader while waiting for the API', () => {
        expect(listJs).toContain('$createTitle()');
        expect(listTwig).toContain('<sw-loader v-if="isBusy" />');
        expect(listJs).toMatch(/isDeleting = true[\s\S]*finally[\s\S]*isDeleting = false/);
    });
});

describe('gallery feedback (#75)', () => {
    it('refreshes the poster and the tag filter after the dialog changed something', () => {
        expect(galleryJs).toContain('posterBust');
        expect(galleryJs).toContain('this.$refs?.filter?.loadTags()');
        expect(galleryTwig.match(/ref="filter"/g)).toHaveLength(2);
    });

    it('focuses the rename field and shows a busy state while deleting', () => {
        expect(galleryJs).toContain('this.$refs?.renameField');
        expect(galleryTwig).toContain('ref="renameField"');
        expect(galleryJs).toContain('this.deletingUuid = video.uuid');
    });

    it('does not claim an empty library when none is selected', () => {
        expect(galleryTwig).toContain('scalecommerce-vo.gallery.emptyNoLibrary');
        expect(galleryTwig).toContain('<sw-empty-state');
    });
});

describe('poster frame picker (#75)', () => {
    it('marks the active frame, announces it and confirms the change', () => {
        expect(detailTwig).toContain(':aria-pressed="String(isActiveFrame(thumb.index))"');
        expect(detailJs).toMatch(/this\.activeFrame = index;\s+this\.createNotificationSuccess/);
    });

    it('reads the current frame from the thumbnail URL when none was picked', () => {
        expect(detailJs).toContain('thumb_0*(\\d+)\\.jpe?g');
    });

    it('shows a translated status in the meta line', () => {
        expect(detailJs).toContain('this.statusLabel(this.video.status)');
    });
});

describe('library page tabs (#77)', () => {
    it('takes the tab name from the activated tab item', async () => {
        const { loadComponent } = await import('./support/load-component.js');
        const page = await loadComponent(() => import('../../../src/Resources/app/administration/src/module/scalecommerce-vo/page/scalecommerce-vo-list/index.js'));
        const ctx = page.context();

        ctx.onTabChange({ name: 'library', $el: {} });
        expect(ctx.activeTab).toBe('library');
        ctx.onTabChange('savings');
        expect(ctx.activeTab).toBe('savings');
        ctx.onTabChange({});
        expect(ctx.activeTab).toBe('savings');
    });
});
