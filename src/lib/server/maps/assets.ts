import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { uploadsDir } from '../store';
import { maxUploadBytes } from '../env';

// The map asset store: map images and marker images, on disk next to the
// other uploads (uploads/maps/<world id>/<content hash>.<ext>). Files are
// named by a hash of their bytes, so the same image uploaded twice is stored
// once and a name never points at different content. They are served only
// through /c/:campaign/map-assets/:file, which checks that the viewer may see
// a map or marker that uses the file (see ./access).
//
// The type and pixel size come from the file's bytes, never its name. SVG is
// refused (it can carry script).

export const MAX_MAP_IMAGE = 24 * 1024 * 1024;
/** The map image limit: 24 MB, or MAX_UPLOAD_SIZE_MB when that is lower. */
export const maxMapImage = () => Math.min(MAX_MAP_IMAGE, maxUploadBytes() ?? MAX_MAP_IMAGE);
export const MAX_MARKER_IMAGE = 5 * 1024 * 1024;
/** Above this many pixels the browser can struggle; tiled rendering (later phase) takes over. */
export const MAX_MAP_PIXELS = 400_000_000;

export const MAP_CONTENT_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

const FILE_RE = /^[a-f0-9]{32}\.(png|jpg|gif|webp)$/;

export interface ImageInfo {
	ext: 'png' | 'jpg' | 'gif' | 'webp';
	width: number;
	height: number;
}

/** Type and size of a PNG, JPEG, GIF or WebP image from its header, or null. */
export function imageInfo(b: Buffer): ImageInfo | null {
	if (b.length < 24) return null;
	// PNG: signature, then the IHDR chunk
	if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && b.subarray(12, 16).toString('latin1') === 'IHDR') {
		return sized('png', b.readUInt32BE(16), b.readUInt32BE(20));
	}
	// GIF: logical screen size
	const sig = b.subarray(0, 6).toString('latin1');
	if (sig === 'GIF87a' || sig === 'GIF89a') return sized('gif', b.readUInt16LE(6), b.readUInt16LE(8));
	// WebP: lossy (VP8), lossless (VP8L) or extended (VP8X)
	if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' && b.length >= 30) {
		const chunk = b.subarray(12, 16).toString('latin1');
		if (chunk === 'VP8 ') return sized('webp', b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff);
		if (chunk === 'VP8L') {
			const bits = b.readUInt32LE(21);
			return sized('webp', (bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1);
		}
		if (chunk === 'VP8X') return sized('webp', b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1);
		return null;
	}
	// JPEG: walk the segments to the first start-of-frame
	if (b[0] === 0xff && b[1] === 0xd8) {
		let i = 2;
		while (i + 9 < b.length) {
			if (b[i] !== 0xff) return null;
			const marker = b[i + 1];
			if (marker === 0xff) {
				i++;
				continue;
			}
			if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
				i += 2;
				continue;
			}
			const len = b.readUInt16BE(i + 2);
			// SOF0..SOF15 except DHT (c4), JPG (c8) and DAC (cc)
			if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
				return sized('jpg', b.readUInt16BE(i + 7), b.readUInt16BE(i + 5));
			}
			i += 2 + len;
		}
	}
	return null;
}

function sized(ext: ImageInfo['ext'], width: number, height: number): ImageInfo | null {
	return width > 0 && height > 0 ? { ext, width, height } : null;
}

const worldDir = (worldId: string) => path.join(uploadsDir(), 'maps', worldId.replace(/[^a-z0-9_-]/gi, ''));

/** Store an uploaded image. Returns its file name and size, or a message for the person uploading. */
export function saveMapAsset(worldId: string, bytes: Buffer, maxBytes = maxMapImage()): ({ file: string; bytes: number } & ImageInfo) | { error: string } {
	if (!bytes.length) return { error: 'Choose an image file.' };
	if (bytes.length > maxBytes) return { error: `Images can be up to ${Math.round(maxBytes / 1024 / 1024)} MB.` };
	const info = imageInfo(bytes);
	if (!info) return { error: 'Use a PNG, JPEG, WebP or GIF image.' };
	if (info.width * info.height > MAX_MAP_PIXELS) return { error: 'That image is too large to display. Use one under 400 megapixels.' };
	const file = `${crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 32)}.${info.ext}`;
	const dir = worldDir(worldId);
	fs.mkdirSync(dir, { recursive: true });
	const target = path.join(dir, file);
	if (!fs.existsSync(target)) {
		const tmp = `${target}.${process.pid}.tmp`;
		fs.writeFileSync(tmp, bytes);
		fs.renameSync(tmp, target);
	}
	return { file, bytes: bytes.length, ...info };
}

export function readMapAsset(worldId: string, file: string): { bytes: Buffer; type: string } | null {
	const m = FILE_RE.exec(file);
	if (!m) return null;
	try {
		return { bytes: fs.readFileSync(path.join(worldDir(worldId), file)), type: MAP_CONTENT_TYPES[m[1]] };
	} catch {
		return null;
	}
}

export const isMapAssetName = (v: unknown): v is string => typeof v === 'string' && FILE_RE.test(v);

/**
 * The map image (and optional preview) from an upload form, saved to the
 * asset store. null when no image was chosen.
 */
export async function mapImageFromForm(worldId: string, form: FormData): Promise<import('#lib/types').MapImage | null | { error: string }> {
	const file = form.get('image');
	if (!(file instanceof File) || !file.size) return null;
	const saved = saveMapAsset(worldId, Buffer.from(await file.arrayBuffer()));
	if ('error' in saved) return saved;
	let thumb: string | null = null;
	const t = form.get('thumb');
	if (t instanceof File && t.size) {
		const st = saveMapAsset(worldId, Buffer.from(await t.arrayBuffer()), MAX_MARKER_IMAGE);
		if (!('error' in st)) thumb = st.file;
	}
	return { file: saved.file, width: saved.width, height: saved.height, bytes: saved.bytes, thumb };
}
