import { applyAction, deserialize } from '$app/forms';
import { invalidateAll } from '$app/navigation';

// Map image uploads from the browser. Map images are kept at full size (detail
// matters when zoomed in) unless they are over the server's limit, in which
// case they are scaled down here first. A small preview is made for map lists.

export const MAX_MAP_BYTES = 24 * 1024 * 1024;
const MAX_EDGE = 8192;
const THUMB_EDGE = 640;

async function toBlob(bmp: ImageBitmap, w: number, h: number, quality: number): Promise<Blob | null> {
	const canvas = document.createElement('canvas');
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext('2d');
	if (!ctx) return null;
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(bmp, 0, 0, w, h);
	return new Promise((r) => canvas.toBlob(r, 'image/webp', quality));
}

/** The image to send (scaled down only when too big), a preview, and its size in pixels. */
export async function prepareMapImage(file: File): Promise<{ image: Blob; thumb: Blob | null; width: number; height: number } | { error: string }> {
	if (typeof createImageBitmap !== 'function') return file.size > MAX_MAP_BYTES ? { error: 'Map images can be up to 24 MB.' } : { image: file, thumb: null, width: 0, height: 0 };
	let bmp: ImageBitmap;
	try {
		bmp = await createImageBitmap(file);
	} catch {
		return { error: 'That file isn’t an image this browser can read. Use PNG, JPEG, WebP or GIF.' };
	}
	const { width, height } = bmp;
	let image: Blob = file;
	try {
		if (file.size > MAX_MAP_BYTES || !/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
			const s = Math.min(1, MAX_EDGE / Math.max(width, height));
			const out = await toBlob(bmp, Math.round(width * s), Math.round(height * s), 0.9);
			if (!out || out.size > MAX_MAP_BYTES) return { error: 'That image is too large. Use one under 24 MB.' };
			image = out;
		}
		const t = Math.min(1, THUMB_EDGE / Math.max(width, height));
		const thumb = await toBlob(bmp, Math.max(1, Math.round(width * t)), Math.max(1, Math.round(height * t)), 0.8);
		return { image, thumb, width, height };
	} finally {
		bmp.close();
	}
}

/** Post a form with a prepared map image to a form action, then apply the result like use:enhance does. */
export async function submitWithImage(form: HTMLFormElement, prepared: { image: Blob; thumb: Blob | null } | null): Promise<void> {
	const body = new FormData(form);
	body.delete('image');
	if (prepared) {
		body.set('image', prepared.image instanceof File ? prepared.image : new File([prepared.image], 'map.webp', { type: prepared.image.type }));
		if (prepared.thumb) body.set('thumb', new File([prepared.thumb], 'thumb.webp', { type: 'image/webp' }));
	}
	const res = await fetch(form.action, { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } });
	const result = deserialize(await res.text());
	if (result.type === 'success') await invalidateAll();
	await applyAction(result);
}

/** Upload one image to a page's ?/uploadImage action (marker images). */
export async function uploadMarkerImage(file: File, action = '?/uploadImage'): Promise<{ file: string } | { error: string }> {
	let blob: Blob = file;
	if (typeof createImageBitmap === 'function' && (file.size > 1_500_000 || file.type === 'image/bmp')) {
		try {
			const bmp = await createImageBitmap(file);
			const s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
			blob = (await toBlob(bmp, Math.round(bmp.width * s), Math.round(bmp.height * s), 0.86)) ?? file;
			bmp.close();
		} catch {
			// send as is; the server checks it
		}
	}
	const body = new FormData();
	body.set('file', blob instanceof File ? blob : new File([blob], 'marker.webp', { type: blob.type }));
	const res = await fetch(action, { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } });
	const result = deserialize(await res.text());
	if (result.type === 'success' && typeof result.data?.file === 'string') return { file: result.data.file };
	if (result.type === 'failure') return { error: String(result.data?.error ?? 'Upload failed.') };
	return { error: 'Upload failed. Try again.' };
}
