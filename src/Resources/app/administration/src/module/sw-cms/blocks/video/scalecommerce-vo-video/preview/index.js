import template from './scalecommerce-vo-cms-block-preview.html.twig';

Shopware.Component.register('scalecommerce-vo-cms-block-preview', {
    template,

    computed: {
        assetFilter() {
            return Shopware.Filter.getByName('asset');
        },
    },
});
