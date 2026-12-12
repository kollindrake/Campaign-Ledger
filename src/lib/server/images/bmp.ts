// A small Windows bitmap (BMP/DIB) decoder. libvips (and so Sharp) has no BMP
// reader of its own, so this turns a BMP into RGBA pixels that Sharp takes as
// raw input. Covers what image editors write: 1, 4, 8, 16, 24 and 32 bits per
// pixel, uncompressed, bit fields (with alpha) and RLE4/RLE8, bottom-up and
// top-down. Embedded JPEG/PNG BMPs (compression 4/5) are refused.

import { ImageError } from './errors';

export type RawImage = { data: Buffer; width: number; height: number; hasAlpha: boolean };

const BI_RGB = 0;
const BI_RLE8 = 1;
const BI_RLE4 = 2;
const BI_BITFIELDS = 3;
const BI_ALPHABITFIELDS = 6;

const damaged = () => new ImageError('corrupt', 'This BMP file is damaged or incomplete.');

function maskInfo(mask: number) {
	if (!mask) return null;
	let shift = 0;
	while (((mask >>> shift) & 1) === 0) shift++;
	let bits = 0;
	while (((mask >>> (shift + bits)) & 1) === 1 && shift + bits < 32) bits++;
	const max = 2 ** bits - 1;
	return (v: number) => Math.round((((v & mask) >>> shift) * 255) / max);
}

/** Read the dimensions without decoding, for the pixel-limit check. */
export function bmpSize(b: Buffer): { width: number; height: number } {
	if (b.length < 26 || b.toString('latin1', 0, 2) !== 'BM') throw damaged();
	const headerSize = b.readUInt32LE(14);
	if (headerSize === 12) return { width: b.readUInt16LE(18), height: b.readUInt16LE(20) };
	if (headerSize < 40 || b.length < 14 + 40) throw damaged();
	return { width: b.readInt32LE(18), height: Math.abs(b.readInt32LE(22)) };
}

export function decodeBmp(b: Buffer, maxPixels: number): RawImage {
	if (b.length < 26 || b.toString('latin1', 0, 2) !== 'BM') throw damaged();
	const dataOffset = b.readUInt32LE(10);
	const headerSize = b.readUInt32LE(14);
	const core = headerSize === 12;
	if (!core && ![40, 52, 56, 64, 108, 124].includes(headerSize)) throw new ImageError('unsupported', 'This kind of BMP file is not supported.');
	if (14 + headerSize > b.length) throw damaged();

	let width: number, rawHeight: number, bpp: number, compression: number, colorsUsed: number;
	if (core) {
		width = b.readUInt16LE(18);
		rawHeight = b.readInt16LE(20);
		bpp = b.readUInt16LE(24);
		compression = BI_RGB;
		colorsUsed = 0;
	} else {
		width = b.readInt32LE(18);
		rawHeight = b.readInt32LE(22);
		bpp = b.readUInt16LE(28);
		compression = b.readUInt32LE(30);
		colorsUsed = b.readUInt32LE(46);
	}
	const topDown = rawHeight < 0;
	const height = Math.abs(rawHeight);
	if (width <= 0 || height <= 0) throw damaged();
	if (width * height > maxPixels) throw new ImageError('too-large', `This image is ${width} × ${height} pixels, which is too many to convert.`);
	if (![1, 4, 8, 16, 24, 32].includes(bpp)) throw new ImageError('unsupported', `${bpp}-bit BMP files are not supported.`);
	if (![BI_RGB, BI_RLE8, BI_RLE4, BI_BITFIELDS, BI_ALPHABITFIELDS].includes(compression)) {
		throw new ImageError('unsupported', 'This BMP uses a compression that is not supported. Save it as PNG instead.');
	}
	if ((compression === BI_RLE8 && bpp !== 8) || (compression === BI_RLE4 && bpp !== 4)) throw damaged();

	// colour masks for 16/32-bit images
	let masks = { r: 0, g: 0, b: 0, a: 0 };
	if (bpp === 16) masks = { r: 0x7c00, g: 0x03e0, b: 0x001f, a: 0 };
	if (bpp === 32) masks = { r: 0x00ff0000, g: 0x0000ff00, b: 0x000000ff, a: 0 };
	let paletteAt = 14 + headerSize;
	if (compression === BI_BITFIELDS || compression === BI_ALPHABITFIELDS) {
		if (headerSize === 40) {
			const n = compression === BI_ALPHABITFIELDS ? 4 : 3;
			if (54 + n * 4 > b.length) throw damaged();
			masks = { r: b.readUInt32LE(54), g: b.readUInt32LE(58), b: b.readUInt32LE(62), a: n === 4 ? b.readUInt32LE(66) : 0 };
			paletteAt += n * 4;
		} else {
			masks = { r: b.readUInt32LE(54), g: b.readUInt32LE(58), b: b.readUInt32LE(62), a: headerSize >= 56 ? b.readUInt32LE(66) : 0 };
		}
	} else if (headerSize >= 56 && bpp === 32) {
		// V3+ headers can carry an alpha mask even for BI_RGB
		const a = b.readUInt32LE(66);
		if (a) masks.a = a;
	}

	// palette
	const palette: number[][] = [];
	if (bpp <= 8) {
		const entry = core ? 3 : 4;
		const count = colorsUsed || 2 ** bpp;
		if (count > 256 || paletteAt + count * entry > b.length) throw damaged();
		for (let i = 0; i < count; i++) {
			const o = paletteAt + i * entry;
			palette.push([b[o + 2], b[o + 1], b[o], 255]);
		}
	}

	if (dataOffset >= b.length) throw damaged();
	const out = Buffer.alloc(width * height * 4);
	const put = (x: number, row: number, rgba: number[] | [number, number, number, number]) => {
		const y = topDown ? row : height - 1 - row;
		if (x >= width || y < 0 || y >= height) return;
		const o = (y * width + x) * 4;
		out[o] = rgba[0];
		out[o + 1] = rgba[1];
		out[o + 2] = rgba[2];
		out[o + 3] = rgba[3];
	};
	const color = (i: number) => palette[i] ?? [0, 0, 0, 255];

	if (compression === BI_RLE8 || compression === BI_RLE4) {
		decodeRle(b, dataOffset, width, height, compression === BI_RLE4, (x, row, i) => put(x, row, color(i)));
		return { data: out, width, height, hasAlpha: false };
	}

	const stride = Math.ceil((width * bpp) / 32) * 4;
	if (dataOffset + stride * (height - 1) + Math.ceil((width * bpp) / 8) > b.length) throw damaged();
	const R = maskInfo(masks.r);
	const G = maskInfo(masks.g);
	const B = maskInfo(masks.b);
	const A = maskInfo(masks.a);
	let anyAlpha = false;
	for (let row = 0; row < height; row++) {
		const start = dataOffset + row * stride;
		for (let x = 0; x < width; x++) {
			if (bpp <= 8) {
				const bit = x * bpp;
				const byte = b[start + (bit >> 3)];
				const idx = (byte >> (8 - bpp - (bit & 7))) & (2 ** bpp - 1);
				put(x, row, color(idx));
			} else if (bpp === 24) {
				const o = start + x * 3;
				put(x, row, [b[o + 2], b[o + 1], b[o], 255]);
			} else {
				const v = bpp === 16 ? b.readUInt16LE(start + x * 2) : b.readUInt32LE(start + x * 4);
				const a = A ? A(v) : 255;
				if (A && a !== 0) anyAlpha = true;
				put(x, row, [R ? R(v) : 0, G ? G(v) : 0, B ? B(v) : 0, a]);
			}
		}
	}
	// An alpha channel that is zero everywhere means "unused", not "invisible".
	if (A && !anyAlpha) for (let i = 3; i < out.length; i += 4) out[i] = 255;
	return { data: out, width, height, hasAlpha: !!A && anyAlpha };
}

function decodeRle(b: Buffer, at: number, width: number, height: number, four: boolean, set: (x: number, row: number, index: number) => void) {
	let x = 0;
	let row = 0;
	let i = at;
	const need = (n: number) => {
		if (i + n > b.length) throw damaged();
	};
	while (row < height) {
		need(2);
		const count = b[i];
		const value = b[i + 1];
		i += 2;
		if (count > 0) {
			for (let k = 0; k < count; k++, x++) set(x, row, four ? (k % 2 === 0 ? value >> 4 : value & 15) : value);
		} else if (value === 0) {
			x = 0;
			row++;
		} else if (value === 1) {
			return;
		} else if (value === 2) {
			need(2);
			x += b[i];
			row += b[i + 1];
			i += 2;
		} else {
			// absolute run of `value` pixels, padded to a 16-bit boundary
			const bytes = four ? Math.ceil(value / 2) : value;
			need(bytes);
			for (let k = 0; k < value; k++, x++) set(x, row, four ? (k % 2 === 0 ? b[i + (k >> 1)] >> 4 : b[i + (k >> 1)] & 15) : b[i + k]);
			i += bytes + (bytes % 2);
		}
	}
}
