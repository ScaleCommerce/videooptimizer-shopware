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
            // Saving would delete renditions of existing videos (codecs/resolutions removed): asks first.
            confirmLadderRemoval: false,
            // What to do once unsaved changes are discarded: { type: 'select', id } or { type: 'new' }.
            pendingLeave: null,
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
                !this.ladderEmpty &&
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
        // The codecs/resolutions differ from what is stored on the library (regardless of the order).
        codecsChanged() {
            return this._ladderChanged('codecs', this.selectedCodecs);
        },
        resolutionsChanged() {
            return this._ladderChanged('resolutions', this.selectedResolutions);
        },
        ladderChanged() {
            return this.codecsChanged || this.resolutionsChanged;
        },
        // An existing library cannot go without a codec or resolution: the API would read an empty list as
        // "default codec" or "all resolutions", the opposite of what the form shows.
        // The library uses all resolutions, none is stored.
        usesAllResolutions() {
            return (
                !!this.activeLibrary &&
                this._splitKeys(this.activeLibrary.resolutions).length === 0
            );
        },
        // The API takes over what is stored, but "all" counts as nothing stored: resolutions outside the
        // plan have to be unticked together with the first one.
        lockedResolutions() {
            return this.usesAllResolutions && this.resolutionsChanged
                ? this.encodings.resolutions
                      .filter(
                          (option) =>
                              this.selectedResolutions.includes(option.key) &&
                              !this._optionSelectable(option, 'resolutions')
                      )
                      .map((option) => option.label ?? option.key)
                : [];
        },
        ladderEmpty() {
            return (
                (this.codecsChanged && this.selectedCodecs.length === 0) ||
                (this.resolutionsChanged &&
                    this.selectedResolutions.length === 0)
            );
        },
        // Labels of the options the save would remove: the API deletes their renditions of all videos at once.
        removedOptions() {
            return [
                ['codecs', this.selectedCodecs],
                ['resolutions', this.selectedResolutions],
            ].flatMap(([group, selected]) =>
                this._ladderChanged(group, selected)
                    ? this._storedKeys(group)
                          .filter((key) => !selected.includes(key))
                          .map(
                              (key) =>
                                  this.encodings[group].find(
                                      (option) => option.key === key
                                  )?.label ?? key
                          )
                    : []
            );
        },
        // The form of an existing library holds changes that were not saved.
        hasUnsavedChanges() {
            const library = this.activeLibrary;
            return (
                !!library &&
                this.canUpdate &&
                (this.formName !== (library.name || '') ||
                    this.formDescription !== (library.description || '') ||
                    this.qualityChanged ||
                    this.ladderChanged)
            );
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
                // "All resolutions" can only be ticked now that the options are known.
                if (
                    this.activeLibrary &&
                    this.selectedResolutions.length === 0
                ) {
                    this.selectedResolutions = this._storedKeys('resolutions');
                }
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

        // The options in use by the library. Without stored resolutions the API encodes all of them.
        _storedKeys(group) {
            const library = this.activeLibrary;
            if (group === 'codecs') {
                return this._splitKeys(library?.codec);
            }
            const stored = this._splitKeys(library?.resolutions);
            return library && stored.length === 0
                ? this.encodings.resolutions.map((option) => option.key)
                : stored;
        },

        _ladderChanged(group, selected) {
            return (
                !!this.activeLibrary &&
                this._ladderValue(group, selected) !==
                    this._ladderValue(group, this._storedKeys(group))
            );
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
            this.selectedCodecs = this._storedKeys('codecs');
            this.selectedResolutions = this._storedKeys('resolutions');
        },

        onSelectLibrary(id) {
            if (!id || id === this.selectedLibraryId) {
                return;
            }
            if (this.hasUnsavedChanges) {
                this.pendingLeave = { type: 'select', id };
                return;
            }
            this._selectLibrary(id);
        },

        onDiscardChanges() {
            const target = this.pendingLeave;
            this.pendingLeave = null;
            if (target?.type === 'select') {
                this._selectLibrary(target.id);
            } else if (target?.type === 'new') {
                this._newLibrary();
            }
        },

        _selectLibrary(id) {
            this.selectedLibraryId = id;
            this.forceReprocessSuggestedFor = null;
            this.mode = 'edit';
            this._loadForm();
        },

        onNewLibrary() {
            if (this.hasUnsavedChanges) {
                this.pendingLeave = { type: 'new' };
                return;
            }
            this._newLibrary();
        },

        _newLibrary() {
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
            if (!(await this._prepareLadder())) {
                return;
            }
            if (this.mode !== 'create' && this.removedOptions.length > 0) {
                this.confirmLadderRemoval = true;
                return;
            }
            await this._save();
        },

        // The API takes whole lists and deletes what is missing: an option somebody else added since this
        // page was loaded must not be removed by our list. Keeps the user's own changes.
        async _mergeStoredLadder() {
            const libraryId = this.selectedLibraryId;
            const before = ['codecs', 'resolutions'].map((group) =>
                this._storedKeys(group)
            );
            this.isSaving = true;
            try {
                const response =
                    await this.scalecommerceVoApiService.getLibraries();
                const fresh = (response.data ?? response).find(
                    (entry) => entry.id === libraryId
                );
                if (!fresh) {
                    this.createNotificationError({
                        message: this.$tc('scalecommerce-vo.library.notFound'),
                    });
                    return false;
                }
                // For "all resolutions" the options offered right now are the current state.
                if (this._splitKeys(fresh.resolutions).length === 0) {
                    const encodings =
                        await this.scalecommerceVoApiService.getEncodings();
                    const { codecs, resolutions } = encodings.data ?? encodings;
                    if (!resolutions?.length) {
                        this.createNotificationError({
                            message: this.$tc(
                                'scalecommerce-vo.list.genericError'
                            ),
                        });
                        return false;
                    }
                    this.encodings = { codecs: codecs ?? [], resolutions };
                }
                // The list may have been loaded again meanwhile: always write to the current entry.
                const library = this.activeLibrary;
                if (this.selectedLibraryId !== libraryId || !library) {
                    return false;
                }
                library.codec = fresh.codec;
                library.resolutions = fresh.resolutions;
                const merge = (group, old, selected) => [
                    ...this._storedKeys(group).filter(
                        (key) => !old.includes(key) || selected.includes(key)
                    ),
                    ...selected.filter(
                        (key) =>
                            !old.includes(key) &&
                            !this._storedKeys(group).includes(key)
                    ),
                ];
                this.selectedCodecs = merge(
                    'codecs',
                    before[0],
                    this.selectedCodecs
                );
                this.selectedResolutions = merge(
                    'resolutions',
                    before[1],
                    this.selectedResolutions
                );
                return true;
            } catch (error) {
                this.createNotificationError({
                    message: this._errorText(error),
                });
                return false;
            } finally {
                this.isSaving = false;
            }
        },

        // Someone else may have changed the library while the question was open: asks again when the
        // answer was given for other options.
        async onConfirmLadderRemoval() {
            const confirmed = this.removedOptions.join();
            this.confirmLadderRemoval = false;
            if (!(await this._prepareLadder())) {
                return;
            }
            if (
                this.removedOptions.length > 0 &&
                this.removedOptions.join() !== confirmed
            ) {
                this.confirmLadderRemoval = true;
                return;
            }
            await this._save();
        },

        // Brings changed codecs and resolutions up to date; false: they cannot be saved like this.
        async _prepareLadder() {
            if (this.mode === 'create' || !this.ladderChanged) {
                return true;
            }
            if (!(await this._mergeStoredLadder())) {
                return false;
            }
            // Merging can leave nothing selected, which the API would read as "all"; the form explains it.
            if (this.ladderChanged && this.ladderEmpty) {
                return false;
            }
            if (this.lockedResolutions.length > 0) {
                this.createNotificationError({
                    message: this.$t('scalecommerce-vo.library.ladderLocked', {
                        options: this.lockedResolutions.join(', '),
                    }),
                });
                return false;
            }
            return true;
        },

        // Uploads and deletions in the gallery change the numbers in the card; the form stays as it is.
        async refreshLibraryNumbers() {
            try {
                const response =
                    await this.scalecommerceVoApiService.getLibraries();
                const fresh = new Map(
                    (response.data ?? response).map((library) => [
                        library.id,
                        library,
                    ])
                );
                this.libraries = this.libraries.map((library) => ({
                    ...library,
                    video_count:
                        fresh.get(library.id)?.video_count ??
                        library.video_count,
                    storage_usage:
                        fresh.get(library.id)?.storage_usage ??
                        library.storage_usage,
                }));
            } catch {
                // Only the numbers stay as they were.
            }
        },

        async _save() {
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
                    };
                    // Only what the user changed: the API deletes the renditions of every option missing here,
                    // also of one that someone else added since this page was loaded.
                    if (this.codecsChanged) {
                        payload.codec = codec;
                    }
                    if (this.resolutionsChanged) {
                        payload.resolutions = resolutions;
                    }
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
