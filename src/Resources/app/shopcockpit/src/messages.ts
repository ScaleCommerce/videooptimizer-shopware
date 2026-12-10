/**
 * The extension's messages: the administration's snippets, plus the few texts that have to read
 * differently in ShopCockpit, which win over them.
 */

import type { ExtensionMessages } from '@scalecommerce/shopcockpit-extension-sdk';

import deDE from '../../administration/src/module/scalecommerce-vo/snippet/de-DE.json';
import enGB from '../../administration/src/module/scalecommerce-vo/snippet/en-GB.json';
import { flattenSnippets, type SnippetTree } from './snippets';

const shopcockpitMessages: ExtensionMessages = {
    de: {
        // ShopCockpit's role editor and plugin settings live elsewhere than the administration's.
        'scalecommerce-vo.apiNotice.privilege':
            'Deinem Benutzer fehlt das Recht „Ansehen“ für VideoOptimizer (Einstellungen → Admin-Benutzer → Rollen).',
        'scalecommerce-vo.apiNotice.openConfig':
            'Einstellungen → Erweiterungen öffnen (beim VideoOptimizer auf „Konfigurieren“ klicken)',
    },
    en: {
        'scalecommerce-vo.apiNotice.privilege':
            'Your user lacks the "View" permission for VideoOptimizer (Settings → Admin users → Roles).',
        'scalecommerce-vo.apiNotice.openConfig':
            'Open Settings → Extensions (click "Configure" next to VideoOptimizer)',
    },
};

export const messages: ExtensionMessages = {
    de: { ...flattenSnippets(deDE as SnippetTree), ...shopcockpitMessages.de },
    en: { ...flattenSnippets(enGB as SnippetTree), ...shopcockpitMessages.en },
};
