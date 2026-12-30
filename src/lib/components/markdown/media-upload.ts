import { uploadInPieces } from '#lib/chunk-upload';
import { MEDIA_FORMATS, pickedKind } from '#lib/media';
import type { MediaKind } from '#lib/types';

export const mb = (n: number) => `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;

/** What this browser makes of a file: a video, only sound, or nothing it can play. */
function probe(file: File): Promise<MediaKind | null> {
	const url = URL.createObjectURL(file);
	const v = document.createElement('video');
	v.preload = 'metadata';
	v.muted = true;
	return new Promise<MediaKind | null>((resolve) => {
		const timer = setTimeout(() => resolve(pickedKind(file)), 15000);
		const done = (k: MediaKind | null) => (clearTimeout(timer), resolve(k));
		v.onloadedmetadata = () => done(v.videoWidth > 0 ? 'video' : 'audio');
		// a browser built without the MP4 codecs (some Linux ones) can't judge an MP4: the server still checks its format
		v.onerror = () => done(/\.(mp4|m4v|mov|m4a)$/i.test(file.name) && !v.canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"') ? pickedKind(file) : null);
		v.src = url;
	}).finally(() => {
		v.removeAttribute('src');
		v.load();
		URL.revokeObjectURL(url);
	});
}

/**
 * Upload a video or audio file for entry text. The browser opens it first, so
 * a file readers couldn't play is refused before it is sent.
 */
export async function uploadMedia(file: File, slug: string, opt: { onprogress?: (percent: number) => void; cancelled?: () => boolean } = {}): Promise<{ file: string } | { error: string } | null> {
	const looks = pickedKind(file);
	if (!looks) return { error: `Use ${MEDIA_FORMATS.video} video, or ${MEDIA_FORMATS.audio} audio.` };
	const url = `/c/${slug}/media`;
	let limits: { maxBytes: number; chunkBytes: number };
	try {
		const r = await fetch(url);
		if (!r.ok) throw new Error();
		limits = await r.json();
	} catch {
		return { error: 'Upload failed. Try again.' };
	}
	if (file.size > limits.maxBytes) return { error: `That file is ${mb(file.size)}. Video and audio files can be up to ${mb(limits.maxBytes)}.` };
	const kind = await probe(file);
	if (opt.cancelled?.()) return null;
	if (!kind) return { error: `This browser can’t play that file, so readers may not be able to either. Save it as ${looks === 'video' ? 'an MP4 (H.264)' : 'an MP3'} and try again.` };
	return uploadInPieces(url, file, {
		chunkBytes: limits.chunkBytes,
		headers: { 'x-media-kind': kind },
		onprogress: (n) => opt.onprogress?.(Math.round((n / file.size) * 100)),
		cancelled: opt.cancelled
	});
}
