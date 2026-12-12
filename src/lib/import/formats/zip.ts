// A small ZIP reader for the Data Import tool (ZIP archives and Excel .xlsx
// workbooks, which are ZIP archives). It reads the central directory and
// inflates entries with the platform's DecompressionStream, so nothing is
// sent anywhere. Archives are treated as hostile: entry count, sizes and
// compression ratio are capped before anything is inflated (zip bombs), and
// inflation stops as soon as an entry produces more than it declared.

export interface ZipLimits {
	maxEntries: number;
	/** all entries together, uncompressed */
	maxTotalBytes: number;
	/** one entry, uncompressed */
	maxEntryBytes: number;
	/** uncompressed / compressed for one entry */
	maxRatio: number;
}

export const DEFAULT_ZIP_LIMITS: ZipLimits = { maxEntries: 2000, maxTotalBytes: 200 * 1024 * 1024, maxEntryBytes: 50 * 1024 * 1024, maxRatio: 200 };

export interface ZipEntry {
	name: string;
	method: number;
	compressedSize: number;
	size: number;
	offset: number;
	encrypted: boolean;
}

export class ZipError extends Error {}

const u16 = (v: DataView, o: number) => v.getUint16(o, true);
const u32 = (v: DataView, o: number) => v.getUint32(o, true);

export function isZip(bytes: Uint8Array): boolean {
	return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 3 || bytes[2] === 5) && (bytes[3] === 4 || bytes[3] === 6);
}

/** The archive's entries (files only), checked against the limits. */
export function zipEntries(bytes: Uint8Array, limits: ZipLimits = DEFAULT_ZIP_LIMITS): ZipEntry[] {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	// end of central directory: the last 22 bytes, plus up to 64 KB of comment
	let eocd = -1;
	for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65_535); i--) {
		if (u32(view, i) === 0x06054b50) {
			eocd = i;
			break;
		}
	}
	if (eocd < 0) throw new ZipError('This is not a ZIP archive, or it is damaged.');
	const count = u16(view, eocd + 10);
	const cdSize = u32(view, eocd + 12);
	const cdOffset = u32(view, eocd + 16);
	if (count === 0xffff || cdOffset === 0xffffffff) throw new ZipError('ZIP64 archives are not supported. Re-save the archive without ZIP64, or import its files one by one.');
	if (count > limits.maxEntries) throw new ZipError(`The archive holds ${count.toLocaleString('en')} files; the limit is ${limits.maxEntries.toLocaleString('en')}.`);
	if (cdOffset + cdSize > bytes.length) throw new ZipError('The archive is damaged (its file list points past the end).');
	const decoder = new TextDecoder();
	const out: ZipEntry[] = [];
	let total = 0;
	let p = cdOffset;
	for (let i = 0; i < count; i++) {
		if (u32(view, p) !== 0x02014b50) throw new ZipError('The archive is damaged (bad file list).');
		const flags = u16(view, p + 8);
		const method = u16(view, p + 10);
		const compressedSize = u32(view, p + 20);
		const size = u32(view, p + 24);
		const nameLen = u16(view, p + 28);
		const extraLen = u16(view, p + 30);
		const commentLen = u16(view, p + 32);
		const offset = u32(view, p + 42);
		const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen)).replace(/\\/g, '/');
		p += 46 + nameLen + extraLen + commentLen;
		if (name.endsWith('/')) continue;
		// never trust paths: nothing is written to disk, but report them as unsafe
		if (name.startsWith('/') || /(^|\/)\.\.(\/|$)/.test(name) || /^[a-z]:/i.test(name)) throw new ZipError(`The archive contains an unsafe path (“${name.slice(0, 80)}”).`);
		if (size > limits.maxEntryBytes) throw new ZipError(`“${name}” is ${(size / 1048576).toFixed(1)} MB uncompressed; the limit per file is ${Math.round(limits.maxEntryBytes / 1048576)} MB.`);
		if (compressedSize > 0 && size / compressedSize > limits.maxRatio && size > 1024 * 1024)
			throw new ZipError(`“${name}” expands ${Math.round(size / compressedSize)} times; archives that expand more than ${limits.maxRatio} times are refused.`);
		total += size;
		if (total > limits.maxTotalBytes) throw new ZipError(`The archive expands to more than ${Math.round(limits.maxTotalBytes / 1048576)} MB.`);
		out.push({ name, method, compressedSize, size, offset, encrypted: (flags & 1) === 1 });
	}
	return out;
}

/** One entry's bytes. Only stored (0) and deflated (8) entries; never more than the entry declared. */
export async function readZipEntry(bytes: Uint8Array, e: ZipEntry, limits: ZipLimits = DEFAULT_ZIP_LIMITS): Promise<Uint8Array> {
	if (e.encrypted) throw new ZipError(`“${e.name}” is encrypted.`);
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (u32(view, e.offset) !== 0x04034b50) throw new ZipError(`“${e.name}” is damaged.`);
	const start = e.offset + 30 + u16(view, e.offset + 26) + u16(view, e.offset + 28);
	const data = bytes.subarray(start, start + e.compressedSize);
	if (e.method === 0) return data.slice(0, Math.min(e.size, limits.maxEntryBytes));
	if (e.method !== 8) throw new ZipError(`“${e.name}” uses a compression method that is not supported.`);
	const cap = Math.min(e.size, limits.maxEntryBytes);
	const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
	const reader = stream.getReader();
	const parts: Uint8Array[] = [];
	let n = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		n += value.length;
		if (n > cap) {
			await reader.cancel();
			throw new ZipError(`“${e.name}” expands to more than it declared; the archive was refused.`);
		}
		parts.push(value);
	}
	const out = new Uint8Array(n);
	let o = 0;
	for (const part of parts) {
		out.set(part, o);
		o += part.length;
	}
	return out;
}

// ---------- writing (stored entries only), for tests and downloads ----------

const CRC_TABLE = (() => {
	const t = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		t[n] = c >>> 0;
	}
	return t;
})();

export function crc32(b: Uint8Array): number {
	let c = 0xffffffff;
	for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

/** A ZIP archive of uncompressed files. */
export function makeZip(files: { name: string; data: Uint8Array | string }[]): Uint8Array {
	const enc = new TextEncoder();
	const chunks: Uint8Array[] = [];
	const central: Uint8Array[] = [];
	let offset = 0;
	for (const f of files) {
		const name = enc.encode(f.name);
		const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
		const crc = crc32(data);
		const local = new Uint8Array(30 + name.length);
		const lv = new DataView(local.buffer);
		lv.setUint32(0, 0x04034b50, true);
		lv.setUint16(4, 20, true);
		lv.setUint16(6, 0x0800, true);
		lv.setUint32(14, crc, true);
		lv.setUint32(18, data.length, true);
		lv.setUint32(22, data.length, true);
		lv.setUint16(26, name.length, true);
		local.set(name, 30);
		const cd = new Uint8Array(46 + name.length);
		const cv = new DataView(cd.buffer);
		cv.setUint32(0, 0x02014b50, true);
		cv.setUint16(4, 20, true);
		cv.setUint16(6, 20, true);
		cv.setUint16(8, 0x0800, true);
		cv.setUint32(16, crc, true);
		cv.setUint32(20, data.length, true);
		cv.setUint32(24, data.length, true);
		cv.setUint16(28, name.length, true);
		cv.setUint32(42, offset, true);
		cd.set(name, 46);
		chunks.push(local, data);
		central.push(cd);
		offset += local.length + data.length;
	}
	const cdSize = central.reduce((s, c) => s + c.length, 0);
	const end = new Uint8Array(22);
	const ev = new DataView(end.buffer);
	ev.setUint32(0, 0x06054b50, true);
	ev.setUint16(8, files.length, true);
	ev.setUint16(10, files.length, true);
	ev.setUint32(12, cdSize, true);
	ev.setUint32(16, offset, true);
	const all = [...chunks, ...central, end];
	const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
	let o = 0;
	for (const c of all) {
		out.set(c, o);
		o += c.length;
	}
	return out;
}
