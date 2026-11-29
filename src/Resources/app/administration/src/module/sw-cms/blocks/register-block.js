/**
 * Registers a CMS block. Shopware 6.7 renders a block in the layout editor with the `component` of the
 * registration, Shopware 6.6 always with `sw-cms-block-<name>` (#80), so the block component is also
 * made available under that name.
 */
export default function registerBlock(config) {
    Shopware.Service('cmsService').registerCmsBlock(config);

    const legacyName = `sw-cms-block-${config.name}`;
    if (!Shopware.Component.getComponentRegistry().has(legacyName)) {
        Shopware.Component.extend(legacyName, config.component, {});
    }
}
