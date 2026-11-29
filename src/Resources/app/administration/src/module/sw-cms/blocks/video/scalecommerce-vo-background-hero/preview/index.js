import template from './scalecommerce-vo-background-hero-block-preview.html.twig';

Shopware.Component.register('scalecommerce-vo-background-hero-block-preview', {
    template,

    computed: {
        assetFilter() {
            return Shopware.Filter.getByName('asset');
        },
    },
});
