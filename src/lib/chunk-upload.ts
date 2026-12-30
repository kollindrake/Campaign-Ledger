// Sends one large file to the server in small pieces, in order, retrying a
// piece that fails on the way (the server side is #lib/server/chunked-upload).

export interface ChunkUpload {
	chunkBytes: number;
	/** more request headers, sent with every piece */
	headers?: Record<string, string>;
	onprogress?: (sent: number) => void;
	/** checked between pieces; true stops the upload */
	cancelled?: () => boolean;
}

/** Upload a file. Returns the stored file name, an error message, or null when it was cancelled. */
export async function uploadInPieces(url: string, file: File, opt: ChunkUpload): Promise<{ file: string } | { error: string } | null> {
	const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 24);
	const stopped = 'The upload stopped. Check your connection and try again.';
	let offset = 0;
	do {
		if (opt.cancelled?.()) return null;
		const piece = file.slice(offset, Math.min(file.size, offset + opt.chunkBytes));
		let res: Response | null = null;
		for (let attempt = 0; attempt < 4; attempt++) {
			if (attempt) await new Promise((r) => setTimeout(r, 400 * 2 ** attempt));
			if (opt.cancelled?.()) return null;
			try {
				res = await fetch(url, {
					method: 'POST',
					headers: {
						...opt.headers,
						'content-type': 'application/octet-stream',
						'x-upload-id': id,
						'x-upload-offset': String(offset),
						'x-upload-total': String(file.size)
					},
					body: piece
				});
				if (res.status < 500) break;
			} catch {
				res = null;
			}
		}
		if (opt.cancelled?.()) return null;
		const body = res ? await res.json().catch(() => ({})) : {};
		if (!res?.ok) return { error: typeof body.error === 'string' ? body.error : stopped };
		offset += piece.size;
		opt.onprogress?.(offset);
		if (body.status === 'done') return { file: body.file };
	} while (offset < file.size);
	return { error: stopped };
}
