import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { defaultIconLayout, ICO_SIZES, type IconLayout } from '#lib/site-icon';
import { decodeBmp } from './bmp';
import { detectFormat, imageToIco, ImageError, normalizeToPng, readIcoDirectory, renderSquare, validateIco, type ImageFormat } from './convert';
import { sanitizeSvg } from './svg';

const here = path.dirname(fileURLToPath(import.meta.url));

// A 120×80 test picture: opaque red left half, blue circle on the right, the
// rest transparent. Rectangular so fit/fill and centring are visible.
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="60" height="80" fill="#dd3333"/><circle cx="90" cy="40" r="25" fill="#3366cc"/></svg>`;
const base = () => sharp(Buffer.from(SVG)).png().toBuffer();

/** A 32-bit BMP (BITMAPV5HEADER with an alpha mask) from RGBA pixels. */
function bmp32(rgba: Buffer, w: number, h: number) {
	const header = Buffer.alloc(14 + 124);
	header.write('BM', 0, 'latin1');
	header.writeUInt32LE(header.length + rgba.length, 2);
	header.writeUInt32LE(header.length, 10);
	header.writeUInt32LE(124, 14);
	header.writeInt32LE(w, 18);
	header.writeInt32LE(h, 22); // bottom-up
	header.writeUInt16LE(1, 26);
	header.writeUInt16LE(32, 28);
	header.writeUInt32LE(3, 30); // BI_BITFIELDS
	header.writeUInt32LE(rgba.length, 34);
	header.writeUInt32LE(0x00ff0000, 54);
	header.writeUInt32LE(0x0000ff00, 58);
	header.writeUInt32LE(0x000000ff, 62);
	header.writeUInt32LE(0xff000000, 66);
	const px = Buffer.alloc(rgba.length);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const s = (y * w + x) * 4;
			const d = ((h - 1 - y) * w + x) * 4;
			px[d] = rgba[s + 2];
			px[d + 1] = rgba[s + 1];
			px[d + 2] = rgba[s];
			px[d + 3] = rgba[s + 3];
		}
	return Buffer.concat([header, px]);
}

/** An 8-bit paletted, 24-bit-style BMP with the classic 40-byte header. */
function bmp8(w: number, h: number) {
	const stride = Math.ceil(w / 4) * 4;
	const header = Buffer.alloc(14 + 40 + 256 * 4);
	header.write('BM', 0, 'latin1');
	header.writeUInt32LE(header.length + stride * h, 2);
	header.writeUInt32LE(header.length, 10);
	header.writeUInt32LE(40, 14);
	header.writeInt32LE(w, 18);
	header.writeInt32LE(-h, 22); // top-down
	header.writeUInt16LE(1, 26);
	header.writeUInt16LE(8, 28);
	header.writeUInt32LE(0, 30);
	header.writeUInt32LE(2, 46); // two colours used
	header.writeUInt32LE(0x0000ff00, 54); // index 0: green (BGR0)
	header.writeUInt32LE(0x00ff0000, 58); // index 1: red
	const px = Buffer.alloc(stride * h);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px[y * stride + x] = x < w / 2 ? 1 : 0;
	return Buffer.concat([header, px]);
}

async function samples(): Promise<Record<Exclude<ImageFormat, 'ico'>, Buffer>> {
	const png = await base();
	const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
	return {
		png,
		jpeg: await sharp(png).flatten({ background: '#ffffff' }).jpeg().toBuffer(),
		webp: await sharp(png).webp({ lossless: true }).toBuffer(),
		gif: await sharp(png).gif().toBuffer(),
		svg: Buffer.from(SVG),
		bmp: bmp32(data, info.width, info.height),
		tiff: await sharp(png).tiff({ compression: 'lzw' }).toBuffer(),
		avif: await sharp(png).avif({ lossless: true }).toBuffer(),
		heic: fs.readFileSync(path.join(here, 'fixtures/sample.heic'))
	};
}

const pixel = async (png: Buffer, x: number, y: number) => {
	const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
	const o = (y * info.width + x) * 4;
	return [...data.subarray(o, o + 4)];
};

/** Pull one image out of an ICO as PNG, whatever way it is stored. */
async function icoImage(ico: Buffer, index: number) {
	const o = 6 + index * 16;
	const size = ico[o] || 256;
	const at = ico.readUInt32LE(o + 12);
	const len = ico.readUInt32LE(o + 8);
	const blob = ico.subarray(at, at + len);
	if (blob[0] === 0x89) return { size, png: blob, stored: 'png' as const };
	// 32-bit bottom-up BGRA bitmap
	const rgba = Buffer.alloc(size * size * 4);
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const s = 40 + ((size - 1 - y) * size + x) * 4;
			const d = (y * size + x) * 4;
			rgba[d] = blob[s + 2];
			rgba[d + 1] = blob[s + 1];
			rgba[d + 2] = blob[s];
			rgba[d + 3] = blob[s + 3];
		}
	return { size, png: await sharp(rgba, { raw: { width: size, height: size, channels: 4 } }).png().toBuffer(), stored: 'bmp' as const };
}

describe('format detection', () => {
	it('reads the real type from the bytes, for all nine formats and ICO', async () => {
		const s = await samples();
		for (const [fmt, bytes] of Object.entries(s)) expect(detectFormat(bytes), fmt).toBe(fmt);
		const { ico } = await imageToIco(s.png, defaultIconLayout());
		expect(detectFormat(ico)).toBe('ico');
		expect(detectFormat(Buffer.from('hello, not an image'))).toBeNull();
		expect(detectFormat(Buffer.from('<?xml version="1.0"?>\n<!-- made by hand -->\n<svg viewBox="0 0 1 1"/>'))).toBe('svg');
	});
});

describe('image to ICO', () => {
	it('converts every supported format into a genuine 7-size ICO, keeping transparency where the format has it', async () => {
		const s = await samples();
		for (const [fmt, bytes] of Object.entries(s)) {
			const { ico, format } = await imageToIco(bytes, defaultIconLayout());
			expect(format, fmt).toBe(fmt);
			const entries = readIcoDirectory(ico);
			expect(entries.map((e) => e.width), fmt).toEqual([...ICO_SIZES]);
			expect(entries.map((e) => (e.png ? 'png' : 'bmp')), fmt).toEqual(['bmp', 'bmp', 'bmp', 'bmp', 'bmp', 'png', 'png']);
			expect(ico.length, fmt).toBeLessThan(1024 * 1024);
			// 256 px: fit centres the 3:2 image, so the top rows are padding
			const big = await icoImage(ico, 6);
			expect(big.stored).toBe('png');
			const top = await pixel(big.png, 128, 10);
			const leftHalf = await pixel(big.png, 40, 128);
			if (fmt === 'jpeg') {
				// JPEG has no alpha: the image itself is opaque, but the padding is still transparent
				expect(top[3], fmt).toBe(0);
				expect(leftHalf[3], fmt).toBe(255);
			} else {
				expect(top[3], fmt).toBe(0);
				expect(leftHalf[0], fmt).toBeGreaterThan(180); // red
				expect(leftHalf[2], fmt).toBeLessThan(90);
				expect((await pixel(big.png, 134, 56))[3], `${fmt} transparent gap`).toBeLessThan(30);
			}
			// small sizes are real bitmaps with the same picture
			const small = await icoImage(ico, 2);
			expect(small.size).toBe(32);
			expect((await pixel(small.png, 5, 16))[0], fmt).toBeGreaterThan(150);
		}
	}, 60_000);

	it('fill crops to the square, zoom and offset move the picture, and a background colour fills the padding', async () => {
		const png = await base();
		const fill = await imageToIco(png, { ...defaultIconLayout(), mode: 'fill' });
		const top = await pixel((await icoImage(fill.ico, 6)).png, 10, 2);
		expect(top[3]).toBe(255); // no padding
		const bg = await imageToIco(png, { ...defaultIconLayout(), background: '#00ff00' });
		expect(await pixel((await icoImage(bg.ico, 6)).png, 128, 4)).toEqual([0, 255, 0, 255]);
		// moved half a square to the right: the left edge is now empty
		const moved: IconLayout = { ...defaultIconLayout(), x: 0.5 };
		expect((await pixel((await icoImage((await imageToIco(png, moved)).ico, 6)).png, 20, 128))[3]).toBe(0);
	});

	it('renders exactly the geometry the dialog shows', async () => {
		const src = { data: Buffer.alloc(100 * 50 * 4, 255), width: 100, height: 50 };
		const px = await renderSquare(src, 100, defaultIconLayout());
		const alphaAt = (x: number, y: number) => px[(y * 100 + x) * 4 + 3];
		expect(alphaAt(50, 24)).toBe(0); // above the 50-px-tall image
		expect(alphaAt(50, 26)).toBe(255);
		expect(alphaAt(50, 74)).toBe(255);
		expect(alphaAt(50, 76)).toBe(0);
	});

	it('applies EXIF orientation', async () => {
		// 60×20 landscape stored with orientation 6 (rotate 90° clockwise to view) is a 20×60 portrait
		const jpeg = await sharp({ create: { width: 60, height: 20, channels: 3, background: '#ff0000' } })
			.jpeg()
			.withMetadata({ orientation: 6 })
			.toBuffer();
		const out = await normalizeToPng(jpeg);
		expect([out.width, out.height]).toEqual([20, 60]);
		expect((await sharp(out.png).metadata()).exif).toBeUndefined();
	});

	it('uses the first frame of animated GIF and WebP', async () => {
		const red = await sharp({ create: { width: 32, height: 32, channels: 4, background: '#ff0000' } }).png().toBuffer();
		const blue = await sharp({ create: { width: 32, height: 32, channels: 4, background: '#0000ff' } }).png().toBuffer();
		for (const fmt of ['gif', 'webp'] as const) {
			const anim = await sharp([red, blue], { join: { animated: true } })[fmt]({ loop: 0 }).toBuffer();
			expect((await sharp(anim, { pages: -1 }).metadata()).pages, fmt).toBe(2);
			const out = await normalizeToPng(anim);
			expect(out.animated, fmt).toBe(true);
			expect([out.width, out.height]).toEqual([32, 32]);
			const p = await pixel(out.png, 16, 16);
			expect(p[0], fmt).toBeGreaterThan(200);
			expect(p[2], fmt).toBeLessThan(50);
		}
	});

	it('reads paletted, top-down BMPs too', () => {
		const out = decodeBmp(bmp8(6, 3), 1e6);
		expect([...out.data.subarray(0, 4)]).toEqual([255, 0, 0, 255]); // left: red
		expect([...out.data.subarray(5 * 4, 6 * 4)]).toEqual([0, 255, 0, 255]); // right: green
	});

	it('keeps the normalised preview small and never enlarges it', async () => {
		const big = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: '#808080' } }).jpeg().toBuffer();
		const out = await normalizeToPng(big);
		expect([out.width, out.height, out.sourceWidth, out.sourceHeight]).toEqual([1024, 512, 3000, 1500]);
		const tiny = await normalizeToPng(await sharp({ create: { width: 40, height: 30, channels: 4, background: '#00000000' } }).png().toBuffer());
		expect([tiny.width, tiny.height]).toEqual([40, 30]);
	});
});

describe('refusing bad files', () => {
	const reject = async (bytes: Buffer, code: ImageError['code']) => {
		const err = await imageToIco(bytes, defaultIconLayout()).catch((e) => e);
		expect(err).toBeInstanceOf(ImageError);
		expect(err.code).toBe(code);
		return err as ImageError;
	};
	it('rejects unknown, empty, oversized and truncated files with clear messages', async () => {
		const s = await samples();
		expect((await reject(Buffer.from('plain text file'), 'unsupported')).message).toMatch(/HEIC/);
		await reject(Buffer.alloc(0), 'empty');
		await reject(Buffer.concat([s.png, Buffer.alloc(11 * 1024 * 1024)]), 'too-large');
		await reject(s.jpeg.subarray(0, Math.floor(s.jpeg.length / 2)), 'corrupt');
		await reject(s.png.subarray(0, 60), 'corrupt');
		await reject(s.heic.subarray(0, 200), 'corrupt');
		await reject(s.bmp.subarray(0, 200), 'corrupt');
		await reject(s.webp.subarray(0, 30), 'corrupt');
	});
	it('rejects images with too many pixels before decoding them', async () => {
		const huge = await sharp({ create: { width: 12000, height: 9000, channels: 3, background: '#000' } }).png({ compressionLevel: 9 }).toBuffer();
		expect((await reject(huge, 'too-large')).message).toMatch(/12000 × 9000/);
		const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="50000" height="50000"/>');
		// SVGs are rasterised at a fixed size, so a large declared size is fine
		expect((await imageToIco(svg, defaultIconLayout())).ico.length).toBeGreaterThan(0);
	});
	it('ICO files are checked, not converted', async () => {
		const { ico } = await imageToIco(await base(), defaultIconLayout());
		expect(validateIco(ico)).toHaveLength(7);
		expect(() => validateIco(ico.subarray(0, 100))).toThrow(ImageError);
		expect(() => validateIco(Buffer.concat([Buffer.from([0, 0, 1, 0, 1, 0]), Buffer.alloc(40, 7)]))).toThrow(/damaged/);
	});
});

describe('SVG safety', () => {
	it('strips scripts, event handlers, external references and entities', async () => {
		const evil = `<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="10" height="10" onload="alert(1)">
			<script>alert(1)</script><style>@import url(https://example.com/x.css); rect { fill: url(https://example.com/p.svg#g) }</style>
			<image href="https://example.com/a.png" width="10" height="10"/><image xlink:href="file:///etc/passwd" width="10" height="10"/>
			<use href="#keep"/><foreignObject><iframe src="https://example.com"/></foreignObject><rect id="keep" width="10" height="10" fill="url(#grad)"/></svg>`;
		const clean = sanitizeSvg(Buffer.from(evil)).toString();
		expect(clean).not.toMatch(/script|onload|example\.com|passwd|foreignObject|iframe|@import/);
		expect(clean).toContain('href="#keep"');
		expect(clean).toContain('url(#grad)');
		expect((await imageToIco(Buffer.from(evil), defaultIconLayout())).ico.length).toBeGreaterThan(0);
		const xxe = `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg xmlns="http://www.w3.org/2000/svg">&x;</svg>`;
		expect((await reject2(Buffer.from(xxe))).code).toBe('unsafe');
	});
});

const reject2 = (bytes: Buffer) => imageToIco(bytes, defaultIconLayout()).then(() => ({ code: 'none' }), (e: ImageError) => e);
