import type { ExtensionContext } from '@scalecommerce/shopcockpit-extension-sdk';
import { computed, ref } from 'vue';

import type { VoApi, VoEncodings } from './api';
import { defaultKeys } from './ladder';
import {
    createPayload,
    emptyForm,
    errorDetail,
    formFromLibrary,
    type LibraryForm,
    updatePayload,
    qualityChanged as formQualityChanged,
} from './libraryForm';
import { PRIVILEGE } from './privileges';
import { fill } from './snippets';
import { useLibraries } from './useLibraries';

export type Mode = 'edit' | 'create';

const KEY = 'scalecommerce-vo';

/**
 * The library page's state and actions, as the administration's `scalecommerce-vo-list` keeps
 * them: the selected library, create or edit mode, the form, and save, delete and reprocess.
 */
export function useLibraryEditor(ctx: ExtensionContext, api: VoApi) {
    const t = (key: string) => ctx.i18n.t(`${KEY}.${key}`);
    const { libraries, selectedId, isLoading, loadError, load } =
        useLibraries(api);

    const mode = ref<Mode>('edit');
    const activeTab = ref('videos');
    const encodings = ref<VoEncodings>({ codecs: [], resolutions: [] });
    const form = ref<LibraryForm>(emptyForm());
    const isSaving = ref(false);
    const isDeleting = ref(false);
    const isReprocessing = ref(false);
    // The library whose quality was just changed: its next reprocess re-encodes everything.
    const forceSuggestedFor = ref<string | null>(null);

    const canCreate = computed(() => ctx.acl.can(PRIVILEGE.creator));
    const canUpdate = computed(() => ctx.acl.can(PRIVILEGE.editor));
    const canDelete = computed(() => ctx.acl.can(PRIVILEGE.deleter));

    const activeLibrary = computed(() =>
        mode.value === 'create' || !selectedId.value
            ? null
            : (libraries.value.find(
                  (library) => library.id === selectedId.value
              ) ?? null)
    );
    // Read-only without the permission for the current mode.
    const canEditForm = computed(() =>
        mode.value === 'create' ? canCreate.value : canUpdate.value
    );
    const isBusy = computed(
        () =>
            isLoading.value ||
            isSaving.value ||
            isDeleting.value ||
            isReprocessing.value
    );
    // Not while anything else runs either: a save during a delete would PATCH a library that is
    // going away, and the response of either would reload the form under the other.
    const canSave = computed(
        () =>
            form.value.name.trim() !== '' &&
            !isBusy.value &&
            (mode.value === 'create'
                ? canCreate.value
                : !!selectedId.value && canUpdate.value)
    );

    async function loadLibraries(): Promise<void> {
        await load();
        // Without any library there is nothing to edit: offer the "new library" form.
        if (!loadError.value && !selectedId.value) {
            mode.value = 'create';
        }
    }

    async function loadEncodings(): Promise<void> {
        try {
            const data = await api.getEncodings();
            encodings.value = {
                codecs: data?.codecs ?? [],
                resolutions: data?.resolutions ?? [],
            };
            // The create form was opened before the options arrived.
            const { codecs, resolutions } = form.value;
            if (
                mode.value === 'create' &&
                codecs.length === 0 &&
                resolutions.length === 0
            ) {
                preselectDefaults();
            }
        } catch (error) {
            // Best effort: the checkboxes still show the stored keys.
            console.warn('[VideoOptimizer] failed to load encodings', error);
        }
    }

    function loadForm(): void {
        form.value = formFromLibrary(activeLibrary.value);
    }

    function preselectDefaults(): void {
        form.value.codecs = defaultKeys(encodings.value, 'codecs');
        form.value.resolutions = defaultKeys(encodings.value, 'resolutions');
    }

    async function init(): Promise<void> {
        await loadLibraries();
        loadForm();
        await loadEncodings();
    }

    function selectLibrary(id: string): void {
        selectedId.value = id;
        forceSuggestedFor.value = null;
        mode.value = 'edit';
        loadForm();
    }

    function startCreate(): void {
        mode.value = 'create';
        forceSuggestedFor.value = null;
        form.value = emptyForm();
        preselectDefaults();
    }

    function cancelCreate(): void {
        // Nothing to go back to while no library exists.
        if (!selectedId.value) {
            return;
        }
        mode.value = 'edit';
        loadForm();
    }

    function notifyError(error: unknown): void {
        ctx.notify.error(errorDetail(error, t('list.genericError')));
    }

    async function save(): Promise<void> {
        if (!canSave.value) {
            return;
        }
        isSaving.value = true;
        try {
            if (mode.value === 'create') {
                await create();
            } else {
                await update();
            }
        } catch (error) {
            notifyError(error);
        } finally {
            isSaving.value = false;
        }
    }

    async function create(): Promise<void> {
        const created = await api.createLibrary(
            createPayload(form.value, encodings.value)
        );
        mode.value = 'edit';
        // The first thing to do in a new library is adding a video.
        activeTab.value = 'videos';
        await load();
        if (created?.id) {
            selectedId.value = created.id;
            forceSuggestedFor.value = null;
        }
        loadForm();
        ctx.notify.success(t('library.created'));
    }

    async function update(): Promise<void> {
        const library = activeLibrary.value;
        if (!library) {
            return;
        }
        const qualityChanged = formQualityChanged(form.value, library);
        await api.updateLibrary(
            library.id,
            updatePayload(form.value, encodings.value, library)
        );
        await load();
        loadForm();
        ctx.notify.success(t('library.saved'));
        if (qualityChanged) {
            // Existing videos keep their renditions until a forced reprocess.
            forceSuggestedFor.value = library.id;
            ctx.notify.info(t('library.qualityReprocessHint'));
        }
    }

    async function remove(): Promise<void> {
        const id = selectedId.value;
        if (!id) {
            return;
        }
        isDeleting.value = true;
        try {
            await api.deleteLibrary(id);
            selectedId.value = null;
            mode.value = 'edit';
            await loadLibraries();
            loadForm();
        } catch (error) {
            notifyError(error);
        } finally {
            isDeleting.value = false;
        }
    }

    async function reprocess(force: boolean): Promise<void> {
        const id = selectedId.value;
        if (!id) {
            return;
        }
        isReprocessing.value = true;
        try {
            const result = await api.reprocessLibrary(id, { force });
            if (force) {
                forceSuggestedFor.value = null;
            }
            // 0 rather than "undefined videos" when the field is missing.
            ctx.notify.success(
                fill(t('library.reprocessQueued'), {
                    count: result?.queued ?? 0,
                })
            );
        } catch (error) {
            notifyError(error);
        } finally {
            isReprocessing.value = false;
        }
    }

    return {
        libraries,
        selectedId,
        isLoading,
        loadError,
        mode,
        activeTab,
        encodings,
        form,
        isSaving,
        isReprocessing,
        forceSuggestedFor,
        activeLibrary,
        canCreate,
        canUpdate,
        canDelete,
        canEditForm,
        canSave,
        isBusy,
        init,
        selectLibrary,
        startCreate,
        cancelCreate,
        save,
        remove,
        reprocess,
    };
}
