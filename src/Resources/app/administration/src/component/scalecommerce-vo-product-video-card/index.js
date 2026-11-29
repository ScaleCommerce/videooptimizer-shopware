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
            // The library the picker browses; it is stored only together with a video (#69).
            browseLibraryId: null,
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
            return (
                this.browseLibraryId ||
                this.own.libraryId ||
                this.shown.libraryId ||
                null
            );
        },
    },

    watch: {
        'product.id'() {
            this.browseLibraryId = null;
            this.loadDefaultLanguage();
        },
    },

    created() {
        this.loadLibraries();
        this.loadDefaultLanguage();
    },

    methods: {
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
                let parentId = null;
                try {
                    const language = await repository.get(
                        current,
                        { ...context, inheritance: false },
                        new Shopware.Data.Criteria(1, 1)
                    );
                    parentId = language?.parentId ?? null;
                } catch {
                    parentId = null;
                }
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
            this.update({ uuid, libraryId: this.selectedLibraryId });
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

export { FIELD, FIELD_LIBRARY };
