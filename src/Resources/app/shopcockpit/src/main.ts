/**
 * VideoOptimizer for ShopCockpit: the administration's VideoOptimizer module, on ShopCockpit's
 * building blocks.
 *
 * Everything goes through the plugin's own admin proxy, so the token stays in Shopware and the
 * same ACL applies as in the administration. The plugin configuration needs nothing here:
 * ShopCockpit renders `config.xml` under Settings → Extensions.
 */

import { defineExtension } from '@scalecommerce/shopcockpit-extension-sdk';

import { createVoApi } from './api';
import { videoOptimizerKey } from './context';
import { messages } from './messages';
import { PRIVILEGE, privilegeEntry } from './privileges';
import { EXTENSION_ID, PAGE_PATH } from './routes';

export default defineExtension({
    id: EXTENSION_ID,
    name: 'VideoOptimizer',

    navigation: [
        {
            id: 'videos',
            // Shown until the catalogue answers: the menu is read before `setup` adds a message.
            label: 'VideoOptimizer',
            labelKey: 'scalecommerce-vo.general.mainMenuItemGeneral',
            path: PAGE_PATH,
            parent: 'content',
            position: 100,
            requires: PRIVILEGE.viewer,
        },
    ],

    routes: [
        {
            name: `${EXTENSION_ID}.page`,
            path: PAGE_PATH,
            component: () => import('./pages/VideoOptimizerPage.vue'),
            meta: {
                title: 'VideoOptimizer',
                titleKey: 'scalecommerce-vo.list.pageTitle',
            },
        },
    ],

    setup(ctx) {
        ctx.i18n.add(messages);
        ctx.privileges.register(privilegeEntry);
        ctx.app.provide(videoOptimizerKey, {
            ctx,
            api: createVoApi(ctx.shopware),
        });
    },
});
