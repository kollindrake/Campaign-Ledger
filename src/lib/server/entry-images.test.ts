import { beforeEach, describe, expect, it } from 'vitest';
import { canLoadUpload, everyoneCanLoad, imagesOf } from './entry-images';
import { createSeed } from './seed';
import { __setData } from './store';
import type { BlockNode, LedgerData } from '#lib/types';

let data: LedgerData;
const user = (id: string) => data.users.find((u) => u.id === id)!;
const camp = (slug: string) => data.campaigns.find((c) => c.slug === slug)!;
const entry = (id: string) => data.entries.find((e) => e.id === id)!;
const img = (src: string): BlockNode => ({ type: 'image', attrs: { src, alt: 'x' } });

const OPEN = 'a'.repeat(32) + '.png';
const SECRET = 'b'.repeat(32) + '.webp';
const HIDDEN = 'c'.repeat(32) + '.jpg';
const PICTURE = 'd'.repeat(32) + '.png';
const BANNER = 'e'.repeat(32) + '.png';
const LOOSE = 'f'.repeat(32) + '.gif';

beforeEach(() => {
	data = createSeed(Date.parse('2026-12-01T00:00:00Z'));
	const wren = entry('nt-wren');
	wren.picture = PICTURE;
	wren.body = {
		type: 'doc',
		content: [
			...wren.body.content,
			{ type: 'columns', content: [{ type: 'column', content: [{ type: 'bulletList', content: [{ type: 'listItem', content: [img(OPEN)] }] }] }] },
			{ type: 'secret', content: [img(SECRET)] }
		]
	};
	const vault = entry('nt-vault');
	vault.body = { type: 'doc', content: [img(HIDDEN), img(BANNER)] };
	(camp('ninefold-tide') as unknown as Record<string, unknown>).testBanner = BANNER;
	__setData(data);
});

describe('entry images', () => {
	it('finds pictures and images at any depth, marking secret-only ones', () => {
		const found = imagesOf(entry('nt-wren'));
		expect(found.get(PICTURE)).toBe(false);
		expect(found.get(OPEN)).toBe(false);
		expect(found.get(SECRET)).toBe(true);
	});

	it('keeps the banner of a GM-only entry from players', () => {
		const c = camp('ninefold-tide');
		const file = '1'.repeat(32) + '.jpg';
		entry('nt-vault').banner = { image: file };
		__setData(data);
		expect(imagesOf(entry('nt-vault')).get(file)).toBe(false);
		expect(canLoadUpload(data, user('u-ines'), c, file)).toBe(true);
		expect(canLoadUpload(data, user('u-dana'), c, file)).toBe(false);
	});

	it('lets the GM load every upload', () => {
		const c = camp('ninefold-tide');
		for (const f of [OPEN, SECRET, HIDDEN, PICTURE, LOOSE]) expect(canLoadUpload(data, user('u-ines'), c, f)).toBe(true);
	});

	it('gives players only images of entries they can read, outside GM secrets', () => {
		const c = camp('ninefold-tide');
		const dana = user('u-dana');
		expect(entry('nt-vault').visibility).toBe('gm');
		expect(canLoadUpload(data, dana, c, OPEN)).toBe(true);
		expect(canLoadUpload(data, dana, c, PICTURE)).toBe(true);
		expect(canLoadUpload(data, dana, c, SECRET)).toBe(false);
		expect(canLoadUpload(data, dana, c, HIDDEN)).toBe(false);
	});

	it('keeps settings images and images no entry uses open to members', () => {
		const c = camp('ninefold-tide');
		expect(canLoadUpload(data, user('u-dana'), c, BANNER)).toBe(true);
		expect(canLoadUpload(data, user('u-dana'), c, LOOSE)).toBe(true);
	});

	it('offers for the whole campaign only images every member can load', () => {
		const c = camp('ninefold-tide');
		for (const f of [BANNER, LOOSE, PICTURE, OPEN]) expect(everyoneCanLoad(data, c, f)).toBe(true);
		for (const f of [SECRET, HIDDEN]) expect(everyoneCanLoad(data, c, f)).toBe(false);
	});

	it('refuses everything to non-members', () => {
		expect(canLoadUpload(data, user('u-sam'), camp('ninefold-tide'), LOOSE)).toBe(false);
	});
});
