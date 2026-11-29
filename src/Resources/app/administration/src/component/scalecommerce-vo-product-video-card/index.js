import template from './scalecommerce-vo-product-video-card.html.twig';
import libraryLoader from '../../mixin/scalecommerce-vo-library-loader';
import {
    FIELD,
    FIELD_LIBRARY,
    productVideo,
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
        selectedLibraryId() {
            return this.own.libraryId || this.shown.libraryId || null;
        },
    },

    watch: {
        'product.id'() {
            this.loadDefaultLanguage();
        },
    },

    created() {
        this.loadLibraries();
        this.loadDefaultLanguage();
    },

    methods: {
        // The administration holds the current language's custom fields only, so what shows through from
        // the default language is read separately (product and main product); it never changes with edits.
        async loadDefaultLanguage() {
            const context = Shopware.Context.api;
            if (this.isDefaultLanguage || !this.product?.id) {
                this.defaultFields = null;
                return;
            }
            const defaultContext = {
                ...context,
                languageId: context.systemLanguageId,
                inheritance: false,
            };
            const repository = this.repositoryFactory.create('product');
            const load = async (id) => {
                try {
                    const entity = id
                        ? await repository.get(
                              id,
                              defaultContext,
                              new Shopware.Data.Criteria(1, 1)
                          )
                        : null;
                    return entity?.customFields ?? null;
                } catch {
                    return null;
                }
            };
            const productId = this.product.id;
            const [own, parent] = await Promise.all([
                load(productId),
                load(this.product.parentId),
            ]);
            if (this.product?.id === productId) {
                this.defaultFields = { product: own, parent };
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
        onLibraryChange(libraryId) {
            this.update({ uuid: null, libraryId, off: this.own.off });
        },
        onVideoSelect(uuid) {
            this.update({ uuid, libraryId: this.selectedLibraryId });
        },
        // Clears the own value: the default language's or the main product's video shows again.
        onRemove() {
            this.update({ uuid: null, libraryId: null });
        },
        // Stored as an empty string: the language merge skips null, so null cannot switch a video off.
        onTurnOff() {
            this.update({ off: true, libraryId: this.selectedLibraryId });
        },
    },
});

export { FIELD, FIELD_LIBRARY };
