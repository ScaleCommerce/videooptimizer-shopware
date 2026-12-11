// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = '../../../src/Resources/app/administration/src/component/scalecommerce-vo-video-detail/scalecommerce-vo-video-detail.html.twig';
const twig = readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

describe('detail overlay: current frame as poster', () => {
    it('wires the button and the media events in the template', () => {
        expect(twig).toContain('v-if="canCaptureFrame"');
        expect(twig).toContain(':disabled="!canCaptureNow"');
        expect(twig).toContain('@click="onCaptureFrame"');
        for (const event of ['loadeddata', 'canplay', 'seeking', 'seeked', 'emptied']) {
            expect(twig).toContain(`@${event}="onPlayerFrameState"`);
        }
    });
});
