import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { BlockNode, LedgerData } from '#lib/types';
import { mediaKind, pickedKind } from '#lib/media';
import { doc, normalizeDoc, toMarkdown } from '#lib/richtext';
import { infoboxToMarkdown, parseInfobox } from '#lib/infobox';
import { findPicture } from '#lib/text-picture';
import { CHUNK_BYTES } from './chunked-upload';
import { canLoadUpload } from './entry-images';
import { fileResponse } from './file-response';
import { findMedia, mediaExtension, receiveMedia } from './media';
import { isPublicFile } from './public-site';
import { createSeed } from './seed';
import { __setData } from './store';

// Video and audio in entry text: what is accepted, how it is stored and
// streamed, and that a file is as private as the text it is in.

const uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-media-'));
process.env.LEDGER_UPLOADS = uploads;
afterAll(() => fs.rmSync(uploads, { recursive: true, force: true }));

const VIDEO = 'a'.repeat(32) + '.mp4';
const SONG = 'b'.repeat(32) + '.mp3';
const HIDDEN = 'c'.repeat(32) + '.webm';
const mp4 = (size = 64, brand = 'isom') => {
	const b = Buffer.alloc(size, 7);
	b.write('\0\0\0\x20ftyp' + brand, 0, 'latin1');
	return b;
};

let data: LedgerData;
const user = (id: string) => data.users.find((u) => u.id === id)!;
const entry = (id: string) => data.entries.find((e) => e.id === id)!;
const camp = () => data.campaigns.find((c) => c.slug === 'ninefold-tide')!;
const node = (src: string): BlockNode => ({ type: 'media', attrs: { src, alt: 'x' } });

beforeEach(() => {
	data = createSeed(Date.parse('2026-12-01T00:00:00Z'));
	__setData(data);
});

describe('video and audio in text', () => {
	const line = `![The storm](${VIDEO} "At sea"){wide}`;
	it('reads and writes a line, and tells it from a picture', () => {
		const d = doc(`One.\n\n${line}\n\n![Song](${SONG})`);
		expect(d.content.map((b) => b.type)).toEqual(['paragraph', 'media', 'media']);
		expect(toMarkdown(d)).toBe(`One.\n\n${line}\n\n![Song](${SONG})`);
		expect(normalizeDoc(JSON.parse(JSON.stringify(d)))).toEqual(d);
		expect(findPicture(line, 3)).toBeNull();
		expect(findPicture(line, 3, 'audio')).toBeNull();
		expect(findPicture(line, 3, 'video')?.image).toEqual({ src: VIDEO, alt: 'The storm', caption: 'At sea', align: 'wide' });
	});
	it('shows only uploads, never another address', () => {
		expect(doc('![x](https://example.com/a.mp4)').content[0].type).toBe('paragraph');
		expect(normalizeDoc({ type: 'doc', content: [node('https://example.com/a.mp4'), node('a'.repeat(32) + '.png')] }).content).toEqual([]);
	});
	it('survives the infobox form', () => {
		const md = `:::infobox Box\n${line}\n\n| A | B |\n:::`;
		expect(doc(infoboxToMarkdown(parseInfobox(md)!))).toEqual(doc(md));
	});
	it('names kinds', () => {
		expect([mediaKind(VIDEO), mediaKind(SONG), mediaKind('x.mp4'), mediaKind('a'.repeat(32) + '.png')]).toEqual(['video', 'audio', null, null]);
		expect([pickedKind({ name: 'a.MOV', type: '' }), pickedKind({ name: 'a', type: 'audio/x-m4a' }), pickedKind({ name: 'a.pdf', type: 'application/pdf' })]).toEqual(['video', 'audio', null]);
	});
});

describe('uploads', () => {
	it('goes by the bytes, not the name', () => {
		const b = (s: string) => Buffer.from(s, 'latin1');
		expect(mediaExtension(mp4(), 'video')).toBe('mp4');
		expect(mediaExtension(mp4(64, 'qt  '), 'video')).toBe('mp4');
		expect(mediaExtension(mp4(), 'audio')).toBe('m4a');
		expect(mediaExtension(mp4(64, 'M4A '), 'video')).toBe('m4a');
		expect(mediaExtension(mp4(64, 'heic'), 'video')).toBeNull();
		expect(mediaExtension(b('\x1a\x45\xdf\xa3....B\x82\x84webm'), 'video')).toBe('webm');
		expect(mediaExtension(b('\x1a\x45\xdf\xa3....B\x82\x84webm'), 'audio')).toBe('weba');
		expect(mediaExtension(b('\x1a\x45\xdf\xa3....B\x82\x88matroska'), 'video')).toBeNull();
		expect(mediaExtension(b('OggS......OpusHead'), 'audio')).toBe('ogg');
		expect(mediaExtension(b('OggS......\x80theora'), 'video')).toBeNull();
		expect(mediaExtension(b('RIFF....WAVEfmt '), 'audio')).toBe('wav');
		expect(mediaExtension(b('RIFF....WEBPVP8 '), 'audio')).toBeNull();
		expect(mediaExtension(b('fLaC'), 'audio')).toBe('flac');
		expect(mediaExtension(b('ID3\x04'), 'audio')).toBe('mp3');
		expect(mediaExtension(b('\xff\xfb\x90\x00'), 'audio')).toBe('mp3');
		expect(mediaExtension(b('\xff\xd8\xff\xe0'), 'audio')).toBeNull();
		expect(mediaExtension(b('<html><script>'), 'video')).toBeNull();
		expect(mediaExtension(b(''), 'video')).toBeNull();
	});
	it('stores a file sent in pieces and streams ranges of it', async () => {
		const bytes = mp4(CHUNK_BYTES + 1000);
		const send = (offset: number) => receiveMedia(camp().id, 'video', { uploadId: 'abcdefghij0123456789', offset, total: bytes.length, bytes: bytes.subarray(offset, offset + CHUNK_BYTES) });
		expect(await send(0)).toEqual({ status: 'partial', received: CHUNK_BYTES });
		const r = await send(CHUNK_BYTES);
		if (r.status !== 'done') throw new Error('not stored');
		expect(r.file).toMatch(/^[a-f0-9]{32}\.mp4$/);
		const found = findMedia(data, camp(), r.file)!;
		expect([found.type, found.size]).toEqual(['video/mp4', bytes.length]);
		const part = fileResponse(new Request('http://x/', { headers: { range: 'bytes=4-11' } }), found, {});
		expect([part.status, part.headers.get('content-range'), await part.text()]).toEqual([206, `bytes 4-11/${bytes.length}`, 'ftypisom']);
		expect(fileResponse(new Request('http://x/', { headers: { range: `bytes=${bytes.length}-` } }), found, {}).status).toBe(416);
		expect(findMedia(data, camp(), '../' + r.file)).toBeNull();
	});
	it('refuses other files and ones over the limit', async () => {
		const send = (bytes: Buffer, total = bytes.length) => receiveMedia(camp().id, 'video', { uploadId: 'abcdefghij0123456789', offset: 0, total, bytes });
		expect(await send(Buffer.from('<html>'))).toMatchObject({ status: 'error', code: 415 });
		expect(await send(mp4(), 251 * 1024 * 1024)).toMatchObject({ status: 'error', code: 413 });
	});
});

describe('who can load them', () => {
	it('follows the text they are in', () => {
		const wren = entry('nt-wren');
		wren.body = { type: 'doc', content: [node(VIDEO), { type: 'secret', content: [node(SONG)] }] };
		entry('nt-vault').body = { type: 'doc', content: [node(HIDDEN)] };
		__setData(data);
		const can = (id: string) => [VIDEO, SONG, HIDDEN].map((f) => canLoadUpload(data, user(id), camp(), f));
		expect(can('u-ines')).toEqual([true, true, true]);
		expect(can('u-dana')).toEqual([true, false, false]);
	});
	it('reaches the public site only from a published entry, outside secrets', () => {
		const c = camp();
		const wren = entry('nt-wren');
		wren.body = { type: 'doc', content: [node(VIDEO), { type: 'secret', content: [node(SONG)] }] };
		__setData(data);
		expect(isPublicFile(data, c, VIDEO)).toBe(false);
		wren.published = { at: '2026-12-01T00:00:00Z', by: 'u-ines' };
		__setData(data);
		expect([VIDEO, SONG].map((f) => isPublicFile(data, c, f))).toEqual([true, false]);
	});
});
