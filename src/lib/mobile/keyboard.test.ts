import { expect, it } from 'vitest';
import { coveredBy } from './keyboard';

it('measures the keyboard, not pinch zoom or browser toolbars', () => {
	expect(coveredBy(844, { height: 508, offsetTop: 0, scale: 1 })).toBe(336);
	// iOS scrolls the visual viewport up over the page
	expect(coveredBy(844, { height: 508, offsetTop: 100, scale: 1 })).toBe(236);
	expect(coveredBy(844, { height: 422, offsetTop: 0, scale: 2 })).toBe(0);
	expect(coveredBy(844, { height: 790, offsetTop: 0, scale: 1 })).toBe(0);
});
