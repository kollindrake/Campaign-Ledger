import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultNotFoundAppearance, normalizeNotFoundAppearance, notFoundHref } from '#lib/not-found-look';
import { memberSceneImage } from '#lib/scene-image';
import { defaultTheme } from '#lib/theme';
import type { LedgerData } from '#lib/types';
import { createSeed } from './seed';
import { __setData } from './store';
import { notFoundAppearance, resetNotFoundAppearance, saveNotFoundAppearance } from './not-found-page';

let data: LedgerData;
const ines = { id: 'u-ines', name: 'Inés Calder', handle: 'ines' };
const GP = 'c-glass-prairie';
const camp = () => data.campaigns.find((c) => c.id === GP)!;

beforeEach(() => {
	data = createSeed(Date.parse('2026-12-01T00:00:00Z'));
	__setData(data);
});
afterEach(() => __setData(null));

describe('404 page settings', () => {
	it('normalises words, button and scene', () => {
		const a = normalizeNotFoundAppearance({ heading: '   ', message: 'x'.repeat(999), buttonLabel: ' Go\n home ', buttonTarget: 'javascript:alert(1)', background: 'custom', cardAlign: 'left' });
		expect(a.heading).toBe('Page not found');
		expect(a.message).toHaveLength(300);
		expect(a.buttonLabel).toBe('Go home');
		expect(a.buttonTarget).toBe('home');
		expect(a.background).toBe('theme'); // custom without an image
		expect(a.cardAlign).toBe('left');
	});
	it('the button only goes to app routes, and to Sign In for non-members', () => {
		expect(notFoundHref('home', 'x', true)).toBe('/c/x');
		expect(notFoundHref('bookmarks', 'x', true)).toBe('/c/x/bookmarks');
		expect(notFoundHref('home', 'x', false)).toBe('/login?next=%2Fc%2Fx');
		expect(notFoundHref('login', 'x', true)).toBe('/login?next=%2Fc%2Fx');
	});
	it('saves and resets', () => {
		expect(notFoundAppearance(camp())).toMatchObject({ saved: false, appearance: defaultNotFoundAppearance() });
		saveNotFoundAppearance(GP, ines, { ...defaultNotFoundAppearance(), heading: 'Lost' });
		expect(notFoundAppearance(camp())).toMatchObject({ saved: true, savedBy: 'Inés Calder', appearance: { heading: 'Lost' } });
		resetNotFoundAppearance(GP);
		expect(camp().notFound).toBeUndefined();
	});
	it('picks the artwork: custom image, the banner as it is now, or none', () => {
		const banner = defaultTheme().banner;
		const cover = camp().cover;
		expect(memberSceneImage({ background: 'theme', image: null }, banner, cover, '/a')).toBeNull();
		expect(memberSceneImage({ background: 'custom', image: 'abcdef0123456789.png' }, banner, cover, '/a')).toBe('/a/abcdef0123456789.png');
		expect(memberSceneImage({ background: 'banner', image: null }, { source: 'none', image: null }, cover, '/a')).toBeNull();
		expect(memberSceneImage({ background: 'banner', image: null }, { source: 'cover', image: null }, cover, '/a')).toMatch(/^data:image\/svg\+xml;/);
		expect(memberSceneImage({ background: 'banner', image: null }, { source: 'upload', image: 'f0f0f0f0f0f0f0f0.webp' }, cover, '/a')).toBe('/a/f0f0f0f0f0f0f0f0.webp');
	});
});
