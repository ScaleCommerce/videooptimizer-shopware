import template from './scalecommerce-vo-chapters-block-preview.html.twig';

Shopware.Component.register('scalecommerce-vo-chapters-block-preview', {
    template,

    computed: {
        assetFilter() {
            return Shopware.Filter.getByName('asset');
        },
    },
});
