import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createSeed } from './seed';
import { __setData, db } from './store';
import { setEntryFigure } from './entries';
import { normalizeFigure } from '#lib/entry-figure';
import type { LedgerData } from '#lib/types';

let dir: string;
let previous: string | undefined;
beforeAll(() => {
	dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-thumbs-'));
	previous = process.env.UPLOAD_DIR;
	process.env.UPLOAD_DIR = dir;
});
afterAll(() => {
	if (previous === undefined) delete process.env.UPLOAD_DIR;
	else process.env.UPLOAD_DIR = previous;
	fs.rmSync(dir, { recursive: true, force: true });
});

const { allowedWidth, hasUpload, listUploads, savePicture, thumbnail } = await import('./thumbnails');

/** A transparent PNG: a red circle on nothing. */
async function transparentPng(size = 1000) {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 3}" fill="red"/></svg>`;
	return sharp(Buffer.from(svg)).png().toBuffer();
}

describe('entry picture storage', () => {
	it('stores PNG, refuses SVG, junk and damaged files', async () => {
		const png = await transparentPng();
		const ok = await savePicture('c-test', png);
		expect(ok).toHaveProperty('file');
		const file = (ok as { file: string }).file;
		expect(file).toMatch(/^[a-f0-9]{32}\.png$/);
		// the original is kept byte for byte
		expect(fs.readFileSync(path.join(dir, 'c-test', file)).equals(png)).toBe(true);
		expect(hasUpload('c-test', file)).toBe(true);
		expect(listUploads('c-test').map((u) => u.file)).toContain(file);

		expect(await savePicture('c-test', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toHaveProperty('error');
		expect(await savePicture('c-test', Buffer.from('hello world, not an image'))).toHaveProperty('error');
		expect(await savePicture('c-test', png.subarray(0, 200))).toHaveProperty('error');
	});

	it('makes a smaller WebP copy that keeps transparency, once', async () => {
		const png = await transparentPng(1200);
		const { file } = (await savePicture('c-test', png)) as { file: string };
		const small = await thumbnail('c-test', file, png, 320);
		expect(small).not.toBeNull();
		const meta = await sharp(small!).metadata();
		expect(meta.format).toBe('webp');
		expect(meta.width).toBe(320);
		expect(meta.hasAlpha).toBe(true);
		// a corner pixel is still fully transparent
		const { data } = await sharp(small!).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
		expect(data[3]).toBe(0);
		expect(fs.existsSync(path.join(dir, 'c-test', 'thumbs', `${file.split('.')[0]}-320.webp`))).toBe(true);
		// the cached copy is served the next time
		expect((await thumbnail('c-test', file, png, 320))!.equals(small!)).toBe(true);
		// thumbnails never show up as uploads to pick from
		expect(listUploads('c-test').every((u) => !u.file.includes('-'))).toBe(true);
	});

	it('serves the original when it is already small, and only at known widths', async () => {
		const png = await transparentPng(200);
		const { file } = (await savePicture('c-test', png)) as { file: string };
		expect(await thumbnail('c-test', file, png, 320)).toBeNull();
		expect(allowedWidth('320')).toBe(320);
		expect(allowedWidth('321')).toBeNull();
		expect(allowedWidth(null)).toBeNull();
	});
});

describe('entry figure settings on an entry', () => {
	let data: LedgerData;
	beforeEach(() => {
		data = createSeed(Date.parse('2026-12-01T00:00:00Z'));
		__setData(data);
	});
	const camp = () => db().campaigns.find((c) => c.slug === 'ninefold-tide')!;
	const gm = () => db().users.find((u) => u.id === 'u-ines')!;
	const wren = () => db().entries.find((e) => e.id === 'nt-wren')!;

	it('stores a picture with only the settings that differ from the defaults, and removes both', () => {
		const file = 'a'.repeat(32) + '.png';
		expect(setEntryFigure(camp(), gm(), 'nt-wren', { picture: file, figure: normalizeFigure({ layout: 'right', caption: 'At the quay' }, 'character') })).toBeNull();
		expect(wren().picture).toBe(file);
		expect(wren().figure).toEqual({ layout: 'right', caption: 'At the quay' });
		// settings alone keep the picture
		expect(setEntryFigure(camp(), gm(), 'nt-wren', { figure: normalizeFigure({}, 'character') })).toBeNull();
		expect(wren().picture).toBe(file);
		expect(wren().figure).toBeUndefined();
		expect(setEntryFigure(camp(), gm(), 'nt-wren', { picture: null })).toBeNull();
		expect(wren().picture).toBeUndefined();
	});

	it('ignores settings for an entry without a picture', () => {
		setEntryFigure(camp(), gm(), 'nt-wren', { figure: normalizeFigure({ layout: 'right' }, 'character') });
		expect(wren().figure).toBeUndefined();
	});
});
