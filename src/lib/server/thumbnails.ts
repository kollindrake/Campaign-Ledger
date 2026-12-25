import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { THUMB_WIDTHS } from '#lib/entry-figure';
import { uploadsDir } from './store';
import { saveBannerUpload } from './themes';

// Smaller WebP copies of uploaded images, for thumbnails and pictures shown
// smaller than their original. Made on first request and kept next to the
// originals (uploads/<campaign>/thumbs/), so they go into backups with them
// and are simply made again if lost. WebP keeps transparency. Originals are
// never changed. Animated GIFs, and images already this narrow, are served
// as they are.

const FILE = /^([a-f0-9]{16,64})\.(png|jpe?g|webp|gif)$/;
const LIMIT_PIXELS = 100_000_000;

/** Largest entry picture upload; originals are kept as uploaded. */
export const PICTURE_MAX = 15 * 1024 * 1024;

const campaignDir = (campaignId: string) => path.join(uploadsDir(), campaignId.replace(/[^a-z0-9_-]/gi, ''));

/** A width the server makes copies at, or null. */
export function allowedWidth(raw: string | null): number | null {
	const w = Number(raw);
	return (THUMB_WIDTHS as readonly number[]).includes(w) ? w : null;
}

const pending = new Map<string, Promise<Buffer | null>>();

/**
 * A WebP copy of `file` (bytes already read from the campaign's uploads) at
 * most `width` pixels wide, or null when the original should be served.
 */
export async function thumbnail(campaignId: string, file: string, bytes: Buffer, width: number): Promise<Buffer | null> {
	const m = FILE.exec(file);
	if (!m) return null;
	const out = path.join(campaignDir(campaignId), 'thumbs', `${m[1]}-${width}.webp`);
	try {
		return fs.readFileSync(out);
	} catch {
		/* not made yet */
	}
	const key = out;
	const running = pending.get(key);
	if (running) return running;
	const job = (async () => {
		try {
			const meta = await sharp(bytes, { limitInputPixels: LIMIT_PIXELS }).metadata();
			if ((meta.pages ?? 1) > 1) return null; // keep animation
			if (!meta.width || meta.width <= width) return null;
			const buf = await sharp(bytes, { limitInputPixels: LIMIT_PIXELS, failOn: 'error', autoOrient: true })
				.resize({ width, withoutEnlargement: true })
				.webp({ quality: 82, alphaQuality: 100, effort: 4 })
				.toBuffer();
			if (buf.length >= bytes.length) return null; // the original is already smaller
			fs.mkdirSync(path.dirname(out), { recursive: true });
			fs.writeFileSync(out, buf);
			return buf;
		} catch {
			return null; // unreadable: serve the original as before
		} finally {
			pending.delete(key);
		}
	})();
	pending.set(key, job);
	return job;
}

/** Check an uploaded picture really decodes and is a sensible size. Returns an error message, or null. */
export async function checkPicture(bytes: Buffer): Promise<string | null> {
	try {
		const meta = await sharp(bytes, { limitInputPixels: LIMIT_PIXELS }).metadata();
		if (!meta.width || !meta.height) return 'This image could not be read.';
		if (meta.width > 20_000 || meta.height > 20_000) return 'This image is too large (over 20,000 pixels on a side).';
		await sharp(bytes, { limitInputPixels: LIMIT_PIXELS, failOn: 'error' }).resize(8).toBuffer();
		return null;
	} catch {
		return 'This image is damaged or not a PNG, JPEG, WebP or GIF.';
	}
}

/**
 * Store an entry picture as uploaded: PNG, JPEG, WebP or GIF (told from the
 * bytes; SVG refused), up to PICTURE_MAX, and one that really decodes.
 */
export async function savePicture(campaignId: string, bytes: Buffer): Promise<{ file: string } | { error: string }> {
	if (bytes.length > PICTURE_MAX) return { error: `Pictures can be up to ${PICTURE_MAX / 1024 / 1024} MB.` };
	if (!/^(png|jpg|gif|webp)$/.test(sniff(bytes))) return { error: 'Use a PNG, JPEG, WebP or GIF image.' };
	const bad = await checkPicture(bytes);
	if (bad) return { error: bad };
	return saveBannerUpload(campaignId, bytes, PICTURE_MAX);
}

function sniff(b: Buffer): string {
	if (b.length < 12) return '';
	if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
	if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
	const head = b.subarray(0, 6).toString('latin1');
	if (head === 'GIF87a' || head === 'GIF89a') return 'gif';
	if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
	return '';
}

export interface UploadedImage {
	file: string;
	size: number;
	modified: string;
}

/** The campaign's uploaded images, newest first (for the "choose an uploaded image" picker). */
export function listUploads(campaignId: string, limit = 120): UploadedImage[] {
	const dir = campaignDir(campaignId);
	let names: string[];
	try {
		names = fs.readdirSync(dir);
	} catch {
		return [];
	}
	const out: UploadedImage[] = [];
	for (const name of names) {
		if (!FILE.test(name)) continue;
		try {
			const st = fs.statSync(path.join(dir, name));
			if (st.isFile()) out.push({ file: name, size: st.size, modified: st.mtime.toISOString() });
		} catch {
			/* gone */
		}
	}
	return out.sort((a, b) => b.modified.localeCompare(a.modified)).slice(0, limit);
}

/** Whether the campaign's uploads hold this image file. */
export function hasUpload(campaignId: string, file: string): boolean {
	if (!FILE.test(file)) return false;
	try {
		return fs.statSync(path.join(campaignDir(campaignId), file)).isFile();
	} catch {
		return false;
	}
}
