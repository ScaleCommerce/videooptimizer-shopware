import template from './scalecommerce-vo-video-grid-block-preview.html.twig';

Shopware.Component.register('scalecommerce-vo-video-grid-block-preview', {
    template,

    computed: {
        assetFilter() {
            return Shopware.Filter.getByName('asset');
        },
    },
});
