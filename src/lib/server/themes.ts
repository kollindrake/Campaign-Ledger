import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defaultTheme, normalizeTheme, themeStylesheet } from '#lib/theme';
import { scopeCustomCss } from '#lib/theme-css';
import type { Campaign, CampaignTheme, LedgerData, SavedTheme, Theme, User } from '#lib/types';
import { mutate, uploadsDir } from './store';
import { readIcoDirectory } from './images/ico';

// Per-campaign themes: one published version, earlier published versions for
// recovery, and one private draft per editor. A campaign with no stored theme
// uses the Ledger default, which renders exactly like the pre-theme dashboard.

export const HISTORY_LIMIT = 10;

function row(data: LedgerData, campaignId: string): CampaignTheme | undefined {
	return data.themes.find((t) => t.campaignId === campaignId);
}

function ensureRow(data: LedgerData, campaignId: string): CampaignTheme {
	let r = row(data, campaignId);
	if (!r) {
		r = { campaignId, published: null, history: [], drafts: [] };
		data.themes.push(r);
	}
	return r;
}

export function publishedTheme(data: LedgerData, campaignId: string): Theme {
	const p = row(data, campaignId)?.published;
	return p ? normalizeTheme(p.theme) : defaultTheme();
}

export function draftFor(data: LedgerData, campaignId: string, userId: string): Theme | null {
	const d = row(data, campaignId)?.drafts.find((x) => x.userId === userId);
	return d ? normalizeTheme(d.theme) : null;
}

/** What the editor needs: the draft (or the published theme to start from) and the history. */
export function editorState(data: LedgerData, campaignId: string, userId: string) {
	const r = row(data, campaignId);
	const draft = draftFor(data, campaignId, userId);
	const published = publishedTheme(data, campaignId);
	return {
		theme: draft ?? published,
		hasDraft: !!draft,
		published,
		publishedAt: r?.published?.publishedAt ?? null,
		publishedBy: r?.published?.publishedBy ?? null,
		history: (r?.history ?? []).map((h) => ({ publishedAt: h.publishedAt, publishedBy: h.publishedBy }))
	};
}

/** Stylesheet for a theme. Custom CSS is re-scoped on every render, so stored CSS is never served as typed. */
export function stylesheetFor(
	campaignId: string,
	accent: string,
	theme: Theme,
	assetBase: string | null = null
): { css: string; problems: { line: number | null; message: string }[] } {
	const scoped = scopeCustomCss(theme.customCss, campaignId);
	return { css: themeStylesheet(campaignId, accent, theme, scoped.css, assetBase), problems: scoped.problems };
}

// ---------- saved themes (library) ----------

export const LIBRARY_LIMIT = 24;

export function libraryFor(data: LedgerData, campaignId: string): SavedTheme[] {
	return (row(data, campaignId)?.library ?? []).map((t) => ({ ...t, theme: normalizeTheme(t.theme) }));
}

/** Save a named copy of a theme. Saving under an existing name replaces that copy. */
export function saveToLibrary(campaignId: string, user: User, name: string, input: unknown): SavedTheme | { error: string } {
	const clean = name.trim().slice(0, 60);
	if (!clean) return { error: 'Give the theme a name.' };
	const theme = normalizeTheme(input);
	return mutate((d) => {
		const r = ensureRow(d, campaignId);
		const lib = (r.library ??= []);
		const existing = lib.find((t) => t.name.toLocaleLowerCase() === clean.toLocaleLowerCase());
		if (!existing && lib.length >= LIBRARY_LIMIT) return { error: `A campaign can keep up to ${LIBRARY_LIMIT} saved themes. Delete one first.` };
		const saved: SavedTheme = { id: existing?.id ?? crypto.randomBytes(6).toString('hex'), name: clean, theme, savedAt: new Date().toISOString(), savedBy: user.name };
		if (existing) Object.assign(existing, saved);
		else lib.push(saved);
		return saved;
	});
}

export function deleteFromLibrary(campaignId: string, id: string): boolean {
	return mutate((d) => {
		const r = row(d, campaignId);
		if (!r?.library) return false;
		const before = r.library.length;
		r.library = r.library.filter((t) => t.id !== id);
		return r.library.length < before;
	});
}

export function saveDraft(campaignId: string, user: User, input: unknown): Theme {
	const theme = normalizeTheme(input);
	mutate((d) => {
		const r = ensureRow(d, campaignId);
		r.drafts = r.drafts.filter((x) => x.userId !== user.id);
		r.drafts.push({ userId: user.id, theme, updatedAt: new Date().toISOString() });
	});
	return theme;
}

export function discardDraft(campaignId: string, user: User) {
	mutate((d) => {
		const r = row(d, campaignId);
		if (r) r.drafts = r.drafts.filter((x) => x.userId !== user.id);
	});
}

/** Publish a theme. The version it replaces goes to the top of the history. */
export function publish(campaignId: string, user: User, input: unknown): Theme {
	const theme = normalizeTheme(input);
	mutate((d) => {
		const r = ensureRow(d, campaignId);
		// The Ledger default counts as a version too, so the first publish can be undone.
		const previous = r.published ?? { theme: defaultTheme(), publishedAt: new Date(0).toISOString(), publishedBy: 'Ledger default' };
		r.history = [previous, ...r.history].slice(0, HISTORY_LIMIT);
		r.published = { theme, publishedAt: new Date().toISOString(), publishedBy: user.name };
		r.drafts = r.drafts.filter((x) => x.userId !== user.id);
	});
	return theme;
}

/** Make the most recent earlier version live again. The current one moves into history, so this is reversible. */
export function restorePrevious(campaignId: string, user: User): boolean {
	return mutate((d) => {
		const r = row(d, campaignId);
		if (!r?.history.length) return false;
		const [prev, ...rest] = r.history;
		const current = r.published;
		r.history = current ? [current, ...rest].slice(0, HISTORY_LIMIT) : rest;
		r.published = { theme: prev.theme, publishedAt: new Date().toISOString(), publishedBy: `${user.name} (restored)` };
		r.drafts = r.drafts.filter((x) => x.userId !== user.id);
		return true;
	});
}

// ---------- banner uploads ----------

export const MAX_UPLOAD = 5 * 1024 * 1024;

const SIGNATURES: { ext: string; test: (b: Buffer) => boolean }[] = [
	{ ext: 'png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
	{ ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
	{ ext: 'gif', test: (b) => b.subarray(0, 6).toString('latin1') === 'GIF87a' || b.subarray(0, 6).toString('latin1') === 'GIF89a' },
	{ ext: 'webp', test: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' }
];

// Windows icon files (only accepted for the site icon): reserved 0, type 1.
const ICO = { ext: 'ico', test: (b: Buffer) => b.length > 6 && b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0 && b[4] + b[5] > 0 };

export const MAX_FAVICON = 1024 * 1024;

export const CONTENT_TYPES: Record<string, string> = { ico: 'image/x-icon', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

/**
 * Store a site icon: a sound ICO file up to 1 MB (one uploaded as is, or one
 * made by #lib/server/site-icon from another image). Earlier versions also
 * stored PNG/JPEG/WebP/GIF icons; those are still served.
 */
export function saveFaviconUpload(campaignId: string, bytes: Buffer): { file: string } | { error: string } {
	if (!bytes.length) return { error: 'Choose an image file.' };
	if (bytes.length > MAX_FAVICON) return { error: 'ICO files can be up to 1 MB.' };
	if (!ICO.test(bytes)) return { error: 'This is not an ICO file.' };
	try {
		readIcoDirectory(bytes);
	} catch (e) {
		return { error: e instanceof Error ? e.message : 'This ICO file is damaged.' };
	}
	return saveBannerUpload(campaignId, bytes, MAX_FAVICON, true);
}

/** Store an uploaded banner. The type comes from the file's bytes, never its name; SVG is refused. */
export function saveBannerUpload(campaignId: string, bytes: Buffer, maxBytes = MAX_UPLOAD, allowIco = false): { file: string } | { error: string } {
	if (!bytes.length) return { error: 'Choose an image file.' };
	if (bytes.length > maxBytes) return { error: `Images can be up to ${Math.round(maxBytes / 1024 / 1024)} MB.` };
	const kind = (allowIco ? [ICO, ...SIGNATURES] : SIGNATURES).find((s) => s.test(bytes));
	if (!kind) return { error: allowIco ? 'Use an ICO, PNG, JPEG, WebP or GIF image.' : 'Use a PNG, JPEG, WebP or GIF image.' };
	const file = `${crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 32)}.${kind.ext}`;
	const dir = path.join(uploadsDir(), campaignId.replace(/[^a-z0-9_-]/gi, ''));
	fs.mkdirSync(dir, { recursive: true });
	fs.writeFileSync(path.join(dir, file), bytes);
	return { file };
}

/** An uploaded image of the campaign, or of another campaign of its world (world pages are shared; names are content hashes, so they never clash). */
export function readWorldUpload(data: LedgerData, campaign: Campaign, file: string): { bytes: Buffer; type: string; owner: string } | null {
	for (const c of [campaign, ...data.campaigns.filter((x) => x.worldId === campaign.worldId && x.id !== campaign.id)]) {
		const found = readBannerUpload(c.id, file);
		if (found) return { ...found, owner: c.id };
	}
	return null;
}

export function readBannerUpload(campaignId: string, file: string): { bytes: Buffer; type: string } | null {
	const m = /^([a-f0-9]{16,64})\.(ico|png|jpe?g|webp|gif)$/.exec(file);
	if (!m) return null;
	try {
		const bytes = fs.readFileSync(path.join(uploadsDir(), campaignId.replace(/[^a-z0-9_-]/gi, ''), file));
		return { bytes, type: CONTENT_TYPES[m[2]] };
	} catch {
		return null;
	}
}
