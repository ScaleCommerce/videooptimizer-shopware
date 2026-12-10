import type { ExtensionContext } from '@scalecommerce/shopcockpit-extension-sdk';
import {
    addTag,
    MAX_METADATA_KEYS,
    metadataPatch,
    metadataProblem,
    metadataRows,
    sameTags,
} from '../../administration/src/helper/video-tags.js';
import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue';

import type { VoApi, VoTag, VoVideo, VoVideoPatch } from './api';
import { galleryErrorText } from './gallery';
import { PRIVILEGE } from './privileges';

/** Suggestions shown below the tag field, as the administration's tag picker offers them. */
export const MAX_SUGGESTIONS = 12;

export interface MetadataRow {
    key: string;
    value: string;
}

/** The helper's diff (plain JS): a key to its new value, or to null to remove it. */
type MetadataPatch = Record<string, string | null> | null;

export interface TagsHooks {
    /** The video as the API answered the save; the dialog and the gallery take it over. */
    saved(video: Partial<VoVideo>): void;
}

/**
 * Tags and metadata of one video, as the administration's `scalecommerce-vo-video-tags` keeps
 * them: the rules and the PATCH diff come from its `helper/video-tags.js`, so both stay alike.
 * The form follows the video's record and starts afresh only for another video, so a poster
 * change in the same dialog does not throw away what is being typed.
 */
export function useVideoTags(
    ctx: ExtensionContext,
    api: VoApi,
    video: Ref<VoVideo>,
    hooks: TagsHooks
) {
    const t = (key: string) => ctx.i18n.t(key);

    const tags = ref<string[]>([]);
    const rows = ref<MetadataRow[]>([]);
    const available = ref<VoTag[]>([]);
    const isSaving = ref(false);
    let unmounted = false;

    const canUpdate = computed(() => ctx.acl.can(PRIVILEGE.editor));
    const problem = computed<string | null>(() => metadataProblem(rows.value));
    const patch = computed(
        () => metadataPatch(video.value.metadata, rows.value) as MetadataPatch
    );
    const tagsChanged = computed(
        () => !sameTags(tags.value, video.value.tags ?? [])
    );
    const canSave = computed(
        () =>
            canUpdate.value &&
            !isSaving.value &&
            !problem.value &&
            (tagsChanged.value || patch.value !== null)
    );
    const canAddRow = computed(() => rows.value.length < MAX_METADATA_KEYS);
    const suggestions = computed(() => {
        const chosen = new Set(tags.value.map((tag) => tag.toLowerCase()));
        return available.value
            .filter((tag) => !chosen.has(tag.name.toLowerCase()))
            .slice(0, MAX_SUGGESTIONS);
    });

    function reset(): void {
        tags.value = [...(video.value.tags ?? [])];
        rows.value = metadataRows(video.value.metadata);
    }

    async function loadTags(): Promise<void> {
        try {
            const list = await api.getTags();
            if (!unmounted) {
                available.value = list ?? [];
            }
        } catch {
            // Suggestions only; new tags can still be typed.
        }
    }

    /**
     * The list the tag field hands over. Going through `addTag` keeps names trimmed, unique
     * regardless of case, at most 50 characters without commas and at most 20: an entry that
     * breaks a rule is not taken.
     */
    function setTags(values: string[]): void {
        tags.value = values.reduce<string[]>(
            (list, value) => addTag(list, value),
            []
        );
    }

    function pickTag(name: string): void {
        tags.value = addTag(tags.value, name);
    }

    function addRow(): void {
        if (canAddRow.value) {
            rows.value = [...rows.value, { key: '', value: '' }];
        }
    }

    function removeRow(index: number): void {
        rows.value = rows.value.filter((_row, position) => position !== index);
    }

    /** One `PATCH` with the tags (the whole list) and the metadata diff, only what changed. */
    async function save(): Promise<void> {
        if (!canSave.value) {
            return;
        }
        const payload: VoVideoPatch = {};
        if (tagsChanged.value) {
            payload.tags = tags.value;
        }
        if (patch.value !== null) {
            payload.metadata = patch.value;
        }
        isSaving.value = true;
        try {
            const saved = await api.updateVideo(video.value.uuid, payload);
            if (unmounted) {
                return;
            }
            ctx.notify.success(t('scalecommerce-vo.tags.saved'));
            hooks.saved(saved ?? {});
            void loadTags();
        } catch (error) {
            if (!unmounted) {
                ctx.notify.error(
                    galleryErrorText(error, {
                        network: t('scalecommerce-vo.gallery.networkError'),
                        generic: t('scalecommerce-vo.detail.genericError'),
                    })
                );
            }
        } finally {
            isSaving.value = false;
        }
    }

    watch(() => video.value.uuid, reset);

    onBeforeUnmount(() => {
        unmounted = true;
    });

    reset();
    void loadTags();

    return {
        tags,
        rows,
        suggestions,
        isSaving,
        canUpdate,
        problem,
        canSave,
        canAddRow,
        setTags,
        pickTag,
        addRow,
        removeRow,
        save,
    };
}
