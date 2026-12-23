import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadComponent } from './support/load-component.js';

const SRC = `${process.cwd()}/../../src/Resources/app/administration/src/`;

describe('switches and checkboxes on Shopware 6.6 and 6.7 (#126)', () => {
    it('the templates use the own components, which pass both properties', () => {
        const twigs = readdirSync(SRC, { recursive: true }).filter((file) => file.endsWith('.twig'));
        const own = twigs.filter((file) => /<mt-(switch|checkbox)\b/.test(readFileSync(SRC + file, 'utf8')));
        expect(own.map((file) => file.split('/').pop()).sort()).toEqual(['scalecommerce-vo-checkbox.html.twig', 'scalecommerce-vo-switch.html.twig']);
        own.forEach((file) => {
            const twig = readFileSync(SRC + file, 'utf8');
            expect(twig).toContain(':checked="modelValue"');
            expect(twig).toContain(':model-value="modelValue"');
            // 6.7 sends three events per click: listening to more than one would toggle twice.
            expect(twig.match(/@[a-z:-]+=/g)).toEqual(['@change=']);
        });
    });

    it('binds both without v-model, which the Vue compat mode of 6.6 turns into "value"', () => {
        const files = readdirSync(SRC, { recursive: true }).filter((file) => file.endsWith('.twig'));
        const bound = files.filter((file) => /<scalecommerce-vo-[a-z-]+[^>]*\sv-model/.test(readFileSync(SRC + file, 'utf8')));
        expect(bound).toEqual([]);
    });

    it.each([
        ['switch', () => import('../../../src/Resources/app/administration/src/component/scalecommerce-vo-switch/index.js')],
        ['checkbox', () => import('../../../src/Resources/app/administration/src/component/scalecommerce-vo-checkbox/index.js')],
    ])('the %s ignores the event of the native input', async (name, load) => {
        const { context } = await loadComponent(load);
        const ctx = context();
        ctx.onChange(new Event('change'));
        ctx.onChange(false);
        expect(ctx.$emit.mock.calls).toEqual([['update:modelValue', false]]);
    });
});
