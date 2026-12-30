import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Campaign, LedgerData, User } from '#lib/types';
import { createBlank } from './instance';
import { CURRENT_VERSION } from './migrations';
import { AGM_ROLE_ID, GM_ROLE_ID } from './auth/roles-upgrade';
import * as store from './store';
import { withPlayerPreview } from './view-mode';
import { validateLedger } from './db/validate';
import { applyChanges, diff, loadLedger, setDataVersion } from './db/ledger';
import { testDb } from './db/pglite.test-helper';
import { CHUNK_BYTES } from './chunked-upload';
import { parseRange } from './file-response';
import {
	canManageRulebooks,
	canViewRulebookFile,
	createRulebook,
	deleteRulebook,
	findRulebook,
	looksLikePdf,
	readPages,
	readRulebookInput,
	receiveChunk,
	rulebookFilePath,
	saveCover,
	updateRulebook,
	visibleRulebooks,
	type RulebookInput
} from './rulebooks';

// The rules library: who may see and change rulebooks and their files, the
// piecewise PDF upload, byte ranges, and that the list survives PostgreSQL.

const uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-rules-'));
process.env.LEDGER_UPLOADS = uploads;
afterAll(() => fs.rmSync(uploads, { recursive: true, force: true }));

let data: LedgerData;
let campaign: Campaign;
const gm: User = {
	id: 'u-gm',
	name: 'Game Master',
	handle: 'gm',
	accountType: 'standard_user',
	roleIds: [GM_ROLE_ID],
	status: 'active'
};
const agm: User = {
	id: 'u-agm',
	name: 'Assistant',
	handle: 'agm',
	accountType: 'standard_user',
	roleIds: [AGM_ROLE_ID],
	status: 'active'
};
const player: User = {
	id: 'u-pat',
	name: 'Pat',
	handle: 'pat',
	accountType: 'standard_user',
	status: 'active'
};
const stranger: User = {
	id: 'u-x',
	name: 'Stranger',
	handle: 'x',
	accountType: 'standard_user',
	status: 'active'
};

const input = (o: Partial<RulebookInput> = {}): RulebookInput => ({
	title: 'Core Rules',
	description: '',
	shelf: '',
	visibility: 'members',
	...o
});

/** A tiny PDF-looking file of n bytes (only the header matters to the store). */
const pdfBytes = (n = 1000, seed = 'a') => {
	const b = Buffer.alloc(n, seed);
	b.write('%PDF-1.7\n');
	return b;
};

async function uploadAll(bytes: Buffer, uploadId = crypto.randomBytes(12).toString('hex')) {
	let r;
	for (let off = 0; off < bytes.length; off += CHUNK_BYTES) {
		r = await receiveChunk(campaign.id, {
			uploadId,
			offset: off,
			total: bytes.length,
			bytes: bytes.subarray(off, off + CHUNK_BYTES)
		});
		if (r.status === 'error') return r;
	}
	return r!;
}

async function addBook(o: Partial<RulebookInput> = {}, seed = 'a') {
	const up = await uploadAll(pdfBytes(1000, seed));
	if (up.status !== 'done') throw new Error('upload failed');
	const r = createRulebook(campaign, gm, input(o), {
		file: up.file,
		pages: 12,
		cover: null
	});
	if ('error' in r) throw new Error(r.error);
	return r.id;
}

beforeEach(() => {
	data = createBlank({
		campaignName: 'The Hollow Coast',
		now: Date.parse('2026-12-04T00:00:00Z')
	});
	campaign = data.campaigns[0];
	data.users.push(gm, agm, player, stranger);
	campaign.members.push({ userId: gm.id, role: 'player' }, { userId: agm.id, role: 'player' }, { userId: player.id, role: 'player' });
	store.__setData(data);
});

describe('who may manage rulebooks', () => {
	it('Game Masters and Assistant Game Masters, not players or outsiders', () => {
		expect(canManageRulebooks(gm, campaign)).toBe(true);
		expect(canManageRulebooks(agm, campaign)).toBe(true);
		expect(canManageRulebooks(player, campaign)).toBe(false);
		expect(canManageRulebooks(stranger, campaign)).toBe(false);
	});
	it('a GM previewing as a player is a player', () => {
		withPlayerPreview([campaign.id], () => expect(canManageRulebooks(gm, campaign)).toBe(false));
	});
});

describe('who may read rulebooks', () => {
	it('players see shared rulebooks only; GMs see all; outsiders none', async () => {
		const open = await addBook({ title: 'Players Handbook' }, 'a');
		const secret = await addBook({ title: 'Monster Manual', visibility: 'gm' }, 'b');
		expect(
			visibleRulebooks(gm, campaign)
				.map((r) => r.id)
				.sort()
		).toEqual([open, secret].sort());
		expect(visibleRulebooks(player, campaign).map((r) => r.id)).toEqual([open]);
		expect(visibleRulebooks(stranger, campaign)).toEqual([]);
		expect(findRulebook(player, campaign, secret)).toBeNull();
		expect(findRulebook(player, campaign, open)?.title).toBe('Players Handbook');
		withPlayerPreview([campaign.id], () => expect(visibleRulebooks(gm, campaign).map((r) => r.id)).toEqual([open]));
	});
	it('files are served only for rulebooks the viewer can see', async () => {
		const secret = await addBook({ visibility: 'gm' }, 'c');
		const file = findRulebook(gm, campaign, secret)!.file;
		expect(canViewRulebookFile(gm, campaign, file)).toBe(true);
		expect(canViewRulebookFile(player, campaign, file)).toBe(false);
		expect(canViewRulebookFile(stranger, campaign, file)).toBe(false);
		expect(canViewRulebookFile(gm, campaign, 'f'.repeat(32) + '.pdf')).toBe(false);
		// making it shared opens the file to players
		updateRulebook(campaign, gm, secret, input({ visibility: 'members' }));
		expect(canViewRulebookFile(player, campaign, file)).toBe(true);
	});
	it('sorts by shelf, then title in natural order', async () => {
		await addBook({ title: 'Book 10', shelf: 'Supplements' }, 'd');
		await addBook({ title: 'Book 2', shelf: 'Supplements' }, 'e');
		await addBook({ title: 'Quickstart' }, 'f');
		expect(visibleRulebooks(player, campaign).map((r) => r.title)).toEqual(['Quickstart', 'Book 2', 'Book 10']);
	});
});

describe('uploading in pieces', () => {
	it('joins pieces into one file named by its content hash', async () => {
		const bytes = pdfBytes(CHUNK_BYTES * 2 + 123);
		const r = await uploadAll(bytes);
		expect(r.status).toBe('done');
		if (r.status !== 'done') return;
		expect(r.file).toBe(crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 32) + '.pdf');
		const stored = rulebookFilePath(campaign.id, r.file)!;
		expect(fs.readFileSync(stored.path).equals(bytes)).toBe(true);
		expect(stored.type).toBe('application/pdf');
	});
	it('refuses files that are not PDFs', async () => {
		const r = await uploadAll(Buffer.from('<html><script>alert(1)</script></html>'));
		expect(r).toMatchObject({ status: 'error', code: 415 });
		expect(looksLikePdf(Buffer.from('junk\n%PDF-1.4'))).toBe(true);
	});
	it('refuses out-of-order pieces, oversize pieces and bad ids', async () => {
		const bytes = pdfBytes(CHUNK_BYTES + 10);
		const id = 'abcdefabcdefabcdef12';
		expect(
			(
				await receiveChunk(campaign.id, {
					uploadId: id,
					offset: 0,
					total: bytes.length,
					bytes: bytes.subarray(0, CHUNK_BYTES)
				})
			).status
		).toBe('partial');
		// a retry of the same piece is fine
		expect(
			(
				await receiveChunk(campaign.id, {
					uploadId: id,
					offset: 0,
					total: bytes.length,
					bytes: bytes.subarray(0, CHUNK_BYTES)
				})
			).status
		).toBe('partial');
		expect(
			await receiveChunk(campaign.id, {
				uploadId: id,
				offset: 5,
				total: bytes.length,
				bytes: bytes.subarray(5, 10)
			})
		).toMatchObject({ status: 'error', code: 409 });
		expect(
			await receiveChunk(campaign.id, {
				uploadId: '../../etc',
				offset: 0,
				total: 10,
				bytes: pdfBytes(10)
			})
		).toMatchObject({ status: 'error', code: 400 });
		expect(
			await receiveChunk(campaign.id, {
				uploadId: id,
				offset: 0,
				total: CHUNK_BYTES + 2,
				bytes: pdfBytes(CHUNK_BYTES + 1)
			})
		).toMatchObject({ status: 'error', code: 400 });
		expect(
			await receiveChunk(campaign.id, {
				uploadId: 'zzzzzzzzzzzzzzzzzz',
				offset: CHUNK_BYTES,
				total: CHUNK_BYTES + 10,
				bytes: Buffer.alloc(10)
			})
		).toMatchObject({ status: 'error', code: 409 });
	});
	it('refuses files over the limit before storing anything', async () => {
		const r = await receiveChunk(campaign.id, {
			uploadId: 'bigbigbigbigbigbig',
			offset: 0,
			total: 300 * 1024 * 1024,
			bytes: pdfBytes(10)
		});
		expect(r).toMatchObject({ status: 'error', code: 413 });
	});
	it('a rulebook needs an uploaded file', () => {
		expect(
			createRulebook(campaign, gm, input(), {
				file: 'a'.repeat(32) + '.pdf',
				pages: 1,
				cover: null
			})
		).toEqual({ error: 'The upload was not found. Try again.' });
		expect(
			createRulebook(campaign, gm, input(), {
				file: '../x.pdf',
				pages: 1,
				cover: null
			})
		).toEqual({ error: 'Upload the PDF first.' });
	});
});

describe('changes', () => {
	it('reads and trims form input', () => {
		const f = new FormData();
		f.set('title', '  Core   Rules ');
		f.set('visibility', 'gm');
		f.set('shelf', 'x'.repeat(100));
		expect(readRulebookInput(f)).toEqual({
			title: 'Core Rules',
			description: '',
			shelf: 'x'.repeat(60),
			visibility: 'gm'
		});
		expect(readRulebookInput(new FormData())).toEqual({
			error: 'Give the rulebook a title.'
		});
		expect(readPages('320')).toBe(320);
		expect(readPages('-1')).toBeNull();
		expect(readPages('abc')).toBeNull();
	});
	it('deleting removes the file unless another rulebook uses it', async () => {
		const a = await addBook({ title: 'A' }, 'g');
		const b = await addBook({ title: 'B' }, 'g'); // same bytes, same file
		const file = findRulebook(gm, campaign, a)!.file;
		expect(deleteRulebook(campaign, a)).toBe(true);
		expect(rulebookFilePath(campaign.id, file)).not.toBeNull();
		expect(deleteRulebook(campaign, b)).toBe(true);
		expect(rulebookFilePath(campaign.id, file)).toBeNull();
		expect(deleteRulebook(campaign, b)).toBe(false);
	});
	it('stores only real JPEG covers', () => {
		expect(saveCover(campaign.id, Buffer.from('not an image'))).toBeNull();
		const jpeg = Buffer.from(
			'/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==',
			'base64'
		);
		const f = saveCover(campaign.id, jpeg);
		expect(f).toMatch(/^[a-f0-9]{32}\.jpg$/);
		expect(rulebookFilePath(campaign.id, f!)?.type).toBe('image/jpeg');
	});
});

describe('byte ranges', () => {
	it('parses the ranges PDF.js asks for', () => {
		expect(parseRange(null, 100)).toBeNull();
		expect(parseRange('bytes=0-9', 100)).toEqual([0, 9]);
		expect(parseRange('bytes=90-', 100)).toEqual([90, 99]);
		expect(parseRange('bytes=-10', 100)).toEqual([90, 99]);
		expect(parseRange('bytes=50-500', 100)).toEqual([50, 99]);
		expect(parseRange('bytes=100-', 100)).toBe('invalid');
		expect(parseRange('bytes=0-1,5-9', 100)).toBeNull();
	});
});

describe('storage', () => {
	it('rulebooks live on the campaign and survive PostgreSQL', async () => {
		await addBook({
			title: 'Players Handbook',
			shelf: 'Core',
			description: 'Everything a player needs.'
		});
		expect(validateLedger(data)).toEqual([]);
		const { db, close } = await testDb();
		try {
			await db.transaction().execute(async (trx) => {
				await applyChanges(trx, diff(data));
				await setDataVersion(trx, CURRENT_VERSION);
			});
			const back = (await loadLedger(db))!.data;
			expect(back.campaigns[0].rulebooks).toEqual(data.campaigns[0].rulebooks);
		} finally {
			await close();
		}
	});
});
