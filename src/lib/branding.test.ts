import { describe, expect, it } from 'vitest';
import { APP_NAME, BRAND_SIZES, BRAND_WORDMARK, brandingHidden } from './branding';

const q = (s = '') => new URLSearchParams(s);

describe('application branding', () => {
	it('names the application', () => {
		expect(APP_NAME).toBe('Campaign Ledger');
	});

	it('shows the signature on ordinary pages', () => {
		for (const id of ['/c/[campaign]', '/c/[campaign]/e/[id]', '/c/[campaign]/maps', '/c/[campaign]/configuration/appearance/homepage', null]) {
			expect(brandingHidden(id, q())).toBe(false);
		}
	});

	it('leaves it out of the map viewer and preview frames', () => {
		expect(brandingHidden('/c/[campaign]/maps/[id]', q())).toBe(true);
		expect(brandingHidden('/c/[campaign]/e/[id]', q('appearance=draft'))).toBe(true);
		expect(brandingHidden('/c/[campaign]', q('homepage=draft'))).toBe(true);
		expect(brandingHidden('/c/[campaign]', q('appearance=plain'))).toBe(false);
	});

	it('keeps the wordmark a plain axis-aligned outline inside its view box', () => {
		expect(BRAND_WORDMARK.d).toMatch(/^(M\d+ \d+([HV]\d+)+Z)+$/);
		const [, , w, h] = BRAND_WORDMARK.viewBox.split(' ').map(Number);
		const xs = [...BRAND_WORDMARK.d.matchAll(/(?:M(\d+) \d+|H(\d+))/g)].map((m) => Number(m[1] ?? m[2]));
		const ys = [...BRAND_WORDMARK.d.matchAll(/(?:M\d+ (\d+)|V(\d+))/g)].map((m) => Number(m[1] ?? m[2]));
		expect(Math.min(...xs)).toBe(0);
		expect(Math.max(...xs)).toBe(w);
		expect(Math.min(...ys)).toBe(0);
		expect(Math.max(...ys)).toBe(h);
		expect(BRAND_WORDMARK.aspect).toBeCloseTo(w / h);
	});

	it('uses the specified sizes', () => {
		expect(BRAND_SIZES.regular).toEqual({ logo: 32, gap: 8, padY: 24 });
		expect(BRAND_SIZES.compact).toEqual({ logo: 26, gap: 6, padY: 16 });
		expect(BRAND_SIZES.opacity).toBe(0.75);
	});
});
