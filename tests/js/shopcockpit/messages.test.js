import { describe, expect, it } from 'vitest';
import { messages } from '../../../src/Resources/app/shopcockpit/src/messages.ts';
import { fill, flattenSnippets, plural } from '../../../src/Resources/app/shopcockpit/src/snippets.ts';
import deDE from '../../../src/Resources/app/administration/src/module/scalecommerce-vo/snippet/de-DE.json';
import enGB from '../../../src/Resources/app/administration/src/module/scalecommerce-vo/snippet/en-GB.json';

describe('flattenSnippets', () => {
    it('joins nested keys with dots', () => {
        expect(flattenSnippets({ a: { b: 'x', c: { d: 'y' } }, e: 'z' })).toEqual({
            'a.b': 'x',
            'a.c.d': 'y',
            e: 'z',
        });
    });
});

describe('fill', () => {
    it('puts the values into their placeholders', () => {
        expect(fill(messages.en['scalecommerce-vo.library.reprocessQueued'], { count: 4 })).toBe(
            '4 videos queued for reprocessing.'
        );
        expect(fill('“{name}” · {name}', { name: 'Shop' })).toBe('“Shop” · Shop');
    });

    it('leaves a placeholder without a value visible', () => {
        expect(fill('{name} and {other}', { name: 'Shop' })).toBe('Shop and {other}');
        expect(fill('{constructor}', {})).toBe('{constructor}');
    });
});

describe('plural', () => {
    it('takes the singular for 1 and the plural otherwise, as vue-i18n does with two forms', () => {
        const text = messages.de['scalecommerce-vo.subtitleLanguages.videoCount'];

        expect(plural(text, 1)).toBe('1 Video');
        expect(plural(text, 3)).toBe('3 Videos');
        expect(plural(text, 0)).toBe('0 Videos');
    });

    it('fills the other placeholders and copes with forms without spaces around the bar', () => {
        expect(plural(messages.de['scalecommerce-vo.subtitleLanguages.inUse'], 2, { language: 'de' })).toBe(
            '2 Videos haben noch einen Untertitel in de. Lösche diese Untertitel zuerst.'
        );
        expect(plural('{count} Video|{count} Videos', 1)).toBe('1 Video');
    });

    it('takes zero, one and many with three forms, and a text without forms as it is', () => {
        expect([0, 1, 5].map((count) => plural('none | one | {count} many', count))).toEqual(['none', 'one', '5 many']);
        expect(plural('{count} items', 4)).toBe('4 items');
    });
});

describe('messages', () => {
    it('carries every administration snippet in both languages', () => {
        for (const key of Object.keys(flattenSnippets(deDE))) {
            expect(messages.de).toHaveProperty([key]);
        }
        for (const key of Object.keys(flattenSnippets(enGB))) {
            expect(messages.en).toHaveProperty([key]);
        }
    });

    // Texts only ShopCockpit needs; every other own text overrides an administration snippet.
    const SHOPCOCKPIT_ONLY = ['scalecommerce-vo.webhook.indexTimeout'];

    it('only overrides keys the administration has, in both languages', () => {
        const adminKeys = new Set(Object.keys(flattenSnippets(deDE)));
        const overridden = Object.keys(messages.de).filter(
            (key) => messages.de[key] !== flattenSnippets(deDE)[key] && !SHOPCOCKPIT_ONLY.includes(key)
        );

        expect(overridden.length).toBeGreaterThan(0);
        for (const key of overridden) {
            expect(adminKeys.has(key)).toBe(true);
            expect(messages.en[key]).not.toBe(flattenSnippets(enGB)[key]);
        }
    });

    it('has the texts only ShopCockpit needs in both languages', () => {
        for (const key of SHOPCOCKPIT_ONLY) {
            expect(flattenSnippets(deDE)).not.toHaveProperty([key]);
            expect(messages.de[key]).toBeTruthy();
            expect(messages.en[key]).toBeTruthy();
        }
    });

    it('points the notices at the places ShopCockpit has', () => {
        expect(messages.de['scalecommerce-vo.apiNotice.privilege']).toContain('Admin-Benutzer → Rollen');
        expect(messages.en['scalecommerce-vo.apiNotice.privilege']).toContain('Admin users → Roles');
    });
});
