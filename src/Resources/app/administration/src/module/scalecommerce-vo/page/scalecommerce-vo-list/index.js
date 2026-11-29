import template from './scalecommerce-vo-list.html.twig';
import './scalecommerce-vo-list.scss';

const { Component, Mixin } = Shopware;

// Formats a byte count as a human-readable size (e.g. 1536 -> "1.5 KB").
function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value <= 0) {
        return '0 B';
    }
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const exponent = Math.min(
        Math.floor(Math.log(value) / Math.log(1024)),
        units.length - 1
    );
    const scaled = value / 1024 ** exponent;
    return `${exponent === 0 ? scaled : scaled.toFixed(1)} ${units[exponent]}`;
}

Component.register('scalecommerce-vo-list', {
    template,

    inject: ['scalecommerceVoApiService', 'acl'],

    mixins: [Mixin.getByName('notification')],

    data() {
        return {
            isLoading: false,
            libraries: [],
            selectedLibraryId: null,
            encodings: { codecs: [], resolutions: [] },
            mode: 'edit',
            formName: '',
            formDescription: '',
            selectedCodecs: [],
            selectedResolutions: [],
            formQuality: 'performance',
            forceReprocess: false,
            forceReprocessSuggestedFor: null,
            isSaving: false,
            confirmDeleteLibrary: false,
            isReprocessing: false,
            isDeleting: false,
            confirmReprocessLibrary: false,
            librariesError: null,
            // Tab of the library page (videos, library, subtitles, webhook, savings).
            activeTab: 'videos',
        };
    },

    // The browser tab title ("VideoOptimizer | Shopware Administration").
    metaInfo() {
        return { title: this.$createTitle() };
    },

    computed: {
        // The libraries could not be loaded (token missing/rejected, permission, API down): one banner,
        // nothing that needs the API is shown (#77).
        apiBlocked() {
            return !!this.librariesError;
        },
        // The library form is a tab of an existing library, or the only content while creating one.
        showForm() {
            return (
                this.mode === 'create' ||
                (!!this.selectedLibraryId && this.activeTab === 'library')
            );
        },
        // The form is read-only without the permission for the current mode (create or edit).
        canEditForm() {
            return this.mode === 'create' ? this.canCreate : this.canUpdate;
        },
        // True while the page waits for the API after an action; shown as a loader over the cards.
        isBusy() {
            return (
                this.isLoading ||
                this.isSaving ||
                this.isDeleting ||
                this.isReprocessing
            );
        },
        libraryOptions() {
            return this.libraries.map((library) => ({
                value: library.id,
                label: library.name,
            }));
        },
        activeLibrary() {
            if (this.mode === 'create' || !this.selectedLibraryId) {
                return null;
            }
            return (
                this.libraries.find(
                    (library) => library.id === this.selectedLibraryId
                ) || null
            );
        },
        mediaManaged() {
            const library = this.activeLibrary;
            return !library || library.media_managed !== false;
        },
        canCreate() {
            return this.acl.can('scalecommerce_vo.creator');
        },
        canUpdate() {
            return this.acl.can('scalecommerce_vo.editor');
        },
        canDelete() {
            return this.acl.can('scalecommerce_vo.deleter');
        },
        canSave() {
            // In edit mode there must be a library to save to (none exist, or the last one was
            // just deleted); create mode is entered automatically in that case, see loadLibraries().
            return (
                !!this.formName.trim() &&
                !this.isSaving &&
                (this.mode === 'create'
                    ? this.canCreate
                    : !!this.selectedLibraryId && this.canUpdate)
            );
        },
        storageLabel() {
            return this.activeLibrary
                ? formatBytes(this.activeLibrary.storage_usage)
                : null;
        },
        createdLabel() {
            const library = this.activeLibrary;
            if (!library || !library.created_at) {
                return null;
            }
            const date = new Date(library.created_at);
            return Number.isNaN(date.getTime())
                ? library.created_at
                : date.toLocaleDateString();
        },
        // Rendered as the "Bibliothek" card's mt-card subtitle; null hides the subtitle (create mode).
        libraryMeta() {
            const library = this.activeLibrary;
            if (!library) {
                return null;
            }
            const parts = [
                `${library.video_count} ${this.$tc('scalecommerce-vo.library.videoCount')}`,
                this.storageLabel,
            ];
            if (this.createdLabel) {
                parts.push(
                    `${this.$tc('scalecommerce-vo.library.since')} ${this.createdLabel}`
                );
            }
            return parts.join(' · ');
        },
        galleryLibraryId() {
            return this.mode === 'create' ? null : this.selectedLibraryId;
        },
        qualityOptions() {
            return ['performance', 'quality'].map((value) => ({
                value,
                label: this.$tc(`scalecommerce-vo.library.quality_${value}`),
            }));
        },
        // The stored quality differs from the form: after saving, finished renditions are only
        // re-encoded by a forced reprocess.
        qualityChanged() {
            const library = this.activeLibrary;
            return (
                !!library &&
                (library.encoding_quality || 'performance') !== this.formQuality
            );
        },
        // True once the selected codecs/resolutions differ from what is stored on the library,
        // so the "reprocess videos" hint only appears when it is actually relevant. Both sides go
        // through _ladderValue() so a stored value whose order merely differs from the /encodings
        // catalog order doesn't look "changed".
        ladderChanged() {
            const library = this.activeLibrary;
            if (!library) {
                return false;
            }
            const codec = this._ladderValue('codecs', this.selectedCodecs);
            const resolutions = this._ladderValue(
                'resolutions',
                this.selectedResolutions
            );
            const storedCodec = this._ladderValue(
                'codecs',
                this._splitKeys(library.codec)
            );
            const storedResolutions = this._ladderValue(
                'resolutions',
                this._splitKeys(library.resolutions)
            );
            return codec !== storedCodec || resolutions !== storedResolutions;
        },
    },

    created() {
        this._init();
    },

    methods: {
        // sw-tabs reports the activated tab item (an instance with `name`); a plain name is accepted too.
        onTabChange(item) {
            const name = typeof item === 'string' ? item : item?.name;
            if (name) {
                this.activeTab = name;
            }
        },

        async _init() {
            await this.loadLibraries();
            this._loadForm();
            this.loadEncodings();
        },

        async loadLibraries() {
            this.isLoading = true;
            this.librariesError = null;
            try {
                const response =
                    await this.scalecommerceVoApiService.getLibraries();
                this.libraries = response.data ?? response;
                const selectedExists = this.libraries.some(
                    (library) => library.id === this.selectedLibraryId
                );
                if (!selectedExists) {
                    this.selectedLibraryId = this.libraries[0]?.id ?? null;
                }
                // Without any library there is nothing to edit: offer the "new library" form.
                if (!this.selectedLibraryId) {
                    this.mode = 'create';
                }
            } catch (error) {
                // Shown as a banner with the reason (token, permission, API) instead of a toast.
                this.librariesError = error;
            } finally {
                this.isLoading = false;
            }
        },

        async loadEncodings() {
            try {
                const response =
                    await this.scalecommerceVoApiService.getEncodings();
                const data = response.data ?? response;
                this.encodings = {
                    codecs: data.codecs ?? [],
                    resolutions: data.resolutions ?? [],
                };
                // The form was opened before the options arrived.
                if (
                    this.mode === 'create' &&
                    this.selectedCodecs.length === 0 &&
                    this.selectedResolutions.length === 0
                ) {
                    this._preselectDefaults();
                }
            } catch (error) {
                // Best effort: the pickers still work from the stored keys.
                console.warn(
                    '[VideoOptimizer] failed to load encodings',
                    error
                );
            }
        },

        _splitKeys(value) {
            return (value || '')
                .split(',')
                .map((key) => key.trim())
                .filter(Boolean);
        },

        _loadForm() {
            const library = this.activeLibrary;
            if (!library) {
                this.formName = '';
                this.formDescription = '';
                this.selectedCodecs = [];
                this.selectedResolutions = [];
                this.formQuality = 'performance';
                return;
            }
            this.formQuality = library.encoding_quality || 'performance';
            this.formName = library.name || '';
            this.formDescription = library.description || '';
            this.selectedCodecs = this._splitKeys(library.codec);
            this.selectedResolutions = this._splitKeys(library.resolutions);
        },

        onSelectLibrary(id) {
            this.selectedLibraryId = id;
            this.forceReprocessSuggestedFor = null;
            this.mode = 'edit';
            this._loadForm();
        },

        onNewLibrary() {
            this.mode = 'create';
            this.forceReprocessSuggestedFor = null;
            this.formName = '';
            this.formDescription = '';
            this._preselectDefaults();
            this.formQuality = 'performance';
        },

        // A new library is created with what the form shows: the options every organization has
        // (access "included") that are available. Without any, the API's default ladder applies.
        _preselectDefaults() {
            const keys = (group) =>
                (this.encodings[group] || [])
                    .filter(
                        (option) =>
                            option.access !== 'addon' &&
                            option.available !== false
                    )
                    .map((option) => option.key);
            this.selectedCodecs = keys('codecs');
            this.selectedResolutions = keys('resolutions');
        },

        onCancelCreate() {
            if (!this.selectedLibraryId) {
                // Nothing to go back to while no library exists.
                return;
            }
            this.mode = 'edit';
            this._loadForm();
        },

        toggleCodec(key) {
            this.selectedCodecs = this.selectedCodecs.includes(key)
                ? this.selectedCodecs.filter((current) => current !== key)
                : [...this.selectedCodecs, key];
        },

        toggleResolution(key) {
            this.selectedResolutions = this.selectedResolutions.includes(key)
                ? this.selectedResolutions.filter((current) => current !== key)
                : [...this.selectedResolutions, key];
        },

        // The active library's allowlist (available_codecs/available_resolutions) restricts which
        // options are selectable; an empty/missing allowlist (or create mode, no library yet)
        // falls back to the org-wide `available` flag from /encodings.
        _optionSelectable(option, group) {
            const library = this.activeLibrary;
            const allowlist = library
                ? library[
                      group === 'codecs'
                          ? 'available_codecs'
                          : 'available_resolutions'
                  ]
                : null;
            if (Array.isArray(allowlist) && allowlist.length > 0) {
                return allowlist.includes(option.key);
            }
            return option.available !== false;
        },

        optionDisabled(option, group) {
            if (!this.mediaManaged) {
                return true;
            }
            const selected =
                group === 'codecs'
                    ? this.selectedCodecs
                    : this.selectedResolutions;
            // Already-selected keys stay enabled even if they fell out of the allowlist, so the
            // user can still deselect them.
            if (selected.includes(option.key)) {
                return false;
            }
            return !this._optionSelectable(option, group);
        },

        // The "(Add-on)" marker is rendered as a separate sw-label badge in the template.
        optionLabel(option) {
            return option.label;
        },

        // Joins selected keys in the canonical /encodings order; unknown stored keys are appended.
        _ladderValue(group, selected) {
            const order = (this.encodings[group] || []).map(
                (option) => option.key
            );
            const inOrder = order.filter((key) => selected.includes(key));
            const extras = selected.filter((key) => !order.includes(key));
            return [...inOrder, ...extras].join(',');
        },

        async onSave() {
            const name = this.formName.trim();
            if (!name) {
                return;
            }
            this.isSaving = true;
            try {
                const codec = this._ladderValue('codecs', this.selectedCodecs);
                const resolutions = this._ladderValue(
                    'resolutions',
                    this.selectedResolutions
                );

                if (this.mode === 'create') {
                    const payload = {
                        name,
                        encoding_quality: this.formQuality,
                    };
                    if (this.formDescription.trim()) {
                        payload.description = this.formDescription.trim();
                    }
                    if (codec) {
                        payload.codec = codec;
                    }
                    if (resolutions) {
                        payload.resolutions = resolutions;
                    }
                    const response =
                        await this.scalecommerceVoApiService.createLibrary(
                            payload
                        );
                    const created = response.data ?? response;
                    this.mode = 'edit';
                    // The first thing to do in a new library is adding a video.
                    this.activeTab = 'videos';
                    await this.loadLibraries();
                    if (created && created.id) {
                        this.selectedLibraryId = created.id;
                        this.forceReprocessSuggestedFor = null;
                    }
                    this._loadForm();
                    this.createNotificationSuccess({
                        message: this.$tc('scalecommerce-vo.library.created'),
                    });
                } else {
                    const qualityChanged = this.qualityChanged;
                    const libraryId = this.selectedLibraryId;
                    const payload = {
                        name,
                        description: this.formDescription.trim(),
                        codec,
                        resolutions,
                    };
                    // Only send the quality when the user changed it, so a response without the
                    // field never silently switches a library back to "performance".
                    if (qualityChanged) {
                        payload.encoding_quality = this.formQuality;
                    }
                    await this.scalecommerceVoApiService.updateLibrary(
                        libraryId,
                        payload
                    );
                    await this.loadLibraries();
                    this._loadForm();
                    this.createNotificationSuccess({
                        message: this.$tc('scalecommerce-vo.library.saved'),
                    });
                    if (qualityChanged) {
                        // Existing videos keep their renditions until a forced reprocess.
                        this.forceReprocessSuggestedFor = libraryId;
                        this.createNotificationInfo({
                            message: this.$tc(
                                'scalecommerce-vo.library.qualityReprocessHint'
                            ),
                        });
                    }
                }
            } catch (error) {
                this.createNotificationError({
                    message: this._errorText(error),
                });
            } finally {
                this.isSaving = false;
            }
        },

        onDeleteLibraryClick() {
            this.confirmDeleteLibrary = true;
        },

        async onConfirmDeleteLibrary() {
            this.confirmDeleteLibrary = false;
            if (!this.selectedLibraryId) {
                return;
            }
            this.isDeleting = true;
            try {
                await this.scalecommerceVoApiService.deleteLibrary(
                    this.selectedLibraryId
                );
                this.selectedLibraryId = null;
                this.mode = 'edit';
                await this.loadLibraries();
                this._loadForm();
            } catch (error) {
                this.createNotificationError({
                    message: this._errorText(error),
                });
            } finally {
                this.isDeleting = false;
            }
        },

        onReprocessLibraryClick() {
            this.forceReprocess =
                this.forceReprocessSuggestedFor === this.selectedLibraryId;
            this.confirmReprocessLibrary = true;
        },

        async onConfirmReprocessLibrary() {
            this.confirmReprocessLibrary = false;
            if (!this.selectedLibraryId) {
                return;
            }
            this.isReprocessing = true;
            try {
                const response =
                    await this.scalecommerceVoApiService.reprocessLibrary(
                        this.selectedLibraryId,
                        { force: this.forceReprocess }
                    );
                if (this.forceReprocess) {
                    this.forceReprocessSuggestedFor = null;
                }
                const data = response.data ?? response;
                // Fallback to 0 so a malformed/omitted `queued` field can't render "undefined videos ...".
                this.createNotificationSuccess({
                    message: this.$t(
                        'scalecommerce-vo.library.reprocessQueued',
                        { count: data.queued ?? 0 }
                    ),
                });
            } catch (error) {
                this.createNotificationError({
                    message: this._errorText(error),
                });
            } finally {
                this.isReprocessing = false;
            }
        },

        _errorText(error) {
            return (
                error?.response?.data?.errors?.[0]?.detail ??
                this.$tc('scalecommerce-vo.list.genericError')
            );
        },
    },
});
