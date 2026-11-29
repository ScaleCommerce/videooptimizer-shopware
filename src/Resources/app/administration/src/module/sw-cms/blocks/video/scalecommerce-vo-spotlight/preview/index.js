import template from './scalecommerce-vo-spotlight-block-preview.html.twig';

Shopware.Component.register('scalecommerce-vo-spotlight-block-preview', {
    template,

    computed: {
        assetFilter() {
            return Shopware.Filter.getByName('asset');
        },
    },
});
