import { describe, expect, it } from 'vitest';
import { bannerFromForm, compactBanner, defaultBanner, normalizeBanner } from './entry-banner';

const FILE = 'a'.repeat(32) + '.png';

describe('entry banner', () => {
	it('gives every entry a banner by default and stores nothing for it', () => {
		expect(normalizeBanner(undefined)).toEqual(defaultBanner());
		expect(normalizeBanner(undefined).show).toBe(true);
		expect(compactBanner(defaultBanner())).toBeNull();
	});
	it('stores only what differs and reads it back', () => {
		expect(compactBanner(defaultBanner(FILE))).toEqual({ image: FILE });
		const b = { ...defaultBanner(FILE), height: 'short' as const, focusY: 0, showName: false };
		expect(compactBanner(b)).toEqual({ image: FILE, height: 'short', focusY: 0, showName: false });
		expect(normalizeBanner(compactBanner(b))).toEqual(b);
	});
	it('drops unknown values', () => {
		expect(normalizeBanner({ image: '../../etc/passwd', height: 'huge', focusX: 400, focusY: 'x', show: 'yes' })).toEqual({ ...defaultBanner(), focusX: 100 });
	});
	it('reads a form, where an unticked box is absent', () => {
		const f = new FormData();
		f.set('height', 'tall');
		f.set('focusX', '10');
		expect(bannerFromForm(f, FILE)).toEqual({ image: FILE, show: false, height: 'tall', focusX: 10, focusY: 50, showName: false });
	});
});
