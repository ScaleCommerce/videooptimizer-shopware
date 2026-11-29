import template from './scalecommerce-vo-video-detail-block-preview.html.twig';

Shopware.Component.register('scalecommerce-vo-video-detail-block-preview', {
    template,

    computed: {
        assetFilter() {
            return Shopware.Filter.getByName('asset');
        },
    },
});
