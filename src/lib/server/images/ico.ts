// Windows icon (ICO) reading and writing.
//
// Writing: small sizes (up to 64 px) are stored as 32-bit BGRA bitmaps with an
// AND mask, which every Windows version and browser reads; 128 and 256 px are
// stored as PNG (Vista and later, every current browser), which keeps the
// file small.

import { ImageError } from './errors';

export type IcoEntry = { width: number; height: number; bytes: number; png: boolean };

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export const looksLikeIco = (b: Buffer) => b.length >= 6 && b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0 && b.readUInt16LE(4) > 0;

/** Read and check an ICO file's directory. Throws ImageError if it is not a sound icon file. */
export function readIcoDirectory(b: Buffer): IcoEntry[] {
	const damaged = () => new ImageError('corrupt', 'This ICO file is damaged or incomplete.');
	if (!looksLikeIco(b)) throw damaged();
	const count = b.readUInt16LE(4);
	if (6 + count * 16 > b.length) throw damaged();
	const entries: IcoEntry[] = [];
	for (let i = 0; i < count; i++) {
		const o = 6 + i * 16;
		const size = b.readUInt32LE(o + 8);
		const offset = b.readUInt32LE(o + 12);
		if (size < 16 || offset < 6 + count * 16 || offset + size > b.length) throw damaged();
		const png = b.subarray(offset, offset + 8).equals(PNG_SIG);
		// a bitmap entry starts with a BITMAPINFOHEADER (40 bytes, or a later version)
		if (!png && ![40, 52, 56, 108, 124].includes(b.readUInt32LE(offset))) throw damaged();
		entries.push({ width: b[o] || 256, height: b[o + 1] || 256, bytes: size, png });
	}
	return entries;
}

/** One 32-bit bitmap image (BITMAPINFOHEADER + bottom-up BGRA + AND mask) from RGBA pixels. */
function bitmapEntry(rgba: Buffer, size: number): Buffer {
	const header = Buffer.alloc(40);
	header.writeUInt32LE(40, 0);
	header.writeInt32LE(size, 4);
	header.writeInt32LE(size * 2, 8); // XOR bitmap + AND mask
	header.writeUInt16LE(1, 12);
	header.writeUInt16LE(32, 14);
	header.writeUInt32LE(0, 16);
	const maskStride = Math.ceil(size / 32) * 4;
	header.writeUInt32LE(size * size * 4 + maskStride * size, 20);
	const pixels = Buffer.alloc(size * size * 4);
	const mask = Buffer.alloc(maskStride * size);
	for (let y = 0; y < size; y++) {
		const row = size - 1 - y; // bottom-up
		for (let x = 0; x < size; x++) {
			const s = (y * size + x) * 4;
			const d = (row * size + x) * 4;
			pixels[d] = rgba[s + 2];
			pixels[d + 1] = rgba[s + 1];
			pixels[d + 2] = rgba[s];
			pixels[d + 3] = rgba[s + 3];
			if (rgba[s + 3] === 0) mask[row * maskStride + (x >> 3)] |= 0x80 >> (x & 7);
		}
	}
	return Buffer.concat([header, pixels, mask]);
}

/**
 * Build a multi-resolution ICO file.
 * images: square RGBA pixels per size, plus a PNG encoding for sizes stored as PNG.
 */
export function encodeIco(images: { size: number; rgba: Buffer; png?: Buffer }[]): Buffer {
	const sorted = [...images].sort((a, b) => a.size - b.size);
	const blobs = sorted.map((im) => (im.size > 64 && im.png ? im.png : bitmapEntry(im.rgba, im.size)));
	const header = Buffer.alloc(6 + 16 * sorted.length);
	header.writeUInt16LE(0, 0);
	header.writeUInt16LE(1, 2);
	header.writeUInt16LE(sorted.length, 4);
	let offset = header.length;
	sorted.forEach((im, i) => {
		const o = 6 + i * 16;
		header[o] = im.size >= 256 ? 0 : im.size;
		header[o + 1] = im.size >= 256 ? 0 : im.size;
		header[o + 2] = 0; // no palette
		header[o + 3] = 0;
		header.writeUInt16LE(1, o + 4); // colour planes
		header.writeUInt16LE(32, o + 6); // bits per pixel
		header.writeUInt32LE(blobs[i].length, o + 8);
		header.writeUInt32LE(offset, o + 12);
		offset += blobs[i].length;
	});
	return Buffer.concat([header, ...blobs]);
}
