import type { ExtensionPrivilegeEntry } from '@scalecommerce/shopcockpit-extension-sdk';

/** The role keys the page checks; the same as the administration's (`acl/index.js`). */
export const PRIVILEGE = {
    viewer: 'scalecommerce_vo.viewer',
    editor: 'scalecommerce_vo.editor',
    creator: 'scalecommerce_vo.creator',
    deleter: 'scalecommerce_vo.deleter',
    // Shopware's key for maintaining plugins, which also opens ShopCockpit's extension settings.
    pluginMaintain: 'system.plugin_maintain',
} as const;

/**
 * The row in ShopCockpit's role editor. It has to store exactly what the administration's
 * `addPrivilegeMappingEntry` stores, so a role edited in either reads the same in the other.
 */
export const privilegeEntry: ExtensionPrivilegeEntry = {
    category: 'permissions',
    key: 'scalecommerce_vo',
    labelKey: 'sw-privileges.permissions.scalecommerce_vo.label',
    roles: {
        viewer: { privileges: ['scalecommerce_vo:read'], dependencies: [] },
        editor: {
            privileges: ['scalecommerce_vo:update'],
            dependencies: [PRIVILEGE.viewer],
        },
        creator: {
            privileges: ['scalecommerce_vo:create'],
            dependencies: [PRIVILEGE.viewer, PRIVILEGE.editor],
        },
        deleter: {
            privileges: ['scalecommerce_vo:delete'],
            dependencies: [PRIVILEGE.viewer],
        },
    },
};
