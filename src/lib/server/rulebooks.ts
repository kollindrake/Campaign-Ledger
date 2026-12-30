import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Campaign, Rulebook, User, Visibility } from '#lib/types';
import { isMember, may } from './access';
import { receiveInto, type Chunk, type ChunkResult } from './chunked-upload';
import { maxUploadBytes } from './env';
import { imageInfo } from './maps/assets';
import { mutate, uploadsDir } from './store';

// The rules library: PDF rulebooks staff upload and members read
// in the app (/c/:campaign/rules). The list lives on the campaign doc
// (campaign.rulebooks), so it needs no table or data version of its own; the
// PDFs live in the upload store under uploads/rulebooks/<campaign id>/,
// named by a hash of their bytes.
//
// Who sees what is decided here and nowhere else:
// - Manage Rules Library uploads, edits and deletes rulebooks and sees every
//   one; View GM-only Content (server-wide) sees every one.
// - Everyone else, and staff previewing as a player, see a rulebook only when
//   it is shared with players (visibility "members"). The public site shows none.
// - A file is served only when a rulebook this viewer can see uses it, so a
//   GM-only rulebook's PDF never reaches a player even if they learn its name.
//
// PDFs arrive in pieces at /c/:campaign/rules/upload (see ./chunked-upload).

/** Largest rulebook: 250 MB, or MAX_UPLOAD_SIZE_MB when that is lower. */
export const MAX_RULEBOOK = 250 * 1024 * 1024;
export const maxRulebookBytes = () => Math.min(MAX_RULEBOOK, maxUploadBytes() ?? MAX_RULEBOOK);
export const MAX_COVER = 2 * 1024 * 1024;
export const MAX_RULEBOOKS = 200;

const PDF_RE = /^[a-f0-9]{32}\.pdf$/;
const COVER_RE = /^[a-f0-9]{32}\.jpg$/;

const nowIso = () => new Date().toISOString();
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

// ---------- access ----------

/** May this viewer upload, edit and delete rulebooks? Manage Rules Library. */
export function canManageRulebooks(viewer: User, campaign: Campaign): boolean {
	return may(viewer, campaign, 'manage_rules');
}

export function canViewRulebook(viewer: User, campaign: Campaign, r: Rulebook): boolean {
	if (!isMember(campaign, viewer)) return false;
	return r.visibility === 'members' || may(viewer, campaign, 'manage_rules') || may(viewer, campaign, 'view_hidden');
}

export function rulebooksOf(campaign: Campaign): Rulebook[] {
	return campaign.rulebooks ?? [];
}

/** The rulebooks this viewer may see, by shelf then title. */
export function visibleRulebooks(viewer: User, campaign: Campaign): Rulebook[] {
	return rulebooksOf(campaign)
		.filter((r) => canViewRulebook(viewer, campaign, r))
		.sort(
			(a, b) =>
				a.shelf.localeCompare(b.shelf, undefined, { sensitivity: 'base' }) ||
				a.title.localeCompare(b.title, undefined, {
					numeric: true,
					sensitivity: 'base'
				})
		);
}

export function findRulebook(viewer: User, campaign: Campaign, id: string): Rulebook | null {
	const r = rulebooksOf(campaign).find((x) => x.id === id);
	return r && canViewRulebook(viewer, campaign, r) ? r : null;
}

/** Is this stored file (PDF or cover) used by a rulebook the viewer can see? Decides whether it is served. */
export function canViewRulebookFile(viewer: User, campaign: Campaign, file: string): boolean {
	return rulebooksOf(campaign).some((r) => (r.file === file || r.cover === file) && canViewRulebook(viewer, campaign, r));
}

// ---------- the file store ----------

const campaignDir = (campaignId: string) => path.join(uploadsDir(), 'rulebooks', campaignId.replace(/[^a-z0-9_-]/gi, ''));

export const isRulebookFileName = (v: unknown): v is string => typeof v === 'string' && PDF_RE.test(v);

/** Path of a stored rulebook PDF or cover, or null for a name that isn't one (or a file that's gone). */
export function rulebookFilePath(campaignId: string, file: string): { path: string; type: string; size: number } | null {
	const type = PDF_RE.test(file) ? 'application/pdf' : COVER_RE.test(file) ? 'image/jpeg' : null;
	if (!type) return null;
	const p = path.join(campaignDir(campaignId), file);
	try {
		const st = fs.statSync(p);
		return st.isFile() ? { path: p, type, size: st.size } : null;
	} catch {
		return null;
	}
}

/** Does it start like a PDF? The header may follow up to 1 KB of junk, as readers allow. */
export function looksLikePdf(head: Buffer): boolean {
	return head.subarray(0, 1024).includes(Buffer.from('%PDF-'));
}

/** Take one piece of a PDF upload; the first must start like a PDF (see ./chunked-upload). */
export function receiveChunk(campaignId: string, input: Chunk): Promise<ChunkResult> {
	const max = maxRulebookBytes();
	return receiveInto(
		{
			dir: campaignDir(campaignId),
			max,
			empty: 'Choose a PDF file.',
			tooLarge: `PDFs can be up to ${Math.round(max / 1024 / 1024)} MB.`,
			kind: (head) => (looksLikePdf(head) ? { ext: 'pdf' } : { error: 'That file isn’t a PDF.' })
		},
		input
	);
}

/** Store the first-page picture the browser drew. Returns its file name, or null when it isn't a usable JPEG. */
export function saveCover(campaignId: string, bytes: Buffer): string | null {
	if (!bytes.length || bytes.length > MAX_COVER) return null;
	const info = imageInfo(bytes);
	if (!info || info.ext !== 'jpg') return null;
	const file = `${crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 32)}.jpg`;
	const dir = campaignDir(campaignId);
	fs.mkdirSync(dir, { recursive: true });
	const target = path.join(dir, file);
	if (!fs.existsSync(target)) {
		const tmp = `${target}.${process.pid}.tmp`;
		fs.writeFileSync(tmp, bytes);
		fs.renameSync(tmp, target);
	}
	return file;
}

/** Remove stored files no rulebook of the campaign uses any more. */
function dropUnused(campaign: Campaign, files: (string | null)[]) {
	const used = new Set(rulebooksOf(campaign).flatMap((r) => [r.file, r.cover]));
	for (const f of files) {
		if (!f || used.has(f) || !(PDF_RE.test(f) || COVER_RE.test(f))) continue;
		fs.rmSync(path.join(campaignDir(campaign.id), f), { force: true });
	}
}

// ---------- changes ----------

export interface RulebookInput {
	title: string;
	description: string;
	shelf: string;
	visibility: Visibility;
}

/** Title, description, shelf and visibility from a form. */
export function readRulebookInput(form: FormData): RulebookInput | { error: string } {
	const title = text(form.get('title'), 120);
	if (!title) return { error: 'Give the rulebook a title.' };
	return {
		title,
		description: text(form.get('description'), 400),
		shelf: text(form.get('shelf'), 60),
		visibility: form.get('visibility') === 'gm' ? 'gm' : 'members'
	};
}

/** Add a rulebook for a PDF already received through receiveChunk. */
export function createRulebook(campaign: Campaign, viewer: User, input: RulebookInput, upload: { file: string; pages: number | null; cover: string | null }): { id: string } | { error: string } {
	if (!isRulebookFileName(upload.file)) return { error: 'Upload the PDF first.' };
	const stored = rulebookFilePath(campaign.id, upload.file);
	if (!stored) return { error: 'The upload was not found. Try again.' };
	if (rulebooksOf(campaign).length >= MAX_RULEBOOKS) return { error: `A campaign can hold up to ${MAX_RULEBOOKS} rulebooks.` };
	const id = `rule-${crypto.randomUUID().slice(0, 8)}`;
	const now = nowIso();
	mutate((d) => {
		const c = d.campaigns.find((x) => x.id === campaign.id)!;
		c.rulebooks = [
			...(c.rulebooks ?? []),
			{
				id,
				...input,
				file: upload.file,
				bytes: stored.size,
				pages: upload.pages,
				cover: upload.cover,
				createdAt: now,
				updatedAt: now,
				updatedBy: viewer.id
			}
		];
	});
	return { id };
}

export function updateRulebook(campaign: Campaign, viewer: User, id: string, input: RulebookInput): boolean {
	return mutate((d) => {
		const c = d.campaigns.find((x) => x.id === campaign.id)!;
		const r = (c.rulebooks ?? []).find((x) => x.id === id);
		if (!r) return false;
		Object.assign(r, input, { updatedAt: nowIso(), updatedBy: viewer.id });
		return true;
	});
}

export function deleteRulebook(campaign: Campaign, id: string): boolean {
	let gone: Rulebook | null = null;
	const c = mutate((d) => {
		const c = d.campaigns.find((x) => x.id === campaign.id)!;
		gone = (c.rulebooks ?? []).find((x) => x.id === id) ?? null;
		if (gone) c.rulebooks = (c.rulebooks ?? []).filter((x) => x.id !== id);
		return c;
	});
	if (!gone) return false;
	const g = gone as Rulebook;
	dropUnused(c, [g.file, g.cover]);
	return true;
}

/** The page count the browser reported, when it is a sensible number. */
export function readPages(v: FormDataEntryValue | null): number | null {
	const n = typeof v === 'string' ? Number(v) : NaN;
	return Number.isInteger(n) && n > 0 && n < 100_000 ? n : null;
}

/** A rulebook as the library and viewer pages show it. */
export function rulebookView(campaign: Campaign, r: Rulebook) {
	const base = `/c/${campaign.slug}/rules`;
	return {
		id: r.id,
		title: r.title,
		description: r.description,
		shelf: r.shelf,
		pages: r.pages,
		bytes: r.bytes,
		gmOnly: r.visibility === 'gm',
		visibility: r.visibility,
		updatedAt: r.updatedAt,
		fileUrl: `${base}/file/${r.file}`,
		coverUrl: r.cover ? `${base}/file/${r.cover}` : null
	};
}
export type RulebookView = ReturnType<typeof rulebookView>;
