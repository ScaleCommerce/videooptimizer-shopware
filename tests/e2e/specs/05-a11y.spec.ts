import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '@playwright/test';
import { openModule } from '../helpers/admin';
import { control } from '../helpers/fake';
import { createContent, CATEGORY_URL } from '../helpers/shop';

const serious = (results: Awaited<ReturnType<AxeBuilder['analyze']>>) =>
    results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');

// The editor spec changes the page: start from the original content.
test.beforeAll(async () => createContent());
test.beforeEach(async () => control({ reset: true }));

test('storefront demo page has no serious or critical axe violations', async ({ page }) => {
    await page.goto(CATEGORY_URL);
    await page.locator('.scalecommerce-vo-surface').first().waitFor({ state: 'attached' });
    const results = await new AxeBuilder({ page }).include('.cms-sections').analyze();
    expect(serious(results).map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
});

test.describe('administration', () => {
    test.use({ storageState: '.auth/admin.json' });

    test('the module has no serious or critical axe violations', async ({ page }) => {
        await openModule(page);
        await expect(page.getByText('Alpha video').first()).toBeVisible();
        const results = await new AxeBuilder({ page })
            .include('.sw-page__content')
            // Core components of the administration (not ours): the tag select's combobox, the select's clear
            // button and the help-text button.
            .exclude('.sw-select__selection')
            .exclude('.mt-select__select-indicator-hitbox')
            .exclude('.mt-field__help-text')
            // Shopware 6.6 only: the select input without a linked label (meteor 3.11) and the file input button.
            .exclude('.mt-select-selection-list__input')
            .exclude('.sw-file-input')
            .analyze();
        expect(serious(results).map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 160)).join(' | ')}`)).toEqual([]);
    });
});
