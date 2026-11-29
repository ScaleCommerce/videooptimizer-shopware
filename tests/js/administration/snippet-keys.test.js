// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../../../src/Resources/app/administration/src', import.meta.url));

function walk(dir) {
    return readdirSync(dir).flatMap((name) => {
        const full = join(dir, name);
        return statSync(full).isDirectory() ? walk(full) : [full];
    });
}

function lookup(tree, key) {
    return key.split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), tree);
}

const snippets = {
    'en-GB': JSON.parse(readFileSync(join(root, 'module/scalecommerce-vo/snippet/en-GB.json'), 'utf8')),
    'de-DE': JSON.parse(readFileSync(join(root, 'module/scalecommerce-vo/snippet/de-DE.json'), 'utf8')),
};

const used = new Map();
for (const file of walk(root).filter((f) => /\.(js|twig)$/.test(f))) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(/\$tc?\(\s*['"`](scalecommerce-vo\.[A-Za-z0-9_.-]+)['"`]\s*[,)]/g)) {
        used.set(match[1], file);
    }
}

// Plain string literals (registerCmsElement labels, block labels, ...) outside $t/$tc calls.
const literals = new Map();
for (const file of walk(root).filter((f) => f.endsWith('.js'))) {
    for (const match of readFileSync(file, 'utf8').matchAll(/['"`](scalecommerce-vo\.[A-Za-z0-9_.-]*[A-Za-z0-9])['"`]/g)) {
        literals.set(match[1], file);
    }
}

// Keys that are built at runtime, enumerated from the code that builds them.
const dynamicKeys = [
    ...['original', '16-9', '9-16', '1-1', '4-5', '21-9'].map((_, i) => `cms.${['formatOriginal', 'format169', 'format916', 'format11', 'format45', 'format219'][i]}`),
    ...['ready', 'processing', 'pending', 'queued', 'uploading', 'failed'].map((status) => `gallery.status.${status}`),
    ...['portrait', 'landscape', 'square'].map((key) => `detail.orientation_${key}`),
    ...['performance', 'quality'].map((value) => `library.quality_${value}`),
    ...['all', '7d', '30d', '90d', 'month'].map((value) => `savings.preset_${value}`),
    ...['subtitles', 'captions'].map((kind) => `subtitles.kind_${kind}`),
    ...['type', 'size'].map((problem) => `subtitles.fileInvalid_${problem}`),
    ...['keyInvalid', 'keyDuplicate', 'valueTooLong', 'tooMany'].map((problem) => `metadata.problem_${problem}`),
    ...['tokenMissing', 'invalidBaseUrl', 'tokenRejected', 'privilege', 'unavailable'].map((kind) => `apiNotice.${kind}`),
].map((key) => `scalecommerce-vo.${key}`);

describe('admin snippet keys (#71)', () => {
    for (const [locale, tree] of Object.entries(snippets)) {
        it(`${locale} defines the plain string keys`, () => {
            expect(literals.size).toBeGreaterThan(10);
            expect([...literals.keys()].filter((key) => typeof lookup(tree, key) !== 'string')).toEqual([]);
        });

        it(`${locale} defines the keys built at runtime`, () => {
            expect(dynamicKeys.filter((key) => typeof lookup(tree, key) !== 'string')).toEqual([]);
        });
    }

    it('finds the keys used in the admin sources', () => {
        expect(used.size).toBeGreaterThan(50);
    });

    for (const [locale, tree] of Object.entries(snippets)) {
        it(`${locale} defines every statically used key`, () => {
            const missing = [...used].filter(([key]) => typeof lookup(tree, key) !== 'string').map(([key, file]) => `${key} (${file.replace(root, '')})`);

            expect(missing).toEqual([]);
        });
    }
});
