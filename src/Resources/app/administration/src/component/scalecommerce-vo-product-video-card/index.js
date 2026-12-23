import template from './scalecommerce-vo-product-video-card.html.twig';
import './scalecommerce-vo-product-video-card.scss';
import { isNotFound } from '../../helper/api-error';
import libraryLoader from '../../mixin/scalecommerce-vo-library-loader';
import {
    FIELD,
    FIELD_LIBRARY,
    FIELD_POSITION,
    POSITION_LAST,
    positionChoices,
    productVideo,
    resolvePosition,
    resolveProductVideo,
    withProductVideo,
} from '../../helper/product-video';

/**
 * Card of the product detail page to choose the product's video with the same gallery selection as the
 * CMS elements. The choice is stored in the product's custom fields (no entity, no migration) and
 * shown by the storefront as a slide of the product image gallery; variants inherit the main product's.
 */
Shopware.Component.register('scalecommerce-vo-product-video-card', {
    template,
    mixins: [libraryLoader],
    inject: ['scalecommerceVoApiService', 'acl', 'repositoryFactory'],

    props: {
        product: { type: Object, required: true },
        parentProduct: { type: Object, required: false, default: null },
    },

    data() {
        return {
            // Custom fields of the product and its main product in the default language (see loadDefaultLanguage()).
            defaultFields: null,
            // The library the picker browses; it is stored only together with a video (#69).
            browseLibraryId: null,
            // The picker modal and the record of the chosen video (title, poster, status).
            pickerOpen: false,
            selectedRecord: null,
            selectedMissing: false,
        };
    },

    computed: {
        own() {
            return productVideo(this.product);
        },
        // What the storefront shows for the current language: the own value, the default language's or the main product's.
        shown() {
            return resolveProductVideo(
                this.product,
                this.parentProduct,
                this.isDefaultLanguage ? null : this.defaultFields
            );
        },
        position() {
            return resolvePosition(
                this.product,
                this.parentProduct,
                this.isDefaultLanguage ? null : this.defaultFields
            );
        },
        positionOptions() {
            // A variant without own images shows the main product's.
            const images =
                this.product?.media?.length ||
                this.parentProduct?.media?.length ||
                0;
            return positionChoices(images, this.position).map((position) => ({
                value: position,
                label:
                    position === POSITION_LAST
                        ? this.$tc('scalecommerce-vo.productVideo.positionLast')
                        : position === 1
                          ? this.$tc(
                                'scalecommerce-vo.productVideo.positionFirst'
                            )
                          : this.$tc(
                                'scalecommerce-vo.productVideo.positionAfter',
                                0,
                                { image: position - 1 }
                            ),
            }));
        },
        isInherited() {
            return this.shown.source === 'parent';
        },
        isFromDefaultLanguage() {
            return this.shown.source === 'language';
        },
        isOff() {
            return this.shown.off;
        },
        isOwnOff() {
            return this.shown.ownOff;
        },
        isDefaultLanguage() {
            const context = Shopware.Context.api;
            return context.languageId === context.systemLanguageId;
        },
        canEdit() {
            return this.acl.can('product.editor');
        },
        // "Off for this language" only makes sense where a video would otherwise show through.
        canTurnOff() {
            return (
                this.canEdit &&
                !this.isDefaultLanguage &&
                !this.isOff &&
                !!this.shown.uuid
            );
        },
        selectedTitle() {
            return this.selectedRecord?.title || this.shown.uuid;
        },
        selectedPoster() {
            const record = this.selectedRecord;
            return record && record.status === 'ready'
                ? record.poster_url || record.thumbnail_url || null
                : null;
        },
        selectedLibraryId() {
            return (
                this.browseLibraryId ||
                this.own.libraryId ||
                this.shown.libraryId ||
                null
            );
        },
    },

    watch: {
        'shown.uuid'() {
            this.loadSelected();
        },
        'product.id'() {
            this.browseLibraryId = null;
            this.loadDefaultLanguage();
        },
    },

    created() {
        this.loadLibraries();
        this.loadDefaultLanguage();
        this.loadSelected();
    },

    methods: {
        // The chosen video's record for the compact view; a video that no longer exists is said so.
        async loadSelected() {
            const uuid = this.shown.uuid;
            this.selectedMissing = false;
            if (!uuid) {
                this.selectedRecord = null;
                return;
            }
            try {
                const response =
                    await this.scalecommerceVoApiService.getVideo(uuid);
                if (this.shown.uuid === uuid) {
                    this.selectedRecord = response.data ?? response;
                }
            } catch (error) {
                if (this.shown.uuid === uuid) {
                    this.selectedRecord = null;
                    this.selectedMissing = isNotFound(error);
                }
            }
        },
        onOpenPicker() {
            this.pickerOpen = true;
        },
        onClosePicker() {
            this.pickerOpen = false;
        },

        // The language chain of the current language, nearest first, without the language itself: its
        // parent languages (de-CH -> de-DE) and, at the end, the system language - the order the
        // storefront merges the translated custom fields in.
        async loadLanguageChain() {
            const context = Shopware.Context.api;
            const repository = this.repositoryFactory.create('language');
            const chain = [];
            const seen = new Set([context.languageId]);
            let current = context.languageId;
            while (current && chain.length < 10) {
                const parentId = await repository
                    .get(
                        current,
                        { ...context, inheritance: false },
                        new Shopware.Data.Criteria(1, 1)
                    )
                    .then((language) => language?.parentId ?? null)
                    .catch(() => null);
                if (!parentId || seen.has(parentId)) {
                    break;
                }
                seen.add(parentId);
                chain.push(parentId);
                current = parentId;
            }
            if (!seen.has(context.systemLanguageId)) {
                chain.push(context.systemLanguageId);
            }
            return chain;
        },
        // The administration holds the current language's custom fields only, so what shows through from
        // the parent languages and the default language is read separately (product and main product);
        // it never changes with edits.
        async loadDefaultLanguage() {
            const context = Shopware.Context.api;
            if (this.isDefaultLanguage || !this.product?.id) {
                this.defaultFields = null;
                return;
            }
            const repository = this.repositoryFactory.create('product');
            const productId = this.product.id;
            const parentId = this.product.parentId;
            const chain = await this.loadLanguageChain();
            const load = async (id, languageId) => {
                try {
                    const entity = id
                        ? await repository.get(
                              id,
                              { ...context, languageId, inheritance: false },
                              new Shopware.Data.Criteria(1, 1)
                          )
                        : null;
                    return entity?.customFields ?? null;
                } catch {
                    return null;
                }
            };
            const fields = await Promise.all(
                chain.map(async (languageId) => {
                    const [own, parent] = await Promise.all([
                        load(productId, languageId),
                        load(parentId, languageId),
                    ]);
                    return { product: own, parent };
                })
            );
            if (this.product?.id === productId) {
                this.defaultFields = fields;
            }
        },
        update(values) {
            // Without product.editor the card is read-only: nothing may change the draft.
            if (!this.canEdit) {
                return;
            }
            this.product.customFields = withProductVideo(
                this.product.customFields,
                values
            );
        },
        // Only changes what the picker shows: a library alone is never stored (a language would then
        // tag its pages with a library whose video comes from another language), it follows the video.
        onLibraryChange(libraryId) {
            this.browseLibraryId = libraryId || null;
        },
        onVideoSelect(uuid) {
            this.update({
                uuid,
                libraryId: this.selectedLibraryId,
                position: this.position,
            });
            this.pickerOpen = false;
        },
        // The position belongs to the video: an inherited video keeps its own place.
        onPositionChange(position) {
            if (this.own.uuid) {
                this.update({ ...this.own, position });
            }
        },
        // Clears the own value: the default language's or the main product's video shows again.
        onRemove() {
            this.update({ uuid: null, libraryId: null });
        },
        // Stored as an empty string: the language merge skips null, so null cannot switch a video off.
        onTurnOff() {
            this.update({ off: true });
        },
    },
});

export { FIELD, FIELD_LIBRARY, FIELD_POSITION };
