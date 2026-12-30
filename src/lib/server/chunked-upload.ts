import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Large files (rulebook PDFs, video and audio) can be bigger than the request
// body limit (BODY_SIZE_LIMIT, 32 MB by default), so the browser sends them in
// pieces of CHUNK_BYTES (see #lib/chunk-upload). Each piece is appended to a
// temporary file; on the last one the file is moved into place, named by a
// hash of its bytes. What a file may be is up to the caller (`refuse`, `ext`).

/** Size of one upload piece; well under the smallest body limit MAX_UPLOAD_SIZE_MB allows (1 MB + 1). */
export const CHUNK_BYTES = 768 * 1024;

const UPLOAD_ID_RE = /^[a-z0-9]{16,40}$/;
/** unfinished uploads older than this are removed */
const STALE_MS = 24 * 60 * 60 * 1000;

export type ChunkResult = { status: 'partial'; received: number } | { status: 'done'; file: string; bytes: number } | { status: 'error'; code: number; error: string };

export interface Chunk {
	uploadId: string;
	offset: number;
	total: number;
	bytes: Buffer;
}

export interface ChunkTarget {
	/** where finished files go; pieces wait in its `incoming` folder */
	dir: string;
	max: number;
	/** what an empty upload is told */
	empty: string;
	/** what a file over the limit is told */
	tooLarge: string;
	/** the finished file's extension, from the start of the file; { error } refuses it */
	kind: (head: Buffer) => { ext: string } | { error: string };
}

/** Read one piece's request. A string is the reason to refuse it with a 413 or 415. */
export async function readChunk(request: Request): Promise<Chunk | { code: 413 | 415; error: string }> {
	if (request.headers.get('content-type') !== 'application/octet-stream') return { code: 415, error: 'Send the file as application/octet-stream.' };
	const declared = Number(request.headers.get('content-length') ?? NaN);
	if (Number.isFinite(declared) && declared > CHUNK_BYTES) return { code: 413, error: 'Upload piece too large.' };
	return {
		bytes: Buffer.from(await request.arrayBuffer()),
		uploadId: request.headers.get('x-upload-id') ?? '',
		offset: Number(request.headers.get('x-upload-offset')),
		total: Number(request.headers.get('x-upload-total'))
	};
}

function removeStaleParts(dir: string) {
	let names: string[] = [];
	try {
		names = fs.readdirSync(dir);
	} catch {
		return;
	}
	const cutoff = Date.now() - STALE_MS;
	for (const n of names) {
		try {
			const p = path.join(dir, n);
			if (fs.statSync(p).mtimeMs < cutoff) fs.rmSync(p, { force: true });
		} catch {
			/* raced with another request */
		}
	}
}

function readHead(file: string, length = 4096): Buffer {
	const fd = fs.openSync(file, 'r');
	try {
		const b = Buffer.alloc(length);
		return b.subarray(0, fs.readSync(fd, b, 0, length, 0));
	} finally {
		fs.closeSync(fd);
	}
}

/**
 * Take one piece of an upload. Pieces must arrive in order: `offset` is where
 * this piece starts and must equal the bytes received so far (a retry of the
 * last piece is accepted). The first piece decides whether the file is
 * accepted at all; the last one stores it under its content hash.
 */
export async function receiveInto(target: ChunkTarget, { uploadId, offset, total, bytes }: Chunk): Promise<ChunkResult> {
	const err = (code: number, error: string): ChunkResult => ({ status: 'error', code, error });
	if (!UPLOAD_ID_RE.test(uploadId)) return err(400, 'Bad upload id.');
	if (!Number.isSafeInteger(total) || total <= 0) return err(400, target.empty);
	if (total > target.max) return err(413, target.tooLarge);
	if (!Number.isSafeInteger(offset) || offset < 0 || bytes.length > CHUNK_BYTES || offset + bytes.length > total) return err(400, 'Bad upload piece.');
	if (offset + bytes.length < total && bytes.length === 0) return err(400, 'Bad upload piece.');

	const incoming = path.join(target.dir, 'incoming');
	fs.mkdirSync(incoming, { recursive: true });
	const part = path.join(incoming, `${uploadId}.part`);
	if (offset === 0) {
		removeStaleParts(incoming);
		const kind = target.kind(bytes);
		if ('error' in kind) return err(415, kind.error);
		fs.writeFileSync(part, bytes);
	} else {
		let have: number;
		try {
			have = fs.statSync(part).size;
		} catch {
			return err(409, 'The upload was interrupted. Try again.');
		}
		// a retry of a piece that already arrived has nothing to add
		if (have !== offset + bytes.length) {
			if (have !== offset) return err(409, 'The upload was interrupted. Try again.');
			fs.appendFileSync(part, bytes);
		}
	}
	const received = offset + bytes.length;
	if (received < total) return { status: 'partial', received };

	// last piece: hash the whole file and move it into place
	const kind = target.kind(readHead(part));
	if ('error' in kind) return err(415, kind.error);
	const hash = crypto.createHash('sha256');
	await new Promise<void>((resolve, reject) => {
		fs.createReadStream(part)
			.on('data', (c) => hash.update(c))
			.on('end', () => resolve())
			.on('error', reject);
	});
	const file = `${hash.digest('hex').slice(0, 32)}.${kind.ext}`;
	const to = path.join(target.dir, file);
	if (fs.existsSync(to)) fs.rmSync(part, { force: true });
	else fs.renameSync(part, to);
	return { status: 'done', file, bytes: total };
}
