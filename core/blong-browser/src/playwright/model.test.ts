import type {Expect, Page} from '@playwright/test';
import {describe, expect, it} from 'vitest';

import {captureWith} from './model.js';

/**
 * What a `redact` list does to a capture, and that naming nothing does nothing.
 *
 * The redaction itself is `redact.ts`'s (tested there) and the picture is Playwright's.
 * What this pins is the pair in order — redact, then screenshot — because that order is
 * what makes a spec's `redact` option reach every capture the model helpers take, and a
 * spec that names no pattern pays no page walk for it.
 */
const fakePage = (redacted: string[], restored: string[] = [], settled: string[] = []) =>
    ({
        waitForFunction: async () => void settled.push('settle'),
        $$eval: async (selector: string) => void redacted.push(selector),
        evaluate: async () => void restored.push('restore'),
    }) as unknown as Page;

const fakeExpect = (shots: string[]) =>
    (() => ({
        toHaveScreenshot: async (name: string) => void shots.push(name),
    })) as unknown as Expect;

describe('captureWith', () => {
    it('redacts the page before it screenshots it', async () => {
        const redacted: string[] = [];
        const restored: string[] = [];
        const settled: string[] = [];
        const shots: string[] = [];
        await captureWith(fakeExpect(shots), ['5d78c9869d'])(
            fakePage(redacted, restored, settled),
            'pods.png',
        );
        expect(redacted).toHaveLength(1);
        expect(shots).toEqual(['pods.png']);
        // A widget that arrives after the redaction would be drawn unmasked, so the page is left to
        // settle first; and the values a redaction rewrote go back afterwards, or the save that
        // follows a capture would write the placeholder.
        expect(settled).toEqual(['settle']);
        expect(restored).toEqual(['restore']);
    });

    it('screenshots without touching the page when it was given no patterns', async () => {
        const redacted: string[] = [];
        const shots: string[] = [];
        await captureWith(fakeExpect(shots))(fakePage(redacted), 'browse.png');
        expect(redacted).toEqual([]);
        expect(shots).toEqual(['browse.png']);
    });

    it('treats an empty list as nothing to do', async () => {
        const redacted: string[] = [];
        const shots: string[] = [];
        await captureWith(fakeExpect(shots), [])(fakePage(redacted), 'browse.png');
        expect(redacted).toEqual([]);
        expect(shots).toEqual(['browse.png']);
    });

    it('stores the baseline as png unless a format says otherwise', async () => {
        const shots: string[] = [];
        await captureWith(fakeExpect(shots))(fakePage([]), 'sport-athlete-browse.png', 'browse');
        expect(shots).toEqual(['sport-athlete-browse.png']);
    });

    it('writes a webp baseline when the format asks for one', async () => {
        const shots: string[] = [];
        await captureWith(fakeExpect(shots), [], {format: 'webp'})(
            fakePage([]),
            'sport-athlete-browse.png',
            'browse',
        );
        expect(shots).toEqual(['sport-athlete-browse.webp']);
    });

    it('takes no picture for a state the spec switched off', async () => {
        const redacted: string[] = [];
        const restored: string[] = [];
        const settled: string[] = [];
        const shots: string[] = [];
        await captureWith(fakeExpect(shots), ['5d78c9869d'], {
            capture: {editDirty: false},
        })(fakePage(redacted, restored, settled), 'sport-athlete-new-edit-dirty.png', 'editDirty');
        // Neither the page wait, the page walk nor the screenshot happens for a skipped state.
        expect(settled).toEqual([]);
        expect(redacted).toEqual([]);
        expect(restored).toEqual([]);
        expect(shots).toEqual([]);
    });
});
