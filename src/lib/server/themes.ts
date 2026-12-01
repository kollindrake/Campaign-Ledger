import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defaultTheme, normalizeTheme, themeStylesheet } from '#lib/theme';
import { scopeCustomCss } from '#lib/theme-css';
import type { CampaignTheme, LedgerData, Theme, User } from '#lib/types';
import { mutate, uploadsDir } from './store';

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
export function stylesheetFor(campaignId: string, accent: string, theme: Theme): { css: string; problems: { line: number | null; message: string }[] } {
	const scoped = scopeCustomCss(theme.customCss, campaignId);
	return { css: themeStylesheet(campaignId, accent, theme, scoped.css), problems: scoped.problems };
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

export const CONTENT_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

/** Store an uploaded banner. The type comes from the file's bytes, never its name; SVG is refused. */
export function saveBannerUpload(campaignId: string, bytes: Buffer): { file: string } | { error: string } {
	if (!bytes.length) return { error: 'Choose an image file.' };
	if (bytes.length > MAX_UPLOAD) return { error: 'Banner images can be up to 5 MB.' };
	const kind = SIGNATURES.find((s) => s.test(bytes));
	if (!kind) return { error: 'Use a PNG, JPEG, WebP or GIF image.' };
	const file = `${crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 32)}.${kind.ext}`;
	const dir = path.join(uploadsDir(), campaignId.replace(/[^a-z0-9_-]/gi, ''));
	fs.mkdirSync(dir, { recursive: true });
	fs.writeFileSync(path.join(dir, file), bytes);
	return { file };
}

export function readBannerUpload(campaignId: string, file: string): { bytes: Buffer; type: string } | null {
	const m = /^([a-f0-9]{16,64})\.(png|jpe?g|webp|gif)$/.exec(file);
	if (!m) return null;
	try {
		const bytes = fs.readFileSync(path.join(uploadsDir(), campaignId.replace(/[^a-z0-9_-]/gi, ''), file));
		return { bytes, type: CONTENT_TYPES[m[2]] };
	} catch {
		return null;
	}
}
