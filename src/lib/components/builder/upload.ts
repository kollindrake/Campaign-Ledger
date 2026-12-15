import { deserialize } from '$app/forms';

// Image uploads for the builders. Large photos are scaled down in the browser
// (canvas, WebP) before upload, so pages load quickly without any server-side
// image library. GIFs are sent as they are so animation is kept.

const MAX_EDGE = 2400;

async function shrink(file: File): Promise<Blob> {
	if (file.type === 'image/gif' || typeof createImageBitmap !== 'function') return file;
	let bmp: ImageBitmap;
	try {
		bmp = await createImageBitmap(file);
	} catch {
		return file;
	}
	const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
	if (scale === 1 && file.size < 1_500_000) {
		bmp.close();
		return file;
	}
	const canvas = document.createElement('canvas');
	canvas.width = Math.round(bmp.width * scale);
	canvas.height = Math.round(bmp.height * scale);
	canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
	bmp.close();
	const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.86));
	return blob && blob.size < file.size ? blob : file;
}

/** Upload one image through a page's ?/upload action. Returns the stored file name or an error message. */
export async function uploadImage(file: File, action = '?/upload', field = 'file', opts: { keepOriginal?: boolean } = {}): Promise<{ file: string } | { error: string }> {
	const body = new FormData();
	// keepOriginal: send the file as it is (entry pictures keep their original; the server makes smaller copies)
	const blob = opts.keepOriginal ? file : await shrink(file);
	body.set(field, blob instanceof File ? blob : new File([blob], file.name.replace(/\.\w+$/, '.webp'), { type: blob.type }));
	const res = await fetch(action, { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } });
	const result = deserialize(await res.text());
	if (result.type === 'success' && typeof result.data?.file === 'string') return { file: result.data.file };
	if (result.type === 'failure') return { error: String(result.data?.message ?? 'Upload failed.') };
	return { error: 'Upload failed. Try again.' };
}
