import template from './scalecommerce-vo-media-split-block-preview.html.twig';

Shopware.Component.register('scalecommerce-vo-media-split-block-preview', {
    template,

    computed: {
        assetFilter() {
            return Shopware.Filter.getByName('asset');
        },
    },
});
