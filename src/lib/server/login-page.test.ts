import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultTheme } from '#lib/theme';
import { defaultLoginAppearance, normalizeLoginAppearance, overlayCss } from '#lib/login-look';
import type { Campaign, LedgerData } from '#lib/types';
import { createSeed } from './seed';
import { __setData, uploadsDir } from './store';
import { publish, saveBannerUpload } from './themes';
import { approvedLoginAsset, loginAppearance, publicLoginLook, readLoginAsset, resetLoginAppearance, saveLoginAppearance } from './login-page';

let data: LedgerData;
const ines = { id: 'u-ines', name: 'Inés Calder', handle: 'ines' };
const GP = 'c-glass-prairie';
const camp = (): Campaign => data.campaigns.find((c) => c.id === GP)!;
// a 1×1 PNG, different bytes per call so each upload gets its own name
let n = 0;
const png = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(`login-test-${n++}-${Math.random()}`)]);
const upload = () => {
	const r = saveBannerUpload(GP, png());
	if ('error' in r) throw new Error(r.error);
	return r.file;
};

beforeEach(() => {
	data = createSeed(Date.parse('2026-12-01T00:00:00Z'));
	__setData(data);
});
afterEach(() => __setData(null));

describe('login appearance settings', () => {
	it('normalises anything into safe settings', () => {
		expect(normalizeLoginAppearance(null)).toEqual(defaultLoginAppearance());
		const a = normalizeLoginAppearance({ background: 'custom', image: '../../etc/passwd', overlayColor: 'red;}', overlayOpacity: 500, focusX: -4, cardAlign: 'top', overlayAngle: 13 });
		expect(a.background).toBe('theme'); // custom without a valid image
		expect(a.image).toBeNull();
		expect(a.overlayColor).toBe('#0b0d12');
		expect(a.overlayOpacity).toBe(95);
		expect(a.focusX).toBe(0);
		expect(a.cardAlign).toBe('center');
		expect(a.overlayAngle).toBe(180);
	});
	it('builds each overlay', () => {
		const base = { overlayColor: '#000000', overlayOpacity: 50, overlayAngle: 90 };
		expect(overlayCss({ ...base, overlay: 'none' })).toBe('none');
		expect(overlayCss({ ...base, overlay: 'solid' })).toBe('rgba(0, 0, 0, 0.5)');
		expect(overlayCss({ ...base, overlay: 'linear' })).toBe('linear-gradient(90deg, rgba(0, 0, 0, 0.175), rgba(0, 0, 0, 0.5))');
		expect(overlayCss({ ...base, overlay: 'radial' })).toContain('radial-gradient(ellipse at center');
	});
	it('without saved settings, /login keeps the built-in look and serves no uploads', () => {
		expect(loginAppearance(camp()).saved).toBe(false);
		const look = publicLoginLook(data, camp());
		expect(look).toEqual({ appearance: defaultLoginAppearance(), imageUrl: null, logoUrl: null, name: camp().name });
		const file = upload();
		expect(approvedLoginAsset(data, camp(), file)).toBe(false);
	});
	it('saves, then resets to the built-in look', () => {
		saveLoginAppearance(GP, ines, { ...defaultLoginAppearance(), cardAlign: 'right', surface: 'translucent' });
		expect(loginAppearance(camp())).toMatchObject({ saved: true, savedBy: 'Inés Calder', appearance: { cardAlign: 'right', surface: 'translucent' } });
		resetLoginAppearance(GP);
		expect(camp().login).toBeUndefined();
		expect(loginAppearance(camp()).saved).toBe(false);
	});
	it('a custom image is served before sign-in only while it is the saved background', () => {
		const file = upload();
		const other = upload();
		saveLoginAppearance(GP, ines, { ...defaultLoginAppearance(), background: 'custom', image: file });
		const look = publicLoginLook(data, camp());
		expect(look.imageUrl).toBe(`/login/art/${file}`);
		expect(look.appearance.image).toBeNull(); // only the URL goes to the page
		expect(readLoginAsset(data, camp(), file)?.type).toBe('image/png');
		expect(readLoginAsset(data, camp(), other)).toBeNull();
		saveLoginAppearance(GP, ines, { ...defaultLoginAppearance(), background: 'theme', image: file });
		expect(readLoginAsset(data, camp(), file)).toBeNull();
	});
	it('a missing custom image falls back to the theme background', () => {
		const file = upload();
		saveLoginAppearance(GP, ines, { ...defaultLoginAppearance(), background: 'custom', image: file });
		fs.rmSync(path.join(uploadsDir(), GP, file));
		expect(publicLoginLook(data, camp()).imageUrl).toBeNull();
		expect(readLoginAsset(data, camp(), file)).toBeNull();
	});
	it('the campaign banner source follows the published banner', () => {
		saveLoginAppearance(GP, ines, { ...defaultLoginAppearance(), background: 'banner' });
		// banner off: theme background
		publish(GP, ines, { ...defaultTheme(), banner: { ...defaultTheme().banner, source: 'none' } });
		expect(publicLoginLook(data, camp()).imageUrl).toBeNull();
		// generated cover art: inline, nothing to serve
		publish(GP, ines, { ...defaultTheme(), banner: { ...defaultTheme().banner, source: 'cover' } });
		expect(publicLoginLook(data, camp()).imageUrl).toMatch(/^data:image\/svg\+xml;/);
		// an uploaded banner, then a new one: the login page follows
		const first = upload();
		publish(GP, ines, { ...defaultTheme(), banner: { ...defaultTheme().banner, source: 'upload', image: first } });
		expect(publicLoginLook(data, camp()).imageUrl).toBe(`/login/art/${first}`);
		const second = upload();
		publish(GP, ines, { ...defaultTheme(), banner: { ...defaultTheme().banner, source: 'upload', image: second } });
		expect(publicLoginLook(data, camp()).imageUrl).toBe(`/login/art/${second}`);
		expect(approvedLoginAsset(data, camp(), first)).toBe(false);
		expect(approvedLoginAsset(data, camp(), second)).toBe(true);
	});
	it('shows the campaign logo only when saved settings ask for it', () => {
		const logo = upload();
		publish(GP, ines, { ...defaultTheme(), banner: { ...defaultTheme().banner, logo } });
		expect(publicLoginLook(data, camp()).logoUrl).toBeNull(); // built-in look: Ledger mark
		saveLoginAppearance(GP, ines, defaultLoginAppearance());
		expect(publicLoginLook(data, camp()).logoUrl).toBe(`/login/art/${logo}`);
		expect(approvedLoginAsset(data, camp(), logo)).toBe(true);
		saveLoginAppearance(GP, ines, { ...defaultLoginAppearance(), showLogo: false });
		expect(publicLoginLook(data, camp()).logoUrl).toBeNull();
		expect(approvedLoginAsset(data, camp(), logo)).toBe(false);
	});
});
