import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	AVATAR_PALETTES,
	AVATAR_STYLES,
	avatarSvg,
	cyrb128,
	defaultAvatarPrefs,
	normalizeAvatarPrefs,
	seededRandom,
	type AvatarPrefs
} from '#lib/avatar/generate';
import type { LedgerData, User } from '#lib/types';
import { CURRENT_VERSION, migrate } from './migrations';
import { createSeed } from './seed';
import { avatarFor, avatarSrc, avatarsUpgrade, readAvatarImage, releaseAvatarImage, saveAvatarImage } from './avatars';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a9f00000000049454e44ae426082', 'hex');

describe('avatar generator', () => {
	it('uses a real hash: anagrams and near ids get different seeds', () => {
		expect(cyrb128('ab')).not.toEqual(cyrb128('ba'));
		expect(cyrb128('u-1')[0]).not.toBe(cyrb128('u-2')[0]);
		const a = seededRandom('x');
		const b = seededRandom('x');
		expect([a(), a(), a()]).toEqual([b(), b(), b()]);
	});

	it('is deterministic per account and differs between accounts', () => {
		const p = defaultAvatarPrefs('u-ines');
		expect(defaultAvatarPrefs('u-ines')).toEqual(p);
		const one = avatarSvg({ seed: 'u-ines', name: 'Inés Calder', prefs: p });
		expect(avatarSvg({ seed: 'u-ines', name: 'Inés Calder', prefs: p })).toBe(one);
		expect(avatarSvg({ seed: 'u-mira', name: 'Inés Calder', prefs: p })).not.toBe(one);
		// a new variant (Randomize) changes the picture
		expect(avatarSvg({ seed: 'u-ines', name: 'Inés Calder', prefs: { ...p, variant: 7 } })).not.toBe(one);
	});

	it('spreads default styles and palettes across accounts', () => {
		const ids = Array.from({ length: 200 }, (_, i) => `u-${i}`);
		expect(new Set(ids.map((id) => defaultAvatarPrefs(id).style)).size).toBe(AVATAR_STYLES.length);
		expect(new Set(ids.map((id) => defaultAvatarPrefs(id).palette)).size).toBe(AVATAR_PALETTES.length);
	});

	it('draws every style with every palette as well-formed SVG', () => {
		for (const s of AVATAR_STYLES)
			for (const p of AVATAR_PALETTES) {
				const prefs: AvatarPrefs = { ...defaultAvatarPrefs('u-x'), style: s.id, palette: p.id, showInitials: true, color: '#123456' };
				const svg = avatarSvg({ seed: 'u-x', name: 'Ada Lovelace', prefs });
				expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
				expect(svg.endsWith('</svg>')).toBe(true);
				expect(svg).not.toMatch(/NaN|undefined|Infinity/);
				expect(svg).toContain('>AL</text>');
			}
	});

	it('escapes names and cleans stored or submitted preferences', () => {
		const svg = avatarSvg({ seed: 'u-x', name: '<script>"x"</script>', prefs: { ...defaultAvatarPrefs('u-x'), style: 'monogram' } });
		expect(svg).not.toContain('<script>');
		const n = normalizeAvatarPrefs({ style: 'evil', palette: 'nope', color: 'red;x', initials: '<b>abcd', showInitials: 'yes', variant: -3 }, 'u-x');
		const d = defaultAvatarPrefs('u-x');
		expect(n).toEqual({ ...d, initials: 'BAB' });
		expect(normalizeAvatarPrefs({ color: '#AABBCC', initials: 'kd', showInitials: true, variant: 5 }, 'u-x')).toMatchObject({ color: '#aabbcc', initials: 'KD', showInitials: true, variant: 5 });
	});
});

describe('stored avatars', () => {
	let dir: string;
	const prev = process.env.LEDGER_UPLOADS;
	beforeAll(() => {
		dir = fs.mkdtempSync(path.join(os.tmpdir(), 'avatars-'));
		process.env.LEDGER_UPLOADS = dir;
	});
	afterAll(() => {
		if (prev === undefined) delete process.env.LEDGER_UPLOADS;
		else process.env.LEDGER_UPLOADS = prev;
		fs.rmSync(dir, { recursive: true, force: true });
	});

	it('data version 12 gives every existing account its default avatar and keeps chosen ones', () => {
		const chosen = { ...defaultAvatarPrefs('u-b'), style: 'cosmic', image: null };
		const up = avatarsUpgrade({ version: 11, users: [{ id: 'u-a', name: 'A', handle: 'a' }, { id: 'u-b', name: 'B', handle: 'b', avatar: chosen }] });
		expect(up.version).toBe(12);
		expect(up.users[0].avatar).toEqual({ ...defaultAvatarPrefs('u-a'), image: null });
		expect(up.users[1].avatar).toBe(chosen);
		// later versions (13: world maps) build on it
		expect(CURRENT_VERSION).toBeGreaterThanOrEqual(12);
	});

	it('the demo seed and migrated data have avatars on every account', () => {
		const seed = createSeed(Date.parse('2026-12-01T00:00:00Z'));
		expect(seed.users.every((u) => u.avatar)).toBe(true);
		const back = migrate({ ...JSON.parse(JSON.stringify(seed)), version: 11, users: seed.users.map(({ avatar: _a, ...u }) => u) })!;
		expect(back.data.users.every((u) => u.avatar?.style)).toBe(true);
	});

	it('accepts real images only, by their bytes, and serves them back', () => {
		expect(saveAvatarImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toEqual({ error: 'Use a PNG, JPEG, WebP or GIF image.' });
		expect(saveAvatarImage(Buffer.alloc(0))).toEqual({ error: 'Choose an image file.' });
		expect(saveAvatarImage(Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]))).toEqual({ error: 'Profile images can be up to 2 MB.' });
		const res = saveAvatarImage(PNG);
		expect('file' in res && res.file).toMatch(/^[a-f0-9]{32}\.png$/);
		const file = (res as { file: string }).file;
		expect(readAvatarImage(file)?.type).toBe('image/png');
		expect(readAvatarImage('../ledger.json')).toBeNull();

		// shared files stay while any account uses them
		const data = { users: [{ id: 'u-a', name: 'A', handle: 'a', avatar: { ...defaultAvatarPrefs('u-a'), image: file } }] } as unknown as LedgerData;
		releaseAvatarImage(data, file);
		expect(readAvatarImage(file)).not.toBeNull();
		data.users = [];
		releaseAvatarImage(data, file);
		expect(readAvatarImage(file)).toBeNull();
	});

	it('links to the upload, else to generated art that changes URL when the preferences do', () => {
		const u: User = { id: 'u-a', name: 'Ada', handle: 'ada', avatar: { ...defaultAvatarPrefs('u-a'), image: null } };
		const before = avatarSrc(u);
		expect(before).toMatch(/^\/avatars\/u\/u-a\.svg\?v=[a-z0-9]+$/);
		u.avatar = { ...u.avatar!, variant: 3 };
		expect(avatarSrc(u)).not.toBe(before);
		u.avatar = { ...u.avatar!, image: 'a'.repeat(32) + '.png' };
		expect(avatarSrc(u)).toBe(`/avatars/img/${'a'.repeat(32)}.png`);
		const data = { users: [u] } as unknown as LedgerData;
		expect(avatarFor(data, 'u-gone', 'Old Name')).toMatchObject({ id: 'u-gone', name: 'Old Name' });
		expect(avatarFor(data, 'u-gone', 'Old Name').src).toContain('name=Old%20Name');
	});
});
