// Reusable image conversion: detect what a file really is (from its bytes,
// never its name), decode it safely, and turn it into normalised PNG or a
// multi-resolution ICO. Everything runs in-process: Sharp (libvips) for PNG,
// JPEG, WebP, GIF, SVG, TIFF and AVIF, heic-decode (libheif compiled to
// WebAssembly) for HEIC/HEIF, and ./bmp for BMP. Nothing is sent anywhere.
//
// Written for the site icon, but kept free of campaign/theme knowledge so
// other tools (the Forge image tools) can use it as is.

import sharp from 'sharp';
import type { Metadata, Sharp, SharpOptions } from 'sharp';
import { createRequire } from 'node:module';
import { iconRect, ICO_SIZES, type IconLayout } from '#lib/site-icon';
import { bmpSize, decodeBmp } from './bmp';
import { ImageError } from './errors';
import { encodeIco, looksLikeIco, readIcoDirectory } from './ico';
import { sanitizeSvg } from './svg';

export { ImageError } from './errors';
export { readIcoDirectory } from './ico';

export type ImageFormat = 'png' | 'jpeg' | 'webp' | 'gif' | 'svg' | 'bmp' | 'tiff' | 'avif' | 'heic' | 'ico';

export const FORMAT_LABEL: Record<ImageFormat, string> = {
	png: 'PNG',
	jpeg: 'JPEG',
	webp: 'WebP',
	gif: 'GIF',
	svg: 'SVG',
	bmp: 'BMP',
	tiff: 'TIFF',
	avif: 'AVIF',
	heic: 'HEIC/HEIF',
	ico: 'ICO'
};

export type DecodeLimits = {
	/** largest accepted file, in bytes */
	maxBytes: number;
	/** most decoded pixels (width × height of one frame) */
	maxPixels: number;
	/** longest accepted side, in pixels */
	maxSide: number;
};

export const DEFAULT_LIMITS: DecodeLimits = { maxBytes: 10 * 1024 * 1024, maxPixels: 100_000_000, maxSide: 20_000 };

// libvips keeps a cache of recent operations; uploads are one-offs.
sharp.cache(false);

// ---------- detection ----------

const ascii = (b: Buffer, from: number, to: number) => b.toString('latin1', from, Math.min(to, b.length));

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1', 'heif', 'mif2']);

function isobmffBrand(b: Buffer): 'avif' | 'heic' | null {
	if (b.length < 16 || ascii(b, 4, 8) !== 'ftyp') return null;
	const boxSize = Math.min(b.readUInt32BE(0), b.length, 4096);
	const major = ascii(b, 8, 12);
	const compatible: string[] = [];
	for (let o = 16; o + 4 <= boxSize; o += 4) compatible.push(ascii(b, o, o + 4));
	if (major === 'avif' || major === 'avis') return 'avif';
	if (HEIC_BRANDS.has(major)) {
		// mif1/msf1 are generic; the compatible brands say which codec is inside
		if ((major === 'mif1' || major === 'msf1') && (compatible.includes('avif') || compatible.includes('avis')) && !compatible.some((c) => c.startsWith('hei') || c.startsWith('hev'))) return 'avif';
		return 'heic';
	}
	if (compatible.includes('avif')) return 'avif';
	if (compatible.some((c) => HEIC_BRANDS.has(c))) return 'heic';
	return null;
}

function looksLikeSvg(b: Buffer) {
	const head = b.subarray(0, 4096).toString('utf8').replace(/^﻿/, '');
	// optional XML declaration, comments and doctype, then <svg
	return /^\s*(<\?xml[\s\S]*?\?>\s*)?(<!--[\s\S]*?-->\s*|<!DOCTYPE[^[>]*(\[[\s\S]*?\])?\s*>\s*)*<svg[\s>]/i.test(head);
}

/** What a file really is, from its first bytes. */
export function detectFormat(b: Buffer): ImageFormat | null {
	if (b.length < 4) return null;
	if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
	if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
	if (ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a') return 'gif';
	if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'webp';
	if (ascii(b, 0, 2) === 'BM' && b.length > 18 && [12, 40, 52, 56, 64, 108, 124].includes(b.readUInt32LE(14))) return 'bmp';
	if (ascii(b, 0, 4) === 'II*\0' || ascii(b, 0, 4) === 'MM\0*' || ascii(b, 0, 4) === 'II+\0' || ascii(b, 0, 4) === 'MM\0+') return 'tiff';
	const iso = isobmffBrand(b);
	if (iso) return iso;
	if (looksLikeIco(b)) return 'ico';
	if (looksLikeSvg(b)) return 'svg';
	return null;
}

const UNSUPPORTED = 'This file is not a supported image. Use ICO, PNG, JPEG, WebP, GIF, SVG, BMP, TIFF, AVIF or HEIC/HEIF.';

// ---------- decoding ----------

export type Decoded = {
	format: ImageFormat;
	/** size after EXIF orientation is applied */
	width: number;
	height: number;
	/** the file had more than one frame/page; only the first is used */
	animated: boolean;
	/** a Sharp pipeline of the first frame, upright, ready to resize or encode */
	image: Sharp;
};

let heicDecoder: { all: (o: { buffer: Buffer }) => Promise<HeicImages> } | null = null;
type HeicImages = { width: number; height: number; decode: () => Promise<{ width: number; height: number; data: Uint8ClampedArray }> }[] & { dispose?: () => void };
function heic() {
	// loaded on first use: the WebAssembly decoder is large and most uploads are not HEIC
	heicDecoder ??= createRequire(import.meta.url)('heic-decode');
	return heicDecoder!;
}

function checkSize(width: number, height: number, limits: DecodeLimits) {
	if (!(width > 0 && height > 0)) throw new ImageError('corrupt', 'This image has no size, so it may be damaged.');
	if (width > limits.maxSide || height > limits.maxSide || width * height > limits.maxPixels) {
		const mp = Math.round(limits.maxPixels / 1_000_000);
		throw new ImageError('too-large', `This image is ${width} × ${height} pixels. Images can be up to ${limits.maxSide.toLocaleString('en')} pixels on a side and ${mp} megapixels.`);
	}
}

function sharpError(e: unknown, format: ImageFormat): never {
	if (e instanceof ImageError) throw e;
	const msg = e instanceof Error ? e.message : String(e);
	if (/pixel limit/i.test(msg)) throw new ImageError('too-large', 'This image has too many pixels to convert.');
	throw new ImageError('corrupt', `This ${FORMAT_LABEL[format]} file could not be read. It may be damaged or incomplete.`);
}

/**
 * Decode any supported image (not ICO) to an upright first frame.
 * svgSide: the longest side SVGs are rasterised at.
 */
export async function decodeImage(bytes: Buffer, opts: { limits?: DecodeLimits; svgSide?: number } = {}): Promise<Decoded> {
	const limits = opts.limits ?? DEFAULT_LIMITS;
	if (!bytes.length) throw new ImageError('empty', 'Choose an image file.');
	if (bytes.length > limits.maxBytes) throw new ImageError('too-large', `Images can be up to ${Math.round(limits.maxBytes / 1024 / 1024)} MB.`);
	const format = detectFormat(bytes);
	if (!format) throw new ImageError('unsupported', UNSUPPORTED);
	if (format === 'ico') throw new ImageError('unsupported', 'ICO files are used as they are, not converted.');
	const raw = (data: Buffer | Uint8Array, width: number, height: number) =>
		sharp(data, { raw: { width, height, channels: 4 }, limitInputPixels: limits.maxPixels });

	if (format === 'bmp') {
		const size = bmpSize(bytes);
		checkSize(size.width, size.height, limits);
		const bmp = decodeBmp(bytes, limits.maxPixels);
		return { format, width: bmp.width, height: bmp.height, animated: false, image: raw(bmp.data, bmp.width, bmp.height) };
	}

	if (format === 'heic') {
		let images: HeicImages;
		try {
			images = await heic().all({ buffer: bytes });
		} catch {
			throw new ImageError('corrupt', 'This HEIC/HEIF file could not be read. It may be damaged, or use a variant that is not supported.');
		}
		try {
			const first = images[0];
			checkSize(first.width, first.height, limits);
			// libheif applies the file's rotation and mirroring while decoding
			const px = await first.decode();
			return {
				format,
				width: px.width,
				height: px.height,
				animated: images.length > 1,
				image: raw(Buffer.from(px.data.buffer, px.data.byteOffset, px.data.byteLength), px.width, px.height)
			};
		} catch (e) {
			if (e instanceof ImageError) throw e;
			throw new ImageError('corrupt', 'This HEIC/HEIF file could not be decoded. It may be damaged.');
		} finally {
			images.dispose?.();
		}
	}

	let input = bytes;
	let density: number | undefined;
	if (format === 'svg') {
		input = sanitizeSvg(bytes);
		let meta: Metadata;
		try {
			meta = await sharp(input, { limitInputPixels: false }).metadata();
		} catch (e) {
			sharpError(e, format);
		}
		const longest = Math.max(meta.width ?? 0, meta.height ?? 0);
		if (!longest) throw new ImageError('corrupt', 'This SVG has no size. Give it a width and height or a viewBox.');
		// rasterise so the longest side is about svgSide pixels
		density = Math.min(Math.max((72 * (opts.svgSide ?? 1024)) / longest, 1), 50_000);
	}

	const options: SharpOptions = { limitInputPixels: limits.maxPixels, pages: 1, page: 0, autoOrient: true, density };
	let meta: Metadata;
	try {
		// headers only: the pixel limit is checked below with a clearer message
		meta = await sharp(input, { ...options, limitInputPixels: false }).metadata();
	} catch (e) {
		sharpError(e, format);
	}
	const expected = format === 'avif' ? 'heif' : format;
	if (meta.format !== expected) throw new ImageError('corrupt', `This file looks like ${FORMAT_LABEL[format]} but could not be read as one.`);
	const width = meta.autoOrient?.width ?? meta.width ?? 0;
	const height = meta.autoOrient?.height ?? meta.height ?? 0;
	checkSize(width, height, limits);
	// failOn 'error': tolerate harmless warnings, refuse truncated or broken data
	const image = sharp(input, { ...options, failOn: 'error' });
	return { format, width, height, animated: (meta.pages ?? 1) > 1, image };
}

async function rgba(image: Sharp, format: ImageFormat) {
	try {
		const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
		return { data, width: info.width, height: info.height };
	} catch (e) {
		sharpError(e, format);
	}
}

// ---------- normalised PNG ----------

/**
 * An upright, metadata-free PNG of the first frame, no longer than maxSide on
 * its longest side (never enlarged). Transparency is kept.
 */
export async function normalizeToPng(bytes: Buffer, opts: { maxSide?: number; limits?: DecodeLimits } = {}) {
	const maxSide = opts.maxSide ?? 1024;
	const d = await decodeImage(bytes, { limits: opts.limits, svgSide: maxSide });
	const px = await rgba(d.image.resize(maxSide, maxSide, { fit: 'inside', withoutEnlargement: true, kernel: 'lanczos3' }), d.format);
	const png = await sharp(px.data, { raw: { width: px.width, height: px.height, channels: 4 } }).png({ compressionLevel: 9 }).toBuffer();
	return { png, width: px.width, height: px.height, sourceWidth: d.width, sourceHeight: d.height, format: d.format, animated: d.animated };
}

// ---------- squares and icons ----------

type Pixels = { data: Buffer; width: number; height: number };

const hexColor = (hex: string) => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16), alpha: 1 });

/** Place the source on a size×size square as the layout says; returns RGBA pixels. */
export async function renderSquare(src: Pixels, size: number, layout: IconLayout): Promise<Buffer> {
	const r = iconRect(src.width, src.height, size, layout);
	const rw = Math.max(1, Math.round(r.w));
	const rh = Math.max(1, Math.round(r.h));
	const left = Math.round(r.x);
	const top = Math.round(r.y);
	const background = layout.background ? hexColor(layout.background) : { r: 0, g: 0, b: 0, alpha: 0 };
	const canvas = sharp({ create: { width: size, height: size, channels: 4, background } });
	// the part of the resized image that falls on the square
	const vx = Math.max(0, -left);
	const vy = Math.max(0, -top);
	const vw = Math.min(rw, size - left) - vx;
	const vh = Math.min(rh, size - top) - vy;
	if (vw <= 0 || vh <= 0) return canvas.raw().toBuffer();
	const piece = await sharp(src.data, { raw: { width: src.width, height: src.height, channels: 4 } })
		.resize(rw, rh, { fit: 'fill', kernel: 'lanczos3' })
		.extract({ left: vx, top: vy, width: vw, height: vh })
		.png()
		.toBuffer();
	return canvas
		.composite([{ input: piece, left: left + vx, top: top + vy }])
		.ensureAlpha()
		.raw()
		.toBuffer();
}

export const MAX_ICO_BYTES = 1024 * 1024;

/**
 * Convert any supported image into a multi-resolution ICO (16 to 256 px by
 * default). Animated images use their first frame; metadata is dropped.
 */
export async function imageToIco(bytes: Buffer, layout: IconLayout, opts: { sizes?: readonly number[]; limits?: DecodeLimits } = {}) {
	const sizes = opts.sizes ?? ICO_SIZES;
	const largest = Math.max(...sizes);
	const d = await decodeImage(bytes, { limits: opts.limits, svgSide: largest * 4 });
	// enough detail for the largest size even when zoomed in, without huge buffers
	const cap = Math.ceil(largest * Math.min(Math.max(layout.zoom, 1), 8));
	const src = await rgba(d.image.resize(Math.max(cap, 1024), Math.max(cap, 1024), { fit: 'inside', withoutEnlargement: true, kernel: 'lanczos3' }), d.format);
	const images = await Promise.all(
		sizes.map(async (size) => {
			const px = await renderSquare(src, size, layout);
			const png = size > 64 ? await sharp(px, { raw: { width: size, height: size, channels: 4 } }).png({ compressionLevel: 9 }).toBuffer() : undefined;
			return { size, rgba: px, png };
		})
	);
	const ico = encodeIco(images);
	if (ico.length > MAX_ICO_BYTES) throw new ImageError('too-large', 'The generated icon came out larger than 1 MB. Try a simpler image.');
	return { ico, format: d.format, width: d.width, height: d.height, animated: d.animated };
}

/** Check a native ICO upload; returns its entries, or throws ImageError. */
export function validateIco(bytes: Buffer) {
	const entries = readIcoDirectory(bytes);
	if (!entries.length) throw new ImageError('corrupt', 'This ICO file has no images in it.');
	return entries;
}
