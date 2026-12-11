// Browser-side image helpers for custom tiles. Every uploaded picture is
// redrawn into a small canvas so the server only ever stores compact data URLs.

const LIMIT = 110_000;

export function loadImageFile(file: File): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		if (!/^image\/(png|jpeg|gif|webp|svg\+xml)$/.test(file.type)) {
			reject(new Error('Choose a PNG, JPEG, GIF, WebP or SVG image.'));
			return;
		}
		const url = URL.createObjectURL(file);
		const img = new Image();
		img.onload = () => resolve(img);
		img.onerror = () => {
			URL.revokeObjectURL(url);
			reject(new Error('That file could not be read as an image.'));
		};
		img.src = url;
	});
}

/** Crop a region of an image and shrink it to fit `max` pixels, as a data URL under the size limit. */
export function cropToDataUrl(img: HTMLImageElement, sx: number, sy: number, sw: number, sh: number, max = 112): string {
	for (const size of [max, 80, 56]) {
		const k = Math.min(1, size / Math.max(sw, sh));
		const w = Math.max(1, Math.round(sw * k));
		const h = Math.max(1, Math.round(sh * k));
		const canvas = document.createElement('canvas');
		canvas.width = w;
		canvas.height = h;
		const ctx = canvas.getContext('2d')!;
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
		const png = canvas.toDataURL('image/png');
		if (png.length <= LIMIT) return png;
		const webp = canvas.toDataURL('image/webp', 0.85);
		if (webp.startsWith('data:image/webp') && webp.length <= LIMIT) return webp;
	}
	throw new Error('That image is too detailed to store as a tile. Try a smaller or simpler picture.');
}

/** True when a region is (almost) fully transparent or a single flat colour with no alpha. */
export function regionIsEmpty(img: HTMLImageElement, sx: number, sy: number, sw: number, sh: number): boolean {
	const canvas = document.createElement('canvas');
	canvas.width = 16;
	canvas.height = 16;
	const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
	ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 16, 16);
	const d = ctx.getImageData(0, 0, 16, 16).data;
	let opaque = 0;
	for (let i = 3; i < d.length; i += 4) if (d[i] > 16) opaque++;
	return opaque < 4;
}
