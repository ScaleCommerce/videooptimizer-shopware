import { ref } from 'vue';

import type { VoApi, VoLibrary } from './api';

/**
 * The organisation's libraries and the selected one, loaded as the administration's list page
 * loads them: a selection that no longer exists falls back to the first library.
 */
export function useLibraries(api: VoApi) {
    const libraries = ref<VoLibrary[]>([]);
    const selectedId = ref<string | null>(null);
    const isLoading = ref(false);
    // Set when the libraries could not be loaded; the page then shows only the notice.
    const loadError = ref<unknown>(null);

    async function load(): Promise<void> {
        isLoading.value = true;
        loadError.value = null;
        try {
            libraries.value = await api.getLibraries();
            if (
                !libraries.value.some(
                    (library) => library.id === selectedId.value
                )
            ) {
                selectedId.value = libraries.value[0]?.id ?? null;
            }
        } catch (error) {
            loadError.value = error;
        } finally {
            isLoading.value = false;
        }
    }

    return { libraries, selectedId, isLoading, loadError, load };
}
