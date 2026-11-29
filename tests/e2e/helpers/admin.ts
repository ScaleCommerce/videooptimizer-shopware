import { expect, type Locator, type Page } from '@playwright/test';

export const MODULE = '/admin#/scalecommerce/vo/list';

/** Console errors of a page (ignores network noise of aborted requests). */
export function collectErrors(page: Page): string[] {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
        if (message.type() === 'error' && !/favicon|net::ERR_ABORTED|Failed to load resource/i.test(message.text())) {
            errors.push(`console: ${message.text()}`);
        }
    });
    return errors;
}

/** Opens the module in the given administration language. */
export async function openModule(page: Page, locale: 'en-GB' | 'de-DE' = 'en-GB'): Promise<void> {
    await page.addInitScript((value) => localStorage.setItem('sw-admin-locale', value), locale);
    await page.goto(MODULE);
    await expect(page.locator('.sw-page.scalecommerce-vo-list')).toBeVisible();
}

export async function expectNoRawKeys(page: Page): Promise<void> {
    const text = await page.locator('.sw-page').first().innerText();
    expect(text, 'raw translation keys on the page').not.toMatch(/\bscalecommerce-vo\.[a-zA-Z]+\.[a-zA-Z_]+/);
}

/**
 * The trigger of an mt-select by its label. Shopware 6.6 (meteor 3.11) does not link the label to the input,
 * so getByLabel finds nothing there; the select is then found by the label text inside it.
 */
export function selectByLabel(scope: Locator, label: string): Locator {
    return scope
        .getByLabel(label)
        .or(scope.locator('.mt-select').filter({ has: scope.page().getByText(label, { exact: true }) }).locator('.mt-select__selection'))
        .first();
}
