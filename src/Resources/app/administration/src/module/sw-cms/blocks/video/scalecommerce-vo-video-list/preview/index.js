import template from './scalecommerce-vo-video-list-block-preview.html.twig';

Shopware.Component.register('scalecommerce-vo-video-list-block-preview', {
    template,

    computed: {
        assetFilter() {
            return Shopware.Filter.getByName('asset');
        },
    },
});
