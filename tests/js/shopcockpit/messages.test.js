import { describe, expect, it } from 'vitest';
import { messages } from '../../../src/Resources/app/shopcockpit/src/messages.ts';
import { fill, flattenSnippets } from '../../../src/Resources/app/shopcockpit/src/snippets.ts';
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

describe('messages', () => {
    it('carries every administration snippet in both languages', () => {
        for (const key of Object.keys(flattenSnippets(deDE))) {
            expect(messages.de).toHaveProperty([key]);
        }
        for (const key of Object.keys(flattenSnippets(enGB))) {
            expect(messages.en).toHaveProperty([key]);
        }
    });

    it('only overrides keys the administration has, in both languages', () => {
        const adminKeys = new Set(Object.keys(flattenSnippets(deDE)));
        const overridden = Object.keys(messages.de).filter((key) => messages.de[key] !== flattenSnippets(deDE)[key]);

        expect(overridden.length).toBeGreaterThan(0);
        for (const key of overridden) {
            expect(adminKeys.has(key)).toBe(true);
            expect(messages.en[key]).not.toBe(flattenSnippets(enGB)[key]);
        }
    });

    it('points the notices at the places ShopCockpit has', () => {
        expect(messages.de['scalecommerce-vo.apiNotice.privilege']).toContain('Admin-Benutzer → Rollen');
        expect(messages.en['scalecommerce-vo.apiNotice.privilege']).toContain('Admin users → Roles');
    });
});
