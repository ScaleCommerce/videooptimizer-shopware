import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const BLOCKS_DIR = join(import.meta.dirname, '../../../src/Resources/app/administration/src/module/sw-cms/blocks/video');
const blockNames = readdirSync(BLOCKS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

let registered;
let extended;
let blocks;
beforeEach(() => {
    vi.resetModules();
    registered = new Set();
    extended = [];
    blocks = [];
    globalThis.Shopware = {
        Component: {
            register: (name) => registered.add(name),
            extend: (name, base) => {
                registered.add(name);
                extended.push([name, base]);
            },
            getComponentRegistry: () => registered,
        },
        Service: () => ({ registerCmsBlock: (config) => blocks.push(config) }),
    };
});

describe('CMS blocks on Shopware 6.6 (#80)', () => {
    it('registers every block component also as sw-cms-block-<name>, which the 6.6 editor renders', async () => {
        for (const name of blockNames) {
            await import(`../../../src/Resources/app/administration/src/module/sw-cms/blocks/video/${name}/index.js`);
        }

        expect(blocks).toHaveLength(blockNames.length);
        for (const block of blocks) {
            expect(registered.has(block.component)).toBe(true);
            expect(extended).toContainEqual([`sw-cms-block-${block.name}`, block.component]);
        }
    });

    it('leaves an existing sw-cms-block-<name> component alone', async () => {
        registered.add('sw-cms-block-scalecommerce-vo-media-split');
        await import('../../../src/Resources/app/administration/src/module/sw-cms/blocks/video/scalecommerce-vo-media-split/index.js');

        expect(extended).toEqual([]);
    });
});
